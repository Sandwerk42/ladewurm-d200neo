package de.akkuapp.d200neo;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Prüft ohne Android, wann die App meldet und wann nicht. Start mit tests/run-watch.sh. */
public class RunWatchTest {
    private static final int A = 0;
    private static final int B = 1;

    private final List<String> events = new ArrayList<String>();
    private long now = 1000000;
    private final RunWatch watch = new RunWatch(new RunWatch.Output() {
        @Override public void send(byte[] frame) { events.add("ask" + frame[3]); }
        @Override public void reconnect() { events.add("reconnect"); }
        @Override public void started(int side) { events.add("started" + side); }
        @Override public void ended(int side, int how, int code) { events.add("ended" + side + ":" + how + ":" + code); }
        @Override public void stopFailed(int side) { events.add("stopFailed" + side); }
        @Override public void drifted(int side, int from, int to, int cell) { events.add("drift" + side + ":" + from + ":" + to + ":" + cell); }
        @Override public void lost() { events.add("lost"); }
        @Override public void back() { events.add("back"); }
        @Override public void idle() { events.add("idle"); }
    });

    private static byte[] status(int side, int state, int high, int low) {
        byte[] f = new byte[36];
        f[0] = 0x0f; f[1] = 34; f[2] = 0x55; f[3] = (byte) (side + 1); f[4] = (byte) state; f[5] = (byte) high; f[6] = (byte) low;
        f[8] = 90; f[9] = 0x2c; f[10] = (byte) 0xf2;
        for (int i = 2; i < 35; i++) f[35] += f[i];
        return f;
    }

    private void read(int side, int state) { watch.onData(status(side, state, 0, 0), now); }

    private void pass(int seconds) {
        for (int i = 0; i < seconds; i += 5) { now += 5000; watch.tick(now); }
    }

    private void expect(String what, String... wanted) {
        if (!events.equals(Arrays.asList(wanted))) throw new AssertionError(what + ": " + events + " statt " + Arrays.asList(wanted));
        events.clear();
        System.out.println("ok " + what);
    }

    private static RunWatchTest running(int side) {
        RunWatchTest t = new RunWatchTest();
        t.watch.onReady(t.now);
        t.read(side, 2);
        t.read(side, 1);
        t.expect("Start erkannt", "started" + side);
        return t;
    }

    /** Ein NiMH-Ladevorgang, bei dem die Oberfläche von Anfang an schweigt: Nur diese Klasse fragt ab, stoppt und zeichnet auf. */
    private static void hiddenRun() {
        final long[] now = {1000000};
        final int[] stops = {0};
        final int[] how = {0};
        final RunWatch[] watch = {null};
        final long begin = now[0];
        watch[0] = new RunWatch(new RunWatch.Output() {
            @Override public void send(byte[] frame) {
                if ((frame[2] & 0xff) == 0xfe) { stops[0]++; return; }
                int seconds = (int) ((now[0] - begin) / 1000);
                int mah = seconds * 1500 / 3600;
                byte[] f = status(frame[3] - 1, frame[3] == 1 && stops[0] == 0 ? 1 : 2, mah >> 8, mah);
                f[7] = (byte) (seconds >> 8); f[8] = (byte) seconds; f[35] = 0;
                for (int i = 2; i < 35; i++) f[35] += f[i];
                watch[0].onData(f, now[0]);
            }
            @Override public void reconnect() { throw new AssertionError("neu verbunden"); }
            @Override public void started(int side) { }
            @Override public void ended(int side, int reason, int code) { how[0] = reason; }
            @Override public void stopFailed(int side) { throw new AssertionError("Stopp"); }
            @Override public void drifted(int side, int from, int to, int cell) { throw new AssertionError("Zellen"); }
            @Override public void lost() { throw new AssertionError("verloren"); }
            @Override public void back() { }
            @Override public void idle() { }
        });
        watch[0].onReady(now[0]);
        watch[0].onData(status(A, 1, 0, 0), now[0]);
        watch[0].sides[A].limitMah = 3900;
        if (!watch[0].guardsLimit()) throw new AssertionError("Grenze");
        // status() beginnt bei 90 Sekunden, die erste Antwort ist jünger und beginnt den Verlauf neu.
        for (int i = 0; i < 3 * 720 && how[0] == 0; i++) { now[0] += 5000; watch[0].tick(now[0]); }
        if (how[0] != RunWatch.LIMIT || stops[0] < 1 || watch[0].guardsLimit()) throw new AssertionError("Stopp bei Grenze: " + how[0]);
        int mah = watch[0].sides[A].mah;
        if (mah < 3900 || mah > 3920) throw new AssertionError("gestoppt bei " + mah);
        String[] points = watch[0].history(A).replace("[[", "").replace("]]", "").split("\\],\\[");
        int before = 0;
        for (String point : points) {
            int seconds = Integer.parseInt(point.split(", ")[0]);
            if (seconds - before > 30) throw new AssertionError("Lücke bei " + seconds);
            before = seconds;
        }
        if (before < 9300 || points.length > 1500) throw new AssertionError("Verlauf bis " + before + ", " + points.length);
        System.out.println("ok zweieinhalb Stunden im Hintergrund: Stopp bei " + mah + " mAh, " + points.length + " Messpunkte");
    }

