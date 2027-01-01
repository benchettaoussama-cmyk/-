package dz.benchetta.remote.net;

import java.io.BufferedInputStream;
import java.io.DataInputStream;
import java.io.EOFException;
import java.io.File;
import java.io.IOException;
import java.math.BigInteger;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import org.json.JSONException;
import org.json.JSONObject;

/** طريق بديل لأجهزة الأندرويد بوكس التي لا تعمل فيها خدمة Android TV Remote: تصحيح الأخطاء عبر الشبكة (ADB). يوافق عليه المستخدم على الشاشة. */
final class Adb extends Driver {
    static final int PORT = 5555;
    private static final int CNXN = 0x4e584e43, AUTH = 0x48545541, OPEN = 0x4e45504f, OKAY = 0x59414b4f, WRTE = 0x45545257, CLSE = 0x45534c43, STLS = 0x534c5453;
    private static final byte[] SHA1_INFO = { 0x30, 0x21, 0x30, 9, 6, 5, 0x2b, 0x0e, 3, 2, 0x1a, 5, 0, 4, 0x14 };
    private final Identity me;
    private volatile Socket sock;
    private DataInputStream in;
    private int stream;

    Adb(JSONObject c, File dir) throws IOException { super(c); me = Identity.load(dir, "remote"); }

    private static final class Msg { int cmd, a, b; byte[] data; }
    private static void send(Socket s, int cmd, int a, int b, byte[] d) throws IOException {
        int sum = 0; for (byte x : d) sum += x & 255;
        s.getOutputStream().write(ByteBuffer.allocate(24 + d.length).order(ByteOrder.LITTLE_ENDIAN).putInt(cmd).putInt(a).putInt(b).putInt(d.length).putInt(sum).putInt(~cmd).put(d).array()); s.getOutputStream().flush();
    }
    private static Msg read(DataInputStream in) throws IOException {
        byte[] h = new byte[24]; in.readFully(h); ByteBuffer b = ByteBuffer.wrap(h).order(ByteOrder.LITTLE_ENDIAN); Msg m = new Msg();
        m.cmd = b.getInt(); m.a = b.getInt(); m.b = b.getInt(); int n = b.getInt(); b.getInt();
        if (b.getInt() != ~m.cmd || n < 0 || n > 1 << 20) throw new IOException("ليس جهاز أندرويد");
        m.data = new byte[n]; in.readFully(m.data); return m;
    }
    private static void hello(Socket s) throws IOException { send(s, CNXN, 0x01000000, 4096, "host::\0".getBytes(StandardCharsets.UTF_8)); }

    /** هل يتكلم المنفذ لغة ADB؟ لا يظهر شيء على شاشة الجهاز. */
    static boolean speaks(String ip) {
        try (Socket s = Net.open(ip, PORT, 1000)) { s.setSoTimeout(1500); hello(s); int c = read(new DataInputStream(s.getInputStream())).cmd; return c == CNXN || c == AUTH; } catch (IOException e) { return false; }
    }

