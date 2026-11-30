package site.ayneh.pay;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * Keeps AynehPay alive and online even when the phone screen is off (Doze / App Standby).
 * Runs a 1-minute loop that re-scans bank notifications + SMS inbox, flushes any queued
 * deposits immediately, and refreshes customer review requests.
 */
public class KeepAliveService extends Service {
    private static final int NOTIF_ID = 7404;
    private static final String CHANNEL = "ayneh_alive";
    private ScheduledExecutorService exec;

    static void start(Context c) {
        if (c == null || !Store.paired(c)) return;
        try {
            Intent i = new Intent(c, KeepAliveService.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i);
            else c.startService(i);
        } catch (Exception ignored) { }
    }

    static void stop(Context c) {
        if (c == null) return;
        try { c.stopService(new Intent(c, KeepAliveService.class)); } catch (Exception ignored) { }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        ensureForeground();
        exec = Executors.newSingleThreadScheduledExecutor();
        exec.scheduleWithFixedDelay(this::tick, 10, 60, TimeUnit.SECONDS);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ensureForeground();
        if (!Store.paired(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    private void ensureForeground() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "پایش دائمی واریز", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("اپ آینه‌پی را حتی در حالت خاموش بودن صفحه آنلاین نگه می‌دارد.");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
        PendingIntent open = PendingIntent.getActivity(this, NOTIF_ID, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat)
                .setColor(0xFF068F6C)
                .setContentTitle("آینه‌پی فعال است")
                .setContentText("آمادهٔ دریافت و تأیید آنی واریزها")
                .setOngoing(true)
                .setContentIntent(open)
                .build();
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        } else {
            startForeground(NOTIF_ID, n);
        }
    }

    private void tick() {
        if (!Store.paired(this)) return;
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wl = pm != null ? pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "aynehpay:tick") : null;
        try {
            if (wl != null) wl.acquire(30_000L);
            if (BankNotifications.instance != null) BankNotifications.instance.scanNow();
            Store.scanSmsInbox(this);
            if (Sender.flush(this)) Sender.schedule(this);
            ScanJob.refreshReviews(this);
        } catch (Exception ignored) {
        } finally {
            try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception ignored) { }
        }
    }

    @Override
    public void onDestroy() {
        if (exec != null) exec.shutdownNow();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
