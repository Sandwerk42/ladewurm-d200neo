package de.akkuapp.d200neo;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.Settings;
import android.util.Base64;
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
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;

/** Zeigt die Oberfläche aus assets/index.html und verbindet sie mit Bluetooth. */
public class MainActivity extends Activity implements Charger.Page, Updater.Listener {
    private static final int BLUETOOTH_REQUEST = 1;
    private static final int CAMERA_REQUEST = 2;
    private static final int SAVE_REQUEST = 3;
    private static final int OPEN_REQUEST = 4;
    private static final int NOTES_REQUEST = 5;
    private static final int MAX_FILE_BYTES = 500000;
    // Eigene https-Adresse für die mitgelieferten Dateien, weil die Kamera eine sichere Seite verlangt.
    // Nie ändern: Daran hängen die gespeicherten Akkus.
    private static final String HOST = "akku-app.androidplatform.net";

    private WebView web;
    private Charger charger;
    private boolean askedForNotes;
    private Updater updater;
    private PermissionRequest cameraRequest;
    private byte[] fileToSave = new byte[0];
    private boolean savingImage;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        charger = Charger.get(this);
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
    protected void onStart() {
        super.onStart();
        charger.attach(this);
        // In den Einstellungen könnte sich geändert haben, ob Meldungen erlaubt sind.
        web.evaluateJavascript("window.renderNotes && renderNotes()", null);
    }

    @Override
    protected void onStop() {
        charger.hidden();
        super.onStop();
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
        charger.detach(this);
        updater.close();
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onLinkEvent(String type, String value, String extra) {
        callPage("onLinkEvent", type, value, extra);
    }

    /** Fragt erst, wenn die Meldung gebraucht wird, und nur einmal je Programmstart. */
    @Override
    public void onRunStarted() {
        if (Build.VERSION.SDK_INT < 33 || askedForNotes) return;
        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return;
        askedForNotes = true;
        requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, NOTES_REQUEST);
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

    /** Android zeigt die Dateiauswahl. Die App sieht nur die Datei, die dort gewählt wurde. */
    private void chooseFile(String action, int request, String name, String type) {
        Intent intent = new Intent(action).addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(type);
        if (name != null) intent.putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(intent, request);
        } catch (ActivityNotFoundException missing) {
            onFileError(request);
        }
    }

    private void onFileError(int request) {
        callPage("onFile", "error", request == SAVE_REQUEST
                ? "Die Datei konnte nicht gespeichert werden." : "Die Datei konnte nicht gelesen werden.", "");
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        try {
            if (request == SAVE_REQUEST) {
                // Hat Android die App im Dateidialog beendet, ist der Inhalt weg. Dann lieber ein Fehler als eine leere Datei.
                if (fileToSave.length == 0) throw new IOException();
                OutputStream out = getContentResolver().openOutputStream(data.getData(), "wt");
                try {
                    out.write(fileToSave);
                } finally {
                    out.close();
                }
                callPage("onFile", "saved", savingImage ? "image" : "", "");
            } else if (request == OPEN_REQUEST) {
                callPage("onFile", "opened", readFile(data.getData()), "");
            }
        } catch (IOException | RuntimeException failed) {
            // Fremde Dateianbieter werfen auch SecurityException oder liefern keinen Datenstrom.
            onFileError(request);
        }
    }

    private String readFile(Uri file) throws IOException {
        InputStream in = getContentResolver().openInputStream(file);
        try {
            ByteArrayOutputStream text = new ByteArrayOutputStream();
            byte[] block = new byte[8192];
            for (int count = in.read(block); count >= 0; count = in.read(block)) {
                text.write(block, 0, count);
                if (text.size() > MAX_FILE_BYTES) throw new IOException("Die Datei ist zu groß.");
            }
            return text.toString("UTF-8");
        } finally {
            in.close();
        }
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
        if (hasPermissions()) charger.scan();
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
                    if (hasPermissions()) charger.scan();
                    else requestPermissions(neededPermissions(), BLUETOOTH_REQUEST);
                }
            });
        }

        @JavascriptInterface
        public String version() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (android.content.pm.PackageManager.NameNotFoundException e) {
                return "";
            }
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
                    charger.connect(address, name);
                }
            });
        }

        @JavascriptInterface
        public void send(String hex) {
            final byte[] frame = ChargerLink.bytes(hex);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    charger.send(frame);
                }
            });
        }

        @JavascriptInterface
        public void setNotes(final String texts) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    charger.setTexts(texts);
                }
            });
        }

        /** finish ist die geschätzte Uhrzeit in Millisekunden oder 0. Als Text, weil JavaScript nur Kommazahlen kennt. */
        @JavascriptInterface
        public void setRunInfo(String side, final String label, final String finish, final String limitMah, final boolean ownLimit, final String highMv, final String jumpMv, final String driftMv) {
            final int number = side.equals("A") ? 0 : 1;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    charger.setRunInfo(number, label, Long.parseLong(finish), Integer.parseInt(limitMah), ownLimit,
                            Integer.parseInt(highMv), Integer.parseInt(jumpMv), Integer.parseInt(driftMv));
                }
            });
        }

        /** Messpunkte des letzten Vorgangs, auch aus der Zeit im Hintergrund. */
        @JavascriptInterface
        public String history(String side) {
            return charger.history(side.equals("A") ? 0 : 1);
        }

        @JavascriptInterface
        public boolean notesAllowed() {
            return charger.notesAllowed();
        }

        /** true, wenn Android die App im Hintergrund nicht einschränkt. */
        @JavascriptInterface
        public boolean batteryFree() {
            return ((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName());
        }

        /** Öffnet die Android-Einstellungen dieser App: notes für Meldungen, sonst die allgemeine Seite mit „Akku“. */
        @JavascriptInterface
        public void openSettings(String page) {
            Intent intent = page.equals("notes")
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null));
            startActivity(intent);
        }

        @JavascriptInterface
        public void saveFile(final String name, final String text) {
            save(name, text.getBytes(StandardCharsets.UTF_8), "text/plain");
        }

        /** Speichert ein PNG-Bild, der Inhalt kommt als Base64. */
        @JavascriptInterface
        public void saveImage(String name, String base64) {
            save(name, Base64.decode(base64, Base64.DEFAULT), "image/png");
        }

        private void save(final String name, final byte[] content, final String type) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    fileToSave = content;
                    savingImage = type.startsWith("image/");
                    chooseFile(Intent.ACTION_CREATE_DOCUMENT, SAVE_REQUEST, name, type);
                }
            });
        }

        @JavascriptInterface
        public void openFile() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    chooseFile(Intent.ACTION_OPEN_DOCUMENT, OPEN_REQUEST, null, "text/plain");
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
                    charger.disconnect();
                }
            });
        }
    }
}
