package site.ayneh.pay;

import android.app.Notification;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

/**
 * Blu (and other bank apps) announce a deposit as an app notification, not an SMS. Only
 * notifications posted by the bank app's own package are read (any app can title a
 * notification «بلو», but none can post as com.samanpr.blu), and only deposit wording is kept.
 */
public class BankNotifications extends NotificationListenerService {
    static final String BLU_PACKAGE = "com.samanpr.blu";
    /* Kept so the periodic ScanJob can re-read the notifications still on screen (catches a deposit
       the live callback missed, or one that arrived while the listener was reconnecting). */
    static BankNotifications instance;

    /* Android does not replay what arrived while the listener was off: read what is still shown. */
    @Override
    public void onListenerConnected() {
        instance = this;
        try {
            StatusBarNotification[] shown = getActiveNotifications();
            if (shown != null) for (StatusBarNotification sbn : shown) onNotificationPosted(sbn);
        } catch (Exception ignored) { }
        /* Keep the foreground service + periodic re-scan alive (auto-refresh every 1 minute). */
        KeepAliveService.start(this);
        ScanJob.schedule(this);
    }

    /** Re-read every notification still shown (used by the periodic ScanJob). */
    public void scanNow() {
        try {
            StatusBarNotification[] shown = getActiveNotifications();
            if (shown != null) for (StatusBarNotification sbn : shown) onNotificationPosted(sbn);
        } catch (Exception ignored) { }
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        Notification n = sbn.getNotification();
        if (n == null) return;
        /* A group summary repeats a child notification: the child is enough. */
        if ((n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle x = n.extras;
        String title = str(x.getCharSequence(Notification.EXTRA_TITLE));
        CharSequence big = x.getCharSequence(Notification.EXTRA_BIG_TEXT);
        String body = big != null && big.length() > 0 ? big.toString() : str(x.getCharSequence(Notification.EXTRA_TEXT));
        String text = (title + "\n" + body).trim();
        /* Only notifications posted by the configured bank app package(s) are trusted, and only
           those that read like a deposit (or carry digits if the wording is unfamiliar) are kept,
           so one-time codes or ads are ignored while non-bank apps can never spoof a deposit. */
        boolean bank = Store.isBankApp(this, sbn.getPackageName());
        if (!bank) return;
        boolean deposit = Store.isDepositText(text);
        boolean hasDigit = Store.toLatin(text).matches("(?s).*\\d.*");
        if (!deposit && !hasDigit) return;
        /* The same notification is often re-posted (updated, re-alerted): count it once. */
        String seenKey = sbn.getKey() + "|" + text.hashCode();
        SharedPreferences p = getSharedPreferences("aynehpay_seen", MODE_PRIVATE);
        if (p.getBoolean(seenKey, false)) return;
        /* The same words re-posted under another key within two minutes are the same deposit
           (the balance line makes two real deposits read differently). */
        String textKey = "t|" + text.hashCode();
        long last = p.getLong(textKey, 0);
        if (last > 0 && Math.abs(sbn.getPostTime() - last) < 120000) return;
        if (p.getAll().size() > 400) p.edit().clear().apply();
        p.edit().putBoolean(seenKey, true).putLong(textKey, sbn.getPostTime()).apply();
        /* Two deposits of the same amount can read the same; the post time keeps them apart on the
           site (it holds no digits followed by «ریال», so the amount reading is unchanged). */
        long at = sbn.getPostTime();
        Store.add(this, text + "\n⏱" + at, at);
        Sender.sendNow(this);
    }

    /* Some phones (Xiaomi) drop the listener in the background: ask Android to reconnect it. */
    @Override
    public void onListenerDisconnected() {
        try { requestRebind(new android.content.ComponentName(this, BankNotifications.class)); } catch (Exception ignored) { }
    }

    private static String str(CharSequence c) { return c == null ? "" : c.toString(); }
}
