package de.akkuapp.d200neo;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Verfolgt laufende Vorgänge auch dann, wenn die Oberfläche nicht mehr abfragt, und erkennt, wie sie enden.
 * Kennt Android absichtlich nicht, damit sich jede Entscheidung ohne Handy testen lässt (tests/RunWatchTest.java).
 */
class RunWatch {
    static final int DONE = 1;
    static final int ERROR = 2;
    /** Nicht mehr aktiv, aber auch nicht fertig gemeldet, zum Beispiel am Ladegerät gestoppt. */
    static final int ENDED = 3;
    /** Die App selbst hat den Stopp gesendet. */
    static final int STOPPED = 4;
    /** Gestoppt, weil mehr geladen wurde, als in den Akku passt. */
    static final int LIMIT = 5;
    /** Gestoppt, weil die Spannung für den Akku unmöglich hoch oder plötzlich gestiegen ist. */
    static final int VOLTAGE = 6;
    /** Gestoppt bei der Lademenge, die man vor dem Start selbst eingestellt hat. */
    static final int OWN_LIMIT = 7;

    interface Output {
        void send(byte[] frame);
        void reconnect();
        void started(int side);
        void ended(int side, int how, int errorCode);
        /** Die App hat mehrmals gestoppt, das Ladegerät lädt trotzdem weiter. */
        void stopFailed(int side);
        /** Der Unterschied zwischen den Zellen ist gewachsen. cell ist die Zelle mit der größten Abweichung, bei zwei Zellen 0. */
        void drifted(int side, int fromMv, int toMv, int cell);
        /** Die Verbindung fehlt seit einer Minute. Der Vorgang läuft am Ladegerät vermutlich weiter. */
        void lost();
        void back();
        /** Nichts läuft mehr oder die Suche nach dem Ladegerät ist aufgegeben. */
        void idle();
    }

    private static final int STATUS = 0x55;
    private static final int START = 0x05;
    private static final int STOP = 0xfe;
    private static final byte KEYS = 0x06;
    private static final int WORKING = 1;
    private static final int STATE_DONE = 3;
    private static final int STATE_ERROR = 4;

    // Fragt die Oberfläche selbst ab, kommt mindestens jede zweite Sekunde ein Zustand. Dann schweigt diese Klasse.
    private static final long QUIET_MS = 6000;
    private static final long SILENT_MS = 60000;
    private static final long REPORT_LOST_MS = 60000;
    private static final long RETRY_SOON_MS = 5000;
    private static final long RETRY_LATER_MS = 120000;
    private static final long GIVE_UP_MS = 60 * 60000;
    private static final long STOP_COUNTS_MS = 15000;
    private static final int SAMPLE_S = 10;
    // Am Anfang steigt die Spannung von selbst schnell, erst danach zählt ein Sprung.
    private static final int SETTLED_S = 120;
    private static final int JUMP_WITHIN_S = 45;
    // Der Abstand der Zellen zählt erst bei vollem Strom und nur, wenn er einige Zeit so groß bleibt.
    private static final int DRIFT_FROM_S = 60;
    private static final int DRIFT_LASTS_S = 30;
    private static final int STOPS_UNTIL_ALARM = 5;
    private static final int MOST_SAMPLES = 1500;

    /** Letzte Werte einer Seite für die Anzeige. */
    static class Side {
        boolean running;
        int mah;
        int seconds;
        int millivolts;
        int milliamps;
        /** Ab dieser Menge stoppt die App. 0 heißt ohne Grenze. */
        int limitMah;
        /** Die Grenze ist selbst eingestellt und nicht die Sicherung der App. */
        boolean ownLimit;
        /** Verlauf des letzten Vorgangs: Sekunden, Millivolt, Milliampere, mAh. Das Fenster liest ihn auf einem eigenen Thread. */
        private final List<int[]> history = new ArrayList<int[]>();
        /** Ab dieser Gesamtspannung oder diesem Anstieg stimmt etwas nicht. 0 heißt ohne Grenze. */
        int highMv;
        int jumpMv;
        /** Ab diesem Zuwachs beim Abstand der Zellen warnt die App. 0 heißt ohne Warnung. */
        int driftMv;
        /** Zellen in mV in dem Moment, als sie am dichtesten beieinander lagen. */
        private int[] closest;
        private int driftSince = -1;
        private int cellsAt;
        private boolean driftReported;
        private int oddReads;
        /** Der aufgezeichnete Vorgang ist sicher vorbei, der nächste beginnt einen neuen Verlauf. */
        private boolean over;
        /** Warum die App gerade stoppt: LIMIT, OWN_LIMIT, VOLTAGE oder 0. */
        private int stopReason;
        private int stopsSent;
        private int otherReads;
        private long seenAt;
        private long askedAt;
        private long stopAt = Long.MIN_VALUE / 2;

