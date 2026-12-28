#!/usr/bin/env python3
"""الهوية الصوتية للمليونير – تحدي المعرفة.

كل صوت هنا مركّب رياضياً (numpy/scipy) ولا يحتوي أي تسجيل أو عينة من جهة أخرى.
التشغيل: python3 tools/audio/render.py   (يتطلب numpy وscipy وffmpeg)
المقام: حجاز على ري (D Eb F# G A Bb C) مع قانون ودربوكة ووتريات ونحاسيات.
الحلقات تُصدَّر دورية تماماً مع هامش قبلها وبعدها، فتتكرر بلا فجوة رغم تأخير ترميز MP3.
"""
import json, os, subprocess, sys, tempfile
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 44100
PAD = 0.3  # هامش الحلقة بالثواني
OUT = os.path.join(os.path.dirname(__file__), '../../web/audio')
rng = np.random.default_rng(1954)
HIJAZ = [0, 1, 4, 5, 7, 8, 10]


def hz(midi): return 440 * 2 ** ((np.asarray(midi) - 69) / 12)
def deg(d, root=62): return root + 12 * (d // 7) + HIJAZ[d % 7]
def t_(sec): return np.arange(int(sec * SR)) / SR


class Track:
    """خط زمني ستيريو. circular=True يلف ذيل الأصوات إلى بداية الحلقة."""
    def __init__(self, sec, circular=False):
        self.n, self.c = int(round(sec * SR)), circular
        self.dry, self.wet = np.zeros((self.n, 2)), np.zeros((self.n, 2))

    def add(self, x, at=0., gain=1., pan=0., send=.25):
        if x.ndim == 1:
            a = (pan + 1) * np.pi / 4
            x = np.stack([x * np.cos(a), x * np.sin(a)], 1) * 1.2
        i = int(round(at * SR)); x = x * gain
        if self.c:
            idx = (i + np.arange(len(x))) % self.n
            np.add.at(self.dry, idx, x); np.add.at(self.wet, idx, x * send)
        else:
            m = min(len(x), self.n - i)
            if m > 0:
                self.dry[i:i + m] += x[:m]; self.wet[i:i + m] += x[:m] * send

    def mix(self, rt=2.2, bright=5000):
        L = int(rt * SR); t = np.arange(L) / SR
        ir = rng.standard_normal((L, 2)) * np.exp(-6.9 * t / rt)[:, None]
        ir[:int(.012 * SR)] = 0
        ir = lp(ir, bright); ir /= np.sqrt((ir ** 2).sum(0))
        if self.c:
            H = np.fft.rfft(np.pad(ir, ((0, max(0, self.n - L)), (0, 0)))[:self.n], axis=0)
            rev = np.fft.irfft(np.fft.rfft(self.wet, axis=0) * H, self.n, axis=0)
        else:
            rev = signal.fftconvolve(self.wet, ir, axes=0)[:self.n]
        return self.dry + rev


def flt(x, f, kind, order=2):
    return signal.sosfilt(signal.butter(order, np.clip(f, 20, SR / 2 - 100), kind, fs=SR, output='sos'), x, axis=0)
def lp(x, f, o=2): return flt(x, f, 'low', o)
def hp(x, f, o=2): return flt(x, f, 'high', o)
def bp(x, a, b, o=2): return flt(x, [a, b], 'band', o)


def env(n, a, r, curve=1.):
    e = np.ones(n); a, r = int(a * SR), int(r * SR)
    a, r = min(a, n), min(r, n)
    if a: e[:a] = np.linspace(0, 1, a) ** curve
    if r: e[-r:] *= np.linspace(1, 0, r) ** 1.5
    return e


def saw(f, t, ph=0.):
    """منشار محدود النطاق."""
    p = np.cumsum(np.broadcast_to(f, t.shape)) / SR + ph if np.ndim(f) else f * t + ph
    dt = np.broadcast_to(f, t.shape) / SR; q = p % 1; y = 2 * q - 1
    a = q < dt; y[a] -= (2 * q[a] / dt[a] - (q[a] / dt[a]) ** 2 - 1)
    b = q > 1 - dt; z = (q[b] - 1) / dt[b]; y[b] -= z * z + 2 * z + 1
    return y


# ───── الآلات ─────
def strings(m, sec, cut=1800, a=.5, r=.8, voices=6):
    t = t_(sec); L, R = np.zeros(len(t)), np.zeros(len(t))
    for v in range(voices):
        vib = 1 + .003 * np.sin(2 * np.pi * (4.6 + v * .23) * t + v) * np.minimum(1, t / .6)
        x = saw(hz(m) * 2 ** ((v - voices / 2 + .5) * 5 / 1200) * vib, t, rng.random())
        p = v / max(1, voices - 1); L += x * (1 - p * .8); R += x * (.2 + p * .8)
    x = lp(np.stack([L, R], 1), cut) / voices
    return x * env(len(t), a, r)[:, None]


def brass(m, sec, a=.05, r=.25, bright=2600):
    t = t_(sec); x = sum(saw(hz(m) * d, t, rng.random()) for d in (.997, 1, 1.004)) / 3
    e = env(len(t), a, r); lo, hi = lp(x, 500), lp(x, bright)
    k = np.minimum(1, t / .18) * .8 + .2
    return (lo * (1 - k) + hi * k) * e


def qanun(m, sec=1.6, bright=.5):
    """قانون بخوارزمية Karplus–Strong مع وترين متجاورين."""
    n = int(sec * SR); out = np.zeros(n)
    for d in (1., 1.0015):
        f = hz(m) * d; N = SR / f - .5; k = int(N); frac = N - k
        ex = lp(rng.uniform(-1, 1, k + 1), 2500 + 7000 * bright); x = np.zeros(n); x[:k + 1] = ex - ex.mean()
        g = .996 ** (1 if f < 400 else .6)
        # y[n] = x[n] + g*(تأخير كسري لمتوسط العينتين)
        a = np.zeros(k + 3); a[0] = 1; c = g * .5
        a[k] -= c * (1 - frac); a[k + 1] -= c * (1 - frac) + c * frac; a[k + 2] -= c * frac
        out += signal.lfilter([1], a, x)
    return hp(out, 90) * env(n, .001, .15) * .5


def bell(m, sec=2.5):
    t = t_(sec); f = hz(m)
    return sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * d) for r, a, d in ((1, 1, 1.6), (2.01, .5, 2.6), (3.02, .28, 4), (4.17, .2, 6), (6.8, .1, 9))) * env(len(t), .002, .1) * .5


