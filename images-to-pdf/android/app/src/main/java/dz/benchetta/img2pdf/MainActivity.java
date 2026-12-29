package dz.benchetta.img2pdf;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ColorSpace;
import android.graphics.Insets;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.Toast;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** غلاف الصفحة: يقدّمها من داخل التطبيق، ويتولى اختيار الصور واستلامها وحفظ ملف PDF ومشاركته. */
public class MainActivity extends Activity {
    private static final String HOST = "app.img2pdf.local", ORIGIN = "https://" + HOST + "/";
    private static final int PICK = 1, SAVE = 2;
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private File incoming, decoded;                 // ما ترسله الصفحة، وما يفكّه أندرويد لها
    private OutputStream sink;
    private volatile String saving = "";            // اسم الملف الذي يختار المستخدم مكانه
    private volatile Uri pdf;                       // آخر ملف محفوظ
    private final List<Uri> shared = new ArrayList<>();

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        incoming = new File(getCacheDir(), "incoming");
        decoded = new File(getCacheDir(), "decoded.png");
        if (state == null) receive(getIntent());
        build();
        web.loadUrl(ORIGIN + "index.html");
    }

    private void build() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.ground));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "NATIVE");
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return HOST.equals(r.getUrl().getHost()) ? serve(r.getUrl()) : null;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                toast("نفدت ذاكرة الجهاز. جرّب صورًا أقل في المرة الواحدة");
                recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(i, PICK); }
                catch (RuntimeException e) { picker = null; toast("لا يوجد تطبيق لاختيار الصور"); return false; }
                return true;
            }
        });
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(getColor(R.color.ground));
        View top = new View(this);
        top.setBackgroundColor(getColor(R.color.yellow));
        root.addView(top, new LinearLayout.LayoutParams(-1, 0));
        root.addView(web, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 35) { // يمتد التطبيق هنا خلف أشرطة النظام إجبارياً
            root.setOnApplyWindowInsetsListener((v, w) -> {
                Insets i = w.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                top.getLayoutParams().height = i.top;
                top.requestLayout();
                v.setPadding(i.left, 0, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
            WindowInsetsController c = getWindow().getInsetsController();
            int nav = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (c != null) c.setSystemBarsAppearance(getResources().getBoolean(R.bool.light) ? nav : 0, nav);
        }
    }

    private WebResourceResponse serve(Uri u) {
        String path = u.getPath() == null ? "/" : u.getPath();
        try {
            if (path.startsWith("/shared/")) {
                Uri s;
                synchronized (shared) { s = shared.get(Integer.parseInt(path.substring(8))); }
                return new WebResourceResponse("application/octet-stream", null, getContentResolver().openInputStream(s));
            }
            if (path.equals("/decoded")) return new WebResourceResponse("image/png", null, new FileInputStream(decoded));
            if (path.contains("..")) throw new IOException();
            String mime = path.endsWith(".html") ? "text/html" : path.endsWith(".css") ? "text/css" : path.endsWith(".ttf") ? "font/ttf" : path.endsWith(".js") ? "text/javascript" : path.endsWith(".traineddata") ? "application/octet-stream" : "text/plain";
            return new WebResourceResponse(mime, mime.startsWith("text/") ? "utf-8" : null, getAssets().open("www" + path));
        } catch (IOException | RuntimeException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null); }
    }

    /** صور أرسلها المستخدم من «مشاركة» في معرض الصور. */
    private boolean receive(Intent i) {
        if (i == null || i.getAction() == null || !i.getAction().startsWith(Intent.ACTION_SEND)) return false;
        List<Uri> got = new ArrayList<>();
        try {
            if (Intent.ACTION_SEND.equals(i.getAction())) got.add(i.getParcelableExtra(Intent.EXTRA_STREAM));
            else { List<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) got.addAll(l); }
        } catch (RuntimeException e) { return false; }
        // content فقط: رابط file قد يشير إلى ملفات التطبيق الخاصة
        got.removeIf(u -> u == null || !ContentResolver.SCHEME_CONTENT.equals(u.getScheme()));
        synchronized (shared) { fresh = shared.size(); shared.addAll(got); }
        return !got.isEmpty();
    }
    private int fresh; // أول صورة لم تستلمها الصفحة بعد

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (receive(i)) call("__shared && window.__shared()");
    }

    private String nameOf(Uri u) {
        try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (RuntimeException ignored) { }
        return "صورة";
    }
    private void call(String js) { runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("window." + js, null); }); }
    private void saved(String error) { call("__saved(" + JSONObject.quote(error) + ")"); }
    private void toast(String m) { runOnUiThread(() -> Toast.makeText(this, m, Toast.LENGTH_LONG).show()); }

    private static boolean isPdf(String name) { return name.endsWith(".pdf"); }
    private static String mimeOf(String name) { return isPdf(name) ? "application/pdf" : "text/plain"; }
    private void copyTo(Uri u, String name) throws IOException {
        try (InputStream in = new FileInputStream(incoming); OutputStream out = getContentResolver().openOutputStream(u)) {
            if (out == null) throw new IOException();
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        }
        if (isPdf(name)) pdf = u;
        incoming.delete();
    }

    private final class Bridge {
        @JavascriptInterface public String shared() {
            JSONArray out = new JSONArray();
            synchronized (shared) {
                for (; fresh < shared.size(); fresh++) {
                    Uri u = shared.get(fresh);
                    String type = getContentResolver().getType(u);
                    try { out.put(new JSONObject().put("url", "/shared/" + fresh).put("name", nameOf(u)).put("type", type == null ? "image/*" : type)); }
                    catch (JSONException ignored) { }
                }
            }
            return out.toString();
        }
        @JavascriptInterface public void begin() {
            try { if (sink != null) sink.close(); } catch (IOException ignored) { }
            try { sink = new BufferedOutputStream(new FileOutputStream(incoming)); } catch (IOException e) { sink = null; }
        }
        @JavascriptInterface public boolean chunk(String b64) {
            try { sink.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (IOException | RuntimeException e) { return false; }
        }
        private void finish() throws IOException { if (sink == null) throw new IOException(); sink.close(); sink = null; }

        /** يفك صورة لا يعرفها المتصفح (HEIC مثلاً) إلى PNG، فلا يضيع منها شيء. */
        @JavascriptInterface public boolean decode() {
            try {
                finish();
                Bitmap b = Build.VERSION.SDK_INT >= 28
                    ? ImageDecoder.decodeBitmap(ImageDecoder.createSource(incoming), (d, info, src) -> {
                        d.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                        d.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
                    })
                    : BitmapFactory.decodeFile(incoming.getPath());
                if (b == null) return false;
                try (OutputStream o = new BufferedOutputStream(new FileOutputStream(decoded))) { return b.compress(Bitmap.CompressFormat.PNG, 100, o); }
                finally { b.recycle(); incoming.delete(); }
            } catch (IOException | RuntimeException | OutOfMemoryError e) { return false; }
        }

        @JavascriptInterface public boolean toDownloads() { return Build.VERSION.SDK_INT >= 29; }
        @JavascriptInterface public void save(String name) {
            try { finish(); } catch (IOException e) { saved("المساحة الفارغة في الجهاز لا تكفي."); return; }
            if (Build.VERSION.SDK_INT < 29) { // قبل أندرويد 10 يختار المستخدم مكان الحفظ، فلا نحتاج إذناً
                saving = name;
                runOnUiThread(() -> {
                    try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mimeOf(name)).putExtra(Intent.EXTRA_TITLE, name), SAVE); }
                    catch (RuntimeException e) { saved("لا يوجد تطبيق ملفات لحفظ الملف."); }
                });
                return;
            }
            ContentResolver r = getContentResolver();
            Uri u = null;
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(MediaStore.Downloads.MIME_TYPE, mimeOf(name));
                v.put(MediaStore.Downloads.IS_PENDING, 1);
                u = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) throw new IOException();
                copyTo(u, name);
                v.clear();
                v.put(MediaStore.Downloads.IS_PENDING, 0);
                r.update(u, v, null, null);
                saved("");
            } catch (IOException | RuntimeException e) {
                if (u != null) try { r.delete(u, null, null); } catch (RuntimeException ignored) { }
                saved("تعذر الحفظ في التنزيلات. تأكد من وجود مساحة فارغة.");
            }
        }
        @JavascriptInterface public void view() {
            open(new Intent(Intent.ACTION_VIEW).setDataAndType(pdf, "application/pdf"), "لا يوجد تطبيق لعرض ملفات PDF");
        }
        @JavascriptInterface public void share() {
            Intent i = new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, pdf);
            i.setClipData(ClipData.newRawUri("", pdf));
            open(Intent.createChooser(i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), null), "تعذرت المشاركة");
        }
        @JavascriptInterface public void shareText(String text) {
            open(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null), "النص طويل على المشاركة. احفظه ملفًا نصيًا");
        }
        private void open(Intent i, String error) {
            runOnUiThread(() -> { try { startActivity(i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)); } catch (RuntimeException e) { toast(error); } });
        }
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == SAVE) {
            if (result != RESULT_OK || data == null || data.getData() == null) { saved("لم يُحفظ الملف."); return; }
            Uri u = data.getData();
            new Thread(() -> { try { copyTo(u, saving); saved(""); } catch (IOException | RuntimeException e) { saved("تعذر الحفظ في هذا المكان."); } }).start();
        }
        if (code != PICK || picker == null) return;
        List<Uri> got = new ArrayList<>();
        if (result == RESULT_OK && data != null) {
            ClipData c = data.getClipData();
            if (c != null) for (int i = 0; i < c.getItemCount(); i++) got.add(c.getItemAt(i).getUri());
            else if (data.getData() != null) got.add(data.getData());
        }
        picker.onReceiveValue(got.isEmpty() ? null : got.toArray(new Uri[0]));
        picker = null;
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.__back ? window.__back() : false", r -> { if (!"true".equals(r)) moveTaskToBack(true); }); // تبقى الصور المختارة عند العودة
    }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
