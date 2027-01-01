package dz.benchetta.remote.net;

import static org.junit.Assert.*;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.math.BigInteger;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.security.interfaces.RSAPublicKey;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLServerSocket;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

/** أجهزة وهمية على 127.0.0.1 تتكلم البروتوكولات الحقيقية على منافذها الحقيقية. */
public class NetTest {
    interface Talk { void with(Socket s) throws Exception; }
    private final List<ServerSocket> open = new ArrayList<>();
    private final BlockingQueue<String> got = new LinkedBlockingQueue<>();
    private File dir;

    @Before public void up() throws IOException { dir = Files.createTempDirectory("remote").toFile(); }
    @After public void down() throws IOException { for (ServerSocket s : open) s.close(); }
    private void expect(String want) throws InterruptedException { assertEquals(want, got.poll(5, TimeUnit.SECONDS)); }
    private static JSONObject cfg(String d) throws org.json.JSONException { return new JSONObject().put("driver", d).put("ip", "127.0.0.1"); }

    private void serve(ServerSocket s, Talk t) {
        open.add(s);
        Thread a = new Thread(() -> { while (!s.isClosed()) try { Socket c = s.accept(); Thread x = new Thread(() -> { try { t.with(c); } catch (Exception ignored) { } finally { try { c.close(); } catch (IOException ignored) { } } }); x.setDaemon(true); x.start(); } catch (IOException e) { return; } });
        a.setDaemon(true); a.start();
    }
    private void plain(int port, Talk t) throws IOException { serve(new ServerSocket(port, 20, InetAddress.getByName("127.0.0.1")), t); }
    private SSLContext ctx(Identity id, X509Certificate allowed) throws Exception {
        SSLContext c = SSLContext.getInstance("TLS");
        c.init(id.keys, new TrustManager[] { new X509TrustManager() {
            public void checkClientTrusted(X509Certificate[] x, String a) throws java.security.cert.CertificateException { if (paired != null && !paired.contains(x[0]) && !pairMode) throw new java.security.cert.CertificateException("unknown"); }
            public void checkServerTrusted(X509Certificate[] x, String a) { }
            public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        } }, null);
        return c;
    }
    private volatile java.util.Set<X509Certificate> paired; private volatile boolean pairMode;
    private SSLServerSocket tls(int port, Identity id, boolean client) throws Exception {
        SSLServerSocket s = (SSLServerSocket) ctx(id, null).getServerSocketFactory().createServerSocket(port, 20, InetAddress.getByName("127.0.0.1")); s.setNeedClientAuth(client); return s;
    }
    private static String head(InputStream in) throws IOException { StringBuilder b = new StringBuilder(); while (b.indexOf("\r\n\r\n") < 0) { int c = in.read(); if (c < 0) throw new IOException(); b.append((char) c); } return b.toString(); }
    /** خادم HTTP يسجل سطر الطلب ومحتواه. */
    private Talk http(java.util.function.Function<String, String> reply) {
        return s -> {
            InputStream in = s.getInputStream(); String h = head(in), line = h.substring(0, h.indexOf("\r\n")).replace(" HTTP/1.1", ""); int n = 0;
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?i)content-length: (\\d+)").matcher(h); if (m.find()) n = Integer.parseInt(m.group(1));
            String body = new String(in.readNBytes(n), StandardCharsets.UTF_8); String r = reply.apply(line + "\n" + body);
            if (!line.startsWith("GET /web/about")) got.add(line + (body.isEmpty() ? "" : " " + body));
            byte[] b = (r == null ? "" : r).getBytes(StandardCharsets.UTF_8);
            s.getOutputStream().write(("HTTP/1.1 " + (r == null ? "404 x" : "200 OK") + "\r\nContent-Length: " + b.length + "\r\nConnection: close\r\n\r\n").getBytes()); s.getOutputStream().write(b); s.getOutputStream().flush();
        };
    }
    /** طرف الخادم من WebSocket. */
    private static final class Peer {
        final InputStream in; final OutputStream out; final String path;
        Peer(Socket s) throws Exception {
            in = new BufferedInputStream(s.getInputStream()); out = s.getOutputStream(); String h = head(in); path = h.split(" ")[1];
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("Sec-WebSocket-Key: (\\S+)").matcher(h); assertTrue(m.find());
            assertEquals(16, java.util.Base64.getDecoder().decode(m.group(1)).length);
            out.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n".getBytes()); out.flush();
        }
        void send(String t) throws IOException { byte[] b = t.getBytes(StandardCharsets.UTF_8); out.write(0x81); if (b.length < 126) out.write(b.length); else { out.write(126); out.write(b.length >> 8); out.write(b.length); } out.write(b); out.flush(); }
        String read() throws IOException { int op = in.read(); if (op < 0) throw new IOException(); int l = in.read(); assertTrue("يجب التقنيع", (l & 128) != 0); int n = l & 127; if (n == 126) n = in.read() << 8 | in.read(); byte[] m = in.readNBytes(4), d = in.readNBytes(n); for (int i = 0; i < n; i++) d[i] ^= m[i & 3]; return new String(d, StandardCharsets.UTF_8); }
    }

    @Test public void androidTvPairsThenControls() throws Exception {
        Identity tv = Identity.load(dir, "tv"); paired = java.util.Collections.synchronizedSet(new java.util.HashSet<>()); String[] code = new String[1];
        pairMode = true;
        serve(tls(6467, tv, true), s -> {
            SSLSocket t = (SSLSocket) s; InputStream in = new BufferedInputStream(t.getInputStream()); X509Certificate client = (X509Certificate) t.getSession().getPeerCertificates()[0];
            for (int f : new int[] { 10, 20, 30, 40 }) {
                byte[] m = Proto.read(in); assertEquals(2, Proto.Reader.findNum(m, 1)); byte[] b = Proto.Reader.find(m, f); assertNotNull("حقل " + f, b);
                if (f == 30) { // التلفاز يعرض الرمز
                    byte[] sec = { (byte) 0xab, 0x0c }; byte[] d = hash(client, tv.cert, sec); code[0] = String.format("%02X%02X%02X", d[0], sec[0], sec[1]);
                    t.getOutputStream().write(new Proto().num(1, 2).num(2, 200).msg(31, new Proto()).framed());
                } else if (f == 40) {
                    byte[] want = hash(client, tv.cert, new byte[] { (byte) 0xab, 0x0c });
                    boolean ok = java.util.Arrays.equals(want, Proto.Reader.find(b, 1)); if (ok) paired.add(client);
                    t.getOutputStream().write(ok ? new Proto().num(1, 2).num(2, 200).msg(41, new Proto().bytes(1, want)).framed() : new Proto().num(1, 2).num(2, 402).framed());
                } else t.getOutputStream().write(new Proto().num(1, 2).num(2, 200).msg(f == 10 ? 11 : 20, new Proto().str(1, "TV")).framed());
            }
        });
        serve(tls(6466, tv, true), s -> {
            SSLSocket t = (SSLSocket) s; X509Certificate c = (X509Certificate) t.getSession().getPeerCertificates()[0];
            if (!paired.contains(c)) return; // كما تفعل التلفازات: قطع بلا رد
            InputStream in = new BufferedInputStream(t.getInputStream()); OutputStream o = t.getOutputStream();
            o.write(new Proto().msg(1, new Proto().num(1, 623).msg(2, new Proto().str(1, "BRAVIA 4K").str(2, "Sony"))).framed()); o.flush();
            byte[] m = Proto.read(in); assertEquals(1 | 2 | 32 | 64 | 512, 623 & 0 | (int) Proto.Reader.findNum(Proto.Reader.find(m, 1), 1) | 0);
            o.write(new Proto().msg(2, new Proto()).framed()); o.flush(); assertNotNull(Proto.Reader.find(Proto.read(in), 2));
            o.write(new Proto().msg(40, new Proto().num(1, 1)).framed()); o.write(new Proto().msg(8, new Proto().num(1, 77).num(2, 1)).framed()); o.flush();
            while (true) { m = Proto.read(in); byte[] k = Proto.Reader.find(m, 10), p = Proto.Reader.find(m, 9); if (p != null) got.add("pong" + Proto.Reader.findNum(p, 1)); if (k != null) got.add("key" + Proto.Reader.findNum(k, 1) + "/" + Proto.Reader.findNum(k, 2)); }
        });
        Driver d = Driver.of(cfg("androidtv"), dir);
        try { d.connect(); fail("كان يجب طلب الرمز"); } catch (Driver.NeedCode ok) { }
        try { d.pair("FFAB0C".equals(code[0]) ? "00AB0C" : "FFAB0C"); fail("قبل رمزاً خاطئاً"); } catch (IOException ok) { }
        d.pair(code[0].toLowerCase()); expect("pong77");
        d.key("vol+"); expect("key24/3"); d.key("ok"); expect("key23/3"); d.key("7"); expect("key14/3");
        assertEquals("BRAVIA 4K", d.cfg.getString("model")); d.close();
        Driver again = Driver.of(cfg("androidtv"), dir); again.connect(); expect("pong77"); again.key("home"); expect("key3/3"); again.close(); // الاقتران محفوظ
    }
    @Test public void androidTvReportsWhyKeysFail() throws Exception {
        int[] sup = { 1 };
        serve(tls(6466, Identity.load(dir, "tv"), true), s -> {
            InputStream in = new BufferedInputStream(s.getInputStream()); OutputStream o = s.getOutputStream();
            o.write(new Proto().msg(1, new Proto().num(1, sup[0])).framed()); o.flush(); Proto.read(in); o.write(new Proto().msg(2, new Proto()).framed()); o.flush(); Proto.read(in); o.write(new Proto().msg(40, new Proto().num(1, 1)).framed()); o.flush();
            Proto.read(in); o.write(new Proto().msg(3, new Proto().num(1, 1)).framed()); o.flush(); got.add("error sent"); Proto.read(in);
        });
        Driver d = Driver.of(cfg("androidtv"), dir); d.connect();
        try { d.key("ok"); fail("الجهاز لا يقبل الأزرار"); } catch (Driver.Final e) { assertTrue(e.getMessage().contains("لا تقبل الأزرار")); }
        sup[0] = 623; d.connect(); d.key("ok"); expect("error sent"); Thread.sleep(200);
        try { d.key("ok"); fail("تجاهل الرفض"); } catch (Driver.Final e) { } assertTrue(d.status().contains("رُفض 1")); d.close();
    }
    private static void adb(OutputStream o, String cmd, int a, int b, byte[] d) throws IOException {
        int c = java.nio.ByteBuffer.wrap(cmd.getBytes()).order(java.nio.ByteOrder.LITTLE_ENDIAN).getInt(), sum = 0; for (byte x : d) sum += x & 255;
        o.write(java.nio.ByteBuffer.allocate(24 + d.length).order(java.nio.ByteOrder.LITTLE_ENDIAN).putInt(c).putInt(a).putInt(b).putInt(d.length).putInt(sum).putInt(~c).put(d).array()); o.flush();
    }
    @Test public void adbAsksPermissionThenSendsKeys() throws Exception {
        X509Certificate me = Identity.load(dir, "remote").cert; boolean[] known = { false }; byte[] token = new byte[20]; new java.util.Random(1).nextBytes(token);
        plain(5555, s -> {
            java.io.DataInputStream in = new java.io.DataInputStream(s.getInputStream()); OutputStream o = s.getOutputStream();
            while (true) {
                byte[] h = in.readNBytes(24); if (h.length < 24) return; java.nio.ByteBuffer b = java.nio.ByteBuffer.wrap(h).order(java.nio.ByteOrder.LITTLE_ENDIAN); String c = new String(h, 0, 4); b.getInt(); int a = b.getInt(); b.getInt(); byte[] d = in.readNBytes(b.getInt());
                if (c.equals("CNXN")) adb(o, "AUTH", 1, 0, token);
                else if (c.equals("AUTH") && a == 2) {
                    javax.crypto.Cipher x = javax.crypto.Cipher.getInstance("RSA/ECB/PKCS1Padding"); x.init(2, me.getPublicKey()); byte[] p = x.doFinal(d);
                    assertEquals(35, p.length); assertArrayEquals(token, java.util.Arrays.copyOfRange(p, 15, 35));
                    if (known[0]) adb(o, "CNXN", 0x01000000, 4096, "device::ro.product.model=BOX;".getBytes()); else adb(o, "AUTH", 1, 0, token);
                } else if (c.equals("AUTH")) { got.add("ask"); known[0] = true; adb(o, "CNXN", 0x01000000, 4096, "device::ro.product.model=BOX;".getBytes()); }
                else if (c.equals("OPEN")) { String q = new String(d).trim(); got.add(q); adb(o, "OKAY", 9, a, new byte[0]); if (q.endsWith(" 164")) adb(o, "WRTE", 9, a, "Error: no".getBytes()); adb(o, "CLSE", 9, a, new byte[0]); }
            }
        });
        assertTrue(Adb.speaks("127.0.0.1"));
        Driver d = Driver.of(cfg("adb"), dir); d.connect(); expect("ask"); assertEquals("BOX", d.cfg.getString("model"));
        d.key("ok"); expect("shell:input keyevent 23"); d.key("vol+"); expect("shell:input keyevent 24");
        try { d.key("mute"); fail("أخفى الخطأ"); } catch (Driver.Final e) { } d.close();
        d.connect(); got.poll(); d.key("home"); expect("shell:input keyevent 3"); d.close(); // لا يسأل ثانية
    }
    /** يقارن ترميز المفتاح بملف ولّدته أداة adb الرسمية. */
    @Test public void adbKeyMatchesOfficialTool() throws Exception {
        String f = System.getenv("ADB_KEY"); org.junit.Assume.assumeTrue(f != null);
        byte[] pem = java.util.Base64.getMimeDecoder().decode(new String(Files.readAllBytes(new File(f).toPath())).replaceAll("-----[^-]+-----", ""));
        java.security.KeyFactory k = java.security.KeyFactory.getInstance("RSA"); java.security.interfaces.RSAPrivateCrtKey p = (java.security.interfaces.RSAPrivateCrtKey) k.generatePrivate(new java.security.spec.PKCS8EncodedKeySpec(pem));
        RSAPublicKey u = (RSAPublicKey) k.generatePublic(new java.security.spec.RSAPublicKeySpec(p.getModulus(), p.getPublicExponent()));
        assertEquals(new String(Files.readAllBytes(new File(f + ".pub").toPath())).split(" ")[0].trim(), java.util.Base64.getEncoder().encodeToString(Adb.publicKey(u)));
    }
    /** جهاز أندرويد حقيقي أو محاكٍ على 127.0.0.1:5555. */
    @Test public void adbDrivesRealAndroid() throws Exception {
        org.junit.Assume.assumeTrue(System.getenv("ADB_REAL") != null);
        Driver d = Driver.of(cfg("adb"), dir); d.connect(); d.key("home"); d.key("vol+"); System.out.println("ADB_REAL " + d.cfg + " " + d.status()); d.close();
    }
    private static byte[] hash(X509Certificate a, X509Certificate b, byte[] secret) throws Exception {
        MessageDigest h = MessageDigest.getInstance("SHA-256");
        for (X509Certificate c : new X509Certificate[] { a, b }) { RSAPublicKey k = (RSAPublicKey) c.getPublicKey(); for (BigInteger v : new BigInteger[] { k.getModulus(), k.getPublicExponent() }) { String x = v.toString(16); if (x.length() % 2 == 1) x = "0" + x; h.update(java.util.HexFormat.of().parseHex(x)); } }
        h.update(secret); return h.digest();
    }

    @Test public void samsungSavesTokenAndSendsKeys() throws Exception {
        plain(8001, http(r -> "{\"device\":{\"name\":\"[TV] Salon\",\"TokenAuthSupport\":\"true\",\"wifiMac\":\"aa:bb:cc:dd:ee:ff\"}}"));
        serve(tls(8002, Identity.load(dir, "sam"), false), s -> { Peer p = new Peer(s); got.add(p.path.contains("token=123") ? "token" : "new"); p.send("{\"event\":\"ms.channel.connect\",\"data\":{\"token\":\"123\"}}"); while (true) got.add(new JSONObject(p.read()).getJSONObject("params").optString("DataOfCmd")); });
        Driver d = Driver.of(cfg("samsung"), dir); d.connect(); expect("GET /api/v2/"); expect("new"); d.key("vol+"); expect("KEY_VOLUP"); d.key("5"); expect("KEY_5"); d.close();
        assertEquals("aa:bb:cc:dd:ee:ff", d.cfg.getString("mac"));
        Driver e = Driver.of(d.cfg, dir); e.connect(); expect("GET /api/v2/"); expect("token"); e.close();
    }
    @Test public void webosRegistersAndUsesButtonSocket() throws Exception {
        serve(tls(3001, Identity.load(dir, "lg"), false), s -> {
            Peer p = new Peer(s); if (p.path.startsWith("/pad")) { while (true) got.add(p.read().trim()); }
            JSONObject r = new JSONObject(p.read()); assertTrue(r.getJSONObject("payload").getJSONObject("manifest").has("signed")); got.add("key:" + r.getJSONObject("payload").optString("client-key"));
            p.send("{\"type\":\"response\",\"id\":\"reg\",\"payload\":{\"pairingType\":\"PROMPT\"}}"); p.send("{\"type\":\"registered\",\"payload\":{\"client-key\":\"K1\"}}");
            while (true) { JSONObject q = new JSONObject(p.read()); String u = q.getString("uri"); JSONObject pl = new JSONObject(); if (u.contains("Pointer")) pl.put("socketPath", "wss://127.0.0.1:3001/pad"); else if (u.contains("getinfo")) pl.put("wifiInfo", new JSONObject().put("macAddress", "11:22:33:44:55:66")); else got.add(u); p.send(new JSONObject().put("type", "response").put("id", q.getString("id")).put("payload", pl).toString()); }
        });
        Driver d = Driver.of(cfg("webos"), dir); d.connect(); expect("key:"); d.key("vol-"); expect("type:button\nname:VOLUMEDOWN"); d.key("power"); expect("ssap://system/turnOff"); d.close();
        assertEquals("K1", d.cfg.getString("token")); assertEquals("11:22:33:44:55:66", d.cfg.getString("mac"));
        Driver e = Driver.of(d.cfg, dir); e.connect(); expect("key:K1"); e.close();
    }
    @Test public void simpleHttpDevices() throws Exception {
        plain(8060, http(r -> "<device-info/>")); Driver r = Driver.of(cfg("roku"), dir); r.key("mute"); expect("POST /keypress/VolumeMute"); r.key("3"); expect("POST /keypress/Lit_3");
        plain(18080, http(x -> "<e2abouts/>")); Driver e = Driver.of(cfg("enigma2").put("port", 18080), dir); e.connect(); e.key("ch+"); expect("GET /web/remotecontrol?command=402"); e.key("0"); expect("GET /web/remotecontrol?command=11");
        plain(55000, http(x -> "ok")); Driver v = Driver.of(cfg("viera"), dir); v.key("9"); assertTrue(got.poll(5, TimeUnit.SECONDS).contains("NRC_D9-ONOFF"));
        plain(18081, http(x -> x.contains("GetVolume") ? "<CurrentVolume>98</CurrentVolume>" : x.contains("GetMute") ? "<CurrentMute>1</CurrentMute>" : "ok"));
        Driver d = Driver.of(cfg("dlna").put("port", 18081).put("rc", "/rc").put("av", "/av"), dir); d.key("vol+"); got.poll(5, TimeUnit.SECONDS); assertTrue(got.poll(5, TimeUnit.SECONDS).contains("<DesiredVolume>100<")); d.key("mute"); got.poll(5, TimeUnit.SECONDS); assertTrue(got.poll(5, TimeUnit.SECONDS).contains("<DesiredMute>0<"));
        try { r.key("text"); fail(); } catch (IOException ok) { }
    }
    @Test public void discoveryIdentifiesByAnswerNotByPort() throws Exception {
        plain(8001, http(r -> "{\"device\":{\"name\":\"Salon\",\"wifiMac\":\"aa\"}}")); plain(8060, http(r -> "not roku")); plain(3000, http(r -> "<html>grafana"));
        List<JSONObject> l = new ArrayList<>(); new Discovery(l::add).probe("127.0.0.1");
        assertEquals(1, l.size()); assertEquals("samsung", l.get(0).getString("driver")); assertEquals("Salon", l.get(0).getString("name"));
        String xml = "<service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/av</controlURL></service><service><serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType><controlURL>rc/x</controlURL></service>";
        assertEquals("/rc/x", Discovery.control(xml, "RenderingControl")); assertEquals("/av", Discovery.control(xml, "AVTransport"));
    }
    @Test public void refusesAddressesOutsideHome() { for (String ip : new String[] { "8.8.8.8", "evil.com", "", "172.32.0.1" }) try { Net.local(ip); fail(ip); } catch (IOException ok) { } }
    @Test public void base64() { for (int n = 0; n < 20; n++) { byte[] b = new byte[n]; new java.util.Random(n).nextBytes(b); assertEquals(java.util.Base64.getEncoder().encodeToString(b), Ws.b64(b)); } }
}
