// Customer review requests for card-to-card payments that the automatic confirmation missed
// (a late or undelivered bank SMS/notification, the phone was offline, or the amount simply did
// not match any open order in time). The customer fills in what they paid — amount, name, phone
// and an optional note — and the owner reviews it in the AynehPay app or /admin. A request is
// linked to an order when its ref or its amount lines up with an open/recent one; a linked order
// that already passed the 10-minute window flips to 'reviewing', which is the state the owner's
// manual confirm accepts (worker/orders.js confirmOrder).
import {digits} from './domain.js';
import {AMOUNT_HOLD_MS} from './paysms.js';
import {notifyOwner} from './alerts.js';

const run = (db, sql, ...a) => db.prepare(sql).bind(...a).run();
const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results;
const one = async (db, sql, ...a) => await db.prepare(sql).bind(...a).first();

const fa = n => Number(n || 0).toLocaleString('fa-IR');

/** A mobile as the app shows it: «09…». Handles what the customer types (09…, 98…, Persian
 *  digits) and what the order stores (+98…), so the owner always reads one shape. */
const tel = s => {
  let d = digits(String(s || '')).replace(/\D/g, '');
  if (d.startsWith('98') && d.length === 12) d = '0' + d.slice(2);
  else if (d.startsWith('9') && d.length === 10) d = '0' + d;
  return d.slice(-11);
};

/** Persist a customer's review request and alert the owner. Returns {ok, matched, ref, id}. */
export async function submitReview(db, env, {ref = '', amount = null, name = '', phone = '', note = ''}) {
  let cleanName = String(name || '').trim().slice(0, 80);
  let cleanPhone = tel(phone);
  const cleanNote = String(note || '').trim().slice(0, 500);
  const cleanRef = String(ref || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  const entered = Number(digits(String(amount || '')));
  const enteredOk = Number.isFinite(entered) && entered > 0;

  const since = Date.now() - AMOUNT_HOLD_MS;
  let rial = enteredOk ? entered * 10 : null;
  let orderId = null, matchedRef = '';

  // 1) The customer's own checkout page sends its ref: that order wins whatever the amount says.
  if (cleanRef) {
    const byRef = await all(db,
      "SELECT id,ref FROM orders WHERE ref=? AND status IN ('open','expired','reviewing') AND created_at>? ORDER BY created_at DESC",
      cleanRef, since);
    if (byRef.length) { orderId = byRef[0].id; matchedRef = byRef[0].ref || ''; }
  }
  // 2) By amount: the customer may type the toman figure (×10 → rials) or the rial figure
  //    directly. An expired order first — the report button only appears after the window
  //    closed — then whatever is newest.
  if (!orderId && enteredOk) {
    const cands = await all(db,
      "SELECT id,ref,status FROM orders WHERE amount IN (?,?) AND status IN ('open','expired','reviewing') AND created_at>? ORDER BY CASE status WHEN 'expired' THEN 0 ELSE 1 END, created_at DESC",
      entered * 10, entered, since);
    if (cands.length) { orderId = cands[0].id; matchedRef = cands[0].ref || ''; }
  }

  // The order holds the buyer's own details: fill whatever the page could not send (the panel
  // checkout hides the name/phone fields), so the app always gets the full picture.
  if (orderId) {
    const o = await one(db, 'SELECT contact_name,salon_name,phone FROM orders WHERE id=?', orderId);
    if (o) {
      if (!cleanName) cleanName = String(o.contact_name || o.salon_name || '').trim().slice(0, 80);
      if (!cleanPhone) cleanPhone = tel(o.phone);
    }
  }

  const id = crypto.randomUUID();
  await run(db,
    'INSERT INTO pay_review(id,ref,amount,name,phone,note,order_id,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
    id, cleanRef || null, rial, cleanName, cleanPhone, cleanNote, orderId, 'open', Date.now());

  // A closed order the customer now claims to have paid waits for the owner: it flips to
  // 'reviewing' (the state manual confirm accepts) instead of staying beyond every confirm path.
  if (orderId) await run(db, "UPDATE orders SET status='reviewing',updated_at=? WHERE id=? AND status='expired'", Date.now(), orderId);

  const who = (cleanName || 'مشتری') + (cleanPhone ? ' · ' + cleanPhone : '');
  const amt = enteredOk ? ' · ' + fa(entered) + ' تومان' : '';
  const r = cleanRef ? ' · کد ' + cleanRef : '';
  const m = matchedRef ? ' · سفارش ' + matchedRef : '';
  await notifyOwner(env, {
    kind: 'order', level: 'warn',
    text: 'درخواست بررسی پرداخت از ' + who + amt + r + m,
    detail: (cleanNote ? '📝 ' + cleanNote + '\n' : '') + (orderId ? '🔗 ' + orderId : 'سفارش بازی پیدا نشد؛ صاحب آینه‌پی دستی بررسی کند.'),
    /* اگر به سفارشی گره خورد، صاحب همین‌جا می‌تواند تأیید یا رد کند (worker/telegram.js «ord:»). */
    markup: orderId ? (await import('./orders.js')).orderKeys(orderId) : null,
  });
  return {ok: true, matched: !!orderId, ref: matchedRef, id};
}

/** همهٔ درخواست‌های بررسی باز یک سفارش وقتی صاحب تصمیم گرفت (تأیید یا رد) از فهرست خارج می‌شوند. */
export async function resolveReviewsFor(db, orderId) {
  if (!orderId) return;
  await run(db, "UPDATE pay_review SET status='resolved' WHERE order_id=? AND status='open'", orderId);
}

/** Open review requests, newest first, for the owner's app and /admin. */
export async function listReviews(db, limit = 50) {
  return (await all(db,
    "SELECT id,ref,amount,name,phone,note,order_id,status,created_at FROM pay_review WHERE status='open' ORDER BY created_at DESC LIMIT ?",
    limit));
}

/** Mark a review request as handled by the owner. */
export async function resolveReview(db, id) {
  await run(db, "UPDATE pay_review SET status='resolved' WHERE id=?", id);
  return {ok: true};
}
