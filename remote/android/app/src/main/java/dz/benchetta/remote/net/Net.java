package dz.benchetta.remote.net;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import javax.net.ssl.KeyManager;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** أدوات الاتصال بأجهزة الشبكة المنزلية. */
public final class Net {
    private Net() { }

    /** لا نتصل إلا بعناوين الشبكة المحلية: إعلانات الأجهزة قد تدلّ على أي عنوان. */
    public static InetAddress local(String ip) throws IOException {
        if (ip == null || !ip.matches("\\d{1,3}(\\.\\d{1,3}){3}")) throw new IOException("عنوان غير صالح");
        InetAddress a = InetAddress.getByName(ip);
        if (!a.isSiteLocalAddress() && !a.isLinkLocalAddress() && !a.isLoopbackAddress()) throw new IOException("الجهاز خارج الشبكة المحلية");
        return a;
    }

    public static Socket open(String ip, int port, int timeout) throws IOException {
        Socket s = new Socket();
        try { s.connect(new InetSocketAddress(local(ip), port), timeout); s.setTcpNoDelay(true); return s; }
        catch (IOException e) { s.close(); throw e; }
    }

    /** شهادات التلفازات موقّعة ذاتياً فلا سلسلة ثقة تُفحص، ولهذا يُحصر هذا الاتصال بالشبكة المحلية في {@link #local}. */
    public static SSLSocket tls(String ip, int port, int timeout, KeyManager[] keys) throws IOException {
        Socket raw = open(ip, port, timeout);
        try {
            SSLContext c = SSLContext.getInstance("TLS");
            c.init(keys, new TrustManager[] { new X509TrustManager() {
                @Override public void checkClientTrusted(X509Certificate[] x, String t) { }
                @Override public void checkServerTrusted(X509Certificate[] x, String t) { }
                @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            } }, new SecureRandom());
            SSLSocket s = (SSLSocket) c.getSocketFactory().createSocket(raw, ip, port, true);
            s.setSoTimeout(timeout);
            s.startHandshake();
            return s;
        } catch (GeneralSecurityException e) { raw.close(); throw new IOException(e); }
        catch (IOException e) { raw.close(); throw e; }
    }

    public static String get(String ip, int port, String path, int timeout) throws IOException { return http("GET", ip, port, path, null, timeout); }

    /** headers: أزواج اسم ثم قيمة. */
    public static String http(String method, String ip, int port, String path, String body, int timeout, String... headers) throws IOException {
        local(ip);
        HttpURLConnection c = (HttpURLConnection) new URL("http", ip, port, path).openConnection();
        try {
            c.setRequestMethod(method); c.setConnectTimeout(timeout); c.setReadTimeout(timeout); c.setInstanceFollowRedirects(false);
            for (int i = 0; i + 1 < headers.length; i += 2) c.setRequestProperty(headers[i], headers[i + 1]);
            if (body != null) { c.setDoOutput(true); byte[] b = body.getBytes(StandardCharsets.UTF_8); c.setFixedLengthStreamingMode(b.length); try (OutputStream o = c.getOutputStream()) { o.write(b); } }
            int code = c.getResponseCode();
            if (code == 401 || code == 403) throw new IOException("الجهاز رفض الطلب (" + code + ")");
            if (code >= 400) throw new IOException("ردّ الجهاز بخطأ " + code);
            try (InputStream in = c.getInputStream()) { return read(in, 1 << 20); }
        } finally { c.disconnect(); }
    }

    static String read(InputStream in, int max) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[8192]; int n;
        while (o.size() < max && (n = in.read(b)) > 0) o.write(b, 0, n);
        return new String(o.toByteArray(), StandardCharsets.UTF_8);
    }

    /** نص عنصر XML بسيط أو "". */
    public static String tag(String xml, String name) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("<(?:\\w+:)?" + name + "(?:\\s[^>]*)?>\\s*(.*?)\\s*</", java.util.regex.Pattern.DOTALL).matcher(xml);
        return m.find() ? m.group(1).replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&") : "";
    }

    /** حزمة الإيقاظ عبر الشبكة: الطريق الوحيد لتشغيل تلفاز مطفأ عبر الواي فاي. */
    public static void wake(String mac) throws IOException {
        String h = mac.replaceAll("[^0-9A-Fa-f]", "");
        if (h.length() != 12) throw new IOException("عنوان MAC غير معروف");
        byte[] p = new byte[102];
        for (int i = 0; i < 6; i++) p[i] = (byte) 0xff;
        for (int i = 6; i < 102; i++) p[i] = (byte) Integer.parseInt(h.substring((i % 6) * 2, (i % 6) * 2 + 2), 16);
        try (java.net.DatagramSocket s = new java.net.DatagramSocket()) {
            s.setBroadcast(true);
            for (int i = 0; i < 3; i++) for (int port : new int[] { 9, 7 }) s.send(new java.net.DatagramPacket(p, p.length, InetAddress.getByName("255.255.255.255"), port));
        }
    }
}