    private void charge(int seconds, int mv, int ma) {
        byte[] f = status(A, 1, 0, 100);
        f[7] = (byte) (seconds >> 8); f[8] = (byte) seconds; f[9] = (byte) (mv >> 8); f[10] = (byte) mv; f[11] = (byte) (ma >> 8); f[12] = (byte) ma;
        f[35] = 0;
        for (int i = 2; i < 35; i++) f[35] += f[i];
        now += 1000;
        watch.onData(f, now);
    }

    private void cells(int seconds, int... mv) {
        byte[] f = status(A, 1, 0, 100);
        f[7] = (byte) (seconds >> 8); f[8] = (byte) seconds;
        for (int i = 0; i < mv.length; i++) { f[17 + 2 * i] = (byte) (mv[i] >> 8); f[18 + 2 * i] = (byte) mv[i]; }
        f[35] = 0;
        for (int i = 2; i < 35; i++) f[35] += f[i];
        now += 1000;
        watch.onData(f, now);
    }

    /** Zellen, die beim Laden auseinanderlaufen. */
    private static void drift() {
        RunWatchTest t = new RunWatchTest();
        t.watch.onReady(t.now);
        t.cells(5, 3800, 3900, 3800);
        t.watch.sides[A].driftMv = 50;
        t.cells(50, 3800, 3900, 3800);
        t.cells(70, 3850, 3855, 3850);
        t.cells(600, 3900, 3906, 3950);
        t.expect("bis 49 mV Zuwachs keine Warnung", "started0");
        t.cells(610, 3900, 3904, 3960);
        t.cells(630, 3900, 3904, 3960);
        t.cells(635, 3900, 3904, 3910);
        t.cells(640, 3900, 3904, 3960);
        t.cells(669, 3900, 3904, 3960);
        t.expect("kurze Ausreißer zählen nicht");
        t.cells(670, 3900, 3904, 3962);
        t.cells(720, 3900, 3904, 3999);
        t.expect("Zellen laufen auseinander, eine Warnung", "drift0:5:62:3");
        t.cells(3, 3900, 3900, 3990);
        t.cells(90, 3900, 3901, 3990);
        t.cells(900, 3900, 3901, 4000);
        t.expect("neuer Vorgang am Ladegerät, von Anfang an ungleich");
        t.cells(1000, 3900, 3901, 4050);
        t.cells(1040, 3900, 3901, 4050);
        t.expect("und wächst weiter", "drift0:90:150:3");

        t = new RunWatchTest();
        t.watch.onReady(t.now);
        t.cells(5, 3800, 3801);
        t.watch.sides[A].driftMv = 50;
        t.cells(70, 3800, 3801);
        t.cells(500, 3800, 3870);
        t.cells(540, 3800, 3870);
        t.expect("zwei Zellen, keine wird genannt", "started0", "drift0:1:70:0");

        t = new RunWatchTest();
        t.watch.onReady(t.now);
        for (int s = 5; s < 900; s += 10) t.cells(s, 3800, 3800 + s);
        t.expect("ohne Grenze keine Warnung", "started0");
    }

    private static RunWatchTest nickel() {
        RunWatchTest t = running(A);
        t.watch.sides[A].highMv = 11100;
        t.watch.sides[A].jumpMv = 900;
        return t;
    }

