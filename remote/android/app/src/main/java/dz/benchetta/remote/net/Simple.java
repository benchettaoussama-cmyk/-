package dz.benchetta.remote.net;

import java.io.IOException;
import java.util.Map;
import org.json.JSONObject;

/** أجهزة تقبل أوامر HTTP مباشرة بلا اقتران. */
final class Simple {
    private Simple() { }

    static final class Roku extends Driver {
        private static final Map<String, String> K = map("power=Power power_on=PowerOn power_off=PowerOff vol+=VolumeUp vol-=VolumeDown mute=VolumeMute ch+=ChannelUp ch-=ChannelDown up=Up down=Down left=Left right=Right ok=Select home=Home back=Back info=Info play=Play pause=Play rew=Rev ff=Fwd input=InputTuner");
        Roku(JSONObject c) { super(c); }
        @Override public void connect() throws IOException { Net.get(ip, 8060, "/query/device-info", 3000); }
        @Override public void key(String k) throws IOException {
            if (k.equals("youtube") || k.equals("netflix")) { Net.http("POST", ip, 8060, "/launch/" + (k.equals("youtube") ? 837 : 12), "", 3000); return; }
            String b = k.matches("\\d") ? "Lit_" + k : K.get(k);
            if (b == null) throw unsupported();
            Net.http("POST", ip, 8060, "/keypress/" + b, "", 3000);
        }
    }

    /** أجهزة الاستقبال بنظام Enigma2 (Dreambox و VU+ وأشباههما) عبر OpenWebif. الأرقام أكواد مفاتيح لينكس. */
    static final class Enigma2 extends Driver {
        private static final Map<String, String> K = map("power=116 vol+=115 vol-=114 mute=113 ch+=402 ch-=403 up=103 down=108 left=105 right=106 ok=352 menu=139 back=174 exit=174 info=358 guide=365 list=393 radio=385 input=377 red=398 green=399 yellow=400 blue=401 play=207 pause=119 stop=128 rew=168 ff=208 rec=167 text=388 sub=370 audio=392 prev=412 next=407"
            + " 1=2 2=3 3=4 4=5 5=6 6=7 7=8 8=9 9=10 0=11");
        Enigma2(JSONObject c) { super(c); }
        private String[] auth() { String p = cfg.optString("password"); return p.isEmpty() ? new String[0] : new String[] { "Authorization", "Basic " + Ws.b64(("root:" + p).getBytes(java.nio.charset.StandardCharsets.UTF_8)) }; }
        @Override public void connect() throws IOException { Net.http("GET", ip, cfg.optInt("port", 80), "/web/about", null, 4000, auth()); }
        @Override public void key(String k) throws IOException {
            String c = K.get(k); if (c == null) throw unsupported();
            Net.http("GET", ip, cfg.optInt("port", 80), "/web/remotecontrol?command=" + c, null, 3000, auth());
        }
    }

    static final class Viera extends Driver {
        private static final Map<String, String> K = map("power=POWER power_off=POWER vol+=VOLUP vol-=VOLDOWN mute=MUTE ch+=CH_UP ch-=CH_DOWN up=UP down=DOWN left=LEFT right=RIGHT ok=ENTER menu=MENU home=CANCEL back=RETURN exit=CANCEL info=INFO input=CHG_INPUT guide=EPG red=RED green=GREEN yellow=YELLOW blue=BLUE play=PLAY pause=PAUSE stop=STOP rew=REW ff=FF text=TEXT sub=STTL");
        Viera(JSONObject c) { super(c); }
        @Override public void connect() throws IOException { Net.get(ip, 55000, "/nrc/ddd.xml", 3000); }
        @Override public void key(String k) throws IOException {
            String b = k.matches("\\d") ? "D" + k : K.get(k); if (b == null) throw unsupported();
            soap(ip, 55000, "/nrc/control_0", "urn:panasonic-com:service:p00NetworkControl:1", "X_SendKey", "<X_KeyEvent>NRC_" + b + "-ONOFF</X_KeyEvent>");
        }
    }

    /** أي شاشة تدعم DLNA: الصوت والتشغيل فقط. */
    static final class Dlna extends Driver {
        Dlna(JSONObject c) { super(c); }
        @Override public void connect() throws IOException { volume(); }
        private String rc(String act, String args) throws IOException { return soap(ip, cfg.optInt("port"), cfg.optString("rc"), "urn:schemas-upnp-org:service:RenderingControl:1", act, "<InstanceID>0</InstanceID>" + args); }
        private int volume() throws IOException { try { return Integer.parseInt(Net.tag(rc("GetVolume", "<Channel>Master</Channel>"), "CurrentVolume")); } catch (NumberFormatException e) { throw new IOException("لا يدعم التحكم في الصوت"); } }
        @Override public void key(String k) throws IOException {
            switch (k) {
                case "vol+": case "vol-": rc("SetVolume", "<Channel>Master</Channel><DesiredVolume>" + Math.max(0, Math.min(100, volume() + (k.equals("vol+") ? 3 : -3))) + "</DesiredVolume>"); return;
                case "mute": { String m = Net.tag(rc("GetMute", "<Channel>Master</Channel>"), "CurrentMute"); rc("SetMute", "<Channel>Master</Channel><DesiredMute>" + (m.equals("1") || m.equalsIgnoreCase("true") ? 0 : 1) + "</DesiredMute>"); return; }
                case "play": case "pause": case "stop": {
                    if (cfg.optString("av").isEmpty()) throw unsupported();
                    String a = k.equals("play") ? "Play" : k.equals("pause") ? "Pause" : "Stop";
                    soap(ip, cfg.optInt("port"), cfg.optString("av"), "urn:schemas-upnp-org:service:AVTransport:1", a, "<InstanceID>0</InstanceID>" + (k.equals("play") ? "<Speed>1</Speed>" : "")); return;
                }
                default: throw unsupported();
            }
        }
    }

    static String soap(String ip, int port, String path, String urn, String act, String args) throws IOException {
        return Net.http("POST", ip, port, path, "<?xml version=\"1.0\" encoding=\"utf-8\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body><u:" + act + " xmlns:u=\"" + urn + "\">" + args + "</u:" + act + "></s:Body></s:Envelope>",
            4000, "Content-Type", "text/xml; charset=\"utf-8\"", "SOAPACTION", "\"" + urn + "#" + act + "\"");
    }
}
