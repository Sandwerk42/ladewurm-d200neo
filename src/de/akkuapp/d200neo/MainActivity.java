package de.akkuapp.d200neo;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import org.json.JSONObject;

/** Zeigt die Oberfläche aus assets/index.html und verbindet sie mit Bluetooth. */
public class MainActivity extends Activity implements ChargerLink.Listener, Updater.Listener {
    private static final int BLUETOOTH_REQUEST = 1;
    private static final int CAMERA_REQUEST = 2;
    // Eigene https-Adresse für die mitgelieferten Dateien, weil die Kamera eine sichere Seite verlangt.
    // Nie ändern: Daran hängen die gespeicherten Akkus.
    private static final String HOST = "akku-app.androidplatform.net";

    private WebView web;
    private ChargerLink link;
    private Updater updater;
    private PermissionRequest cameraRequest;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        link = new ChargerLink(this, this);
        updater = new Updater(this, this);
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setMediaPlaybackRequiresUserGesture(false);
        web.getSettings().setAllowFileAccess(false);
        web.setWebViewClient(new AssetClient());
        web.setWebChromeClient(new CameraClient());
        web.addJavascriptInterface(new Bridge(), "Ladegeraet");
        web.loadUrl("https://" + HOST + "/index.html");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(web);
    }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        web.evaluateJavascript("applyTheme()", null);
    }

    private void applyDark(boolean dark) {
        int ground = dark ? 0xff11161b : 0xffffffff;
        web.setBackgroundColor(ground);
        getWindow().setStatusBarColor(ground);
        getWindow().setNavigationBarColor(ground);
        // Auf hellem Grund brauchen die Symbole in den Systemleisten dunkle Farbe.
        getWindow().getDecorView().setSystemUiVisibility(dark ? 0
                : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("appBack()", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) finish();
            }
        });
    }

    @Override
    protected void onDestroy() {
        link.close();
        updater.close();
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onLinkEvent(String type, String value, String extra) {
        callPage("onLinkEvent", type, value, extra);
    }

    @Override
    public void onUpdate(String type, String value, String info) {
        callPage("onUpdate", type, value, info);
    }

    private void callPage(final String function, final String type, final String value, final String extra) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (isDestroyed()) return;
                web.evaluateJavascript(function + "(" + JSONObject.quote(type) + ","
                        + JSONObject.quote(value) + "," + JSONObject.quote(extra) + ")", null);
            }
        });
    }

    private String[] neededPermissions() {
        if (Build.VERSION.SDK_INT >= 31) {
            return new String[] {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT};
        }
        return new String[] {Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION};
    }

    private boolean hasPermissions() {
        for (String permission : neededPermissions()) {
            if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request == CAMERA_REQUEST) {
            answerCamera();
            return;
        }
        if (request != BLUETOOTH_REQUEST) return;
        if (hasPermissions()) link.scan();
        else onLinkEvent("error", "Ohne die Bluetooth-Erlaubnis kann die App das Ladegerät nicht finden.", "");
    }

    private void answerCamera() {
        if (cameraRequest == null) return;
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            cameraRequest.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            cameraRequest.deny();
        }
        cameraRequest = null;
    }

    private class CameraClient extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest request) {
            String[] wanted = request.getResources();
            if (wanted.length != 1 || !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(wanted[0])) {
                request.deny();
                return;
            }
            cameraRequest = request;
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) answerCamera();
            else requestPermissions(new String[] {Manifest.permission.CAMERA}, CAMERA_REQUEST);
        }
    }

    /** Liefert nur Dateien aus der App. Die Seite selbst kommt nicht ins Internet, das darf nur der Updater. */
    private class AssetClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String name = url.getLastPathSegment();
            if (HOST.equals(url.getHost()) && name != null) {
                String type = name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css" : "text/html";
                try {
                    return new WebResourceResponse(type, "utf-8", getAssets().open(name));
                } catch (IOException missing) {
                    // Unten als leere Antwort behandelt.
                }
            }
            return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return true;
        }
    }

    /** Aufrufe aus der Oberfläche. Sie kommen auf einem eigenen Thread an. */
    private class Bridge {
        @JavascriptInterface
        public void scan() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (hasPermissions()) link.scan();
                    else requestPermissions(neededPermissions(), BLUETOOTH_REQUEST);
                }
            });
        }

        @JavascriptInterface
        public boolean isNight() {
            return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                    == Configuration.UI_MODE_NIGHT_YES;
        }

        @JavascriptInterface
        public void setDark(final boolean dark) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    applyDark(dark);
                }
            });
        }

        @JavascriptInterface
        public void connect(final String address, final String name) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    link.connect(address, name);
                }
            });
        }

        @JavascriptInterface
        public void send(String hex) {
            String[] parts = hex.split(" ");
            final byte[] frame = new byte[parts.length];
            for (int i = 0; i < parts.length; i++) frame[i] = (byte) Integer.parseInt(parts[i], 16);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    link.send(frame);
                }
            });
        }

        @JavascriptInterface
        public void checkUpdate() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    updater.check();
                }
            });
        }

        @JavascriptInterface
        public void installUpdate() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    updater.install();
                }
            });
        }

        @JavascriptInterface
        public void print() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    PrintManager printer = (PrintManager) getSystemService(PRINT_SERVICE);
                    printer.print("Ladewurm", web.createPrintDocumentAdapter("Ladewurm"),
                            new PrintAttributes.Builder().build());
                }
            });
        }

        @JavascriptInterface
        public void close() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    link.close();
                }
            });
        }
    }
}
