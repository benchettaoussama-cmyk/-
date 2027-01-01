package dz.benchetta.remote.net;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;

/** عميل WebSocket صغير يكفي رسائل التلفازات النصية. */
public final class Ws implements Closeable {
    private final Socket sock;
    private final InputStream in;
    private final OutputStream out;
    private final SecureRandom rnd = new SecureRandom();

    public Ws(String url, int timeout) throws IOException {
        URI u = URI.create(url);
        boolean s = "wss".equals(u.getScheme());
        int port = u.getPort() > 0 ? u.getPort() : s ? 443 : 80;
        sock = s ? Net.tls(u.getHost(), port, timeout, null) : Net.open(u.getHost(), port, timeout);
        try {
            sock.setSoTimeout(timeout);
            in = new BufferedInputStream(sock.getInputStream()); out = sock.getOutputStream();
            byte[] k = new byte[16]; rnd.nextBytes(k);
            String path = u.getRawPath() == null || u.getRawPath().isEmpty() ? "/" : u.getRawPath();
            if (u.getRawQuery() != null) path += "?" + u.getRawQuery();
            out.write(("GET " + path + " HTTP/1.1\r\nHost: " + u.getHost() + ":" + port + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: "
                + b64(k) + "\r\nSec-WebSocket-Version: 13\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
            out.flush();
            StringBuilder h = new StringBuilder();
            while (h.length() < 16384 && h.indexOf("\r\n\r\n") < 0) { int c = in.read(); if (c < 0) throw new EOFException(); h.append((char) c); }
            if (!h.toString().startsWith("HTTP/1.1 101")) throw new IOException("الجهاز رفض الاتصال: " + h.substring(0, Math.max(0, h.indexOf("\r\n"))));
        } catch (IOException | RuntimeException e) { sock.close(); throw e; }
    }

    /** java.util.Base64 غير متاحة قبل أندرويد 8، وهواتف الأشعة القديمة قبله. */
    static String b64(byte[] b) {
        String t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; StringBuilder o = new StringBuilder();
        for (int i = 0; i < b.length; i += 3) {
            int v = (b[i] & 255) << 16 | (i + 1 < b.length ? b[i + 1] & 255 : 0) << 8 | (i + 2 < b.length ? b[i + 2] & 255 : 0);
            o.append(t.charAt(v >> 18)).append(t.charAt(v >> 12 & 63)).append(i + 1 < b.length ? t.charAt(v >> 6 & 63) : '=').append(i + 2 < b.length ? t.charAt(v & 63) : '=');
        }
        return o.toString();
    }

    public void timeout(int ms) throws IOException { sock.setSoTimeout(ms); }
    public void send(String text) throws IOException { frame(1, text.getBytes(StandardCharsets.UTF_8)); }

    private synchronized void frame(int op, byte[] d) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(d.length + 14);
        o.write(0x80 | op);
        if (d.length < 126) o.write(0x80 | d.length);
        else if (d.length < 65536) { o.write(0x80 | 126); o.write(d.length >> 8); o.write(d.length); }
        else { o.write(0x80 | 127); for (int i = 7; i >= 0; i--) o.write((int) ((long) d.length >> (8 * i))); }
        byte[] m = new byte[4]; rnd.nextBytes(m); o.write(m, 0, 4);
        for (int i = 0; i < d.length; i++) o.write(d[i] ^ m[i & 3]);
        out.write(o.toByteArray()); out.flush();
    }

    private int b() throws IOException { int c = in.read(); if (c < 0) throw new EOFException("أغلق الجهاز الاتصال"); return c; }

    /** الرسالة النصية التالية؛ يردّ على ping وحده. */
    public String receive() throws IOException {
        ByteArrayOutputStream msg = new ByteArrayOutputStream();
        while (true) {
            int h = b(), op = h & 15, l = b(); long n = l & 127;
            if (n == 126) n = b() << 8 | b(); else if (n == 127) { n = 0; for (int i = 0; i < 8; i++) n = n << 8 | b(); }
            if (n < 0 || n + msg.size() > 4 << 20) throw new IOException("رسالة أطول من المعقول");
            byte[] mask = new byte[4]; if ((l & 128) != 0) for (int i = 0; i < 4; i++) mask[i] = (byte) b();
            byte[] d = new byte[(int) n]; int at = 0;
            while (at < d.length) { int r = in.read(d, at, d.length - at); if (r < 0) throw new EOFException(); at += r; }
            for (int i = 0; i < d.length; i++) d[i] ^= mask[i & 3];
            if (op == 8) throw new EOFException("أغلق الجهاز الاتصال");
            if (op == 9) { frame(10, d); continue; }
            if (op == 10) continue;
            msg.write(d, 0, d.length);
            if ((h & 128) != 0) return new String(msg.toByteArray(), StandardCharsets.UTF_8);
        }
    }
    @Override public void close() { try { sock.close(); } catch (IOException ignored) { } }
}