        private void clearGuards() {
            limitMah = highMv = jumpMv = driftMv = oddReads = stopReason = stopsSent = 0;
            ownLimit = false;
        }

        private void forgetCells() {
            closest = null;
            driftSince = -1;
            driftReported = false;
        }
    }

    final Side[] sides = {new Side(), new Side()};
    private final Output output;
    private byte[] buffer = new byte[0];
    /** Nach jeder eigenen Abfrage die Tasten am Ladegerät wieder freigeben. */
    boolean freeKeys;
    private boolean asked;
    private boolean connected;
    private boolean lostReported;
    private long lostAt;
    private long nextTry;

    RunWatch(Output output) {
        this.output = output;
    }

    boolean anyRunning() {
        return sides[0].running || sides[1].running;
    }

    boolean isLost() {
        return anyRunning() && !connected;
    }

    void onReady(long now) {
        connected = true;
        buffer = new byte[0];
        for (Side side : sides) side.seenAt = side.askedAt = now;
        if (lostReported) output.back();
        lostReported = false;
    }

    void onDisconnected(long now) {
        if (connected) {
            connected = false;
            lostAt = now;
        }
        nextTry = now + (lostReported ? RETRY_LATER_MS : RETRY_SOON_MS);
    }

    /** Jemand hat selbst getrennt. Danach soll die App weder neu verbinden noch etwas melden. */
    void forget() {
        connected = false;
        lostReported = false;
        boolean any = anyRunning();
        for (Side side : sides) {
            side.running = false;
            side.clearGuards();
        }
        if (any) output.idle();
    }

    /** Während jemand selbst neu sucht, darf kein eigener Versuch dazwischenkommen. */
    void holdRetry(long now) {
        onDisconnected(now);
        nextTry = now + RETRY_LATER_MS;
    }

    void onSent(byte[] frame, long now) {
        if (frame.length < 5) return;
        int command = frame[2] & 0xff;
        if (command == STOP) sides[frame[3] == 1 ? 0 : 1].stopAt = now;
        if (command == START) sides[frame[3] == 1 ? 0 : 1].stopAt = Long.MIN_VALUE / 2;
    }

    void onData(byte[] bytes, long now) {
        byte[] all = Arrays.copyOf(buffer, buffer.length + bytes.length);
        System.arraycopy(bytes, 0, all, buffer.length, bytes.length);
        int at = 0;
        while (at < all.length) {
            if (all[at] != 0x0f) { at++; continue; }
            if (at + 1 >= all.length) break;
            int length = (all[at + 1] & 0xff) + 2;
            if (at + length > all.length) break;
            int sum = 0;
            for (int i = at + 2; i < at + length - 1; i++) sum += all[i];
            if (length > 3 && (byte) sum == all[at + length - 1]) {
                byte[] frame = Arrays.copyOfRange(all, at, at + length);
                if ((frame[2] & 0xff) == STATUS && length >= 30) onStatus(frame, now);
                at += length;
            } else {
                at++;
            }
        }
        buffer = Arrays.copyOfRange(all, at, all.length);
    }

    private static int word(byte[] f, int i) {
        return ((f[i] & 0xff) << 8) + (f[i + 1] & 0xff);
    }

