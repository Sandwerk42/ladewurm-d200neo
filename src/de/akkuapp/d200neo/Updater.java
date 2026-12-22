package de.akkuapp.d200neo;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Holt neue Versionen aus dem Ordner download/ des GitHub-Repositorys. Es wird nur geladen, nie etwas gesendet.
 * Android installiert ein Update nur, wenn es mit demselben Schlüssel signiert ist, und fragt vorher nach.
 */
class Updater {
    interface Listener {
        /** type: none, available, progress, confirm, error. Fehlertexte sind Schlüssel aus texts.js, info ersetzt darin {0}. */
        void onUpdate(String type, String value, String info);
    }

    private static final String RELEASE = "https://raw.githubusercontent.com/Sandwerk42/ladewurm-d200neo/main/download/";
    private static final String INSTALL_RESULT = "de.akkuapp.d200neo.INSTALL_RESULT";
    private static final int MAX_INFO_BYTES = 20000;
    private static final int MAX_APK_BYTES = 30000000;
    private static final int NOT_EXPORTED = 4; // Context.RECEIVER_NOT_EXPORTED, gibt es erst ab Android 13.
    private static final int MUTABLE = 1 << 25; // PendingIntent.FLAG_MUTABLE, gibt es erst ab Android 12.

    /** Inhalt von version.json. */
    static class Release {
        final int code;
        final String name;
        final String sha256;
        final String json;

        Release(String json) throws JSONException {
            JSONObject info = new JSONObject(json);
            code = info.getInt("versionCode");
            name = info.getString("versionName");
            sha256 = info.getString("sha256");
            this.json = json;
        }
    }

    private final Activity activity;
    private final Listener listener;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private Release newest; // Nur auf dem worker benutzt.

    private final BroadcastReceiver installResult = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent result) {
            int status = result.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent question = result.getParcelableExtra(Intent.EXTRA_INTENT);
                listener.onUpdate("confirm", "", "");
                activity.startActivity(question);
            } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
                listener.onUpdate("error", "Das Update wurde abgebrochen.", "");
            } else if (status != PackageInstaller.STATUS_SUCCESS) {
                listener.onUpdate("error", "Android hat das Update nicht installiert: {0}",
                        "" + result.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            }
        }
    };

    Updater(Activity activity, Listener listener) {
        this.activity = activity;
        this.listener = listener;
        IntentFilter filter = new IntentFilter(INSTALL_RESULT);
        if (Build.VERSION.SDK_INT >= 33) activity.registerReceiver(installResult, filter, NOT_EXPORTED);
        else activity.registerReceiver(installResult, filter);
    }

    void close() {
        activity.unregisterReceiver(installResult);
        worker.shutdownNow();
    }

    void check() {
        worker.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    Release release = new Release(readText(RELEASE + "version.json"));
                    PackageInfo own = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
                    newest = release.code > own.versionCode ? release : null;
                    if (newest == null) listener.onUpdate("none", own.versionName, "");
                    else listener.onUpdate("available", release.name, release.json);
                } catch (IOException offline) {
                    listener.onUpdate("error", "Keine Verbindung zur Update-Seite.", "");
                } catch (JSONException | PackageManager.NameNotFoundException broken) {
                    listener.onUpdate("error", "Die Update-Seite liefert unlesbare Angaben.", "");
                }
            }
        });
    }

    void install() {
        worker.execute(new Runnable() {
            @Override
            public void run() {
                if (newest == null) return;
                File apk = new File(activity.getCacheDir(), "update.apk");
                try {
                    listener.onUpdate("progress", newest.name, "");
                    download(RELEASE + "ladewurm.apk", apk, newest.sha256);
                    handToAndroid(apk);
                } catch (IOException failed) {
                    listener.onUpdate("error", "Update nicht geladen: {0}", "" + failed.getMessage());
                } finally {
                    apk.delete();
                }
            }
        });
    }

    private void handToAndroid(File apk) throws IOException {
        PackageInstaller installer = activity.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params =
                new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        // Damit lehnt Android jede andere App ab.
        params.setAppPackageName(activity.getPackageName());
        int id = installer.createSession(params);
        PackageInstaller.Session session = installer.openSession(id);
        try {
            InputStream in = new FileInputStream(apk);
            OutputStream out = session.openWrite("ladewurm", 0, apk.length());
            try {
                copy(in, out, MAX_APK_BYTES);
                session.fsync(out);
            } finally {
                in.close();
                out.close();
            }
            Intent result = new Intent(INSTALL_RESULT).setPackage(activity.getPackageName());
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(activity, id, result, flags).getIntentSender());
        } finally {
            session.close();
        }
    }

    static String readText(String address) throws IOException {
        InputStream in = open(address);
        try {
            ByteArrayOutputStream text = new ByteArrayOutputStream();
            copy(in, text, MAX_INFO_BYTES);
            return text.toString("UTF-8");
        } finally {
            in.close();
        }
    }

    /** Lädt die Datei und verwirft sie, wenn die Prüfsumme nicht stimmt. */
    static void download(String address, File target, String sha256) throws IOException {
        InputStream in = open(address);
        try {
            OutputStream out = new FileOutputStream(target);
            try {
                copy(in, out, MAX_APK_BYTES);
            } finally {
                out.close();
            }
        } finally {
            in.close();
        }
        if (!sha256(target).equalsIgnoreCase(sha256)) {
            target.delete();
            throw new IOException("Die Datei passt nicht zur Prüfsumme. Bitte in ein paar Minuten noch einmal versuchen.");
        }
    }

    private static InputStream open(String address) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(10000);
        connection.setReadTimeout(20000);
        connection.setUseCaches(false);
        // Ohne eigene Angabe würde Android das Handymodell mitschicken.
        connection.setRequestProperty("User-Agent", "ladewurm");
        if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
        return connection.getInputStream();
    }

    private static void copy(InputStream in, OutputStream out, int limit) throws IOException {
        byte[] block = new byte[16384];
        int total = 0;
        for (int count = in.read(block); count >= 0; count = in.read(block)) {
            total += count;
            if (total > limit) throw new IOException("Die Datei ist zu groß.");
            out.write(block, 0, count);
        }
    }

    private static String sha256(File file) throws IOException {
        InputStream in = new FileInputStream(file);
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] block = new byte[16384];
            for (int count = in.read(block); count >= 0; count = in.read(block)) digest.update(block, 0, count);
            StringBuilder text = new StringBuilder();
            for (byte b : digest.digest()) text.append(String.format("%02x", b));
            return text.toString();
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IOException(impossible);
        } finally {
            in.close();
        }
    }
}
