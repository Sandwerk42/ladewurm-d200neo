package de.akkuapp.d200neo;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Bluetooth-Verbindung zum Ladegerät. send() lässt nur Lesen, Starten und Stoppen durch.
 * Andere Befehle wie Firmware oder Werkseinstellung sind gesperrt.
 */
@SuppressLint("MissingPermission")
class ChargerLink {
    /** Texte sind Schlüssel aus texts.js, extra ersetzt darin {0}. */
    interface Listener {
        void onLinkEvent(String type, String value, String extra);
    }

    private static final UUID SERVICE = UUID.fromString("0000ffe0-0000-1000-8000-00805f9b34fb");
    private static final UUID CHANNEL = UUID.fromString("0000ffe1-0000-1000-8000-00805f9b34fb");
    private static final UUID NOTIFY_CONFIG = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");

    private static final int QUERY_STATUS = 0x55;
    private static final int QUERY_PROGRAM = 0x5f;
    private static final int QUERY_CELLS = 0x58;
    private static final int QUERY_SETTINGS = 0x5a;
    private static final int KEYS = 0x06;
    private static final int START = 0x05;
    private static final int STOP = 0xfe;

    // Das Ladegerät meldet sich teils nur alle 15 bis 20 Sekunden.
    private static final long SCAN_MS = 25000;
    private static final long CONNECT_MS = 12000;
    private static final int CONNECT_ATTEMPTS = 3;
    // Android verbindet unzuverlässig, wenn die Suche gerade erst beendet wurde.
    private static final long BEFORE_CONNECT_MS = 400;
    // Zustandsantworten haben 36 Byte. Ohne größere MTU kommen nur die ersten 20 an.
    private static final int MTU = 247;
    // Direkt nach dem Verbinden verschluckt das Ladegerät den ersten Befehl.
    private static final long SETTLE_MS = 600;

    private final Context context;
    private final Listener listener;
    private final Handler main = new Handler(Looper.getMainLooper());

    private BluetoothLeScanner scanner;
    private BluetoothGatt gatt;
    private BluetoothGattCharacteristic channel;
    private final Map<String, BluetoothDevice> found = new HashMap<String, BluetoothDevice>();
    private BluetoothDevice device;
    private String deviceName = "";
    private int attempt;
    private boolean ready;

    ChargerLink(Context context, Listener listener) {
        this.context = context.getApplicationContext();
        this.listener = listener;
    }

    private final Runnable scanTimeout = new Runnable() {
        @Override
        public void run() {
            stopScan();
            listener.onLinkEvent("scanEnd", "", "");
        }
    };

    private final Runnable connectTimeout = new Runnable() {
        @Override
        public void run() {
            retryOrFail("Zeitüberschreitung");
        }
    };

    private final ScanCallback scanCallback = new ScanCallback() {
        @Override
        public void onScanResult(int type, ScanResult result) {
            String name = result.getScanRecord() == null ? null : result.getScanRecord().getDeviceName();
            if (name == null) return;
            // Das Gerät aus der Suche behalten: Es kennt die Art der Adresse, die Adresse allein nicht.
            if (found.put(result.getDevice().getAddress(), result.getDevice()) == null) {
                listener.onLinkEvent("device", result.getDevice().getAddress(), name);
            }
        }

        @Override
        public void onScanFailed(int code) {
            main.removeCallbacks(scanTimeout);
            scanner = null;
            listener.onLinkEvent("error", "Suche fehlgeschlagen (Code {0}).", "" + code);
        }
    };

    private BluetoothAdapter adapter() {
        return ((BluetoothManager) context.getSystemService(Context.BLUETOOTH_SERVICE)).getAdapter();
    }

