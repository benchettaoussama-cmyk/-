package dz.benchetta.remote;

import android.content.Context;
import android.hardware.ConsumerIrManager;

/** باعث الأشعة تحت الحمراء في الهاتف. */
final class Ir {
    private Ir() { }
    private static ConsumerIrManager get(Context c) { return (ConsumerIrManager) c.getSystemService(Context.CONSUMER_IR_SERVICE); }
    static boolean has(Context c) { try { ConsumerIrManager m = get(c); return m != null && m.hasIrEmitter(); } catch (RuntimeException e) { return false; } }

    /** يعود بعد انتهاء الإرسال. */
    static synchronized void send(Context c, int freq, String csv) {
        ConsumerIrManager m = get(c);
        if (m == null || !m.hasIrEmitter()) throw new IllegalStateException("لا يوجد باعث أشعة تحت الحمراء في هذا الهاتف");
        String[] s = csv.split(","); int[] p = new int[s.length];
        for (int i = 0; i < p.length; i++) p[i] = Integer.parseInt(s[i]);
        m.transmit(fit(m.getCarrierFrequencies(), freq), p);
    }
    /** أقرب تردد يدعمه باعث هذا الهاتف. */
    private static int fit(ConsumerIrManager.CarrierFrequencyRange[] ranges, int f) {
        if (ranges == null || ranges.length == 0) return f;
        int best = f, gap = Integer.MAX_VALUE;
        for (ConsumerIrManager.CarrierFrequencyRange r : ranges) { int x = Math.max(r.getMinFrequency(), Math.min(r.getMaxFrequency(), f)); if (Math.abs(x - f) < gap) { gap = Math.abs(x - f); best = x; } }
        return best;
    }
}