    private void onStatus(byte[] f, long now) {
        if (f[3] != 1 && f[3] != 2) return;
        int number = f[3] - 1;
        Side side = sides[number];
        side.seenAt = now;
        if (asked && freeKeys) output.send(new byte[] {0x0f, 4, KEYS, 1, 0, KEYS + 1});
        asked = false;
        int state = f[4];
        if (state == WORKING || state == STATE_DONE) {
            side.mah = word(f, 5);
            side.seconds = word(f, 7);
            side.millivolts = word(f, 9) == 0xffff ? 0 : word(f, 9);
            side.milliamps = word(f, 11) == 0xffff ? 0 : word(f, 11);
        }
        if (state == WORKING) {
            side.otherReads = 0;
            record(side, !side.running);
            // Ein neuer Vorgang, auch wenn er am Ladegerät selbst begonnen hat.
            if (!side.running || side.seconds < side.cellsAt) side.forgetCells();
            side.cellsAt = side.seconds;
            watchCells(number, f);
            if (!side.running) {
                side.running = true;
                output.started(number);
            }
            // Zwei Messungen hintereinander, damit ein einzelner Ausreißer nicht stoppt.
            side.oddReads = oddVoltage(side) ? side.oddReads + 1 : 0;
            if (side.stopReason == 0) {
                if (side.oddReads >= 2) side.stopReason = VOLTAGE;
                else if (side.limitMah > 0 && side.mah >= side.limitMah) side.stopReason = side.ownLimit ? OWN_LIMIT : LIMIT;
            }
            if (side.stopReason != 0) {
                if (++side.stopsSent == STOPS_UNTIL_ALARM) output.stopFailed(number);
                // Bei jedem Lesen wieder, bis das Ladegerät wirklich steht.
                output.send(new byte[] {0x0f, 3, (byte) STOP, (byte) (number + 1), (byte) (STOP + number + 1)});
            }
            return;
        }
        if (!side.running) {
            side.over = true;
            return;
        }
        boolean stopped = now - side.stopAt < STOP_COUNTS_MS;
        if (side.stopReason != 0) end(number, side.stopReason, 0);
        else if (stopped) end(number, STOPPED, 0);
        else if (state == STATE_DONE) end(number, DONE, 0);
        else if (state == STATE_ERROR) end(number, ERROR, f[5] != 0 ? f[5] & 0xff : f[6] & 0xff);
        // Ein einzelner anderer Zustand kann ein Übergang sein.
        else if (++side.otherReads >= 2) end(number, ENDED, 0);
    }

    private static int[] cells(byte[] f) {
        int[] found = new int[6];
        int count = 0;
        for (int i = 0; i < 6; i++) {
            int mv = word(f, 17 + 2 * i);
            if (mv > 1000 && mv < 5000) found[count++] = mv;
        }
        return Arrays.copyOf(found, count);
    }

    private static int spread(int[] cells) {
        int low = cells[0];
        int high = cells[0];
        for (int mv : cells) {
            low = Math.min(low, mv);
            high = Math.max(high, mv);
        }
        return high - low;
    }

    /** Zelle, deren Abstand zum Mittelwert sich am meisten geändert hat, ab 1 gezählt. Bei zweien ist das nicht zu sagen. */
    private static int farthest(int[] before, int[] now) {
        if (now.length < 3) return 0;
        int sumBefore = 0;
        int sumNow = 0;
        for (int i = 0; i < now.length; i++) {
            sumBefore += before[i];
            sumNow += now[i];
        }
        int worst = 0;
        int most = -1;
        for (int i = 0; i < now.length; i++) {
            int moved = Math.abs((now[i] - before[i]) * now.length - (sumNow - sumBefore));
            if (moved > most) {
                most = moved;
                worst = i + 1;
            }
        }
        return worst;
    }

    /** Warnt einmal je Vorgang, wenn sich die Zellen voneinander entfernen. Stoppt nicht. */
    private void watchCells(int number, byte[] f) {
        Side side = sides[number];
        if (side.driftMv <= 0 || side.driftReported || side.seconds < DRIFT_FROM_S) return;
        int[] now = cells(f);
        if (now.length < 2) return;
        if (side.closest == null || side.closest.length != now.length || spread(now) < spread(side.closest)) side.closest = now;
        if (spread(now) - spread(side.closest) < side.driftMv) {
            side.driftSince = -1;
            return;
        }
        if (side.driftSince < 0) side.driftSince = side.seconds;
        if (side.seconds - side.driftSince < DRIFT_LASTS_S) return;
        side.driftReported = true;
        output.drifted(number, spread(side.closest), spread(now), farthest(side.closest, now));
    }

