/* «تبلیغات» tab in /admin (owner, Nov 2026): one row per campaign (the city code of the short
   link, '' = no link) with the whole funnel — visits, free signups, checkouts that reached the
   card step, unpaid ones, purchases and their money, stylists vs salons, reservations — for a
   time window. Counts only: no names, mobiles or photos. Visits come from the business pages
   (src/capacity.js → /api/campaign/hit, once per browser per campaign per day). */
import {CITIES} from './cities.js';
import {PLANS} from './prices.js';
const DAY = 86400000;
const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results || [];
const one = (db, sql, ...a) => db.prepare(sql).bind(...a).first();

export async function campaignReport(db, opts = 30, nowArg = Date.now()) {
  const o = typeof opts === 'object' && opts !== null ? opts : {days: opts, now: nowArg};
  const now = o.now || nowArg || Date.now();
  const days = Number(o.days) || 0;
  const from = o.from != null ? Number(o.from) : (days > 0 ? now - days * DAY : 0);
  const to = o.to != null ? Number(o.to) : (now + 1);
  const rows = {};
  const row = c => rows[c] || (rows[c] = {campaign: c, label: c ? (CITIES[c] || c) : 'بدون لینک', visits: 0, visitors: 0, signups: 0, checkouts: 0, unpaid: 0, paid: 0, revenue: 0, stylists: 0, salons: 0, images_only: 0, reservations: 0, lines: {}});
  for (const c of ['thr', 'mhd', 'isf', 'shz', 'tbz']) row(c);
  for (const r of await all(db, "SELECT meta c, COUNT(*) n, COUNT(DISTINCT visitor) v FROM events_log WHERE kind='cvisit' AND created_at>=? AND created_at<? GROUP BY meta", from, to)) { const x = row(r.c || ''); x.visits = Number(r.n); x.visitors = Number(r.v); }
  for (const r of await all(db, "SELECT campaign c, COUNT(*) n FROM trials WHERE created_at>=? AND created_at<? GROUP BY campaign", from, to)) row(r.c || '').signups += Number(r.n);
  for (const r of await all(db, "SELECT campaign c, COUNT(*) n FROM reservations WHERE created_at>=? AND created_at<? GROUP BY campaign", from, to)) row(r.c || '').reservations += Number(r.n);
  // Orders: every order reached the card step (an order is made only when the card is shown).
  for (const o of await all(db, "SELECT city c, status, kind, plan, amount, line FROM orders WHERE created_at>=? AND created_at<? AND kind IN ('plan','images','pack')", from, to)) {
    const x = row(o.c || '');
    x.checkouts++;
    if (o.status === 'paid') {
      x.paid++; x.revenue += Math.round(Number(o.amount || 0) / 10);
      const p = PLANS[o.plan] || {};
      if (o.kind === 'plan' && p.tier === 'full') { if (p.line === 'all') x.salons++; else x.stylists++; }
      else x.images_only++;
      const ln = p.line === 'all' ? 'salon' : (p.line || o.line || '');
      if (ln) x.lines[ln] = (x.lines[ln] || 0) + 1;
    } else if (['expired', 'cancelled'].includes(o.status)) x.unpaid++;
  }
  const list = Object.values(rows).sort((a, b) => b.visits - a.visits || b.paid - a.paid);
  const total = list.reduce((t, x) => { for (const k of ['visits', 'visitors', 'signups', 'checkouts', 'unpaid', 'paid', 'revenue', 'stylists', 'salons', 'images_only', 'reservations']) t[k] += x[k]; for (const [k, v] of Object.entries(x.lines)) t.lines[k] = (t.lines[k] || 0) + v; return t; },
    {campaign: '*', label: 'همه', visits: 0, visitors: 0, signups: 0, checkouts: 0, unpaid: 0, paid: 0, revenue: 0, stylists: 0, salons: 0, images_only: 0, reservations: 0, lines: {}});
  const active = await all(db, "SELECT settings FROM salons WHERE settings LIKE '%\"tier\":\"full\"%'");
  let liveStylists = 0, liveSalons = 0;
  for (const s of active) { try { const p = JSON.parse(s.settings).plan; if (p && Number(p.until) > now && p.tier === 'full') { if ((PLANS[p.key] || {}).line === 'all') liveSalons++; else liveStylists++; } } catch {} }
  return {days, from, to, campaigns: list, total, live: {stylists: liveStylists, salons: liveSalons}};
}