    private static void voltages() {
        RunWatchTest t = nickel();
        // Normaler Verlauf für 6 Zellen: schneller Anstieg zu Beginn, langsam bis 1,7 V je Zelle, danach der Delta-Peak.
        t.charge(1, 7920, 200);
        t.charge(60, 7930, 200);
        t.charge(70, 9000, 980);
        for (int s = 80; s < 9000; s += 10) t.charge(s, 9000 + s * 1200 / 9000, 980);
        for (int s = 9000; s < 9200; s += 10) t.charge(s, 10200 - (s - 9000) / 4, 980);
        t.expect("normales Laden bis zum Delta-Peak stoppt nicht");
        t.charge(9210, 13080, 980);
        t.charge(9220, 10150, 980);
        t.expect("ein einzelner Ausreißer stoppt nicht");

        // Wie am 22.12. am Ladegerät gesehen: 8,35 V, vier Minuten später 13,08 V.
        t = nickel();
        t.charge(1062, 8350, 980);
        t.charge(1301, 13080, 980);
        t.expect("erste zu hohe Messung");
        t.charge(1302, 13080, 980);
        t.expect("zu hohe Spannung stoppt", "ask1");
        t.read(A, 2);
        t.expect("Spannung gemeldet", "ended0:6:0", "idle");
        if (t.watch.guardsLimit() || t.watch.sides[A].highMv != 0) throw new AssertionError("Grenze bleibt stehen");

        t = nickel();
        for (int s = 200; s <= 300; s += 10) t.charge(s, 8400, 980);
        t.charge(310, 9400, 980);
        t.charge(320, 9400, 980);
        t.expect("Sprung unter der Grenze stoppt", "ask1");
        for (int s = 330; s <= 380; s += 10) t.charge(s, 9400, 980);
        t.expect("Ladegerät reagiert nicht", "ask1", "ask1", "ask1", "stopFailed0", "ask1", "ask1", "ask1");

        t = nickel();
        for (int s = 200; s <= 300; s += 10) t.charge(s, 8400, 500);
        for (int s = 310; s <= 400; s += 10) t.charge(s, 9400, 5000);
        t.expect("mehr Strom ist kein Sprung");

        t = running(A);
        t.charge(300, 25000, 980);
        t.charge(310, 25000, 980);
        t.expect("ohne Grenze kein Stopp");
    }

    /** Vom echten Ladegerät: Nach dem Umstellen mit einem anderen Akku stand dessen Spannung noch am Anfang des Verlaufs. */
    private static void shortRunBefore() {
        RunWatchTest t = new RunWatchTest();
        t.watch.onReady(t.now);
        t.charge(0, 7970, 10);
        t.read(A, 2);
        t.read(A, 2);
        t.charge(0, 6990, 10);
        t.charge(15, 7000, 200);
        String all = t.watch.history(A);
        if (!all.equals("[[0, 6990, 10, 100],[15, 7000, 200, 100]]")) throw new AssertionError("alter Punkt: " + all);
        // Trennt jemand selbst und verbindet neu, geht derselbe Vorgang weiter.
        t.watch.forget();
        t.watch.onReady(t.now);
        t.charge(30, 7050, 200);
        if (!t.watch.history(A).startsWith("[[0, 6990")) throw new AssertionError("Verlauf verloren: " + t.watch.history(A));
        System.out.println("ok neuer Vorgang beginnt einen neuen Verlauf");
    }