    private static boolean oddVoltage(Side side) {
        if (side.highMv > 0 && side.millivolts >= side.highMv) return true;
        if (side.jumpMv <= 0) return false;
        synchronized (side.history) {
            for (int i = side.history.size() - 1; i >= 0; i--) {
                int[] point = side.history.get(i);
                if (side.seconds - point[0] > JUMP_WITHIN_S || point[0] < SETTLED_S) return false;
                // Mit dem Strom ändert sich auch die Spannung, deshalb zählen nur Messungen bei gleichem Strom.
                boolean sameCurrent = point[2] > 0 && Math.abs(side.milliamps - point[2]) * 10 <= point[2];
                if (sameCurrent && point[1] > 0 && side.millivolts - point[1] >= side.jumpMv) return true;
            }
        }
        return false;
    }

    private static void record(Side side, boolean begins) {
        synchronized (side.history) {
            List<int[]> all = side.history;
            int[] last = all.isEmpty() ? null : all.get(all.size() - 1);
            // Nach einer Trennung geht derselbe Vorgang weiter, sonst beginnt ein neuer.
            if (last != null && (side.over || side.seconds < last[0] || begins && side.mah < last[3])) {
                all.clear();
                last = null;
            }
            side.over = false;
            if (last != null && side.seconds - last[0] < SAMPLE_S) return;
            all.add(new int[] {side.seconds, side.millivolts, side.milliamps, side.mah});
            if (all.size() <= MOST_SAMPLES) return;
            // Bei sehr langen Vorgängen jeden zweiten alten Punkt weglassen.
            for (int i = all.size() - 2; i > 0; i -= 2) all.remove(i);
        }
    }

    /** Verlauf als JSON-Liste für die Oberfläche, die im Hintergrund nicht mitschreibt. */
    String history(int number) {
        synchronized (sides[number].history) {
            StringBuilder text = new StringBuilder("[");
            for (int[] point : sides[number].history) text.append(text.length() > 1 ? "," : "").append(Arrays.toString(point));
            return text.append("]").toString();
        }
    }

    /** true, wenn die App einen Vorgang vielleicht selbst stoppen muss und deshalb nicht einschlafen darf. */
    boolean guardsLimit() {
        for (Side side : sides) if (side.running && (side.limitMah > 0 || side.highMv > 0)) return true;
        return false;
    }

    private void end(int number, int how, int errorCode) {
        sides[number].running = false;
        sides[number].over = true;
        sides[number].otherReads = 0;
        sides[number].clearGuards();
        output.ended(number, how, errorCode);
        if (!anyRunning()) output.idle();
    }

    private static byte[] statusFrame(int number) {
        return new byte[] {0x0f, 3, STATUS, (byte) (number + 1), (byte) (STATUS + number + 1)};
    }

    /** Alle paar Sekunden aufrufen, solange etwas läuft. */
    void tick(long now) {
        if (!anyRunning()) return;
        if (connected) {
            // Verbunden, aber stumm: Dann hilft nur eine neue Verbindung.
            for (Side side : sides) if (side.running && now - side.seenAt > SILENT_MS) {
                connected = false;
                lostAt = side.seenAt;
                nextTry = now;
            }
        }
        if (connected) {
            // Nur eine Abfrage je Aufruf, damit sich zwei Befehle nicht in die Quere kommen.
            int number = last(sides[0]) <= last(sides[1]) ? 0 : 1;
            if (now - last(sides[number]) < QUIET_MS) return;
            sides[number].askedAt = now;
            asked = true;
            output.send(statusFrame(number));
            return;
        }
        if (now - lostAt > GIVE_UP_MS) {
            forget();
            return;
        }
        if (!lostReported && now - lostAt >= REPORT_LOST_MS) {
            lostReported = true;
            output.lost();
        }
        if (now >= nextTry) {
            // Der Versuch meldet sich mit onReady oder onDisconnected, bis dahin kein zweiter.
            nextTry = now + RETRY_LATER_MS;
            output.reconnect();
        }
    }

    private static long last(Side side) {
        return Math.max(side.seenAt, side.askedAt);
    }
}
