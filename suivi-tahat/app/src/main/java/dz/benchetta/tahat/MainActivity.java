package dz.benchetta.tahat;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

/** Position du navire (AIS) et suivi officiel du conteneur, dans trois onglets. */
public class MainActivity extends Activity {
    private static final String[] TABS = {"Carte", "Navire", "Conteneur"};
    private static final int NAVY = 0xFF04246A;

    private SharedPreferences prefs;
    private final WebView[] webs = new WebView[TABS.length];
    private final Button[] tabs = new Button[TABS.length];
    private final boolean[] loading = new boolean[TABS.length];
    private TextView title;
    private ProgressBar progress;
    private int current;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("suivi", MODE_PRIVATE);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);

        LinearLayout header = new LinearLayout(this);
        header.setBackgroundColor(NAVY);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(16), dp(6), dp(4), dp(6));
        title = new TextView(this);
        title.setTextColor(Color.WHITE);
        title.setTextSize(16);
        header.addView(title, new LinearLayout.LayoutParams(0, -2, 1));
        header.addView(icon("↻", "Actualiser", v -> load(current)));
        header.addView(icon("↗", "Ouvrir dans le navigateur", v -> openExternal(Uri.parse(url(current)))));
        header.addView(icon("✎", "Modifier les numéros", v -> edit()));
        root.addView(header);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(true);
        root.addView(progress, new LinearLayout.LayoutParams(-1, dp(4)));

        FrameLayout pages = new FrameLayout(this);
        root.addView(pages, new LinearLayout.LayoutParams(-1, 0, 1));

        LinearLayout bar = new LinearLayout(this);
        bar.setBackgroundColor(NAVY);
        for (int i = 0; i < TABS.length; i++) {
            final int tab = i;
            tabs[i] = new Button(this, null, android.R.attr.borderlessButtonStyle);
            tabs[i].setText(TABS[i]);
            tabs[i].setAllCaps(false);
            tabs[i].setTextSize(15);
            tabs[i].setOnClickListener(v -> show(tab));
            bar.addView(tabs[i], new LinearLayout.LayoutParams(0, dp(56), 1));
            webs[i] = web(tab);
            pages.addView(webs[i], new FrameLayout.LayoutParams(-1, -1));
        }
        root.addView(bar);
        setContentView(root);

        refreshTitle();
        show(state == null ? 0 : state.getInt("tab"));
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putInt("tab", current);
    }

    private String ship() { return prefs.getString("ship", "TAHAT"); }
    private String imo() { return prefs.getString("imo", "9459125"); }
    private String mmsi() { return prefs.getString("mmsi", "605136720"); }
    private String container() { return prefs.getString("container", "CMAU4982451"); }

    private String url(int tab) {
        switch (tab) {
            case 0: return "https://www.marinetraffic.com/en/ais/details/ships/mmsi:" + mmsi();
            case 1: return "https://www.vesselfinder.com/vessels/details/" + imo();
            default: return "https://www.cma-cgm.com/ebusiness/tracking/search?SearchBy=Container&Reference="
                    + container() + "&search=Search";
        }
    }

    private void load(int tab) {
        if (tab == 0) {
            // Module de carte VesselFinder prévu pour l'intégration : il se centre sur le MMSI
            String html = "<!doctype html><meta name=viewport content='width=device-width,initial-scale=1'>"
                    + "<style>html,body{margin:0;height:100%}iframe{position:fixed;top:0;left:0;"
                    + "width:100%!important;height:100%!important;border:0}</style><body>"
                    + "<script>var width='100%',height='600',names=true,show_track=true,mmsi='" + mmsi() + "';</script>"
                    + "<script src='https://www.vesselfinder.com/aismap.js'"
                    + " onerror=\"document.body.innerHTML='" + message() + "'\"></script>";
            webs[0].loadDataWithBaseURL("https://appassets.androidplatform.net/", html, "text/html", "UTF-8", null);
        } else {
            webs[tab].loadUrl(url(tab));
        }
    }

    private static String message() {
        return "<p style=&quot;font:17px sans-serif;padding:32px;text-align:center&quot;>"
                + "Page inaccessible. Vérifiez la connexion, puis touchez ↻ pour réessayer"
                + " ou ↗ pour ouvrir dans le navigateur.</p>";
    }

    private void show(int tab) {
        current = tab;
        for (int i = 0; i < webs.length; i++) {
            webs[i].setVisibility(i == tab ? View.VISIBLE : View.GONE);
            tabs[i].setTextColor(i == tab ? Color.WHITE : 0xFFA9B8DC);
            tabs[i].setSelected(i == tab);
        }
        if (webs[tab].getUrl() == null) load(tab);
        refreshProgress();
    }

    private void refreshProgress() {
        progress.setVisibility(loading[current] ? View.VISIBLE : View.INVISIBLE);
    }

    private void refreshTitle() {
        title.setText(ship() + "\n" + container());
    }

    private WebView web(int tab) {
        WebView web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String scheme = r.getUrl().getScheme();
                if ("https".equals(scheme) || "http".equals(scheme) || !r.isForMainFrame()) return false;
                if (r.hasGesture() && ("tel".equals(scheme) || "mailto".equals(scheme))) openExternal(r.getUrl());
                return true;
            }

            @Override
            public void onPageStarted(WebView v, String u, Bitmap icon) {
                loading[tab] = true;
                refreshProgress();
            }

            @Override
            public void onPageFinished(WebView v, String u) {
                loading[tab] = false;
                refreshProgress();
            }

            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) {
                    v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'>"
                            + message().replace("&quot;", "\""), "text/html", "UTF-8", null);
                }
            }
        });
        return web;
    }

    private void edit() {
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(dp(24), dp(12), dp(24), 0);
        EditText container = field(form, "N° de conteneur", container(), false);
        EditText ship = field(form, "Nom du navire", ship(), false);
        EditText imo = field(form, "IMO (7 chiffres)", imo(), true);
        EditText mmsi = field(form, "MMSI (9 chiffres)", mmsi(), true);
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Numéros à suivre")
                .setView(form)
                .setNegativeButton("Annuler", null)
                .setPositiveButton("Enregistrer", null)
                .create();
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String c = text(container).toUpperCase(java.util.Locale.ROOT).replaceAll("[\\s-]", "");
            boolean ok = check(container, c.matches("[A-Z]{4}[0-9]{7}"), "4 lettres et 7 chiffres")
                    & check(ship, !text(ship).isEmpty(), "Nom requis")
                    & check(imo, text(imo).matches("[0-9]{7}"), "7 chiffres")
                    & check(mmsi, text(mmsi).matches("[0-9]{9}"), "9 chiffres");
            if (!ok) return;
            prefs.edit().putString("container", c).putString("ship", text(ship))
                    .putString("imo", text(imo)).putString("mmsi", text(mmsi)).apply();
            refreshTitle();
            for (int i = 0; i < webs.length; i++) load(i);
            dialog.dismiss();
        });
    }

    private EditText field(LinearLayout form, String label, String value, boolean number) {
        TextView t = new TextView(this);
        t.setText(label);
        form.addView(t);
        EditText e = new EditText(this);
        e.setSingleLine();
        e.setInputType(number ? InputType.TYPE_CLASS_NUMBER
                : InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
        e.setText(value);
        e.setContentDescription(label);
        form.addView(e);
        return e;
    }

    private static String text(EditText e) { return e.getText().toString().trim(); }

    private static boolean check(EditText e, boolean ok, String error) {
        e.setError(ok ? null : error);
        return ok;
    }

    private Button icon(String symbol, String label, View.OnClickListener click) {
        Button b = new Button(this, null, android.R.attr.borderlessButtonStyle);
        b.setText(symbol);
        b.setTextColor(Color.WHITE);
        b.setTextSize(22);
        b.setPadding(0, 0, 0, 0);
        b.setMinWidth(0);
        b.setMinimumWidth(0);
        b.setContentDescription(label);
        b.setTooltipText(label);
        b.setOnClickListener(click);
        b.setLayoutParams(new LinearLayout.LayoutParams(dp(48), dp(48)));
        return b;
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Aucune application pour ouvrir ce lien", Toast.LENGTH_SHORT).show();
        }
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    @Override
    public void onBackPressed() {
        if (current != 0 && webs[current].canGoBack()) webs[current].goBack();
        else if (current != 0) show(0);
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        for (WebView w : webs) w.destroy();
        super.onDestroy();
    }
}
