package dz.benchetta.remote.net;

import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/** جهاز على الشبكة. cfg فيها العنوان وما يُحفظ بعد الاقتران (رمز أو مفتاح)، وتعود إلى الواجهة لتحفظها. */
public abstract class Driver implements Closeable {
    /** الجهاز يعرض رمزاً على شاشته ويجب إدخاله. */
    public static final class NeedCode extends IOException { public NeedCode() { super("needcode"); } }

    /** خطأ لا تصلحه إعادة الاتصال. */
    public static final class Final extends IOException { public Final(String m) { super(m); } }

    public final JSONObject cfg;
    protected final String ip;
    protected Driver(JSONObject cfg) { this.cfg = cfg; ip = cfg.optString("ip"); }

    public abstract void connect() throws IOException, JSONException;
    /** اسم الزر الموحّد، مثل vol+ أو ok. */
    public abstract void key(String key) throws IOException, JSONException;
    public void pair(String code) throws IOException { throw new IOException("لا يحتاج رمزاً"); }
    /** سطر تشخيص يظهر في خيارات الجهاز. */
    public String status() { return cfg.optString("driver"); }
    @Override public void close() { }

    protected void wake() throws IOException { Net.wake(cfg.optString("mac")); }
    protected static IOException unsupported() { return new Final("هذا الزر غير متاح عبر الواي فاي لهذا الجهاز"); }

    /** "vol+=KEY_VOLUP ok=KEY_ENTER ..." */
    protected static Map<String, String> map(String s) {
        Map<String, String> m = new HashMap<>();
        for (String p : s.trim().split("\\s+")) { int i = p.indexOf('='); m.put(p.substring(0, i), p.substring(i + 1)); }
        return m;
    }

    public static Driver of(JSONObject cfg, File dir) throws IOException {
        switch (cfg.optString("driver")) {
            case "androidtv": return new AndroidTv(cfg, dir);
            case "adb": return new Adb(cfg, dir);
            case "samsung": return new Samsung(cfg);
            case "webos": return new Webos(cfg);
            case "roku": return new Simple.Roku(cfg);
            case "enigma2": return new Simple.Enigma2(cfg);
            case "viera": return new Simple.Viera(cfg);
            case "dlna": return new Simple.Dlna(cfg);
            default: throw new IOException("نوع غير معروف");
        }
    }
}
