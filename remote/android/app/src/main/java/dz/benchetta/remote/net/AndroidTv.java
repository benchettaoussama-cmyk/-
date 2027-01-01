package dz.benchetta.remote.net;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.net.SocketTimeoutException;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.interfaces.RSAPublicKey;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSocket;
import org.json.JSONException;
import org.json.JSONObject;

/** كل ما يعمل بـ Android TV و Google TV: Sony و TCL و Philips و Xiaomi وأجهزة الأندرويد بوكس. بروتوكول Remote v2. */
final class AndroidTv extends Driver {
    static final int REMOTE = 6466, PAIR = 6467;
    static final Map<String, String> K = map("power=26 power_on=224 power_off=223 vol+=24 vol-=25 mute=164 ch+=166 ch-=167 up=19 down=20 left=21 right=22 ok=23 menu=82 home=3 back=4 exit=4 info=165 input=178 guide=172 last=229 red=183 green=184 yellow=185 blue=186 play=126 pause=127 stop=86 rew=89 ff=90 rec=130 next=87 prev=88 sub=175 audio=222 text=233 radio=232"
        + " 0=7 1=8 2=9 3=10 4=11 5=12 6=13 7=14 8=15 9=16");
    private static final int FEATURES = 1 | 2 | 32 | 64 | 512; // نبض، أزرار، طاقة، صوت، روابط تطبيقات
    private final Identity me;
    private volatile SSLSocket sock;
    private SSLSocket pairing;
    private InputStream pairIn;

    AndroidTv(JSONObject c, File dir) throws IOException { super(c); me = Identity.load(dir, "remote"); }

    @Override public void connect() throws IOException, JSONException {
        close();
        try { open(); }
        catch (Refused e) { startPairing(); throw new NeedCode(); }
    }
    private static final class Refused extends IOException { }

    private void open() throws IOException, JSONException {
        SSLSocket s;
        // التلفاز الذي لا يعرف شهادتنا يقطع المصافحة أو يقطع بعدها مباشرة
        try { s = Net.tls(ip, REMOTE, 5000, me.keys); } catch (SSLException | java.io.EOFException e) { throw new Refused(); } catch (java.net.SocketException e) { if (e instanceof java.net.ConnectException) throw e; throw new Refused(); }
        CountDownLatch ready = new CountDownLatch(1); boolean[] ok = { false };
        sock = s; s.setSoTimeout(16000); started = false; error = null; // الجهاز ينبض كل 5 ثوان، فالصمت يعني اتصالاً ميتاً
        Thread t = new Thread(() -> { try { loop(s, () -> { ok[0] = true; ready.countDown(); }); } catch (IOException ignored) { } finally { shut(s); if (sock == s) sock = null; ready.countDown(); } }, "androidtv");
        t.setDaemon(true); t.start();
        try { if (!ready.await(4, TimeUnit.SECONDS) && !(ok[0] = started) && !ready.await(4, TimeUnit.SECONDS)) { shut(s); throw new SocketTimeoutException("التلفاز لا يرد"); } } catch (InterruptedException e) { shut(s); throw new IOException(e); }
        if (!ok[0]) throw new Refused();
    }
    private void loop(SSLSocket s, Runnable ready) throws IOException {
        InputStream in = new BufferedInputStream(s.getInputStream());
        while (true) {
            Proto.Reader r = new Proto.Reader(Proto.read(in));
            while (r.next()) switch (r.field) {
                case 1: {
                    byte[] d = Proto.Reader.find(r.bytes, 2), model = d == null ? null : Proto.Reader.find(d, 1);
                    if (model != null) try { cfg.put("model", new String(model, java.nio.charset.StandardCharsets.UTF_8)); } catch (JSONException ignored) { }
                    long sup = Proto.Reader.findNum(r.bytes, 1); offered = sup; active = (int) (sup == 0 ? FEATURES : sup & FEATURES);
                    write(s, new Proto().msg(1, new Proto().num(1, active).msg(2, new Proto().num(3, 1).str(4, "1").str(5, "atvremote").str(6, "1.0.0"))));
                    break;
                }
                case 2: write(s, new Proto().msg(2, new Proto().num(1, active))); started = true; break;
                case 3: error = "رفض الجهاز الزر السابق"; refused++; break;
                case 50: if (sent > 0) volume = true; break;
                case 8: write(s, new Proto().msg(9, new Proto().num(1, Proto.Reader.findNum(r.bytes, 1)))); break;
                case 40: ready.run(); break;
                default: break;
            }
        }
    }
    private volatile int active = FEATURES, sent, refused; private volatile long offered; private volatile boolean started, volume; private volatile String error;
    private synchronized void write(SSLSocket s, Proto p) throws IOException { s.getOutputStream().write(p.framed()); s.getOutputStream().flush(); }

