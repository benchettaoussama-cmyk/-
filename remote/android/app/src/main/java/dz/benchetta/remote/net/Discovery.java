package dz.benchetta.remote.net;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONException;
import org.json.JSONObject;

/** يجد أجهزة الشبكة بطريقين معاً: نداء SSDP، وطرق منافذ التحكم المعروفة على عناوين الشبكة المحلية. */
public final class Discovery {
    public interface Listener { void found(JSONObject device); }
    private final Listener out;
    private final Set<String> seen = Collections.synchronizedSet(new HashSet<>());
    private final Set<String> rich = Collections.synchronizedSet(new HashSet<>()); // عناوين لها تحكم كامل، فلا نكرر إعلان DLNA لها
    private final List<JSONObject> dlna = Collections.synchronizedList(new ArrayList<>());
    public Discovery(Listener out) { this.out = out; }

    /** شبكات الواي فاي والسلكي فقط، لا بيانات الهاتف ولا VPN. */
    static List<Inet4Address> mine() throws IOException {
        List<Inet4Address> l = new ArrayList<>();
        for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!n.isUp() || n.isLoopback() || n.isPointToPoint() || n.getName().matches("(rmnet|ccmni|pdp|tun|ppp|dummy|docker|br-).*")) continue;
            for (InterfaceAddress a : n.getInterfaceAddresses()) if (a.getAddress() instanceof Inet4Address && a.getAddress().isSiteLocalAddress()) l.add((Inet4Address) a.getAddress());
        }
        return l;
    }

    /** يعود بعد انتهاء الفحص؛ false إن لم يكن الهاتف على شبكة محلية. */
    public boolean run() throws IOException {
        List<Inet4Address> me = mine();
        if (me.isEmpty()) return false;
        ExecutorService pool = Executors.newFixedThreadPool(48);
        for (Inet4Address a : me) {
            pool.execute(() -> ssdp(a, pool));
            byte[] b = a.getAddress();
            for (int i = 1; i < 255; i++) { if (i == (b[3] & 255)) continue; String ip = (b[0] & 255) + "." + (b[1] & 255) + "." + (b[2] & 255) + "." + i; pool.execute(() -> probe(ip)); }
        }
        try { Thread.sleep(4500); pool.shutdown(); if (!pool.awaitTermination(25, TimeUnit.SECONDS)) pool.shutdownNow(); } catch (InterruptedException e) { pool.shutdownNow(); }
        for (JSONObject d : dlna) if (!rich.contains(d.optString("ip"))) out.found(d);
        return true;
    }

    private static boolean opens(String ip, int port) { try (Socket s = Net.open(ip, port, 450)) { return true; } catch (IOException e) { return false; } }
    private void add(String driver, String ip, String name, String type, Object... more) {
        if (!seen.add(driver + ip)) return;
        rich.add(ip);
        emit(driver, ip, name, type, more);
    }
    private void emit(String driver, String ip, String name, String type, Object... more) { out.found(json(driver, ip, name, type, more)); }
    private static JSONObject json(String driver, String ip, String name, String type, Object... more) {
        try { JSONObject o = new JSONObject().put("driver", driver).put("ip", ip).put("name", name.length() > 60 ? name.substring(0, 60) : name).put("type", type); for (int i = 0; i < more.length; i += 2) o.put((String) more[i], more[i + 1]); return o; }
        catch (JSONException e) { throw new IllegalStateException(e); }
    }

    void probe(String ip) {
        if (opens(ip, 8001)) samsung(ip);
        if (opens(ip, 8060)) try { String x = Net.get(ip, 8060, "/query/device-info", 2000); if (x.contains("<device-info")) { String n = Net.tag(x, "user-device-name"); add("roku", ip, n.isEmpty() ? "Roku" : n, "tv"); } } catch (IOException ignored) { }
        if (opens(ip, 3000)) try { if (Net.get(ip, 3000, "/", 1500).trim().equals("Hello world")) add("webos", ip, "LG webOS", "tv"); } catch (IOException ignored) { }
        if (opens(ip, 3001) && !seen.contains("webos" + ip)) try { new Ws("wss://" + ip + ":3001/", 2500).close(); add("webos", ip, "LG webOS", "tv"); } catch (IOException ignored) { }
        if (opens(ip, AndroidTv.REMOTE) && opens(ip, AndroidTv.PAIR)) add("androidtv", ip, "Android TV", "tv");
        if (opens(ip, Adb.PORT) && Adb.speaks(ip)) add("adb", ip, "Android", "tv");
        if (opens(ip, 55000)) try { String x = Net.get(ip, 55000, "/nrc/ddd.xml", 2000); if (x.contains("anasonic")) add("viera", ip, Net.tag(x, "friendlyName"), "tv"); } catch (IOException ignored) { }
        if (opens(ip, 80)) try { String x = Net.get(ip, 80, "/web/about", 2000); if (x.contains("<e2about")) { String n = Net.tag(x, "e2model"); add("enigma2", ip, n.isEmpty() ? "Enigma2" : n, "sat"); } } catch (IOException ignored) { }
    }
    private void samsung(String ip) {
        try { JSONObject d = new JSONObject(Net.get(ip, 8001, "/api/v2/", 2000)).optJSONObject("device"); if (d != null) add("samsung", ip, d.optString("name", "Samsung").replace("&quot;", "\""), "tv", "mac", d.optString("wifiMac")); }
        catch (IOException | JSONException ignored) { }
    }

    private void ssdp(InetAddress from, ExecutorService pool) {
        try (DatagramSocket s = new DatagramSocket(0, from)) {
            s.setSoTimeout(500);
            InetAddress g = InetAddress.getByName("239.255.255.250"); Set<String> urls = new HashSet<>();
            long end = System.nanoTime() + 4_000_000_000L; int round = 0; byte[] buf = new byte[4096];
            while (System.nanoTime() < end) {
                if (round++ % 3 == 0) for (String st : new String[] { "urn:schemas-upnp-org:device:MediaRenderer:1", "urn:lge-com:service:webos-second-screen:1", "roku:ecp", "urn:panasonic-com:device:p00RemoteController:1", "ssdp:all" }) {
                    byte[] q = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: " + st + "\r\n\r\n").getBytes(StandardCharsets.US_ASCII);
                    try { s.send(new DatagramPacket(q, q.length, g, 1900)); } catch (IOException ignored) { }
                }
                try {
                    DatagramPacket p = new DatagramPacket(buf, buf.length); s.receive(p);
                    String r = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8), ip = p.getAddress().getHostAddress();
                    Matcher m = Pattern.compile("(?im)^location:\\s*(\\S+)").matcher(r);
                    if (m.find() && urls.add(m.group(1))) { String u = m.group(1); try { pool.execute(() -> describe(ip, u)); } catch (java.util.concurrent.RejectedExecutionException ignored) { } }
                } catch (SocketTimeoutException ignored) { }
            }
        } catch (IOException ignored) { }
    }

    /** وصف UPnP: منه الاسم الحقيقي ونوع الجهاز. لا يُقبل إلا من الجهاز الذي أعلن عنه. */
    void describe(String ip, String location) {
        try {
            URL u = new URL(location);
            if (!"http".equals(u.getProtocol()) || !ip.equals(u.getHost())) return;
            int port = u.getPort() > 0 ? u.getPort() : 80;
            String x = Net.get(ip, port, u.getFile().isEmpty() ? "/" : u.getFile(), 3000), name = Net.tag(x, "friendlyName");
            if (x.contains("webos-second-screen") || x.contains("LG Electronics") && x.contains("webOS")) { add("webos", ip, name, "tv"); return; }
            if (name.isEmpty() || !x.contains("RenderingControl") || !seen.add("dlna" + ip)) return;
            dlna.add(json("dlna", ip, name, "tv", "port", port, "rc", control(x, "RenderingControl"), "av", control(x, "AVTransport")));
        } catch (IOException | RuntimeException ignored) { }
    }
    static String control(String xml, String service) {
        for (String s : xml.split("<service>")) if (s.contains("service:" + service + ":")) { String p = Net.tag(s, "controlURL"); return p.startsWith("http") ? p.replaceFirst("https?://[^/]+", "") : p.startsWith("/") || p.isEmpty() ? p : "/" + p; }
        return "";
    }
}