    void scan() {
        close();
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !adapter.isEnabled()) {
            listener.onLinkEvent("error", "Bitte Bluetooth am Handy einschalten.", "");
            return;
        }
        found.clear();
        scanner = adapter.getBluetoothLeScanner();
        ScanSettings settings = new ScanSettings.Builder()
                .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        scanner.startScan((List<ScanFilter>) null, settings, scanCallback);
        main.postDelayed(scanTimeout, SCAN_MS);
        listener.onLinkEvent("scanStart", "", "");
    }

    private void stopScan() {
        main.removeCallbacks(scanTimeout);
        if (scanner != null && adapter().isEnabled()) scanner.stopScan(scanCallback);
        scanner = null;
    }

    void connect(String address, String name) {
        close();
        device = found.get(address);
        if (device == null) {
            listener.onLinkEvent("error", "Ladegerät nicht mehr gefunden. Bitte neu suchen.", "");
            return;
        }
        deviceName = name;
        attempt = 0;
        tryConnect();
    }

    /** Verbindet nach einem Abbruch wieder mit demselben Ladegerät. */
    void reconnect() {
        close();
        if (device == null) {
            listener.onLinkEvent("error", "Nicht verbunden", "");
            return;
        }
        attempt = 0;
        tryConnect();
    }

    private void tryConnect() {
        attempt++;
        listener.onLinkEvent("state", "Verbinde, Versuch {0} …", "" + attempt);
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                main.postDelayed(connectTimeout, CONNECT_MS);
                gatt = device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE);
            }
        }, BEFORE_CONNECT_MS);
    }

    private void retryOrFail(String reason) {
        close();
        if (attempt < CONNECT_ATTEMPTS) {
            listener.onLinkEvent("log", reason, "");
            tryConnect();
        } else {
            listener.onLinkEvent("error", "Keine Verbindung ({0}). Ist die SkyRC-App oder der PC noch mit dem Ladegerät verbunden?", reason);
        }
    }

    void send(byte[] frame) {
        if (!isAllowed(frame)) {
            listener.onLinkEvent("log", "Befehl nicht erlaubt: {0}", hex(frame));
            return;
        }
        if (gatt == null || channel == null) {
            listener.onLinkEvent("log", "Senden ohne Verbindung", "");
            return;
        }
        channel.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE);
        channel.setValue(frame);
        if (!gatt.writeCharacteristic(channel)) listener.onLinkEvent("log", "Senden abgelehnt: {0}", hex(frame));
    }

    /** NiMH, NiCd (4, 5) und Pb (6): nur Laden und Entladen. Bei Nickel steht statt der Ladespannung der Delta-Peak in mV. */
    private static boolean isAllowedPack(byte[] f) {
        boolean lead = f[4] == 6;
        if (lead ? f[5] != 3 && f[5] != 6 && f[5] != 12 : f[5] < 4 || f[5] > 15) return false;
        for (int i = 13; i <= 18; i++) if (f[i] != 0) return false;
        int lower = ((f[9] & 0xff) << 8) + (f[10] & 0xff);
        int upper = ((f[11] & 0xff) << 8) + (f[12] & 0xff);
        if (f[8] < 1 || f[8] > 20 || lower < (lead ? 1800 : 600) || lower > (lead ? 2000 : 1000)) return false;
        if (f[6] == (lead ? 1 : 2)) return f[7] == 0 && upper == 0;
        return f[6] == 0 && (f[7] & 0xff) >= 1 && (f[7] & 0xff) <= 200
                && upper >= (lead ? 2300 : 3) && upper <= (lead ? 2400 : 12);
    }

    /** Zweite Sicherung neben protocol.js: Bei Lithium 1 bis 6 Zellen, Laden, Lagern oder Entladen, höchstens 20 A. */
    static boolean isAllowed(byte[] f) {
        if (f.length < 5 || f[0] != 0x0f || f[1] != f.length - 2 || (f[3] != 1 && f[3] != 2)) return false;
        int command = f[2] & 0xff;
        if (command == QUERY_STATUS || command == QUERY_PROGRAM || command == QUERY_CELLS || command == STOP) return true;
        // Einstellungen nur lesen, Tasten nur freigeben.
        if (command == QUERY_SETTINGS) return f.length == 5;
        if (command == KEYS) return f.length == 6 && f[4] == 0;
        if (command != START || f.length != 20) return false;
        if (f[4] >= 4 && f[4] <= 6) return isAllowedPack(f);
        if (f[4] < 0 || f[4] > 3 || f[5] < 1 || f[5] > 6 || f[8] < 0 || f[8] > 20 || f[17] != 0 || f[18] != 0) return false;
        int lower = ((f[9] & 0xff) << 8) + (f[10] & 0xff);
        int upper = ((f[11] & 0xff) << 8) + (f[12] & 0xff);
        int highest = new int[] {4200, 4100, 3650, 4350}[f[4] & 3];
        if (f[6] == 2) {
            int emptiest = new int[] {3000, 2900, 2600, 3100}[f[4]];
            return f[8] >= 1 && f[7] == 0 && upper == 0 && lower >= emptiest && lower <= highest;
        }
        // Laden ohne Balance kennt keine Entladewerte, Balance-Laden und Lagern brauchen sie.
        boolean dischargeFits = f[6] == 1 ? f[8] == 0 && lower == 0 : f[8] >= 1;
        return (f[6] == 0 || f[6] == 1 || f[6] == 3) && dischargeFits && (f[7] & 0xff) >= 1 && (f[7] & 0xff) <= 200
                && upper >= 3000 && upper <= highest;
    }

    void close() {
        stopScan();
        main.removeCallbacksAndMessages(null);
        channel = null;
        ready = false;
        if (gatt != null) {
            gatt.disconnect();
            gatt.close();
            gatt = null;
        }
    }

    private void fail(String message, String detail) {
        close();
        listener.onLinkEvent("error", message, detail);
    }

    /** Führt eine Rückmeldung auf dem Hauptthread aus, solange die Verbindung noch die aktuelle ist. */
    private void onMain(final BluetoothGatt source, final Runnable action) {
        main.post(new Runnable() {
            @Override
            public void run() {
                if (source == gatt) action.run();
            }
        });
    }

    private void becomeReady() {
        main.removeCallbacks(connectTimeout);
        main.postDelayed(new Runnable() {
            @Override
            public void run() {
                ready = true;
                listener.onLinkEvent("ready", deviceName, "");
            }
        }, SETTLE_MS);
    }

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @Override
        public void onConnectionStateChange(final BluetoothGatt source, final int status, final int state) {
            onMain(source, new Runnable() {
                @Override
                public void run() {
                    if (state == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                        if (!source.requestMtu(MTU)) source.discoverServices();
                    } else if (ready) {
                        fail("Verbindung getrennt (Code {0}).", "" + status);
                    } else {
                        retryOrFail("Code " + status);
                    }
                }
            });
        }

        @Override
        public void onMtuChanged(final BluetoothGatt source, final int mtu, final int status) {
            onMain(source, new Runnable() {
                @Override
                public void run() {
                    listener.onLinkEvent("log", "MTU " + mtu + ", Code " + status, "");
                    // Android oder das Ladegerät kann die MTU später erneut melden.
                    if (channel == null) source.discoverServices();
                }
            });
        }

        @Override
        public void onServicesDiscovered(final BluetoothGatt source, int status) {
            onMain(source, new Runnable() {
                @Override
                public void run() {
                    BluetoothGattService service = source.getService(SERVICE);
                    channel = service == null ? null : service.getCharacteristic(CHANNEL);
                    if (channel == null) {
                        fail("Dieses Gerät ist kein passendes Ladegerät.", "");
                        return;
                    }
                    source.setCharacteristicNotification(channel, true);
                    BluetoothGattDescriptor config = channel.getDescriptor(NOTIFY_CONFIG);
                    if (config == null) {
                        becomeReady();
                        return;
                    }
                    config.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                    if (!source.writeDescriptor(config)) fail("Antworten konnten nicht eingeschaltet werden.", "");
                }
            });
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt source, BluetoothGattDescriptor descriptor, final int status) {
            onMain(source, new Runnable() {
                @Override
                public void run() {
                    if (status == BluetoothGatt.GATT_SUCCESS) becomeReady();
                    else fail("Antworten konnten nicht eingeschaltet werden (Code {0}).", "" + status);
                }
            });
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt source, BluetoothGattCharacteristic changed) {
            final byte[] value = changed.getValue().clone();
            onMain(source, new Runnable() {
                @Override
                public void run() {
                    listener.onLinkEvent("data", hex(value), "");
                }
            });
        }
    };

    static byte[] bytes(String hex) {
        String[] parts = hex.split(" ");
        byte[] bytes = new byte[parts.length];
        for (int i = 0; i < parts.length; i++) bytes[i] = (byte) Integer.parseInt(parts[i], 16);
        return bytes;
    }

    private static String hex(byte[] bytes) {
        StringBuilder text = new StringBuilder();
        for (byte b : bytes) text.append(String.format("%02x ", b));
        return text.toString().trim();
    }
}