    @Override public void key(String k) throws IOException {
        SSLSocket s = sock; if (s == null) throw new IOException("غير متصل");
        if ((active & 2) == 0) throw new Final("خدمة التحكم في الجهاز لا تقبل الأزرار. افتح الخيارات ثم «الأزرار لا تعمل؟»");
        String bad = error; error = null; if (bad != null) throw new Final(bad);
        if (k.equals("youtube") || k.equals("netflix")) { write(s, new Proto().msg(90, new Proto().str(1, k.equals("youtube") ? "https://www.youtube.com" : "https://www.netflix.com/title"))); return; }
        String c = K.get(k); if (c == null) throw unsupported();
        write(s, new Proto().msg(10, new Proto().num(1, Integer.parseInt(c)).num(2, 3))); sent++;
    }
    @Override public String status() {
        return "Android TV · " + (sock != null ? "متصل" : "غير متصل") + " · الميزات " + offered + " · أُرسل " + sent + (refused > 0 ? " · رُفض " + refused : "") + (volume ? " · الصوت يستجيب" : "");
    }

    /* الاقتران: التلفاز يعرض رمزاً من ستة أحرف، أوله بصمة للتحقق وباقيه السر المشترك */
    private static Proto outer() { return new Proto().num(1, 2).num(2, 200); }
    private byte[] step(Proto p, int expect) throws IOException {
        pairing.getOutputStream().write(p.framed()); pairing.getOutputStream().flush();
        byte[] m = Proto.read(pairIn);
        if (Proto.Reader.findNum(m, 2) != 200) throw new IOException("الرمز غير صحيح");
        byte[] r = Proto.Reader.find(m, expect); if (r == null) throw new IOException("رد غير متوقع من التلفاز");
        return r;
    }
    private void startPairing() throws IOException {
        shut(pairing); pairing = Net.tls(ip, PAIR, 8000, me.keys); pairIn = new BufferedInputStream(pairing.getInputStream());
        step(outer().msg(10, new Proto().str(1, "atvremote").str(2, "المتحكم")), 11);
        Proto enc = new Proto().num(1, 3).num(2, 6);
        step(outer().msg(20, new Proto().msg(1, enc).num(3, 1)), 20);
        step(outer().msg(30, new Proto().msg(1, enc).num(2, 1)), 31);
        pairing.setSoTimeout(15000);
    }
    @Override public void pair(String code) throws IOException {
        code = code.trim().toUpperCase(java.util.Locale.ROOT);
        if (!code.matches("[0-9A-F]{6}")) throw new IOException("الرمز ستة خانات من 0-9 و A-F كما يظهر على الشاشة");
        if (pairing == null) throw new IOException("انتهت جلسة الاقتران، أعد المحاولة");
        try {
            MessageDigest h = MessageDigest.getInstance("SHA-256");
            for (java.security.PublicKey k : new java.security.PublicKey[] { me.cert.getPublicKey(), pairing.getSession().getPeerCertificates()[0].getPublicKey() }) { h.update(unsigned(((RSAPublicKey) k).getModulus())); h.update(unsigned(((RSAPublicKey) k).getPublicExponent())); }
            h.update(new BigInteger("1" + code.substring(2), 16).toByteArray(), 1, 2);
            byte[] d = h.digest();
            if ((d[0] & 255) != Integer.parseInt(code.substring(0, 2), 16)) throw new IOException("الرمز غير صحيح، تأكد منه");
            step(outer().msg(40, new Proto().bytes(1, d)), 41);
        } catch (GeneralSecurityException | ClassCastException e) { throw new IOException(e); }
        shut(pairing); pairing = null;
        try { open(); } catch (JSONException e) { throw new IOException(e); }
    }
    static byte[] unsigned(BigInteger v) { byte[] b = v.toByteArray(); return b[0] == 0 ? Arrays.copyOfRange(b, 1, b.length) : b; }
    private static void shut(SSLSocket s) { if (s != null) try { s.close(); } catch (IOException ignored) { } }
    @Override public void close() { SSLSocket s = sock; sock = null; shut(s); shut(pairing); pairing = null; }
}
