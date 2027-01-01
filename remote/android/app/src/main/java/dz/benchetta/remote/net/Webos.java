package dz.benchetta.remote.net;

import java.io.IOException;
import java.io.InputStream;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/** تلفازات LG بنظام webOS. */
final class Webos extends Driver {
    private static final Map<String, String> K = map("vol+=VOLUMEUP vol-=VOLUMEDOWN mute=MUTE ch+=CHANNELUP ch-=CHANNELDOWN up=UP down=DOWN left=LEFT right=RIGHT ok=ENTER menu=MENU home=HOME back=BACK exit=EXIT info=INFO input=INPUT_HUB"
        + " guide=GUIDE list=LIST red=RED green=GREEN yellow=YELLOW blue=BLUE play=PLAY pause=PAUSE stop=STOP rew=REWIND ff=FASTFORWARD rec=RECORD sub=CC aspect=ASPECT_RATIO text=TELETEXT");
    private Ws ws, pad;
    private int id;
    Webos(JSONObject c) { super(c); }

    @Override public void connect() throws IOException, JSONException {
        close();
        Ws w;
        try { w = new Ws("wss://" + ip + ":3001/", 4000); } catch (IOException e) { w = new Ws("ws://" + ip + ":3000/", 4000); }
        try {
            JSONObject pl;
            try (InputStream in = Webos.class.getResourceAsStream("webos.json")) { if (in == null) throw new IOException("webos.json"); pl = new JSONObject(Net.read(in, 1 << 16)); }
            if (!cfg.optString("token").isEmpty()) pl.put("client-key", cfg.optString("token"));
            w.send(new JSONObject().put("type", "register").put("id", "reg").put("payload", pl).toString());
            w.timeout(60000); // ينتظر موافقة المستخدم على شاشة التلفاز
            while (true) {
                JSONObject m = new JSONObject(w.receive()); String t = m.optString("type");
                if (t.equals("registered")) { cfg.put("token", m.getJSONObject("payload").optString("client-key")); break; }
                if (t.equals("error")) throw new IOException("رُفض الاقتران من التلفاز");
            }
            w.timeout(5000);
            JSONObject p = call(w, "ssap://com.webos.service.networkinput/getPointerInputSocket", null);
            URI u = URI.create(p.getString("socketPath"));
            if (!ip.equals(u.getHost())) throw new IOException("عنوان قناة الأزرار لا يخص هذا التلفاز");
            pad = new Ws(u.toString(), 5000);
            if (cfg.optString("mac").isEmpty()) try { // لتشغيله لاحقاً وهو مطفأ
                JSONObject n = call(w, "ssap://com.webos.service.connectionmanager/getinfo", null), i = n.optJSONObject("wiredInfo");
                if (i == null || i.optString("macAddress").isEmpty()) i = n.optJSONObject("wifiInfo");
                if (i != null) cfg.put("mac", i.optString("macAddress"));
            } catch (IOException ignored) { }
        } catch (SocketTimeoutException e) { w.close(); throw new IOException("انتهت المهلة قبل الموافقة على شاشة التلفاز"); }
        catch (IOException | RuntimeException | JSONException e) { w.close(); throw e; }
        ws = w;
    }
    private JSONObject call(Ws w, String uri, JSONObject payload) throws IOException, JSONException {
        String n = "r" + ++id;
        JSONObject m = new JSONObject().put("type", "request").put("id", n).put("uri", uri);
        if (payload != null) m.put("payload", payload);
        w.send(m.toString());
        while (true) {
            JSONObject r = new JSONObject(w.receive());
            if (!n.equals(r.optString("id"))) continue;
            if ("error".equals(r.optString("type"))) throw new IOException("رفض التلفاز الأمر: " + r.optString("error"));
            return r.optJSONObject("payload") == null ? new JSONObject() : r.getJSONObject("payload");
        }
    }
    @Override public void key(String k) throws IOException, JSONException {
        if (k.equals("power_on") || ws == null && k.equals("power")) { wake(); return; }
        if (ws == null || pad == null) throw new IOException("غير متصل");
        if (k.startsWith("power")) { call(ws, "ssap://system/turnOff", null); return; }
        if (k.equals("youtube") || k.equals("netflix")) { call(ws, "ssap://system.launcher/launch", new JSONObject().put("id", k.equals("youtube") ? "youtube.leanback.v4" : "netflix")); return; }
        String b = k.matches("\\d") ? k : K.get(k);
        if (b == null) throw unsupported();
        pad.send("type:button\nname:" + b + "\n\n");
    }
    @Override public void close() { if (pad != null) pad.close(); if (ws != null) ws.close(); ws = pad = null; }
}