def timp(m=38, sec=1.6, g=1.):
    t = t_(sec); f = hz(m) * (1 + .12 * np.exp(-t * 30))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 3.2) + .35 * np.sin(2 * np.pi * np.cumsum(f * 1.5) / SR) * np.exp(-t * 6)
    return (x + lp(rng.standard_normal(len(t)), 900) * np.exp(-t * 45) * .7) * g


def boom(sec=3.):
    t = t_(sec); f = 34 + 60 * np.exp(-t * 9)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 1.6)
    return np.tanh(1.8 * x) * .8 + lp(rng.standard_normal(len(t)), 300) * np.exp(-t * 7) * .8


def doum(g=1.):
    t = t_(.45); f = 95 + 70 * np.exp(-t * 60)
    return g * (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 11) + hp(rng.standard_normal(len(t)), 1500) * np.exp(-t * 200) * .3)


def tak(g=1.):
    t = t_(.16)
    return g * (bp(rng.standard_normal(len(t)), 1800, 6500) * np.exp(-t * 55) * 1.2 + np.sin(2 * np.pi * 480 * t) * np.exp(-t * 60) * .5)


def heart(g=1.):
    x = np.zeros(int(.6 * SR))
    for at, k in ((0, 1), (.19, .7)):
        t = t_(.3); y = np.sin(2 * np.pi * np.cumsum(48 + 25 * np.exp(-t * 40)) / SR) * np.exp(-t * 14) * k
        i = int(at * SR); x[i:i + len(y)] += y
    return x * g


def tick(f=2100, g=1.):
    t = t_(.06); return g * (np.sin(2 * np.pi * f * t) * np.exp(-t * 110) + hp(rng.standard_normal(len(t)), 4000) * np.exp(-t * 260) * .5)


def sweep(sec, f0, f1, up=True, sharp=2.):
    """نفحة هواء صاعدة أو هابطة."""
    n = int(sec * SR); x = rng.standard_normal((n, 2)); out = np.zeros((n, 2)); K = 24; h = n // K + 1
    win = signal.windows.hann(2 * h)
    for i in range(K + 1):
        c = f0 * (f1 / f0) ** (i / K); a, b = max(0, (i - 1) * h), min(n, (i + 1) * h)
        if b - a < 64: continue
        seg = bp(x[a:b], c * .7, min(c * 1.5, 18000)); w = win[(0 if i else h):][:b - a]
        out[a:a + len(w)] += seg[:len(w)] * w[:, None]
    u = np.linspace(0, 1, n); return out * ((u if up else 1 - u) ** sharp)[:, None] * 1.5