    public static void main(String[] none) {
        shortRunBefore();
        hiddenRun();
        drift();
        voltages();
        RunWatchTest t = running(A);
        t.watch.onData(status(A, 3, 2, 8), t.now);
        t.expect("fertig", "ended0:1:0", "idle");
        if (t.watch.sides[A].mah != 520 || t.watch.sides[A].seconds != 90) throw new AssertionError("Werte");
        t.read(A, 3);
        t.expect("fertig wird nur einmal gemeldet");

        t = running(B);
        t.watch.onData(status(B, 4, 0, 13), t.now);
        t.expect("Fehler mit Code", "ended1:2:13", "idle");

        t = running(A);
        t.read(A, 2);
        t.read(A, 1);
        t.read(A, 2);
        t.expect("ein einzelner anderer Zustand zählt nicht");
        t.read(A, 2);
        t.expect("beendet ohne fertig", "ended0:3:0", "idle");

        t = running(A);
        t.watch.onSent(new byte[] {0x0f, 3, (byte) 0xfe, 1, (byte) 0xff}, t.now);
        t.read(A, 2);
        t.expect("selbst gestoppt", "ended0:4:0", "idle");

        t = running(A);
        t.watch.onSent(new byte[] {0x0f, 3, (byte) 0xfe, 2, 0}, t.now);
        t.read(A, 3);
        t.expect("Stopp der anderen Seite zählt nicht", "ended0:1:0", "idle");

        t = running(A);
        t.read(B, 1);
        t.read(A, 3);
        t.read(B, 3);
        t.expect("zwei Seiten", "started1", "ended0:1:0", "ended1:1:0", "idle");

        t = running(A);
        for (int i = 0; i < 20; i++) { t.pass(5); t.read(A, 1); t.read(B, 2); }
        t.expect("schweigt, solange die Oberfläche fragt");
        t.pass(10);
        t.expect("fragt sonst selbst", "ask1");
        t.pass(5);
        t.expect("fragt auch die andere Seite", "ask2");

        t = running(A);
        t.watch.freeKeys = true;
        t.read(A, 1);
        t.expect("fragt die Oberfläche selbst, gibt sie auch die Tasten frei");
        t.pass(10);
        t.events.clear();
        t.read(A, 1);
        t.read(A, 1);
        t.expect("Tasten nach eigener Abfrage einmal frei", "ask1");

        t = running(A);
        t.watch.onDisconnected(t.now);
        t.pass(5);
        t.expect("verbindet neu", "reconnect");
        t.now += 3000;
        t.watch.onReady(t.now);
        t.read(A, 1);
        t.expect("kurzer Abbruch bleibt still");
        t.read(A, 3);
        t.expect("fertig nach kurzem Abbruch", "ended0:1:0", "idle");

        t = running(A);
        t.watch.onDisconnected(t.now);
        for (int i = 0; i < 3; i++) { t.pass(35); t.watch.onDisconnected(t.now); }
        if (!t.events.contains("lost") || t.events.toString().contains("ended")) throw new AssertionError("verloren: " + t.events);
        if (t.events.indexOf("lost") != t.events.lastIndexOf("lost")) throw new AssertionError("doppelt: " + t.events);
        t.events.clear();
        t.watch.onReady(t.now);
        t.read(A, 3);
        t.expect("später gefunden und schon fertig", "back", "ended0:1:0", "idle");

        t = running(A);
        t.watch.onDisconnected(t.now);
        t.pass(3700);
        if (!t.events.get(t.events.size() - 1).equals("idle") || t.events.toString().contains("ended")) throw new AssertionError("aufgeben: " + t.events);
        System.out.println("ok gibt nach einer Stunde auf, ohne fertig zu melden");

        t = running(A);
        t.pass(75);
        if (!t.events.contains("reconnect")) throw new AssertionError("stumm: " + t.events);
        System.out.println("ok stumme Verbindung wird erneuert");

        t = running(A);
        t.watch.forget();
        t.pass(100);
        t.expect("selbst getrennt", "idle");

        t = running(A);
        t.watch.sides[A].limitMah = 520;
        t.watch.onData(status(A, 1, 2, 7), t.now);
        t.expect("unter der Lademenge läuft es weiter");
        t.watch.onData(status(A, 1, 2, 8), t.now);
        t.watch.onData(status(A, 1, 2, 9), t.now);
        t.expect("Lademenge erreicht, stoppt bis es steht", "ask1", "ask1");
        t.read(A, 2);
        t.expect("Lademenge gemeldet", "ended0:5:0", "idle");
        if (t.watch.sides[A].limitMah != 0) throw new AssertionError("Grenze bleibt stehen");

        t = running(A);
        t.watch.sides[A].limitMah = 520;
        t.watch.sides[A].ownLimit = true;
        t.watch.onData(status(A, 1, 2, 8), t.now);
        t.read(A, 2);
        t.expect("eigene Stoppgrenze erreicht und gemeldet", "ask1", "ended0:7:0", "idle");
        if (t.watch.sides[A].ownLimit) throw new AssertionError("eigene Grenze bleibt stehen");

        t = running(A);
        byte[] whole = status(A, 3, 0, 0);
        t.watch.onData(new byte[] {0x0f, 0x22, 1}, t.now);
        t.watch.onData(Arrays.copyOfRange(whole, 0, 20), t.now);
        t.watch.onData(Arrays.copyOfRange(whole, 20, 36), t.now);
        t.expect("Stücke und Störbytes", "ended0:1:0", "idle");
    }
}
