package de.akkuapp.d200neo;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.text.format.DateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Verbindung und Meldungen. Gehört zur ganzen App und nicht zum Fenster, damit ein laufender Vorgang auch dann
 * überwacht bleibt, wenn das Fenster geschlossen ist. Läuft komplett auf dem Hauptthread.
 */
class Charger implements ChargerLink.Listener, RunWatch.Output {
    interface Page extends ChargerLink.Listener {
        void onRunStarted();
    }

    static final int RUN_NOTE = 1;
    private static final int LOST_NOTE = 2;
    private static final int REMIND_NOTE = 3;
    private static final int RESULT_NOTE = 10; // plus Nummer der Seite
    private static final int DRIFT_NOTE = 20; // plus Nummer der Seite
    private static final String RUN_CHANNEL = "run";
    private static final String RESULT_CHANNEL = "result";
    private static final String REMIND_CHANNEL = "remind";
    private static final long TICK_MS = 5000;
    private static final long WAKE_MS = 60000;

    @SuppressLint("StaticFieldLeak") // Hält nur den Kontext der App.
    private static Charger instance;

    static Charger get(Context context) {
        if (instance == null) instance = new Charger(context.getApplicationContext());
        return instance;
    }

    private final Context context;
    private final ChargerLink link;
    private final RunWatch watch = new RunWatch(this);
    private final Handler main = new Handler(Looper.getMainLooper());
    private final NotificationManager notes;
    private final SharedPreferences memory;
    private final PowerManager.WakeLock wake;
    private final String[] labels = {"", ""};
    private final long[] finishAt = {0, 0};
    /** Wann zuletzt ans Nachsehen erinnert wurde oder der Vorgang begonnen hat. */
    private long remindedAt;
    private JSONObject texts = new JSONObject();
    private Page page;
    private boolean visible;
    private boolean connected;
    private String deviceName = "";

    private Charger(Context context) {
        this.context = context;
        link = new ChargerLink(context, this);
        notes = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        memory = context.getSharedPreferences("meldungen", Context.MODE_PRIVATE);
        wake = ((PowerManager) context.getSystemService(Context.POWER_SERVICE))
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Ladewurm:Vorgang");
        wake.setReferenceCounted(false);
        readTexts(memory.getString("texts", "{}"));
    }

    // ---------- Aufrufe aus dem Fenster ----------

    void attach(Page page) {
        this.page = page;
        visible = true;
        if (watch.anyRunning()) keepAlive();
    }

    void hidden() {
        visible = false;
    }

    /** Das Fenster ist weg. Ohne laufenden Vorgang braucht niemand mehr die Verbindung. */
    void detach(Page old) {
        if (page != old) return;
        page = null;
        visible = false;
        if (!watch.anyRunning() || !watching()) disconnect();
    }

    void scan() {
        if (connected) {
            // Das Fenster ist neu, die Verbindung besteht aber noch.
            if (page != null) page.onLinkEvent("ready", deviceName, "");
            return;
        }
        watch.holdRetry(now());
        link.scan();
    }

    void connect(String address, String name) {
        watch.holdRetry(now());
        link.connect(address, name);
    }

    @Override
    public void send(byte[] frame) {
        watch.onSent(frame, now());
        link.send(frame);
    }

    void disconnect() {
        connected = false;
        watch.forget();
        link.close();
    }

    /** Alle Texte der Meldungen in der gewählten Sprache. Sie müssen einen Neustart durch Android überstehen. */
    void setTexts(String json) {
        int before = remindMinutes();
        memory.edit().putString("texts", json).apply();
        readTexts(json);
        // Neuer Abstand mitten im Vorgang: ab jetzt zählen, sonst käme sofort eine Erinnerung.
        if (remindMinutes() != before) remindedAt = now();
        if (!watching()) stopKeepingAlive();
        else if (watch.anyRunning()) keepAlive();
    }

    void setRunInfo(int side, String label, long finish, int limitMah, boolean ownLimit, int highMv, int jumpMv, int driftMv) {
        watch.sides[side].limitMah = limitMah;
        watch.sides[side].ownLimit = ownLimit;
        watch.sides[side].highMv = highMv;
        watch.sides[side].jumpMv = jumpMv;
        watch.sides[side].driftMv = driftMv;
        labels[side] = label;
        finishAt[side] = finish;
        if (watch.guardsLimit()) keepAlive();
    }

    String history(int side) {
        return watch.history(side);
    }

    boolean notesAllowed() {
        return notes.areNotificationsEnabled();
    }

    // ---------- Verbindung ----------

    @Override
    public void onLinkEvent(String type, String value, String extra) {
        if (type.equals("ready")) {
            connected = true;
            deviceName = value;
            watch.onReady(now());
        } else if (type.equals("error")) {
            connected = false;
            watch.onDisconnected(now());
        } else if (type.equals("data")) {
            watch.onData(ChargerLink.bytes(value), now());
        }
        if (page != null) page.onLinkEvent(type, value, extra);
    }