const EV_LABEL = {
  cvisit: 'ورود از لینک تبلیغاتی',
  view: 'بازدید صفحهٔ سالن/استودیو',
  photo: 'آپلود عکس',
  look: 'انتخاب مدل',
  result: 'مشاهدهٔ نتیجه',
  sent: 'ارسال درخواست به سالن',
  share_open: 'باز کردن بنر معرفی',
  share: 'اشتراک‌گذاری نتیجه',
  rating: 'ثبت امتیاز',
  demo: 'تست نمونه',
  line: 'تغییر لاین خدمت',
};

export async function liveStatus(db, now = Date.now()) {
  const m15 = now - 15 * 60000;
  const h1 = now - 60 * 60000;
  const biz15 = Number((await one(db, "SELECT COUNT(DISTINCT visitor) n FROM events_log WHERE kind='cvisit' AND visitor<>'' AND created_at>=?", m15))?.n || 0);
  const stu15 = Number((await one(db, "SELECT COUNT(DISTINCT visitor) n FROM events_log WHERE kind<>'cvisit' AND visitor<>'' AND created_at>=?", m15))?.n || 0);
  const tot15 = Number((await one(db, "SELECT COUNT(DISTINCT visitor) n FROM events_log WHERE visitor<>'' AND created_at>=?", m15))?.n || 0);
  const visits1h = Number((await one(db, "SELECT COUNT(*) n FROM events_log WHERE kind IN ('cvisit','view') AND created_at>=?", h1))?.n || 0);
  const photos1h = Number((await one(db, "SELECT COUNT(*) n FROM events_log WHERE kind='photo' AND created_at>=?", h1))?.n || 0);
  const sims1h = Number((await one(db, "SELECT COUNT(*) n FROM generations WHERE kind='single' AND created_at>=?", h1))?.n || 0);
  const checkouts1h = Number((await one(db, "SELECT COUNT(*) n FROM orders WHERE created_at>=? AND kind IN ('plan','images','pack')", h1))?.n || 0);
  const paid1h = Number((await one(db, "SELECT COUNT(*) n FROM orders WHERE status='paid' AND created_at>=? AND kind IN ('plan','images','pack')", h1))?.n || 0);
  const openOrders = Number((await one(db, "SELECT COUNT(*) n FROM orders WHERE status IN ('waiting','reviewing')"))?.n || 0);

  const evRows = await all(db, "SELECT kind, meta, salon_id, created_at FROM events_log ORDER BY created_at DESC LIMIT 12");
  const ordRows = await all(db, "SELECT kind, status, city, amount, salon_name, created_at FROM orders ORDER BY created_at DESC LIMIT 6");
  const recent = [];
  for (const r of evRows) {
    let detail = '';
    if (r.kind === 'cvisit') detail = r.meta ? (CITIES[r.meta] || r.meta) + ' /' + r.meta : 'بدون لینک';
    else if (r.salon_id === 'ayneh-direct') detail = 'استودیو اصلی';
    else if (r.salon_id && r.salon_id !== 'business') detail = 'صفحهٔ سالن';
    recent.push({kind: r.kind, label: EV_LABEL[r.kind] || r.kind, detail, created_at: Number(r.created_at)});
  }
  for (const o of ordRows) {
    const cityLabel = o.city ? (CITIES[o.city] || o.city) : '';
    const lbl = o.status === 'paid' ? 'خرید موفق' : o.status === 'reviewing' ? 'در انتظار بررسی پرداخت' : o.status === 'waiting' ? 'شروع کارت‌به‌کارت' : 'سفارش بسته‌شده';
    const amt = Math.round(Number(o.amount || 0) / 10).toLocaleString('fa-IR') + ' تومان';
    recent.push({kind: 'order_' + o.status, label: lbl, detail: [o.salon_name || '', cityLabel, amt].filter(Boolean).join(' · '), created_at: Number(o.created_at)});
  }
  recent.sort((a, b) => b.created_at - a.created_at);
  return {
    now,
    active_15m: {total: tot15, business: biz15, studio: stu15},
    last_hour: {visits: visits1h, photos: photos1h, simulations: sims1h, checkouts: checkouts1h, paid: paid1h},
    open_orders: openOrders,
    recent: recent.slice(0, 15),
  };
}
