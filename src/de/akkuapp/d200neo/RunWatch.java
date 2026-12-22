package de.akkuapp.d200neo;

import java.util.Arrays;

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

    interface Output {
        void send(byte[] frame);
        void reconnect();
        void started(int side);
        void ended(int side, int how, int errorCode);
        /** Die Verbindung fehlt seit einer Minute. Der Vorgang läuft am Ladegerät vermutlich weiter. */
        void lost();
        void back();
        /** Nichts läuft mehr oder die Suche nach dem Ladegerät ist aufgegeben. */
        void idle();
    }

    private static final int STATUS = 0x55;
    private static final int START = 0x05;
    private static final int STOP = 0xfe;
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

    /** Letzte Werte einer Seite für die Anzeige. */
    static class Side {
        boolean running;
        int mah;
        int seconds;
        int millivolts;
        int milliamps;
        /** Ab dieser Menge stoppt die App. 0 heißt ohne Grenze. */
        int limitMah;
        private boolean limitHit;
        private int otherReads;
        private long seenAt;
        private long askedAt;
        private long stopAt = Long.MIN_VALUE / 2;
    }

    final Side[] sides = {new Side(), new Side()};
    private final Output output;
    private byte[] buffer = new byte[0];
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
            side.running = side.limitHit = false;
            side.limitMah = 0;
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
        int state = f[4];
        if (state == WORKING || state == STATE_DONE) {
            side.mah = word(f, 5);
            side.seconds = word(f, 7);
            side.millivolts = word(f, 9) == 0xffff ? 0 : word(f, 9);
            side.milliamps = word(f, 11) == 0xffff ? 0 : word(f, 11);
        }
        if (state == WORKING) {
            side.otherReads = 0;
            if (!side.running) {
                side.running = true;
                output.started(number);
            }
            if (side.limitMah > 0 && side.mah >= side.limitMah) {
                side.limitHit = true;
                // Bei jedem Lesen wieder, bis das Ladegerät wirklich steht.
                output.send(new byte[] {0x0f, 3, (byte) STOP, (byte) (number + 1), (byte) (STOP + number + 1)});
            }
            return;
        }
        if (!side.running) return;
        boolean stopped = now - side.stopAt < STOP_COUNTS_MS;
        if (side.limitHit) end(number, LIMIT, 0);
        else if (stopped) end(number, STOPPED, 0);
        else if (state == STATE_DONE) end(number, DONE, 0);
        else if (state == STATE_ERROR) end(number, ERROR, f[5] != 0 ? f[5] & 0xff : f[6] & 0xff);
        // Ein einzelner anderer Zustand kann ein Übergang sein.
        else if (++side.otherReads >= 2) end(number, ENDED, 0);
    }

    private void end(int number, int how, int errorCode) {
        sides[number].running = false;
        sides[number].otherReads = 0;
        sides[number].limitHit = false;
        sides[number].limitMah = 0;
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