def crash(sec=3.):
    t = t_(sec); x = hp(rng.standard_normal((len(t), 2)), 3500); return x * np.exp(-t * 1.8)[:, None] * .35


# ───── الجمهور ─────
def applause(sec, people=70, a=.3, r=1.5, rate=4.2):
    """كل شخص يصفق بإيقاعه ونبرة كفّيه؛ التجميع يعطي تصفيق قاعة حقيقي."""
    n = int(sec * SR); out = np.zeros((n + SR, 2)); et = np.arange(int(.035 * SR)) / SR
    for _ in range(people):
        f = rng.uniform(700, 2300); ln = rng.uniform(90, 230); near = rng.uniform(.25, 1) ** 2
        clap = bp(rng.standard_normal((6, len(et))).T, f * .6, f * 1.9) * np.exp(-et * ln)[:, None] + hp(rng.standard_normal((6, len(et))).T, 3000) * np.exp(-et * 400)[:, None] * .3
        at = rng.uniform(0, .5) * (1 + a); T = 1 / rng.normal(rate, .55); pan = rng.uniform(.1, .9); stop = sec - rng.uniform(0, r)
        while at < stop:
            i = int(at * SR); y = clap[:, rng.integers(6)] * near * rng.uniform(.6, 1)
            out[i:i + len(y), 0] += y * (1 - pan); out[i:i + len(y), 1] += y * pan
            at += T * rng.normal(1, .07)
    out = out[:n]; tr = Track(sec); tr.add(out * env(n, a, r)[:, None], 0, 1, send=.5)
    return tr.mix(1.3, 6000)


VOWEL = {'a': ((730, 1.), (1090, .6), (2440, .25)), 'o': ((450, 1.), (800, .5), (2600, .1)), 'e': ((480, 1.), (1900, .4), (2600, .25))}
def crowd(sec, vowel='a', people=26, glide=0., a=.15, r=.8, noise=.25):
    """أصوات بشرية جماعية: منبع حنجري ومرشحات فورمانت لكل شخص."""
    t = t_(sec); out = np.zeros((len(t), 2))
    for _ in range(people):
        male = rng.random() < .6; f = rng.uniform(110, 190) if male else rng.uniform(210, 340); k = 1 if male else 1.15
        d = rng.uniform(0, .25); u = np.clip((t - d) / max(.1, sec - d), 0, 1)
        pit = f * 2 ** ((glide * u + .4 * np.sin(2 * np.pi * rng.uniform(3, 6) * t + rng.random() * 6) * .3) / 12) * (1 + .01 * np.interp(t, np.linspace(0, sec, 30), rng.standard_normal(30)))
        g = saw(pit, t) + noise * rng.standard_normal(len(t))
        v = sum(bp(g, F * k * .88, F * k * 1.13) * A for F, A in VOWEL[vowel])
        e = np.interp(t, [0, d, d + a + rng.uniform(0, .15), sec - r * rng.uniform(.6, 1), sec], [0, 0, 1, .7, 0])
        p = rng.uniform(.1, .9); y = v * e * rng.uniform(.4, 1); out += np.stack([y * (1 - p), y * p], 1)
    tr = Track(sec); tr.add(out, 0, 1, send=.6); return tr.mix(1.2, 4500)


