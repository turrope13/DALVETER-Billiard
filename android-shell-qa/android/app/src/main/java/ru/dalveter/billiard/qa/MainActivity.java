package ru.dalveter.billiard.qa;

import android.annotation.TargetApi;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.Bitmap;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.webkit.ServiceWorkerClientCompat;
import androidx.webkit.ServiceWorkerControllerCompat;
import androidx.webkit.ServiceWorkerWebSettingsCompat;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewFeature;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/** Bundle-only QA harness. No profile bridge, native JS evaluation, external
 * intent, network permission, or generic document/file access. */
public final class MainActivity extends Activity {
    private static final String CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
            + "img-src 'self' data: blob:; font-src 'self'; worker-src 'self'; connect-src 'none'; "
            + "media-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; "
            + "base-uri 'none'; form-action 'none'; manifest-src 'self'";
    private static final int BACKGROUND = Color.rgb(16, 20, 18);
    private FrameLayout root;
    private WebView web;
    private Runnable backUnregister;
    private AlertDialog backDialog;
    private boolean destroyed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        root.setBackgroundColor(BACKGROUND);
        installInsets();
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) backUnregister = Back33.install(this);
        openBundledGame();
    }

    private void installInsets() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                Insets area = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(area.left, area.top, area.right, area.bottom);
                return insets;
            });
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
                return insets;
            });
        }
        root.requestApplyInsets();
    }

    private static Map<String, String> responseHeaders(boolean html) {
        Map<String, String> h = new LinkedHashMap<>();
        h.put("Cache-Control", "no-store");
        h.put("X-Content-Type-Options", "nosniff");
        h.put("Referrer-Policy", "no-referrer");
        if (html) h.put("Content-Security-Policy", CSP);
        return h;
    }

    private static WebResourceResponse reject(int code) {
        String reason = code == 403 ? "Forbidden" : code == 500 ? "Unavailable" : "Not Found";
        return new WebResourceResponse("text/plain", "UTF-8", code, reason, responseHeaders(false),
                new ByteArrayInputStream(new byte[0]));
    }

    private static String charset(String mime) {
        return mime.startsWith("text/") || mime.endsWith("+xml") || mime.endsWith("+json") || mime.equals("application/json")
                ? "UTF-8" : null;
    }

    private WebViewAssetLoader makeLoader() {
        final AssetManager assets = getApplicationContext().getAssets();
        return new WebViewAssetLoader.Builder().setHttpAllowed(false)
                .addPathHandler(LocalRoute.MOUNT, path -> {
                    String mime = VerifiedAssets.MIME.get(path);
                    if (mime == null) return reject(404);
                    try {
                        InputStream stream = assets.open("billiard/" + path, AssetManager.ACCESS_STREAMING);
                        return new WebResourceResponse(mime, charset(mime), 200, "OK",
                                responseHeaders("text/html".equals(mime)), stream);
                    } catch (IOException | RuntimeException error) { return reject(500); }
                }).build();
    }

    /** Native bundle must not use a Service Worker. The dedicated module AI
     * Worker is independent. Deny any service-worker request if the provider
     * supports the interception API. The manifest still has no INTERNET. */
    private static void blockServiceWorkerRoutes() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)) return;
        ServiceWorkerControllerCompat sw = ServiceWorkerControllerCompat.getInstance();
        ServiceWorkerWebSettingsCompat settings = sw.getServiceWorkerWebSettings();
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BLOCK_NETWORK_LOADS)) settings.setBlockNetworkLoads(true);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_CONTENT_ACCESS)) settings.setAllowContentAccess(false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_FILE_ACCESS)) settings.setAllowFileAccess(false);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_SHOULD_INTERCEPT_REQUEST)) {
            sw.setServiceWorkerClient(new ServiceWorkerClientCompat() {
                @Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request) { return reject(403); }
            });
        }
    }

    private void openBundledGame() {
        if (destroyed) return;
        removeWeb();
        root.removeAllViews();
        try {
            final WebViewAssetLoader loader = makeLoader();
            final WebView w = new WebView(this);
            web = w;
            w.setBackgroundColor(BACKGROUND);
            WebView.setWebContentsDebuggingEnabled(false);
            WebSettings s = w.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setAllowFileAccess(false);
            s.setAllowContentAccess(false);
            s.setAllowFileAccessFromFileURLs(false);
            s.setAllowUniversalAccessFromFileURLs(false);
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            s.setSupportMultipleWindows(false);
            s.setJavaScriptCanOpenWindowsAutomatically(false);
            s.setGeolocationEnabled(false);
            s.setMediaPlaybackRequiresUserGesture(true);
            s.setCacheMode(WebSettings.LOAD_NO_CACHE);
            CookieManager.getInstance().setAcceptCookie(false);
            CookieManager.getInstance().setAcceptThirdPartyCookies(w, false);
            blockServiceWorkerRoutes();
            w.setWebViewClient(new WebViewClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                    if (req == null || req.getUrl() == null) return reject(403);
                    Uri uri = req.getUrl();
                    if (LocalRoute.assetName(req.getMethod(), uri.toString(), VerifiedAssets.MIME) == null) return reject(403);
                    // Guard before the AndroidX loader; never return null and allow
                    // normal WebView/network resolution for unexpected URLs.
                    try {
                        WebResourceResponse r = loader.shouldInterceptRequest(uri);
                        return r != null ? r : reject(404);
                    } catch (RuntimeException error) { return reject(500); }
                }
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                    return req == null || req.getUrl() == null || !LocalRoute.allowNavigation(req.getMethod(), req.getUrl().toString(), req.isForMainFrame());
                }
                @SuppressWarnings("deprecation")
                @Override public boolean shouldOverrideUrlLoading(WebView v, String url) { return true; }
                @Override public void onPageStarted(WebView v, String url, Bitmap icon) {
                    if (!LocalRoute.ENTRY.equals(url)) failCurrent(v, "Недопустимый адрес страницы.");
                }
                @Override public void onReceivedSslError(WebView v, SslErrorHandler handler, SslError error) {
                    handler.cancel();
                    failCurrent(v, "Защищённая локальная страница недоступна.");
                }
                @Override public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                    if (request.isForMainFrame()) failCurrent(v, "Не удалось открыть встроенную игру.");
                }
                @Override public void onReceivedHttpError(WebView v, WebResourceRequest request, WebResourceResponse error) {
                    if (request.isForMainFrame()) failCurrent(v, "Встроенные файлы игры недоступны.");
                }
                @TargetApi(26)
                @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                    if (v == web) showFailure("Процесс графики остановлен. Незавершённая партия не сохраняется.");
                    else v.destroy();
                    return true;
                }
            });
            w.setWebChromeClient(new WebChromeClient() {
                @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
                @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) { callback.invoke(origin, false, false); }
                @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean gesture, Message result) { return false; }
                @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                    // No generic picker/URI authority. A later narrowly scoped SAF
                    // adapter must be separately reviewed and explicitly integrated.
                    callback.onReceiveValue(null);
                    Toast.makeText(MainActivity.this, "Перенос профиля пока недоступен в Android QA.", Toast.LENGTH_SHORT).show();
                    return true;
                }
            });
            w.setDownloadListener((url, agent, disposition, mime, size) ->
                    Toast.makeText(this, "Загрузка файлов пока недоступна в Android QA.", Toast.LENGTH_SHORT).show());
            root.addView(w, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            // Fixed literal trusted destination only; never use launcher intent data.
            w.loadUrl(LocalRoute.ENTRY);
        } catch (RuntimeException failure) {
            showFailure("Android WebView недоступен. Проверьте системный компонент WebView.");
        }
    }

    private void failCurrent(WebView expected, String message) {
        if (web != expected || destroyed) return;
        expected.stopLoading();
        showFailure(message);
    }

    private void showFailure(String message) {
        if (destroyed) return;
        removeWeb();
        root.removeAllViews();
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setGravity(Gravity.CENTER);
        int pad = Math.round(24 * getResources().getDisplayMetrics().density);
        panel.setPadding(pad, pad, pad, pad);
        TextView text = new TextView(this);
        text.setText(message);
        text.setTextColor(Color.WHITE);
        text.setGravity(Gravity.CENTER);
        text.setTextSize(17);
        text.setTypeface(Typeface.DEFAULT);
        panel.addView(text, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        Button retry = new Button(this);
        retry.setText("Повторить");
        retry.setOnClickListener(v -> openBundledGame());
        panel.addView(retry);
        root.addView(panel, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void removeWeb() {
        WebView old = web;
        web = null;
        if (old != null) {
            root.removeView(old);
            old.destroy();
        }
    }

    @Override protected void onPause() {
        if (web != null) { web.onPause(); web.pauseTimers(); }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        if (web != null) { web.resumeTimers(); web.onResume(); }
    }

    // QA Back only: confirmation before exiting rather than fake web history.
    // In-phase menu/substate navigation is a later native lifecycle gate.
    private void confirmExit() {
        if (destroyed || isFinishing() || backDialog != null && backDialog.isShowing()) return;
        backDialog = new AlertDialog.Builder(this).setTitle("Закрыть игру?")
                .setMessage("Незавершённая партия не сохраняется.")
                .setNegativeButton("Остаться", (d, which) -> {})
                .setPositiveButton("Закрыть", (d, which) -> finish()).create();
        backDialog.show();
    }
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { confirmExit(); }

    @TargetApi(33)
    private static final class Back33 {
        static Runnable install(MainActivity a) {
            android.window.OnBackInvokedDispatcher dispatcher = a.getOnBackInvokedDispatcher();
            android.window.OnBackInvokedCallback callback = a::confirmExit;
            dispatcher.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
            return () -> dispatcher.unregisterOnBackInvokedCallback(callback);
        }
    }
    @Override protected void onDestroy() {
        destroyed = true;
        if (backUnregister != null) backUnregister.run();
        if (backDialog != null) backDialog.dismiss();
        removeWeb();
        super.onDestroy();
    }
}