    @Override public void connect() throws IOException, JSONException {
        close();
        Socket s;
        try { s = Net.open(ip, PORT, 4000); } catch (IOException e) { throw new Final("تصحيح الأخطاء عبر الشبكة غير مفعّل على الجهاز، أو أنه مطفأ"); }
        sock = s;
        try {
            s.setSoTimeout(8000); in = new DataInputStream(new BufferedInputStream(s.getInputStream())); hello(s);
            for (int asked = 0; ; ) {
                Msg m = read(in);
                if (m.cmd == STLS) throw new Final("الجهاز يقبل التصحيح اللاسلكي المشفّر فقط. فعّل «تصحيح أخطاء USB» من خيارات المطور");
                if (m.cmd == CNXN) {
                    java.util.regex.Matcher r = java.util.regex.Pattern.compile("ro\\.product\\.model=([^;\\x00]+)").matcher(new String(m.data, StandardCharsets.UTF_8));
                    if (r.find()) cfg.put("model", r.group(1));
                    s.setSoTimeout(10000); return;
                }
                if (m.cmd != AUTH || m.a != 1) continue;
                if (asked++ == 0) send(s, AUTH, 2, 0, sign(m.data));
                else if (asked == 2) { send(s, AUTH, 3, 0, (Ws.b64(publicKey((RSAPublicKey) me.cert.getPublicKey())) + " remote@phone\0").getBytes(StandardCharsets.UTF_8)); s.setSoTimeout(60000); } // ينتظر «سماح» على الشاشة
                else throw new Final("لم يُسمح بالاتصال على شاشة الجهاز");
            }
        } catch (SocketTimeoutException e) { close(); throw new Final("لم تصل الموافقة. اختر «سماح» على شاشة الجهاز ثم أعد المحاولة"); }
        catch (IOException e) { close(); throw e; }
    }
    private byte[] sign(byte[] token) throws IOException {
        try { Signature g = Signature.getInstance("NONEwithRSA"); g.initSign(me.key); g.update(SHA1_INFO); g.update(token); return g.sign(); } catch (GeneralSecurityException e) { throw new IOException(e); }
    }
    /** المفتاح العام بترتيب أندرويد: أعداد صغيرة النهاية مع ثوابت مونتغمري. */
    static byte[] publicKey(RSAPublicKey k) {
        BigInteger n = k.getModulus(), w = BigInteger.ONE.shiftLeft(32); ByteBuffer b = ByteBuffer.allocate(524).order(ByteOrder.LITTLE_ENDIAN);
        b.putInt(64).putInt(w.subtract(n.modInverse(w)).intValue());
        for (BigInteger v : new BigInteger[] { n, BigInteger.ONE.shiftLeft(4096).mod(n) }) for (int i = 0; i < 64; i++) b.putInt(v.shiftRight(32 * i).intValue());
        return b.putInt(k.getPublicExponent().intValue()).array();
    }

    /** ينفذ أمراً وينتظر نهايته، فنعرف فعلاً إن نجح. */
    private String shell(String cmd) throws IOException {
        Socket s = sock; if (s == null) throw new IOException("غير متصل");
        int id = ++stream; StringBuilder out = new StringBuilder();
        try {
            send(s, OPEN, id, 0, ("shell:" + cmd + "\0").getBytes(StandardCharsets.UTF_8));
            while (true) {
                Msg m = read(in);
                if (m.b != id) continue;
                if (m.cmd == WRTE) { out.append(new String(m.data, StandardCharsets.UTF_8)); send(s, OKAY, id, m.a, new byte[0]); }
                else if (m.cmd == CLSE) { if (m.a == 0) throw new Final("رفض الجهاز الأمر"); send(s, CLSE, id, m.a, new byte[0]); return out.toString().trim(); }
            }
        } catch (Final e) { throw e; }
        catch (IOException e) { close(); throw e instanceof EOFException ? new IOException("انقطع الاتصال") : e; }
    }
    @Override public void key(String k) throws IOException {
        String cmd;
        if (k.equals("youtube")) cmd = "am start -a android.intent.action.VIEW -d https://www.youtube.com";
        else if (k.equals("netflix")) cmd = "monkey -p com.netflix.ninja -c android.intent.category.LEANBACK_LAUNCHER 1";
        else { String c = AndroidTv.K.get(k); if (c == null) throw unsupported(); cmd = "input keyevent " + c; }
        String r = shell(cmd);
        if (r.matches("(?s).*(Exception|Error|error:|not found|denied|No activities).*")) { last = r.length() > 200 ? r.substring(0, 200) : r; throw new Final("لم ينفذ الجهاز الأمر"); }
        last = "نُفّذ آخر زر";
    }
    private String last = "";
    @Override public String status() { return "ADB · " + (sock != null ? "متصل" : "غير متصل") + (last.isEmpty() ? "" : " · " + last); }
    @Override public void close() { Socket s = sock; sock = null; if (s != null) try { s.close(); } catch (IOException ignored) { } }
}