# ───── التصدير ─────
META = {}
def save(name, x, peak=.89, rms=None, loop=None, rate='128k'):
    x = hp(x, 28) if loop is None else x
    x = x / np.abs(x).max()
    if rms:  # ضغط ناعم لرفع الصوت دون تشويه
        g = rms / np.sqrt((x ** 2).mean()); x = np.tanh(x * g) if g > 1 else x * g
    x = np.clip(x * peak / max(np.abs(x).max(), 1e-9) if not rms else x, -.98, .98)
    dur = len(x) / SR
    if loop:
        p = int(PAD * SR); x = np.concatenate([x[-p:], x, x[:p]])
    os.makedirs(OUT, exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        wavfile.write(f.name, SR, (x * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f.name, '-b:a', rate, '-map_metadata', '-1', os.path.join(OUT, name + '.mp3')], check=True)
    META[name] = {'d': round(dur, 5), **({'loop': [PAD / 2, PAD / 2 + round(dur, 5)]} if loop else {})}
    print(f'{name:14s} {dur:5.1f}s')


def melody(tr, notes, beat, at=0., inst=brass, gain=.4, **k):
    for d, b, l in notes: tr.add(inst(deg(d, k.get('root', 62)), l * beat), at + b * beat, gain, send=.35)


def intro():
    b = 60 / 92; T = Track(18.5)
    T.add(strings(38, 11, 500, 2.5, 1), 0, .7); T.add(strings(45, 11, 700, 3, 1), 0, .45)
    for i, d in enumerate([0, 2, 4, 7, 4, 2, 1, 0, 0, 2, 4, 7, 9, 7, 4, 2]): T.add(qanun(deg(d, 62), 2), 1 + i * b / 2, .55, pan=np.sin(i) * .5, send=.5)
    for i in range(26): T.add(timp(38, .5, i / 26), 4.2 + i * .085, .5)
    T.add(sweep(2.4, 200, 7000), 4.0, .35)
    at = 6.5
    T.add(boom(), at, 1); T.add(crash(), at, .8)
    melody(T, [(0, 0, 1.5), (2, 1.5, .5), (3, 2, 1), (4, 3, 2), (3, 5, .5), (2, 5.5, .5), (1, 6, 1), (2, 7, 1), (4, 8, 1.5), (5, 9.5, .5), (6, 10, 1), (7, 11, 3.8)], b, at, gain=.42)
    melody(T, [(0, 0, 1.5), (2, 1.5, .5), (3, 2, 1), (4, 3, 2), (3, 5, .5), (2, 5.5, .5), (1, 6, 1), (2, 7, 1), (4, 8, 1.5), (5, 9.5, .5), (6, 10, 1), (7, 11, 3.8)], b, at, gain=.3, root=50)
    for i, ch in enumerate([(38, 50, 57, 62), (43, 50, 55, 62), (39, 51, 58, 63), (38, 54, 57, 62), (38, 50, 57, 66)]):
        for m in ch: T.add(strings(m, 3.2 * b + (3 if i == 4 else 0), 2600, .1, .6 if i < 4 else 2.5), at + [0, 3, 6, 8, 11][i] * b, .34)
    for k in range(11):
        T.add(doum(), at + k * b, .6); T.add(tak(), at + (k + .5) * b, .35, .3); T.add(tak(.7), at + (k + .75) * b, .3, -.3)
        if k % 2 == 0: T.add(timp(38), at + k * b, .5)
    T.add(boom(3.5), at + 11 * b, 1.1); T.add(crash(3.5), at + 11 * b, 1); T.add(timp(38, 2), at + 11 * b, .8)
    save('intro', T.mix(2.6), rms=.2)


def menu():
    b = 60 / 84; L = 32 * b; T = Track(L, True)
    for i, ch in enumerate([(38, 57, 62, 66), (43, 55, 62, 67), (39, 58, 63, 67), (38, 57, 62, 69)]):
        for m in ch: T.add(strings(m, 9.5 * b, 1300, 1.4, 1.8), i * 8 * b, .3, send=.4)
    line = [0, None, 2, 3, 4, None, 3, 2, 3, None, 5, 4, 3, None, 2, None, 1, None, 3, 4, 5, None, 4, 3, 2, 1, 2, None, 0, None, None, None]
    for i, d in enumerate(line * 2):
        if d is not None: T.add(qanun(deg(d + (7 if i >= 32 and i % 8 == 0 else 0)), 2.2), i * b / 2, .5, np.sin(i * 1.7) * .5, .55)
    for k in range(32):
        if k % 4 == 0: T.add(doum(), k * b, .42)
        if k % 4 == 2: T.add(tak(), k * b, .16, .3, .5)
        if k % 8 == 7: T.add(tak(.7), (k + .5) * b, .14, -.4, .5)
    save('menu', T.mix(3), rms=.13, loop=True)


def bed(tier):
    """خلفية السؤال: خمس طبقات توتر متصاعدة."""
    bpm = [66, 72, 80, 90, 102][tier]; b = 60 / bpm; bars = 8; L = bars * 4 * b; T = Track(L, True)
    T.add(strings(26 + 12, L + 2, 260 + 120 * tier, 1.5, 2, 4), 0, .7)
    roots = [0, 0, 1, 1, 0, 0, 5, 1]
    for i, d in enumerate(roots):
        for k, g in ((d, .22), (d + 2, .13), (d + 4, .13)): T.add(strings(deg(k, 50), 4.6 * b, 600 + 350 * tier, 1.2, 1.2, 4), i * 4 * b, g + .02 * tier, send=.5)
    for k in range(bars * 4):
        if tier < 2 and k % 2 == 0 or tier >= 2: T.add(heart(), k * b, .35 + .1 * tier, send=.1)
        if tier >= 1: T.add(tick(1900 if k % 4 else 2500), k * b, .06 + .02 * tier, .4 if k % 2 else -.4, .4)
        if tier >= 3: T.add(tick(1700), (k + .5) * b, .07, 0, .4)
    pat = {0: [], 1: [0, None, 4, None], 2: [0, 4, 7, 4], 3: [0, 4, 1, 4, 0, 5, 4, 1], 4: [0, 1, 4, 1, 7, 4, 1, 4, 0, 1, 5, 4, 8, 7, 5, 1]}[tier]
    if pat:
        st = 4 * b / len(pat)
        for i in range(bars * len(pat)):
            d = pat[i % len(pat)]
            if d is not None: T.add(qanun(deg(d + roots[i // len(pat)] % 2, 50), .9, .25), i * st, .3 + .03 * tier, np.sin(i) * .4, .35)
    else:
        for i, d in enumerate([0, 4, 1, 2]): T.add(bell(deg(d, 74), 4), i * 8 * b + 2 * b, .1, .3 - .2 * i, .8)
    if tier >= 3:
        for i in range(bars): T.add(timp(38, 1.2), i * 4 * b, .45)
        T.add(strings(74, L / 2, 3000, L / 4, .3, 4), L / 2, .07 + .03 * (tier - 3), send=.6)
    if tier == 4:
        for i in range(bars * 2): T.add(brass(deg(roots[i // 2], 38), .5 * b, .02, .2, 900), i * 2 * b, .35)
    save(f'bed{tier + 1}', T.mix(2.6, 3500), rms=.12 + .012 * tier, loop=True, rate='112k')


def stings():
    T = Track(1.6); T.add(qanun(deg(0, 62), 1.2), 0, .7); T.add(qanun(deg(4, 62), 1.2), .07, .7); T.add(bell(74, 1.4), .07, .3); T.add(doum(), 0, .5); save('select', T.mix(1.2), peak=.6)
    T = Track(2.); T.add(boom(1.6), 0, .8); T.add(brass(38, 1.2), 0, .4); T.add(brass(45, 1.2), 0, .3); T.add(tak(), 0, .5); save('lock', T.mix(1.6), peak=.8)
    # التشويق: نبض متسارع وصعود ينتهي بصمت مفاجئ
    T = Track(4.2); at = 0.
    while at < 3.9: T.add(heart(), at, .9, send=.15); at += .62 - .3 * at / 3.9
    for m in (50, 51, 57, 63): T.add(strings(m, 4.1, 2200, 3.6, .05), 0, .35)
    T.add(sweep(4.05, 150, 5000, True, 3), 0, .3)
    for i in range(48): T.add(timp(38, .25, (i / 48) ** 2), 2 + i * .042, .4)
    save('suspense', T.mix(1.4), rms=.17)
    # إجابة صحيحة: ثلاث درجات من الاحتفال
    def right(sec, seq, b, root, big):
        T = Track(sec); T.add(boom(2), 0, .5 + .3 * big)
        for i, (d, at, l) in enumerate(seq):
            T.add(brass(deg(d, root), l * b, .02), at * b, .4); T.add(brass(deg(d, root - 12), l * b, .02), at * b, .3); T.add(qanun(deg(d, root + 12), 1.5), at * b, .35, .3); T.add(bell(deg(d, root + 12), 1.6), at * b, .12)
        end = seq[-1][1] * b
        for m in (50, 57, 62, 66, 69): T.add(strings(m, sec - end, 3200, .04, 1.2), end, .3)
        T.add(crash(2.5), end, .7); T.add(timp(38), end, .7); T.add(doum(), 0, .6)
        return T
    save('correct1', right(3.4, [(0, 0, .5), (2, .5, .5), (4, 1, .5), (7, 1.5, 3)], .32, 62, 0).mix(1.8), rms=.17)
    save('correct2', right(5.2, [(0, 0, .5), (2, .5, .5), (3, 1, .5), (4, 1.5, 1), (3, 2.5, .5), (4, 3, .5), (7, 3.5, 5)], .34, 62, 1).mix(2.2), rms=.19)
    b = 60 / 112; T = Track(14); seq = [(0, 0, 1), (0, 1, .5), (2, 1.5, .5), (4, 2, 2), (5, 4, 1), (4, 5, .5), (3, 5.5, .5), (2, 6, 2), (4, 8, 1), (4, 9, .5), (5, 9.5, .5), (6, 10, 1), (8, 11, 1), (7, 12, 6)]
    for root, g in ((62, .4), (50, .3), (74, .16)): melody(T, seq, b, 0, gain=g, root=root)
    for i, (ch, at, l) in enumerate([((38, 57, 62, 66), 0, 4), ((43, 55, 62, 67), 4, 2), ((38, 57, 62, 66), 6, 2), ((43, 58, 62, 67), 8, 2), ((39, 58, 63, 67), 10, 2), ((38, 50, 57, 62, 66, 69), 12, 9)]):
        for m in ch: T.add(strings(m, l * b + .4, 3500, .05, .5 if i < 5 else 3), at * b, .32)
    for k in range(24):
        T.add(doum(), k * b / 1, .5 if k < 16 else .3); T.add(tak(), (k + .5) * b, .35, .3); T.add(tak(.6), (k + .25) * b, .25, -.3)
        if k % 4 == 0: T.add(timp(38), k * b, .7); T.add(crash(2), k * b, .4)
        if k >= 12: T.add(bell(deg((k * 2) % 15, 74), 1.2), k * b / 1, .15, np.sin(k))
    T.add(boom(4), 12 * b, 1.2); T.add(crash(4), 12 * b, 1); save('win', T.mix(2.8), rms=.21)
    T = Track(4.6); T.add(boom(4), 0, 1); T.add(crash(2), 0, .4)
    for i, (a, c) in enumerate(((57, 50), (56, 49), (55, 48), (50, 38))):
        for m in (a, c, a + 6): T.add(brass(m, .5 if i < 3 else 2.8, .03, .3 if i < 3 else 2), i * .42, .32); T.add(strings(m, .5 if i < 3 else 2.8, 1500, .03, .2 if i < 3 else 2), i * .42, .25)
    T.add(timp(36, 2), 1.26, 1); save('wrong', T.mix(2.6, 3000), rms=.17)
    T = Track(1.7); T.add(sweep(.8, 300, 8000), 0, .8); T.add(sweep(.8, 8000, 300, False, 1.5), .75, .7); T.add(boom(.9), .75, .6); T.add(bell(86, .9), .78, .2); save('transition', T.mix(1.4), peak=.6)
    # السؤال الأخير
    T = Track(6.5); T.add(sweep(1.8, 100, 6000), 0, .4)
    for i in range(20): T.add(timp(38, .3, i / 20), i * .09, .5)
    for at, ms in ((1.8, (38, 50, 57)), (3.0, (39, 51, 58)), (4.2, (38, 45, 50, 54))):
        T.add(boom(2), at, 1); T.add(crash(2), at, .5); T.add(timp(38, 1.5), at, .7)
        for m in ms: T.add(brass(m, 1.05 if at < 4 else 2, .03, .4 if at < 4 else 1.4), at, .4); T.add(strings(m + 12, 1.1 if at < 4 else 2.2, 2500, .05, .4 if at < 4 else 1.5), at, .3)
    save('final', T.mix(2.8), rms=.19)
    T = Track(1.6)
    for i in range(10): T.add(qanun(deg(14 - i, 50), .5, .9), i * .055, .5, np.sin(i))
    T.add(boom(1), .6, .7); T.add(tak(), .6, .7); save('fifty', T.mix(1.3), peak=.75)
    T = Track(1.8); T.add(sweep(.9, 400, 9000), 0, .6)
    for i in range(12): T.add(qanun(deg(i, 62), .6, .9), i * .06, .45, np.sin(i * 2)); T.add(bell(deg(i, 74), .5), i * .06, .08)
    T.add(bell(86, 1), .75, .4); save('swap', T.mix(1.4), peak=.75)
    b = 60 / 100; T = Track(16 * b, True)
    for k in range(16):
        T.add(doum(), k * b, .5); T.add(tak(), (k + .5) * b, .35, .3)
        for h in (.25, .75): T.add(tak(.5), (k + h) * b, .22, -.4)
    for i in range(32): T.add(qanun(deg([0, 2, 4, 2, 3, 2, 1, 0][i % 8] + (2 if i >= 16 else 0), 62), .8), i * b / 2, .42, np.sin(i) * .4)
    for i, m in enumerate((50, 55, 51, 50)): T.add(strings(m, 4.4 * b, 1500, .3, .5), i * 4 * b, .3); T.add(strings(m + 7, 4.4 * b, 1500, .3, .5), i * 4 * b, .22)
    save('audience', T.mix(1.6), rms=.14, loop=True)
    t = t_(2.6); ring = np.zeros(len(t))
    for a, z in ((0, .4), (.6, 1.)): ring += ((t >= a) & (t < z)) * (np.sin(2 * np.pi * 425 * t) + np.sin(2 * np.pi * 480 * t)) * .5
    T = Track(2.6); T.add(lp(ring, 3000), 0, .8, send=.1); save('ring', T.mix(.6), peak=.45)
    b = 1.; T = Track(8, True)
    for k in range(8): T.add(tick(2300 if k % 2 else 1800), k, .8, send=.3); T.add(heart(), k, .5, send=.1)
    for i in range(16): T.add(qanun(deg([0, 1, 4, 1][i % 4], 50), .8, .2), i * .5, .3, send=.4)
    T.add(strings(50, 9, 700, 1, 1), 0, .3); T.add(strings(51, 9, 700, 1, 1), 0, .16); save('clock', T.mix(1.6), rms=.13, loop=True)
    T = Track(.25); T.add(tick(1800), 0, 1, send=.1); save('tick', T.mix(.3), peak=.5)
    T = Track(1.6)
    for i in range(3): T.add(brass(38, .28, .01, .08), i * .32, .5); T.add(brass(44, .28, .01, .08), i * .32, .4)
    save('timeout', T.mix(1.), peak=.7)
    T = Track(.3); T.add(qanun(74, .25), 0, .8, send=.1); T.add(tick(2600, .3), 0, .4, send=.1); save('click', T.mix(.3), peak=.35)
    b = .42; T = Track(6.5); melody(T, [(4, 0, 1), (3, 1, 1), (2, 2, 1), (1, 3, 1), (2, 4, .5), (0, 4.5, 6)], b, inst=lambda m, l: strings(m, l + .4, 2400, .08, .5 + l * .2), gain=.45)
    for i, m in enumerate((43, 39, 38)): T.add(strings(m, 2.2 if i < 2 else 4.4, 900, .2, 1), [0, 2 * b, 4.5 * b][i], .45); T.add(strings(m + 19, 2.2 if i < 2 else 4.4, 1500, .2, 1), [0, 2 * b, 4.5 * b][i], .22)
    for i, d in enumerate([0, 2, 4, 7, 9, 11, 14]): T.add(qanun(deg(d, 62), 2), 4.5 * b + i * .14, .4, np.sin(i))
    save('walkaway', T.mix(2.4), rms=.15)


def audience():
    save('applause1', applause(3.2, 45, .15, 1.6), rms=.13)
    x = applause(7.5, 110, .25, 3); c = crowd(4.5, 'e', 30, 3, .2, 2.2); x[:len(c)] += c / np.abs(c).max() * np.abs(x).max() * .35
    t = t_(.5); save('applause2', x, rms=.17)
    save('ooh', crowd(2.4, 'o', 34, -3, .25, 1.3), rms=.14)
    # همهمة القاعة: حلقة طويلة مبهمة
    L = 12; T = Track(L, True)
    for i in range(70):
        v = rng.choice(list(VOWEL)); d = rng.uniform(.25, .8); y = crowd(d, v, 1, rng.uniform(-3, 3), .06, .3, .4); T.add(lp(y, 1400), rng.uniform(0, L), rng.uniform(.3, 1), send=.8)
    T.add(lp(rng.standard_normal((L * SR, 2)), 400) * 0.02, 0, 1); save('murmur', T.mix(1.8, 2000), rms=.09, loop=True, rate='96k')


if __name__ == '__main__':
    intro(); menu(); stings(); audience()
    for i in range(5): bed(i)
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f: json.dump(META, f, indent=1)
