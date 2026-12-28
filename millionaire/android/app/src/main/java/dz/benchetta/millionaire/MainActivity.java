package dz.benchetta.millionaire;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** غلاف اللعبة: يقدم ملفاتها من داخل التطبيق على عنوان https ثابت، فتُحفظ قاعدة البيانات بين التشغيلات. */
public class MainActivity extends Activity {
    private static final String HOST = "app.millionaire.local", ORIGIN = "https://" + HOST + "/";
    private static final int PICK = 7;
    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("html", "text/html"); MIME.put("js", "text/javascript"); MIME.put("css", "text/css");
        MIME.put("json", "application/json"); MIME.put("webmanifest", "application/manifest+json");
        MIME.put("mp3", "audio/mpeg"); MIME.put("webp", "image/webp"); MIME.put("png", "image/png");
        MIME.put("woff2", "font/woff2"); MIME.put("svg", "image/svg+xml");
    }
    private WebView web;
    private ValueCallback<Uri[]> picker;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        build();
        web.loadUrl(ORIGIN + "index.html?view=" + getString(R.string.view));
    }

    private void build() {
        web = new WebView(this);
        web.setBackgroundColor(0xFF030716);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "NATIVE");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return HOST.equals(r.getUrl().getHost()) ? asset(r.getUrl().getPath()) : null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (RuntimeException ignored) { }
                return true;
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                recreate(); // الجولة محفوظة، فتُستأنف بعد إعادة التشغيل
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK); }
                catch (RuntimeException e) { picker = null; toast("لا يوجد تطبيق لاختيار الملفات"); return false; }
                return true;
            }
        });
        setContentView(web);
        web.requestFocus();
    }

    private WebResourceResponse asset(String path) {
        if (path == null || path.contains("..")) return missing();
        if (path.endsWith("/")) path += "index.html";
        String ext = path.substring(path.lastIndexOf('.') + 1), mime = MIME.get(ext);
        if (mime == null) mime = "application/octet-stream";
        boolean text = mime.startsWith("text/") || mime.contains("json");
        try { return new WebResourceResponse(mime, text ? "utf-8" : null, getAssets().open("www" + path)); }
        catch (IOException e) { return missing(); }
    }
    private static WebResourceResponse missing() { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null); }
    private void toast(String m) { runOnUiThread(() -> Toast.makeText(this, m, Toast.LENGTH_LONG).show()); }

    /** ما لا يستطيع المتصفح المدمج فعله وحده: حفظ ملفات التصدير. */
    private final class Bridge {
        @JavascriptInterface public void save(String name, String mime, String text) {
            String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    v.put(MediaStore.Downloads.MIME_TYPE, mime);
                    Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (u == null) throw new IOException("Downloads");
                    try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(text.getBytes(StandardCharsets.UTF_8)); }
                    toast("حُفظ في التنزيلات: " + safe);
                } else {
                    File f = new File(getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), safe);
                    try (OutputStream o = new FileOutputStream(f)) { o.write(text.getBytes(StandardCharsets.UTF_8)); }
                    toast("حُفظ في: " + f.getPath());
                }
            } catch (IOException | RuntimeException e) { toast("تعذر الحفظ: " + e.getMessage()); }
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != PICK || picker == null) return;
        picker.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null ? new Uri[] { data.getData() } : null);
        picker = null;
    }

    private void goBack() {
        web.evaluateJavascript("window.__back ? String(window.__back()) : (location.pathname.indexOf('/admin') === 0 ? (location.href = '../', 'true') : 'false')", r -> {
            if ("\"false\"".equals(r) || "null".equals(r)) moveTaskToBack(true);
        });
    }
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK) { if (e.getAction() == KeyEvent.ACTION_UP && !e.isCanceled()) goBack(); return true; }
        return super.dispatchKeyEvent(e);
    }
    @Override public void onBackPressed() { goBack(); }

    @Override public void onWindowFocusChanged(boolean on) {
        super.onWindowFocusChanged(on);
        if (on) getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
