package dz.benchetta.remote;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.RecognizerIntent;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import dz.benchetta.remote.net.Discovery;
import dz.benchetta.remote.net.Driver;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** الواجهة صفحة محلية داخل التطبيق؛ وهذا الصنف يعطيها ما لا يملكه المتصفح: الأشعة والشبكة المحلية والصوت. */
public class MainActivity extends Activity {
    private static final String HOST = "app.remote.local", ORIGIN = "https://" + HOST + "/";
    private static final int VOICE = 3, MIC = 4;
    private static final Map<String, String> MIME = new HashMap<>();
    static { MIME.put("html", "text/html"); MIME.put("js", "text/javascript"); MIME.put("css", "text/css"); MIME.put("json", "application/json"); MIME.put("woff2", "font/woff2"); }

    private WebView web;
    private final ExecutorService ir = Executors.newSingleThreadExecutor(), misc = Executors.newCachedThreadPool();
    private final Map<String, Link> links = new ConcurrentHashMap<>();
    private volatile boolean volumeKeys;
    private String voiceCall;
    private PermissionRequest micAsk;

    /** اتصال بجهاز شبكة، وأوامره تُنفَّذ بالترتيب. */
    private static final class Link { Driver drv; final ExecutorService q = Executors.newSingleThreadExecutor(); }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        web.setBackgroundColor(0xFF17130F);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setMediaPlaybackRequiresUserGesture(false);
        web.addJavascriptInterface(new Bridge(), "NATIVE");
        web.setWebViewClient(new WebViewClient() {
            // لا يُحمَّل شيء من خارج التطبيق
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? asset(r.getUrl().getPath()) : missing(); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) {
                runOnUiThread(() -> {
                    if (!HOST.equals(r.getOrigin().getHost()) || r.getResources().length != 1 || !PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r.getResources()[0])) { r.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
                    if (micAsk != null) micAsk.deny();
                    micAsk = r; requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MIC);
                });
            }
        });
        if (Build.VERSION.SDK_INT >= 30) web.setOnApplyWindowInsetsListener((v, in) -> { // أندرويد 15 يرسم تحت الأشرطة
            android.graphics.Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
            ((View) v.getParent()).setPadding(i.left, i.top, i.right, i.bottom); return WindowInsets.CONSUMED;
        });
        android.widget.FrameLayout root = new android.widget.FrameLayout(this); root.setBackgroundColor(0xFF17130F); root.addView(web);
        setContentView(root);
        web.loadUrl(ORIGIN + "index.html");
    }

    @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) {
        if (code != MIC || micAsk == null) return;
        if (g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED) micAsk.grant(micAsk.getResources()); else micAsk.deny();
        micAsk = null;
    }

    private WebResourceResponse asset(String path) {
        if (path == null || path.contains("..")) return missing();
        String mime = MIME.get(path.substring(path.lastIndexOf('.') + 1));
        try { return new WebResourceResponse(mime == null ? "application/octet-stream" : mime, "font/woff2".equals(mime) ? null : "utf-8", getAssets().open("www" + path)); } catch (IOException e) { return missing(); }
    }
    private static WebResourceResponse missing() { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null); }

    private void js(String fn, Object... args) {
        StringBuilder b = new StringBuilder("window." + fn + " && window." + fn + "(");
        for (int i = 0; i < args.length; i++) b.append(i > 0 ? "," : "").append(args[i] instanceof String ? JSONObject.quote((String) args[i]) : String.valueOf(args[i]));
        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(b.append(")").toString(), null); });
    }
    private interface Work { Object run() throws Exception; }
    private void answer(ExecutorService on, String call, Work w) {
        on.execute(() -> {
            try { Object r = w.run(); js("__done", call, true, r == null ? "null" : r); }
            catch (Exception e) { js("__done", call, false, friendly(e)); }
        });
    }
    private static String friendly(Exception e) {
        if (e instanceof java.net.SocketTimeoutException && e.getMessage() != null && e.getMessage().matches(".*[\\u0600-\\u06ff].*")) return e.getMessage();
        if (e instanceof java.net.ConnectException || e instanceof java.net.NoRouteToHostException || e instanceof java.net.SocketTimeoutException) return "الجهاز لا يرد. تأكد أنه يعمل وعلى شبكة الواي فاي نفسها";
        return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
    }

    private final class Bridge {
        @JavascriptInterface public String info() throws JSONException {
            return new JSONObject().put("ir", Ir.has(MainActivity.this)).put("model", Build.MANUFACTURER + " " + Build.MODEL).put("sdk", Build.VERSION.SDK_INT).toString();
        }
        @JavascriptInterface public void volumeKeys(boolean on) { volumeKeys = on; }
        @JavascriptInterface public void tick() {
            try { Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE); if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(14, 90)); else v.vibrate(14); } catch (RuntimeException ignored) { }
        }
        @JavascriptInterface public void ir(String call, int freq, String csv) { answer(ir, call, () -> { Ir.send(MainActivity.this, freq, csv); return null; }); }
        @JavascriptInterface public void timer(String call, String id, double at, int freq, String csv) { answer(misc, call, () -> { OffTimer.set(MainActivity.this, id, (long) at, freq, csv); return null; }); }
        @JavascriptInterface public void discover(String call) { answer(misc, call, () -> new Discovery(d -> js("__found", d)).run()); }

        @JavascriptInterface public void connect(String call, String id, String cfg) {
            Link l; synchronized (links) { l = links.get(id); if (l == null) links.put(id, l = new Link()); }
            final Link k = l; go(call, k, cfg);
        }
        private void go(String call, Link l, String cfg) {
            answer(l.q, call, () -> {
                if (l.drv != null) l.drv.close();
                l.drv = Driver.of(new JSONObject(cfg), getFilesDir()); l.drv.connect(); return l.drv.cfg;
            });
        }
        @JavascriptInterface public void pair(String call, String id, String code) {
            Link l = links.get(id); if (l == null || l.drv == null) { js("__done", call, false, "انتهت الجلسة"); return; }
            answer(l.q, call, () -> { l.drv.pair(code); return l.drv.cfg; });
        }
        @JavascriptInterface public void key(String call, String id, String key) {
            Link l = links.get(id); if (l == null || l.drv == null) { js("__done", call, false, "غير متصل"); return; }
            answer(l.q, call, () -> {
                // التلفاز يقطع الاتصال حين ينام: نعيد الاتصال مرة ثم نرسل
                try { l.drv.key(key); } catch (IOException e) { if (e instanceof Driver.Final) throw e; l.drv.connect(); l.drv.key(key); }
                return null;
            });
        }
        @JavascriptInterface public void status(String call, String id) {
            Link l = links.get(id); js("__done", call, true, l == null || l.drv == null ? "غير متصل" : l.drv.status());
        }
        @JavascriptInterface public void drop(String id) { Link l = links.remove(id); if (l != null) { l.q.execute(() -> { if (l.drv != null) l.drv.close(); }); l.q.shutdown(); } }

        @JavascriptInterface public void voice(String call) {
            runOnUiThread(() -> {
                if (voiceCall != null) js("__done", voiceCall, false, "");
                voiceCall = call;
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-DZ").putExtra(RecognizerIntent.EXTRA_PROMPT, "مثلاً: المكيف على 22");
                try { startActivityForResult(i, VOICE); } catch (RuntimeException e) { voiceCall = null; js("__done", call, false, "لا يوجد تطبيق للتعرف على الكلام. ثبّت تطبيق Google"); }
            });
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != VOICE || voiceCall == null) return;
        ArrayList<String> t = result == RESULT_OK && data != null ? data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS) : null;
        js("__done", voiceCall, t != null && !t.isEmpty(), t != null && !t.isEmpty() ? new org.json.JSONArray(t) : "");
        voiceCall = null;
    }

    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        int k = e.getKeyCode();
        if (k == KeyEvent.KEYCODE_BACK) {
            if (e.getAction() == KeyEvent.ACTION_UP && !e.isCanceled()) web.evaluateJavascript("window.__back ? String(window.__back()) : 'false'", r -> { if (!"\"true\"".equals(r)) moveTaskToBack(true); });
            return true;
        }
        // زرّا الصوت في الهاتف يتحكمان بالتلفاز ما دام ريموته مفتوحاً
        if (volumeKeys && (k == KeyEvent.KEYCODE_VOLUME_UP || k == KeyEvent.KEYCODE_VOLUME_DOWN)) { if (e.getAction() == KeyEvent.ACTION_DOWN) js("__vol", k == KeyEvent.KEYCODE_VOLUME_UP ? 1 : -1); return true; }
        return super.dispatchKeyEvent(e);
    }
    @Override protected void onPause() { super.onPause(); js("__pause"); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() {
        for (Link l : links.values()) { l.q.execute(() -> { if (l.drv != null) l.drv.close(); }); l.q.shutdown(); }
        ir.shutdown(); misc.shutdown(); web.destroy(); super.onDestroy();
    }
}
