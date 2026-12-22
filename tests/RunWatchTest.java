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

    public static void main(String[] none) {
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
        byte[] whole = status(A, 3, 0, 0);
        t.watch.onData(new byte[] {0x0f, 0x22, 1}, t.now);
        t.watch.onData(Arrays.copyOfRange(whole, 0, 20), t.now);
        t.watch.onData(Arrays.copyOfRange(whole, 20, 36), t.now);
        t.expect("Stücke und Störbytes", "ended0:1:0", "idle");
    }
}
