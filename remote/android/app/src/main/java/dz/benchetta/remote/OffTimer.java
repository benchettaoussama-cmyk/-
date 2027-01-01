package dz.benchetta.remote;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** مؤقّت الإطفاء: يرسل إشارة الإطفاء المحفوظة في موعدها ولو كان التطبيق مغلقاً. */
public final class OffTimer extends BroadcastReceiver {
    private static PendingIntent intent(Context c, String id, int f, String p) {
        Intent i = new Intent(c, OffTimer.class).setAction("off." + id).putExtra("f", f).putExtra("p", p);
        return PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static void set(Context c, String id, long at, int f, String p) {
        AlarmManager a = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (at <= 0) a.cancel(intent(c, id, 0, "")); else a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(c, id, f, p));
    }
    @Override public void onReceive(Context c, Intent i) {
        PendingResult r = goAsync(); int f = i.getIntExtra("f", 38000); String p = i.getStringExtra("p");
        new Thread(() -> { try { Ir.send(c, f, p); } catch (RuntimeException ignored) { } finally { r.finish(); } }).start();
    }
}
