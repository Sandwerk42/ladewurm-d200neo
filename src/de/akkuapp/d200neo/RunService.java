package de.akkuapp.d200neo;

import android.app.Service;
import android.content.Intent;
import android.os.IBinder;

/** Zeigt Android an, dass ein Vorgang überwacht wird, damit die App im Hintergrund weiterlaufen darf. */
public class RunService extends Service {
    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        if (intent == null) {
            // Neustart durch Android nach einem Abbruch: Die Verbindung und der Stand sind verloren.
            Charger.get(this).interrupted();
            stopSelf();
            return START_NOT_STICKY;
        }
        try {
            startForeground(Charger.RUN_NOTE, Charger.get(this).runNote());
        } catch (IllegalStateException | SecurityException refused) {
            // Ohne Vordergrund läuft die Überwachung nur weiter, solange Android die App nicht beendet.
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