    @Override
    public void reconnect() {
        connected = false;
        link.reconnect();
    }

    // ---------- Laufende Vorgänge ----------

    // Zählt im Unterschied zu uptimeMillis() auch weiter, während das Handy schläft.
    private static long now() {
        return SystemClock.elapsedRealtime();
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            watch.tick(now());
            if (!watch.anyRunning()) return;
            keepAwake();
            if (watching()) post(RUN_NOTE, runNote());
            remind();
            main.postDelayed(this, TICK_MS);
        }
    };

    private int remindMinutes() {
        return enabled() ? texts.optInt("remindMinutes", 0) : 0;
    }

    /** Erinnert in festen Abständen ans Nachsehen. Fehlt die Verbindung, gibt es dafür eine eigene Meldung. */
    private void remind() {
        int minutes = remindMinutes();
        if (minutes <= 0 || watch.isLost() || now() - remindedAt < minutes * 60000L) return;
        remindedAt = now();
        // Zuerst weg damit, sonst meldet sich Android bei derselben Nummer womöglich nicht noch einmal.
        notes.cancel(REMIND_NOTE);
        String values = runLines(true);
        post(REMIND_NOTE, note(REMIND_CHANNEL).setContentTitle(text("remind")).setContentText(values)
                .setStyle(new Notification.BigTextStyle().bigText(values)).setAutoCancel(true).build());
    }

    /** Läuft von selbst ab, falls die App hängen bleibt. */
    private void keepAwake() {
        if (watching()) wake.acquire(WAKE_MS);
    }

    private void keepAlive() {
        if (!watching()) return;
        keepAwake();
        try {
            context.startService(new Intent(context, RunService.class).setAction("run"));
        } catch (IllegalStateException inBackground) {
            // Android erlaubt den Start nur bei sichtbarer App. attach() versucht es erneut.
        }
    }

    private void stopKeepingAlive() {
        context.stopService(new Intent(context, RunService.class));
        notes.cancel(RUN_NOTE);
        if (wake.isHeld()) wake.release();
    }

    @Override
    public void started(int side) {
        notes.cancel(RESULT_NOTE + side);
        notes.cancel(DRIFT_NOTE + side);
        // Läuft die andere Seite schon, bleibt deren Abstand.
        if (!watch.sides[1 - side].running) remindedAt = now();
        main.removeCallbacks(tick);
        main.postDelayed(tick, TICK_MS);
        keepAlive();
        if (page != null && enabled()) page.onRunStarted();
    }

    @Override
    public void ended(int side, int how, int errorCode) {
        String label = label(side);
        labels[side] = "";
        finishAt[side] = 0;
        if (how == RunWatch.STOPPED) {
            // Bei sichtbarer App hat jemand selbst gestoppt oder sieht den Grund dort. Sonst war es die App, etwa bei losem Stecker.
            if (!visible) result(RESULT_NOTE + side, fill(text("stopped"), label), text("look"));
            return;
        }
        if (how == RunWatch.LIMIT || how == RunWatch.OWN_LIMIT || how == RunWatch.VOLTAGE) {
            String reason = how == RunWatch.LIMIT ? "limit" : how == RunWatch.OWN_LIMIT ? "ownLimit" : "voltage";
            String mah = "" + watch.sides[side].mah;
            result(RESULT_NOTE + side, fill(text("stopped"), label), fill(text(reason + "Text"), mah));
            if (page != null) page.onLinkEvent(reason, side == 0 ? "A" : "B", mah);
            return;
        }
        RunWatch.Side values = watch.sides[side];
        String amount = fill(text("amount"), "" + values.mah, String.format(Locale.ROOT, "%d:%02d", values.seconds / 3600, values.seconds / 60 % 60));
        if (how == RunWatch.DONE) {
            result(RESULT_NOTE + side, fill(text("done"), label), amount);
        } else if (how == RunWatch.ERROR) {
            JSONObject errors = texts.optJSONObject("errors");
            String reason = errors == null ? "" : errors.optString("" + errorCode, "");
            result(RESULT_NOTE + side, fill(text("error"), label), (reason.isEmpty() ? fill(text("errorCode"), "" + errorCode) : reason) + ". " + text("look"));
        } else {
            result(RESULT_NOTE + side, fill(text("ended"), label), text("endedText"));
        }
    }

    @Override
    public void stopFailed(int side) {
        result(RESULT_NOTE + side, label(side), text("stopFailed"));
        if (page != null) page.onLinkEvent("stopFailed", side == 0 ? "A" : "B", "");
    }

    @Override
    public void drifted(int side, int fromMv, int toMv, int cell) {
        String body = fill(text("driftText"), "" + fromMv, "" + toMv);
        if (cell > 0) body += " " + fill(text("driftCell"), "" + cell);
        result(DRIFT_NOTE + side, fill(text("drift"), label(side)), body + " " + text("driftAdvice"));
        if (page != null) page.onLinkEvent("drift", side == 0 ? "A" : "B", fromMv + "," + toMv + "," + cell);
    }

    @Override
    public void lost() {
        result(LOST_NOTE, text("lost"), text("lostText"));
    }

    @Override
    public void back() {
        notes.cancel(LOST_NOTE);
    }

    @Override
    public void idle() {
        main.removeCallbacks(tick);
        notes.cancel(REMIND_NOTE);
        stopKeepingAlive();
        // Ohne Fenster hätte die Verbindung keinen Zweck mehr und würde nur andere Apps aussperren.
        if (page == null) main.post(new Runnable() {
            @Override
            public void run() {
                if (page == null && !watch.anyRunning()) disconnect();
            }
        });
    }

    // ---------- Meldungen ----------

    private void readTexts(String json) {
        try {
            texts = new JSONObject(json);
        } catch (JSONException broken) {
            texts = new JSONObject();
        }
        watch.freeKeys = texts.optBoolean("freeKeys", false);
        if (texts.length() == 0) return;
        // Vorhandene Kanäle bekommen so nur den neuen Namen, eigene Einstellungen bleiben.
        addChannel(RUN_CHANNEL, text("runChannel"), NotificationManager.IMPORTANCE_LOW);
        addChannel(RESULT_CHANNEL, text("resultChannel"), NotificationManager.IMPORTANCE_HIGH);
        addChannel(REMIND_CHANNEL, text("remind"), NotificationManager.IMPORTANCE_HIGH);
    }

    private void addChannel(String id, String name, int importance) {
        // Gleich nach einem Update sind noch die Texte der alten Version gespeichert, darin fehlen neue Namen.
        // Android bricht bei einem Kanal ohne Namen die App ab. Das Fenster schickt die neuen Texte beim Öffnen.
        if (name.isEmpty()) return;
        NotificationChannel channel = new NotificationChannel(id, name, importance);
        if (importance == NotificationManager.IMPORTANCE_HIGH) channel.enableVibration(true);
        notes.createNotificationChannel(channel);
    }

    private boolean enabled() {
        return texts.optBoolean("on", false);
    }

    /** Ohne Meldungen läuft die Überwachung nur weiter, wenn die App bei Lademenge oder Spannung selbst stoppen muss. */
    private boolean watching() {
        return enabled() || watch.guardsLimit();
    }

    private String text(String key) {
        return texts.optString(key, "");
    }

    private static String fill(String pattern, String... values) {
        for (int i = 0; i < values.length; i++) pattern = pattern.replace("{" + i + "}", values[i]);
        return pattern;
    }

    private String label(int side) {
        String name = fill(text("side"), side == 0 ? "A" : "B");
        return labels[side].isEmpty() ? name : name + ", " + labels[side];
    }

    private Notification.Builder note(String channel) {
        Intent open = new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return new Notification.Builder(context, channel).setSmallIcon(R.drawable.icon_note).setColor(0xffa8481f)
                .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE));
    }

    /** Je laufende Seite eine Zeile, mit Lademenge oder mit geschätztem Ende. */
    private String runLines(boolean amount) {
        StringBuilder lines = new StringBuilder();
        Locale locale = "de".equals(text("language")) ? Locale.GERMANY : Locale.ENGLISH;
        for (int i = 0; i < 2; i++) {
            RunWatch.Side side = watch.sides[i];
            if (!side.running) continue;
            if (lines.length() > 0) lines.append('\n');
            lines.append(label(i));
            if (watch.isLost()) continue;
            lines.append(String.format(locale, ": %.2f V, %.1f A", side.millivolts / 1000.0, side.milliamps / 1000.0));
            if (amount) lines.append(", ").append(side.mah).append(" mAh");
            else if (finishAt[i] > System.currentTimeMillis()) {
                lines.append(", ").append(fill(text("finish"), DateFormat.getTimeFormat(context).format(new Date(finishAt[i]))));
            }
        }
        return lines.toString();
    }

    Notification runNote() {
        String lines = runLines(false);
        return note(RUN_CHANNEL).setContentTitle(text(watch.isLost() ? "searching" : "running")).setContentText(lines)
                .setStyle(new Notification.BigTextStyle().bigText(lines)).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).build();
    }

    private void result(int id, String title, String body) {
        if (!enabled()) return;
        post(id, note(RESULT_CHANNEL).setContentTitle(title).setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body)).setAutoCancel(true).build());
    }

    private void post(int id, Notification note) {
        notes.notify(id, note);
    }

    /** Android hat die App mitten im Vorgang beendet. Dann kommt keine weitere Meldung, und das muss man wissen. */
    void interrupted() {
        notes.cancel(RUN_NOTE);
        notes.cancel(REMIND_NOTE);
        result(LOST_NOTE, text("killed"), text("killedText"));
    }
}
