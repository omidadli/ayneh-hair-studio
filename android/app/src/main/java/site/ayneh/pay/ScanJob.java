package site.ayneh.pay;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/** Keeps the card-to-card confirmation alive on its own: every ~3 minutes it re-reads the bank
 *  app's still-shown notifications and re-scans the SMS inbox for deposits the live receiver missed
 *  (a late SMS, or the phone being offline for a few minutes). Any new deposit is forwarded to the
 *  site, which confirms the matching order. Android will not run a periodic job under 15 minutes, so
 *  this reschedules itself as a one-off with a 3-minute delay — the same effect, no alarm clock. */
public class ScanJob extends JobService {
    static final int SCAN_ID = 7403;
    static final long INTERVAL_MS = 60 * 1000;

    /** Schedule the first pass; later passes reschedule themselves, so call this freely. */
    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == SCAN_ID) return; // already looping
        JobInfo.Builder b = new JobInfo.Builder(SCAN_ID, new ComponentName(c, ScanJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                .setMinimumLatency(INTERVAL_MS)
                .setOverrideDeadline(INTERVAL_MS + 60000);
        JobInfo job;
        try { job = b.setPersisted(true).build(); }
        catch (Exception ex) { job = b.build(); } // older/odd ROMs reject persisted one-offs
        js.schedule(job);
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context c = getApplicationContext();
        new Thread(() -> {
            try {
                if (BankNotifications.instance != null) BankNotifications.instance.scanNow();
                Store.scanSmsInbox(c);
            } catch (Exception ignored) { }
            /* Push whatever the scans queued; a failed batch is re-scheduled for the next run. */
            try { if (Sender.flush(c)) Sender.schedule(c); } catch (Exception ignored) { }
            refreshReviews(c);
            KeepAliveService.start(c);
            schedule(c); // loop again in ~1 minute
            jobFinished(params, false);
        }).start();
        return true;
    }

    /* Pull the customer review requests (a payment the auto-confirm missed) so the owner's list
       is fresh before the app is even opened — and ring when a new one arrives. */
    static void refreshReviews(Context c) {
        try {
            if (!Store.paired(c)) return;
            Api.Result r = Api.post(Store.origin(c) + "/api/pay/history", Store.key(c), new JSONObject());
            if (!r.ok() || r.body == null || !r.body.has("reviews")) return;
            JSONArray rs = r.body.optJSONArray("reviews");
            if (rs == null) rs = new JSONArray();
            Store.setReviews(c, rs);
            int n = rs.length();
            SharedPreferences p = c.getSharedPreferences("aynehpay", Context.MODE_PRIVATE);
            int prev = p.getInt("review_count", -1);
            if (prev >= 0 && n > prev && rs.length() > 0) {
                /* The list is newest-first: the head is the request that just arrived. */
                JSONObject top = rs.optJSONObject(0);
                String who = top.optString("name");
                if (who.isEmpty()) who = top.optString("phone");
                Sender.notifyReview(c, top.optLong("amount") / 10,
                        "درخواست بررسی مشتری" + (who.isEmpty() ? "" : ": " + who));
            }
            p.edit().putInt("review_count", n).apply();
        } catch (Exception ignored) { }
    }

    @Override
    public boolean onStopJob(JobParameters params) { return true; }
}
