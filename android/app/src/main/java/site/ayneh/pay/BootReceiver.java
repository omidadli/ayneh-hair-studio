package site.ayneh.pay;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** After a reboot the two loops start again on their own: the 3-minute scan (notifications +
 *  SMS inbox) and the sender that pushes queued deposits to the site. Persisted jobs usually
 *  survive a reboot, but not every ROM re-queues them — this makes sure they never stay dead. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        try { KeepAliveService.start(context); } catch (Exception ignored) { }
        try { ScanJob.schedule(context); } catch (Exception ignored) { }
        try { Sender.schedule(context); } catch (Exception ignored) { }
    }
}
