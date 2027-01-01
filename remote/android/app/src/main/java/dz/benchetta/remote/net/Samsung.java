package dz.benchetta.remote.net;

import java.io.IOException;
import java.net.SocketTimeoutException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.json.JSONException;
import org.json.JSONObject;

/** تلفازات Samsung بنظام Tizen (2016 فما بعد). */
final class Samsung extends Driver {
    private static final Map<String, String> K = map("power=POWER power_off=POWER vol+=VOLUP vol-=VOLDOWN mute=MUTE ch+=CHUP ch-=CHDOWN up=UP down=DOWN left=LEFT right=RIGHT ok=ENTER menu=MENU home=HOME back=RETURN exit=EXIT"
        + " info=INFO input=SOURCE guide=GUIDE list=CH_LIST last=PRECH red=RED green=GREEN yellow=YELLOW blue=CYAN play=PLAY pause=PAUSE stop=STOP rew=REWIND ff=FF rec=REC sub=CAPTION audio=MTS text=TTX_MIX aspect=ASPECT sleep=SLEEP");
    private Ws ws;
    Samsung(JSONObject c) { super(c); }

    @Override public void connect() throws IOException, JSONException {
        close();
        boolean secure = true;
        try {
            JSONObject d = new JSONObject(Net.get(ip, 8001, "/api/v2/", 2500)).optJSONObject("device");
            if (d != null) { secure = "true".equals(d.optString("TokenAuthSupport")); if (!d.optString("wifiMac").isEmpty()) cfg.put("mac", d.optString("wifiMac")); }
        } catch (IOException | JSONException ignored) { }
        String q = "/api/v2/channels/samsung.remote.control?name=" + URLEncoder.encode(Ws.b64("المتحكم".getBytes(StandardCharsets.UTF_8)), "UTF-8");
        String token = cfg.optString("token");
        Ws w = secure ? new Ws("wss://" + ip + ":8002" + q + (token.isEmpty() ? "" : "&token=" + URLEncoder.encode(token, "UTF-8")), 5000) : new Ws("ws://" + ip + ":8001" + q, 5000);
        try {
            w.timeout(40000); // ينتظر موافقة المستخدم على شاشة التلفاز
            while (true) {
                JSONObject m = new JSONObject(w.receive()); String e = m.optString("event");
                if (e.equals("ms.channel.connect")) { JSONObject d = m.optJSONObject("data"); if (d != null && d.has("token")) cfg.put("token", d.optString("token")); break; }
                if (e.equals("ms.channel.unauthorized")) throw new IOException("رُفض الاتصال من التلفاز. اسمح للتطبيق من إعدادات التلفاز ← مدير اتصال الأجهزة");
                if (e.equals("ms.channel.timeOut")) throw new IOException("انتهت المهلة قبل الموافقة على شاشة التلفاز");
            }
        } catch (SocketTimeoutException e) { w.close(); throw new IOException("انتهت المهلة قبل الموافقة على شاشة التلفاز"); }
        catch (IOException | JSONException e) { w.close(); throw e; }
        ws = w;
    }
    @Override public void key(String k) throws IOException, JSONException {
        if (k.equals("power_on")) { wake(); return; }
        if (ws == null) { if (k.equals("power") && !cfg.optString("mac").isEmpty()) { wake(); return; } throw new IOException("غير متصل"); }
        if (k.equals("youtube") || k.equals("netflix")) {
            ws.send(new JSONObject().put("method", "ms.channel.emit").put("params", new JSONObject().put("event", "ed.apps.launch").put("to", "host")
                .put("data", new JSONObject().put("appId", k.equals("youtube") ? "111299001912" : "3201907018807").put("action_type", "DEEP_LINK"))).toString());
            return;
        }
        String c = k.matches("\\d") ? k : K.get(k);
        if (c == null) throw unsupported();
        ws.send(new JSONObject().put("method", "ms.remote.control").put("params", new JSONObject().put("Cmd", "Click").put("DataOfCmd", "KEY_" + c).put("Option", "false").put("TypeOfRemote", "SendRemoteKey")).toString());
    }
    @Override public void close() { if (ws != null) ws.close(); ws = null; }
}
