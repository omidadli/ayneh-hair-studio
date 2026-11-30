// Paid plans: a plan card → bank transfer to the owner's card → a 10-minute window →
// automatic confirmation by the payment site's webhook (/api/pay/confirm) → the salon page,
// the salon panel and the plan's image credits open. A salon with a plan can also buy
// image top-ups (10 images per pack) from its panel through the same checkout.
//
// Rules this file keeps:
//  * Amounts come only from worker/prices.js, generated from the owner's price sheet in
//    design/landing/build.py. The server never takes an amount from the browser.
//  * The card number lives in app_settings ('pay_card'), set in /admin — never in the code.
//  * The customer never sends a receipt: the webhook alone confirms a payment. The owner's
//    «تأیید پرداخت» in /admin — and the تأیید/رد buttons on every order message in her bot
//    (orderKeys → worker/telegram.js «ord:») — stay emergency/manual paths; customers never see them.
//  * The 10-minute window only applies while an order is waiting for money (open). A payment
//    that lands after the window (expired order) is still confirmed by the webhook, but only
//    when the webhook reports the amount and it equals the order's amount (proof of payment).
//    Without that proof, or for a cancelled order, nothing opens and the owner is alerted.
//    Old orders still in 'reviewing' (from the retired receipt step) never expire.
//  * Confirmation is atomic: one UPDATE claims the order, and only the call that claimed it
//    provisions the salon and grants credits. Retries and double clicks are harmless.
//  * Money is TOMAN on the page; amounts are stored in RIALS (×10).
import {CITIES, DEFAULT_CITY, cityOf} from './cities.js';
import {must, phone, text, uid, digits, hash} from './domain.js';
import {same} from './auth.js';
import {PLANS, PRICE_MINUTES, TOPUP, SERVICE_TITLES, IMAGE_PRICES, SUB_PACKS, SUB_KEYS, CUSTOM_MAX, PACK_SAVE} from './prices.js';
import {applyPlan, applyOrder, grant, balance, isV2, MONTH, staffCredits} from './credits.js';
import {featuresOf, OPENED_BY, can, seatsOf, imageOnly, tierNow} from './plans.js';
import {planOf} from './credits.js';
import {confirmCustomerPack} from './customers.js';
import {rewardReferral} from './rewards.js';
import {uniqueAmount} from './paysms.js';

const run = (db, sql, ...a) => db.prepare(sql).bind(...a).run();
const one = (db, sql, ...a) => db.prepare(sql).bind(...a).first();
const all = async (db, sql, ...a) => (await db.prepare(sql).bind(...a).all()).results;

export const PAY_CARD = 'pay_card';
export const PAY_CARDS = 'pay_cards';
/* Blu's SMS sender; a card from another bank names its own (the Android app listens to these). */
export const BLU_SENDER = '9999987641';
export const WEBHOOK_KEY = 'pay_webhook_key';
export const COUPONS = 'pay_coupons';
/* Plans are sold per service (owner's decision): hair = hairstyle, color = hair colour, nails,
   lashes. 'all' is the «پنل آرایشگاه» plan. A salon that bought 'hair' before the split keeps
   hairstyle + colour (worker/plans.js linesOf). */
export const SERVICES = ['hair', 'color', 'nails', 'lashes'];
export const SERVICE_LABEL = {hair: 'مدل مو', color: 'رنگ مو', nails: 'ناخن', lashes: 'مژه', all: 'همهٔ خدمت‌ها'};

/* One order lives this long while waiting for money. The page counts down; the server enforces. */
export const ORDER_MINUTES = PRICE_MINUTES;
const PANEL_DAYS = 30;

/* Persian card numbers are grouped in fours; only digits survive storage. */
export const cardDigits = v => digits(String(v ?? '')).replace(/\D/g, '');
export function cardValid(v) {
  const d = cardDigits(v);
  return d.length === 16 && !/^(\d)\1{15}$/.test(d) && luhn(d);
}
function luhn(d) {
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

/* A short, human-quotable code. No 0/O/1/I so a receipt note can be typed from a screenshot. */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const ref = () => 'AY' + Array.from(crypto.getRandomValues(new Uint8Array(6)), x => ALPHABET[x % ALPHABET.length]).join('');

/* The key that opens the salon panel. Only its hash rests in the database. */
export const newAccessKey = () => 'AY-' + Array.from(crypto.getRandomValues(new Uint8Array(9)), x => ALPHABET[x % ALPHABET.length]).join('');
export const hashKey = async s => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('ayneh-panel:' + s));
  return Array.from(new Uint8Array(d), x => x.toString(16).padStart(2, '0')).join('');
};

/* Per-salon panel password for subdomain /admin login: cryptographically random, stored only as a salted PBKDF2-SHA256 hash. */
const PASS_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz';
export const newPanelPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), x => PASS_ALPHABET[x % PASS_ALPHABET.length]).join('');
const toHex = bytes => Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
const fromHex = hex => new Uint8Array((String(hex || '').match(/.{2}/g) || []).map(x => parseInt(x, 16)));
export async function hashPassword(pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pass || '')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256'}, key, 256);
  return 'pbkdf2$' + toHex(salt) + '$' + toHex(bits);
}
export async function verifyPassword(pass, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2' || parts[1].length !== 32 || parts[2].length !== 64) return false;
  const salt = fromHex(parts[1]), expected = fromHex(parts[2]);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pass || '')), 'PBKDF2', false, ['deriveBits']);
  const derived = new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256'}, key, 256));
  if (derived.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < derived.length; i++) diff |= derived[i] ^ expected[i];
  return diff === 0;
}

const RESERVED_SLUGS = new Set(['www', 'api', 'admin', 'panel', 'pay', 'app', 'demo', 'try', 'sample', 'hair', 'color', 'nails', 'lashes', 'salon-panel', 'new', 's', 'i', 'mail', 'ftp', 'cdn', 'static', 'assets']);
function cleanHttpUrl(v, max = 300) {
  const s = String(v || '').trim().slice(0, max);
  if (!s) return '';
  try { const u = new URL(s); return (u.protocol === 'https:' || u.protocol === 'http:') ? u.href : ''; } catch { return ''; }
}
export function cleanDraft(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  const sl = String(raw.slug || '').trim().toLowerCase();
  if (/^[a-z][a-z0-9-]{1,44}[a-z0-9]$/.test(sl) && !RESERVED_SLUGS.has(sl)) out.slug = sl;
  if (/^#[0-9a-fA-F]{6}$/.test(String(raw.brand || ''))) out.brand = String(raw.brand).toLowerCase();
  for (const [k, max] of [['bio', 500], ['hours', 150], ['address', 250], ['manager', 100]]) {
    const v = text(String(raw[k] || ''), max);
    if (v) out[k] = v;
  }
  const tel = digits(String(raw.phone || '')).replace(/[^\d+]/g, '').slice(0, 20);
  if (/^(?:\+?98|0)\d{9,10}$/.test(tel)) out.phone = tel;
  for (const k of ['instagram', 'telegram', 'website', 'map']) {
    const u = cleanHttpUrl(raw[k]);
    if (u) out[k] = u;
  }
  return out;
}
function rootDomainOf(env, origin) {
  try {
    const h = new URL(env.APP_ORIGIN || origin || 'https://ayneh-salon.site').hostname;
    if (!h || h === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.endsWith('.run.app')) return 'ayneh-salon.site';
    return h.replace(/^www\./, '');
  } catch {
    return 'ayneh-salon.site';
  }
}

export const planAmount = key => Number(PLANS[key]?.amount || 0);
/* Users on an order: the «پنل آرایشگاه» plans (sheet seats > 0) take 3 users or more (at most 50);
   every other plan is 0 (no user count). */
export const MAX_USERS = 50;
export function orderUsers(plan, users) {
  const seats = Number(PLANS[plan]?.seats || 0);
  if (!seats) return 0;
  if (users === undefined || users === null || users === '') return seats;
  const n = Number(digits(String(users)));
  must(Number.isInteger(n) && n >= 1 && n <= MAX_USERS, 'تعداد کاربر باید عددی از ۱ تا ' + MAX_USERS.toLocaleString('fa-IR') + ' باشد.');
  return Math.max(seats, n);
}
/* The plan's price for these users, in toman: base + max(0, users − seats) × seat_amount. */
export function orderTotal(plan, users = 0) {
  const p = PLANS[plan];
  if (!p) return 0;
  return planAmount(plan) + Math.max(0, Number(users || 0) - Number(p.seats || 0)) * Number(p.seat_amount || 0);
}
const LINE_FA = {hair: 'مدل مو', color: 'رنگ مو', nails: 'ناخن', lashes: 'مژه'};
const nFa = n => Number(n || 0).toLocaleString('fa-IR');
/* Pricing v2 order names: «۱۰ عکس مدل مو», «بستهٔ ۵۰ عکس رنگ مو», «اشتراک ناخن + بستهٔ ۵۰ عکس ناخن». */
const packName = row => 'بستهٔ ' + nFa(row.credits) + ' عکس ' + (LINE_FA[row.line] || '');
const planName = row => row.kind === 'test' ? 'سفارش آزمایشی' : row.kind === 'topup' ? 'اعتبار ' + Number(row.credits || 0).toLocaleString('fa-IR') + ' عکس'
  : row.kind === 'images' ? nFa(row.credits) + ' عکس ' + (LINE_FA[row.line] || '') : row.kind === 'pack' ? packName(row)
  : isV2(row.plan) ? (PLANS[row.plan]?.name || row.plan) + (Number(row.credits) > 0 ? ' + ' + packName(row) : '') + ' · یک ماه'
  : (PLANS[row.plan]?.name || row.plan);

/* Coupons: {CODE:{percent|amount, max, used}} in app_settings, editable without a deploy. */
export async function couponTable(db) {
  try {
    const t = JSON.parse((await one(db, 'SELECT value FROM app_settings WHERE key=?', COUPONS))?.value || '{}');
    return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
  } catch {
    return {};
  }
}
export function discountFor(coupon, amountToman, table) {
  const code = String(coupon || '').trim().toUpperCase();
  if (!code) return {code: '', toman: 0};
  const rule = table[code];
  if (!rule || typeof rule !== 'object') return {code: '', toman: 0};
  if (Number(rule.max) > 0 && Number(rule.used || 0) >= Number(rule.max)) return {code: '', toman: 0};
  let off = 0;
  if (rule.percent != null && Number.isFinite(Number(rule.percent))) off = Math.round(amountToman * Math.max(0, Math.min(100, Number(rule.percent))) / 100);
  else if (rule.amount != null && Number.isFinite(Number(rule.amount))) off = Math.max(0, Number(rule.amount));
  off = Math.min(off, amountToman);
  return off > 0 ? {code, toman: off} : {code: '', toman: 0};
}

const toman = rial => Math.round(Number(rial || 0) / 10);
/* چت صاحب موبایل داخلی می‌خواهد (+98…) نه E.164 — همان‌طور که /admin موبایل داخلی نشان می‌دهد. */
const localPhone = p => String(p || '').replace(/^\+98/, '0');

/* The checkout's first line: «پلن مدل مو · ۳ ماهه» (+ «· ۵ کاربر» on «پنل آرایشگاه»). The title
   comes from the generated plan table: a salon plan's own title, else the order's service. An
   order without a known service (an old one) falls back to the plan name. */
export function orderSummary(row) {
  if (row.kind === 'topup' || row.kind === 'test' || row.kind === 'images' || row.kind === 'pack' || isV2(row.plan)) return {title: planName(row), months: 0, users: Number(row.users || 0)};
  const p = PLANS[row.plan] || {};
  return {title: String(p.title || SERVICE_TITLES[row.service] || p.name || row.plan), months: Number(p.months || 0), users: Number(row.users || p.users || 0)};
}

const TEMPLATES = new Set(['classic', 'blush', 'noir', 'royal']);
/* What the page needs to draw: the figures, never the internals. */
export async function publicOrder(db, env, row, {key = '', password = '', origin = ''} = {}) {
  /* The card picked for this order; an order made before any card was saved shows the first one. */
  const card = row.card || (await cardList(db))[0]?.raw || '';
  const salon = row.salon_id ? await one(db, 'SELECT slug,settings FROM salons WHERE id=?', row.salon_id) : null;
  let sCfg = {}; try { sCfg = JSON.parse(salon?.settings || '{}') || {}; } catch {}
  const base = env.APP_ORIGIN || origin;
  const root = rootDomainOf(env, origin);
  const paid = row.status === 'paid';
  const sameKey = row.kind === 'topup' || row.note === 'renewal';
  const imageOnly = row.kind === 'images';
  const setupDone = !!sCfg.setup_done;
  const needsSetup = paid && !sameKey && !imageOnly && !!salon && !setupDone;
  return {
    id: row.id, ref: row.ref, plan: row.plan, kind: row.kind || 'plan', plan_name: planName(row),
    service: row.service || '', credits: Number(row.credits || 0),
    users: Number(row.users || 0), seats: Number(PLANS[row.plan]?.seats || 0),
    extra_users: Math.max(0, Number(row.users || 0) - Number(PLANS[row.plan]?.seats || 0)),
    seat_amount: Number(PLANS[row.plan]?.seat_amount || 0),
    summary: orderSummary(row),
    amount: toman(row.amount), discount: toman(row.discount),
    status: row.status, created_at: row.created_at, expires_at: row.expires_at,
    card: cardDigits(card) || '', card_owner: card ? cardOwner(card) : '',
    access_key: key || '',
    ...(password ? {panel_password: password} : {}),
    /* A top-up or a renewal from the panel keeps the salon's existing panel key. */
    same_key: sameKey,
    line: row.line || '', image_only: imageOnly,
    needs_setup: needsSetup, setup_done: setupDone,
    template: TEMPLATES.has(sCfg.template) ? sCfg.template : 'classic',
    slug: paid && salon ? salon.slug : '',
    panel_username: paid && salon ? salon.slug : '',
    subdomain_url: paid && salon ? 'https://' + salon.slug + '.' + root + '/' : '',
    subdomain_admin_url: paid && salon ? 'https://' + salon.slug + '.' + root + '/admin' : '',
    panel_url: paid ? (base ? base + '/panel' : '/panel') : '',
    page_url: paid && salon ? (base ? base : '') + '/s/' + salon.slug : '',
    salon: row.salon_name, contact: row.contact_name,
    city: row.city || '',
    /* After payment: exactly what was switched on, for which mobile, and what the salon has now
       (the «پرداخت شما با موفقیت تأیید شد» popup on /pricing). Only a masked mobile. */
    ...(paid && row.salon_id && isV2Row(row) ? {activated: await activatedView(db, row)} : {}),
  };
}
const maskTel = tel => { const d = String(tel || '').replace(/^\+98/, '0'); return d.length === 11 ? d.slice(0, 4) + '***' + d.slice(7) : ''; };
const SUB_FEATURES = ['صفحهٔ اختصاصی و نمونه‌کارها', 'اعتبار تصویر به اندازهٔ نصف مبلغ اشتراک', 'درخواست مشتری‌ها در پنل و ربات تلگرام، پیام آماده در واتس‌اپ', 'نوبت‌دهی و پیگیری مشتری', 'گزارش عملکرد', 'قیمت ارزان‌تر هر عکس با بسته‌های ۵۰ تا ۲۰۰ تایی'];
async function activatedView(db, row) {
  const salon = await one(db, 'SELECT id,settings FROM salons WHERE id=?', row.salon_id);
  const b = salon ? await balance(db, salon) : null;
  const plan = salon ? planOf(salon) : null;
  const sheet = PLANS[row.plan] || {};
  const sub = row.kind === 'plan' && sheet.tier === 'full'
    ? {name: sheet.name || 'اشتراک ماهانه', until: Number(plan?.until) || null, features: SUB_FEATURES, seats: Number(sheet.seats || 0)}
    : null;
  const lines = b ? Object.entries(b.lines).filter(([, v]) => v.left > 0 || v.granted > 0).map(([k, v]) => ({line: k, label: LINE_FA[k] || k, left: v.left})) : [];
  return {
    phone: maskTel(row.phone),
    images: Number(row.credits || 0), line: row.line || '', line_label: LINE_FA[row.line] || '',
    sub, lines, subscribed: !!b?.active,
  };
}
/* '6219 8619 1234 5678 — علی ادلی' → owner part only; empty when the owner typed digits alone. */
function cardOwner(v) {
  const s = String(v || '').replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  return s.replace(/[\d—–]/g, '').trim();
}

/* The owner's cards: app_settings 'pay_cards' = [{number, owner, sender}], managed in /admin.
   A site that only ever saved the old single card ('pay_card') reads it as a one-card list. */
const senderOf = v => digits(String(v ?? '')).replace(/\D/g, '').slice(-10);
export async function cardList(db) {
  let list = null;
  try { list = JSON.parse((await one(db, 'SELECT value FROM app_settings WHERE key=?', PAY_CARDS))?.value || 'null'); } catch {}
  if (!Array.isArray(list)) {
    const raw = (await one(db, 'SELECT value FROM app_settings WHERE key=?', PAY_CARD))?.value || '';
    const d = cardDigits(raw);
    list = d ? [{number: d, owner: cardOwner(raw), sender: BLU_SENDER}] : [];
  }
  return list.filter(c => cardValid(cardDigits(c?.number)))
    .map(c => ({number: cardDigits(c.number), owner: String(c.owner || ''), sender: senderOf(c.sender) || BLU_SENDER, raw: cardDigits(c.number) + ' — ' + String(c.owner || '')}));
}
async function saveCards(db, list) {
  await run(db, 'INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at',
    PAY_CARDS, JSON.stringify(list.map(c => ({number: c.number, owner: c.owner, sender: c.sender}))), Date.now());
}
export async function cardSetting(db) {
  const c = (await cardList(db))[0];
  return c ? {number: c.number, owner: c.owner, valid: true, raw: c.raw} : {number: '', owner: '', valid: false, raw: ''};
}
/* Adds a card, or updates the owner/sender of a saved one. */
export async function saveCard(db, number, owner, sender) {
  const d = cardDigits(number);
  must(!d || cardValid(d), 'شمارهٔ کارت باید ۱۶ رقم و معتبر باشد.');
  const name = text(String(owner || '').replace(/[۰-۹]/g, x => '۰۱۲۳۴۵۶۷۸۹'.indexOf(x)).replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/[\d]/g, ''), 60);
  must(d ? name.length >= 3 : true, 'نام صاحب حساب را بنویسید.');
  if (!d) return {number: '', owner: ''};
  const from = senderOf(sender) || BLU_SENDER;
  must(from.length >= 4, 'شمارهٔ پیامک بانک معتبر نیست.');
  const list = await cardList(db);
  const at = list.findIndex(c => c.number === d);
  if (at >= 0) list[at] = {number: d, owner: name, sender: from};
  else { must(list.length < 10, 'حداکثر ۱۰ کارت.'); list.push({number: d, owner: name, sender: from}); }
  await saveCards(db, list);
  return {number: d, owner: name};
}
export async function removeCard(db, number) {
  const d = cardDigits(number);
  await saveCards(db, (await cardList(db)).filter(c => c.number !== d));
}
/* A random saved card for a new order (empty when none is saved yet). */
export async function pickCard(db) {
  const list = await cardList(db);
  if (!list.length) return '';
  return list[crypto.getRandomValues(new Uint32Array(1))[0] % list.length].raw;
}
/* The SMS senders the Android app forwards: one per bank in use. */
export async function smsSenders(db) {
  const s = [...new Set((await cardList(db)).map(c => c.sender))];
  return s.length ? s : [BLU_SENDER];
}

/* Webhook token: generated once, shown in /admin, compared in constant time. */
const newHookKey = () => 'whk_' + Array.from(crypto.getRandomValues(new Uint8Array(24)), x => x.toString(16).padStart(2, '0')).join('');
export async function webhookKey(db) {
  const k = (await one(db, 'SELECT value FROM app_settings WHERE key=?', WEBHOOK_KEY))?.value || '';
  if (k) return k;
  /* Two first calls at once must not fail: the second keeps the first one's key. */
  await run(db, 'INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO NOTHING', WEBHOOK_KEY, newHookKey(), Date.now());
  return (await one(db, 'SELECT value FROM app_settings WHERE key=?', WEBHOOK_KEY)).value;
}
export async function rotateWebhookKey(db) {
  const k = newHookKey();
  await run(db, 'INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at', WEBHOOK_KEY, k, Date.now());
  return k;
}

/* Only an order still waiting for money expires. A legacy 'reviewing' order is never closed by the clock. */
/* The window closes: the waiting order becomes 'expired' — the page says so, and now the owner
   hears about it too, with تأیید/رد buttons, so money that arrived late can be decided at once.
   env is optional (a pure state transition where no alerts exist). */
export async function closeExpired(db, env) {
  const now = Date.now();
  const due = await all(db, "SELECT * FROM orders WHERE status='open' AND expires_at<=?", now);
  if (!due.length) return;
  await run(db, "UPDATE orders SET status='expired',updated_at=? WHERE status='open' AND expires_at<=?", now, now);
  if (!env) return;
  for (const row of due) {
    if (row.kind === 'test') continue; /* the owner's own test transfer: she already knows */
    try {
      const {notifyOwner} = await import('./alerts.js');
      await notifyOwner(env, {
        kind: 'order', level: 'warn',
        text: 'مهلت پرداخت سفارش ' + row.ref + ' تمام شد و پرداختی نرسید',
        detail: '👤 ' + row.contact_name + '\n📞 ' + localPhone(row.phone) + '\n💳 ' + row.ref + ' · ' + toman(row.amount).toLocaleString('fa-IR') + ' تومان\n⏳ ' + ORDER_MINUTES + ' دقیقه تمام شد\nاگر پرداخت رسیده، با دکمه‌های پایین همین‌جا تأیید کنید.',
        markup: orderKeys(row.id),
      });
    } catch {}
  }
}

/* The plans before pricing v2 (essential/pro/signature, salon1/3/6, the 10-image top-up) are no
   longer sold (owner's decision, Nov 2026; nobody had bought one). Their code stays so an older
   order still reads, confirms and logs in; a sale needs app_settings 'legacy_plans' = '1' (the
   tests set it). A salon on a v2 plan never buys them: they would undercut the v2 sheet. */
export const LEGACY_PLANS = 'legacy_plans';
async function legacyOpen(db, salon = null) {
  must(!salon || !isV2(planOf(salon)?.key), 'خرید از صفحهٔ «خرید اشتراک و اعتبار» انجام می‌شود.', 409);
  const on = (await one(db, 'SELECT value FROM app_settings WHERE key=?', LEGACY_PLANS))?.value === '1';
  must(on, 'این پلن دیگر فروخته نمی‌شود؛ از صفحهٔ «خرید اشتراک و اعتبار» بخرید.', 410);
}

/* A plan order from a service page. A second order from the same mobile replaces the first:
   the earlier open order is cancelled, and nothing about it is returned to this caller. */
export async function createOrder(db, env, b, origin = '') {
  const plan = String(b.plan || '');
  must(PLANS[plan], 'این پلن وجود ندارد.', 404);
  must(!isV2(plan), 'اشتراک‌ها از صفحهٔ «خرید اشتراک و اعتبار» خریده می‌شوند.', 409);
  await legacyOpen(db);
  /* The service is the buyer's choice and decides what the salon offers (worker/plans.js
     linesOf): a single-service plan needs one of the four, «پنل آرایشگاه» is 'all'. An empty or
     unknown service would open every line for the price of one, so it is refused. */
  const salonPlan = PLANS[plan].seats > 0, asked = String(b.service ?? '');
  if (salonPlan) must(asked === '' || asked === 'all', 'پلن آرایشگاه همهٔ خدمت‌ها را دارد؛ از تب «آرایشگاه» بخرید.');
  else {
    must(SERVICES.includes(asked), 'خدمت پلن را انتخاب کنید: مدل مو، رنگ مو، ناخن یا مژه.');
    must(b.users === undefined || b.users === null || b.users === '', 'تعداد کاربر فقط برای پلن آرایشگاه است.');
  }
  const users = orderUsers(plan, b.users);
  const amount = orderTotal(plan, users);
  must(amount > 0, 'مبلغ این پلن تعیین نشده است.', 409);
  const salon = text(String(b.salon || ''), 80), name = text(String(b.name || ''), 60);
  must(salon.length >= 2, 'نام سالن را بنویسید.');
  must(name.length >= 2, 'نام و نام خانوادگی را بنویسید.');
  must(b.consent === true, 'برای هماهنگی راه‌اندازی، تأیید تماس لازم است.');
  const service = salonPlan ? 'all' : asked;
  const tel = phone(b.phone), now = Date.now();
  /* The same buyer's salon (provisionSalon renews it): a salon on «پنل آرایشگاه» is never moved
     down to one service by a purchase — the same rule as createRenewal. */
  if (!salonPlan) {
    const prior = await priorSalon(db, tel);
    must(!prior || !seatsOf(prior), 'برای برگشت از «پنل آرایشگاه» به پلن یک‌خدمتی با پشتیبانی آینه تماس بگیرید.', 409);
  }
  await closeExpired(db, env);
  const id = uid();
  await run(db, "UPDATE orders SET status='cancelled',replaced_by=?,updated_at=? WHERE phone=? AND kind='plan' AND status='open'", id, now, tel);
  const coupon = discountFor(String(b.coupon || ''), amount, await couponTable(db));
  const key = newAccessKey();
  const panelPass = newPanelPassword();
  const draftObj = cleanDraft(b.draft);
  const row = {
    id, ref: ref(), plan, kind: 'plan', service, users, credits: Number(PLANS[plan].credits || 0),
    amount: (amount - coupon.toman) * 10, salon_name: salon, contact_name: name, phone: tel,
    city: text(String(b.city || ''), 40), note: text(String(b.note || ''), 300), status: 'open',
    expires_at: now + ORDER_MINUTES * 60000, access_key_hash: await hashKey(key),
    pass_hash: await hashPassword(panelPass), draft: Object.keys(draftObj).length ? JSON.stringify(draftObj) : '',
    coupon: coupon.code, discount: coupon.toman * 10, created_at: now, updated_at: now,
  };
  await insert(db, row);
  await tell(env, 'سفارش ' + PLANS[plan].name + (service ? ' (' + SERVICE_LABEL[service] + ')' : '') + (users ? ' برای ' + users.toLocaleString('fa-IR') + ' کاربر' : '') + ' برای «' + salon + '» باز شد', row);
  return publicOrder(db, env, row, {key, password: panelPass, origin});
}

/* ---------- pricing v2 (owner's decision, Nov 2026): «خرید اشتراک و اعتبار» ----------
   One body, three kinds; the amount is computed here from worker/prices.js only:
     {kind:'images', line, count}        path 1: `count` images of one line; 5/10/20 = the pack
                                         price, any other count (1..CUSTOM_MAX) = count × single.
     {kind:'sub', sub, line?, pack?}     path 2: a monthly subscription (sub_* key), optionally with
                                         a subscriber pack (50/100/200) in the same order; on a salon
                                         subscription `line` says which service the pack is for.
     {kind:'pack', line, pack}           a subscriber pack alone (needs a running subscription).
   The browser never sends an amount; anything it sends besides these fields is ignored. */
const V2_KINDS = ['images', 'pack'];
export const isV2Row = row => V2_KINDS.includes(row.kind) || (row.kind === 'plan' && isV2(row.plan));
const intOf = v => { const n = Number(digits(String(v ?? ''))); return Number.isInteger(n) ? n : NaN; };
export function quote(b) {
  const kind = String(b?.kind || '');
  if (kind === 'images') {
    const line = String(b.line || ''), count = intOf(b.count);
    must(IMAGE_PRICES[line], 'خدمت را انتخاب کنید: مدل مو، رنگ مو، ناخن یا مژه.');
    must(count >= 1 && count <= CUSTOM_MAX, 'تعداد عکس باید از ۱ تا ' + nFa(CUSTOM_MAX) + ' باشد.');
    const p = IMAGE_PRICES[line];
    return {kind, plan: 'images', service: line, line, credits: count, users: 0, amount: p.packs[count] || count * p.single};
  }
  if (kind === 'sub') {
    const sub = String(b.sub || '');
    must(SUB_KEYS.includes(sub), 'این اشتراک وجود ندارد.', 404);
    const sheet = PLANS[sub], salonSub = sheet.line === 'all';
    const pack = b.pack === undefined || b.pack === null || b.pack === '' || b.pack === 0 ? 0 : intOf(b.pack);
    const line = salonSub ? String(b.line || '') : sheet.line;
    if (pack) {
      must(SUB_PACKS[line], 'بستهٔ عکس برای کدام خدمت است؟ مدل مو، رنگ مو، ناخن یا مژه.');
      must(SUB_PACKS[line][pack], 'این بستهٔ عکس وجود ندارد.');
    }
    return {kind: 'plan', plan: sub, service: salonSub ? 'all' : sheet.line, line: pack ? line : '', credits: pack || 0, users: sheet.seats || 0,
      amount: sheet.amount + (pack ? SUB_PACKS[line][pack] : 0)};
  }
  if (kind === 'pack') {
    const line = String(b.line || ''), pack = intOf(b.pack);
    must(SUB_PACKS[line], 'خدمت را انتخاب کنید: مدل مو، رنگ مو، ناخن یا مژه.');
    must(SUB_PACKS[line][pack], 'این بستهٔ عکس وجود ندارد.');
    return {kind, plan: 'pack', service: line, line, credits: pack, users: 0, amount: SUB_PACKS[line][pack]};
  }
  must(false, 'نوع خرید معتبر نیست.');
}
/* The same figures again from a stored row (a coupon is applied on the list price). */
export const quoteOf = row => quote(row.kind === 'images' ? {kind: 'images', line: row.line, count: row.credits}
  : row.kind === 'pack' ? {kind: 'pack', line: row.line, pack: row.credits}
  : {kind: 'sub', sub: row.plan, line: row.line, pack: row.credits || 0});

/* What a salon may buy now. A subscriber pack needs a running subscription that covers its line;
   a single-service subscription is refused while a salon subscription (or a legacy «پنل آرایشگاه»)
   is still running — the same no-downgrade rule as before. */
function allowedFor(salon, q) {
  const plan = planOf(salon), running = !!plan && Number(plan.until) > Date.now();
  if (q.kind === 'pack') {
    must(plan && tierNow(plan) === 'full', 'بستهٔ ۵۰، ۱۰۰ و ۲۰۰ عکسی مخصوص مشترک‌هاست. اول «اشتراک ماهانه» را بخرید (می‌شود بسته را همراهش خرید).', 409);
    const sheet = PLANS[plan.key] || {};
    must(sheet.line === 'all' || sheet.line === q.line, 'اشتراک شما برای «' + (LINE_FA[sheet.line] || '') + '» است؛ بستهٔ مشترکان همان خدمت را بخرید یا «فقط ساخت تصویر» را انتخاب کنید.', 409);
  }
  if (q.kind === 'plan' && !(PLANS[q.plan].seats > 0)) must(!(running && seatsOf(salon)), 'اشتراک آرایشگاه شما هنوز فعال است؛ برای برگشت به یک خدمت با پشتیبانی آینه تماس بگیرید.', 409);
}

const v2Tell = (q, who) => (q.kind === 'images' ? 'خرید ' + planName(q) : q.kind === 'pack' ? 'خرید ' + planName(q) : 'سفارش ' + planName(q)) + ' برای «' + who + '» باز شد';

/* A purchase from /pricing by someone not signed in: the name and mobile only. A returning buyer
   (same mobile, an earlier paid order) gets the same salon (provisionSalon). The name is the
   salon's / brand name shown on its try-on page, never asked twice. */
/* trialSalon: the free-signup page of the same mobile (server-side only, from the «ayneh_trial»
   cookie; never from the request body): the order turns that page into the paid salon. */
/* Monthly capacity (owner, Nov 2026): at most CAPACITY new subscribing salons a calendar month
   (Tehran month start ≈ UTC month start). Real: a confirmed subscription of a salon that had no
   running subscription takes one place; when none is left, new subscriptions wait for next month.
   Renewals of a running subscription never count and are never blocked. app_settings
   'monthly_capacity' changes the number without a deploy. */
const CAPACITY_DEFAULT = 50;
const monthStart = () => { const d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); };
export async function capacity(db, city = DEFAULT_CITY) {
  city = cityOf(city) || DEFAULT_CITY;
  const set = Number((await one(db, "SELECT value FROM app_settings WHERE key='monthly_capacity'"))?.value);
  const total = Number.isInteger(set) && set > 0 ? set : CAPACITY_DEFAULT;
  const keys = Object.keys(PLANS).filter(k => PLANS[k].tier === 'full');
  const inList = '(' + keys.map(() => '?').join(',') + ')', m0 = monthStart();
  /* New subscribers this month: a salon already subscribed before this month is a renewal. */
  /* Per city: an order with no city (bought without a city link) counts for the default city. */
  const r = await one(db, "SELECT COUNT(DISTINCT salon_id) n FROM orders WHERE status='paid' AND kind='plan' AND confirmed_at>=? AND COALESCE(NULLIF(city,''),?)=? AND plan IN " + inList + " AND salon_id NOT IN (SELECT salon_id FROM orders WHERE status='paid' AND kind='plan' AND confirmed_at<? AND salon_id IS NOT NULL AND plan IN " + inList + ")", m0, DEFAULT_CITY, city, ...keys, m0, ...keys);
  const used = Number(r?.n || 0);
  return {city, city_fa: CITIES[city], total, used, left: Math.max(0, total - used)};
}
async function needPlace(db, q, salon, city) {
  if (q.kind !== 'plan') return;
  const plan = salon && planOf(salon);
  if (plan && tierNow(plan) === 'full' && Number(plan.until) > Date.now()) return; // a renewal
  must((await capacity(db, city)).left > 0, 'ظرفیت اشتراک این ماه در شهر شما پر شده است. از ابتدای ماه بعد دوباره باز می‌شود؛ تا آن موقع «فقط ساخت تصویر» در دسترس است.', 409);
}

export async function createPurchase(db, env, b, origin = '', trialSalon = '') {
  const q = quote(b);
  const name = text(String(b.name || ''), 60);
  must(name.length >= 2, 'نام سالن یا نام کاری خود را بنویسید.');
  const tel = phone(b.phone), now = Date.now();
  const prior = await priorSalon(db, tel);
  if (prior) allowedFor(prior, q);
  else must(q.kind !== 'pack', 'بستهٔ ۵۰، ۱۰۰ و ۲۰۰ عکسی مخصوص مشترک‌هاست. اول «اشتراک ماهانه» را بخرید (می‌شود بسته را همراهش خرید).', 409);
  await needPlace(db, q, prior, b.city_code);
  await closeExpired(db, env);
  const id = uid();
  await run(db, "UPDATE orders SET status='cancelled',replaced_by=?,updated_at=? WHERE phone=? AND kind IN ('plan','images','pack') AND status='open'", id, now, tel);
  const key = newAccessKey(), panelPass = newPanelPassword();
  const row = {
    id, ref: ref(), plan: q.plan, kind: q.kind, service: q.service, users: q.users, credits: q.credits, line: q.line,
    amount: q.amount * 10, salon_name: name, contact_name: name, phone: tel, city: cityOf(b.city_code) || '', note: !prior && trialSalon ? 'trial:' + trialSalon : '', status: 'open',
    expires_at: now + ORDER_MINUTES * 60000, access_key_hash: await hashKey(key), pass_hash: await hashPassword(panelPass),
    draft: '', coupon: '', discount: 0, created_at: now, updated_at: now,
  };
  await insert(db, row);
  await tell(env, v2Tell(row, name), row);
  return publicOrder(db, env, row, {key, password: panelPass, origin});
}

/* A member buys credit for herself from her own link (/pricing?for=<member id>): the salon's
   panel order gives the contact and key; the order is the salon's, the credit hers. */
export async function staffInfo(db, id) {
  const t = await one(db, 'SELECT t.id,t.name,t.salon_id,s.name AS salon,s.settings FROM team t JOIN salons s ON s.id=t.salon_id WHERE t.id=? AND t.active=1', String(id || ''));
  must(t, 'این لینک خرید معتبر نیست.', 404);
  let lines = []; try { const st = JSON.parse(t.settings || '{}'); lines = Array.isArray(st.lines) ? st.lines : []; } catch {}
  const salon = await one(db, 'SELECT * FROM salons WHERE id=?', t.salon_id);
  const plan = planOf(salon);
  const subscribed = !!plan && tierNow(plan) === 'full' && Number(plan.until) > Date.now();
  return {member: {id: t.id, name: t.name}, salon: {name: t.salon}, lines, subscribed, sub: subscribed ? (PLANS[plan.key]?.line || '') : '', row: salon};
}
export async function createStaffPurchase(db, env, staffId, b, origin = '') {
  const info = await staffInfo(db, staffId);
  const panelOrder = await one(db, "SELECT * FROM orders WHERE salon_id=? AND status='paid' ORDER BY created_at DESC LIMIT 1", info.row.id);
  must(panelOrder, 'این سالن هنوز خریدی نداشته است.', 409);
  return createPanelPurchase(db, env, {order: panelOrder, salon: info.row}, {...b, staff: info.member.id}, origin);
}

/* The same purchase from inside the salon panel (signed in): no form at all. The salon, contact,
   mobile and panel key come from the panel session; the panel key stays the same. */
export async function createPanelPurchase(db, env, {order: panelOrder, salon}, b, origin = '') {
  const q = quote(b);
  allowedFor(salon, q);
  await needPlace(db, q, salon, b.city_code);
  /* Credit for one member (bought by the manager here, or by the member from her own link):
     image credit only, and it raises that member's share by its value (worker/credits.js). */
  const member = b.staff ? await one(db, 'SELECT id,name FROM team WHERE id=? AND salon_id=? AND active=1', String(b.staff), salon.id) : null;
  if (b.staff) { must(member, 'این همکار در سالن پیدا نشد.', 404); must(q.kind !== 'plan', 'برای همکار فقط اعتبار تصویر خریده می‌شود.', 400); }
  const now = Date.now();
  await closeExpired(db, env);
  const id = uid();
  await run(db, "UPDATE orders SET status='cancelled',replaced_by=?,updated_at=? WHERE salon_id=? AND kind IN ('plan','images','pack') AND status='open' AND COALESCE(staff_id,'')=?", id, now, salon.id, member ? member.id : '');
  const row = {
    id, ref: ref(), plan: q.plan, kind: q.kind, service: q.service, users: q.users, credits: q.credits, line: q.line,
    amount: q.amount * 10, salon_name: salon.name, contact_name: panelOrder.contact_name, phone: panelOrder.phone,
    city: cityOf(b.city_code) || '', note: member ? 'staff' : 'renewal', status: 'open', expires_at: now + ORDER_MINUTES * 60000,
    access_key_hash: panelOrder.access_key_hash, coupon: '', discount: 0, created_at: now, updated_at: now, salon_id: salon.id,
    staff_id: member ? member.id : null,
  };
  await insert(db, row);
  await tell(env, v2Tell(row, salon.name), row);
  return publicOrder(db, env, row, {origin});
}

/* A top-up from the salon's own panel: n packs of TOPUP.images images. The salon is known
   from the panel session, so no key is minted and the panel stays the same. */
export async function createTopup(db, env, {order: panelOrder, salon}, packs, origin = '') {
  await legacyOpen(db, salon);
  const n = Number(packs);
  must(Number.isInteger(n) && n >= 1 && n <= 20, 'تعداد بستهٔ عکس معتبر نیست.');
  const now = Date.now();
  await closeExpired(db, env);
  const id = uid();
  await run(db, "UPDATE orders SET status='cancelled',replaced_by=?,updated_at=? WHERE salon_id=? AND kind='topup' AND status='open'", id, now, salon.id);
  const row = {
    id, ref: ref(), plan: 'topup', kind: 'topup', service: panelOrder.service || '', credits: n * TOPUP.images,
    amount: n * TOPUP.amount * 10, salon_name: salon.name, contact_name: panelOrder.contact_name, phone: panelOrder.phone,
    city: '', note: '', status: 'open', expires_at: now + ORDER_MINUTES * 60000,
    access_key_hash: panelOrder.access_key_hash, coupon: '', discount: 0, created_at: now, updated_at: now,
    salon_id: salon.id,
  };
  await insert(db, row);
  await tell(env, 'خرید ' + (n * TOPUP.images).toLocaleString('fa-IR') + ' عکس برای «' + salon.name + '» باز شد', row);
  return publicOrder(db, env, row, {origin});
}

/* The owner's test order: any amount, a 30-minute window, confirmed by the same SMS/webhook path,
   and it grants nothing (confirmOrder returns before any salon or credit is touched). */
export const TEST_MINUTES = 30;
export async function createTestOrder(db, env, amountToman, origin = '') {
  const t = Number(digits(String(amountToman ?? '')).replace(/[^\d]/g, ''));
  must(Number.isInteger(t) && t >= 1000 && t <= 100000000, 'مبلغ آزمایشی باید بین ۱٬۰۰۰ و ۱۰۰٬۰۰۰٬۰۰۰ تومان باشد.');
  const now = Date.now();
  await closeExpired(db, env);
  const row = {
    id: uid(), ref: ref(), plan: 'test', kind: 'test', service: '', credits: 0, amount: t * 10,
    salon_name: 'سفارش آزمایشی', contact_name: 'مدیر', phone: '', city: '', note: 'test', status: 'open',
    expires_at: now + TEST_MINUTES * 60000, access_key_hash: '', coupon: '', discount: 0, created_at: now, updated_at: now,
  };
  await insert(db, row);
  return publicOrder(db, env, row, {origin});
}

/* A renewal or an upgrade from the salon's own panel: the salon, contact and mobile come from
   the panel session, the panel key stays the same (no new key is minted), and confirmation
   applies the new plan to this same salon (provisionSalon honours salon_id). */
export async function createRenewal(db, env, {order: panelOrder, salon}, plan, origin = '', usersIn) {
  must(PLANS[plan], 'این پلن وجود ندارد.', 404);
  must(!isV2(plan), 'اشتراک‌ها از صفحهٔ «خرید اشتراک و اعتبار» خریده می‌شوند.', 409);
  await legacyOpen(db, salon);
  /* A salon on «پنل آرایشگاه» renews or changes length within it; going back to one service
     means choosing which one, so the panel sends that to Ayneh support instead. */
  must(!seatsOf(salon) || PLANS[plan].seats > 0, 'برای برگشت از «پنل آرایشگاه» به پلن یک‌خدمتی با پشتیبانی آینه تماس بگیرید.', 409);
  const users = orderUsers(plan, usersIn ?? (seatsOf(salon) || undefined));
  const amount = orderTotal(plan, users);
  must(amount > 0, 'مبلغ این پلن تعیین نشده است.', 409);
  const now = Date.now();
  await closeExpired(db, env);
  const id = uid();
  await run(db, "UPDATE orders SET status='cancelled',replaced_by=?,updated_at=? WHERE salon_id=? AND kind='plan' AND status='open'", id, now, salon.id);
  const row = {
    id, ref: ref(), plan, kind: 'plan', service: users ? 'all' : panelOrder.service === 'all' ? '' : panelOrder.service || '', users,
    credits: Number(PLANS[plan].credits || 0), amount: amount * 10, salon_name: salon.name, contact_name: panelOrder.contact_name, phone: panelOrder.phone,
    city: '', note: 'renewal', status: 'open', expires_at: now + ORDER_MINUTES * 60000,
    access_key_hash: panelOrder.access_key_hash, coupon: '', discount: 0, created_at: now, updated_at: now,
    salon_id: salon.id,
  };
  await insert(db, row);
  await tell(env, 'تمدید/ارتقا به ' + PLANS[plan].name + (users ? ' برای ' + users.toLocaleString('fa-IR') + ' کاربر' : '') + ' برای «' + salon.name + '» باز شد', row);
  return publicOrder(db, env, row, {origin});
}

async function insert(db, row) {
  /* The bank SMS shows only the amount, so an open order never shares it (worker/paysms.js). */
  if (row.status === 'open') row.amount = await uniqueAmount(db, row.amount, row.id);
  if (row.card === undefined) row.card = await pickCard(db);
  await run(db,
    'INSERT INTO orders(id,ref,plan,kind,service,users,credits,amount,salon_name,contact_name,phone,city,note,status,expires_at,access_key_hash,pass_hash,draft,coupon,discount,salon_id,card,created_at,updated_at,line,staff_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    row.id, row.ref, row.plan, row.kind, row.service, Number(row.users || 0), row.credits, row.amount, row.salon_name, row.contact_name, row.phone, row.city, row.note,
    row.status, row.expires_at, row.access_key_hash, row.pass_hash || '', row.draft || '', row.coupon, row.discount, row.salon_id || null, row.card || '', row.created_at, row.updated_at, row.line || '', row.staff_id || null);
}

/* تأیید/رد دستی صاحب آینه روی هر پیام سفارش در ربات تلگرام/بله — «ord:» در worker/telegram.js
   (onCallback) خوانده می‌شود. تأیید دومرحله‌ای است تا لمس اشتباه پرداختی را باز نکند. */
export function orderKeys(id) {
  return {inline_keyboard: [[{text: '✅ تأیید پرداخت', callback_data: 'ord:ok:' + id}, {text: '🚫 رد سفارش', callback_data: 'ord:no:' + id}]]};
}

/* The owner hears about new orders on the alert channel. The mobile is the buyer's (a salon
   owner, Ayneh's own customer), never a salon customer's. The buttons decide it manually. */
async function tell(env, line, row) {
  try {
    const {notifyOwner} = await import('./alerts.js');
    await notifyOwner(env, {
      /* ref در خود متن است: متنِ تکراریِ good ظرف ۶ ساعت فرستاده نمی‌شود (alerts.js) و بدون ref
         دو سفارش هم‌شکلِ پشت‌سرهم فقط یکی‌شان به چت می‌رسید. */
      kind: 'order', level: 'good', text: line + ' · ' + row.ref,
      detail: '👤 ' + row.contact_name + '\n📞 ' + localPhone(row.phone) + '\n💳 ' + row.ref + ' · ' + Math.round(row.amount / 10).toLocaleString('fa-IR') + ' تومان\n⏳ ' + ORDER_MINUTES + ' دقیقه',
      markup: orderKeys(row.id),
    });
  } catch {}
}

export async function bumpCoupon(db, code) {
  const table = await couponTable(db);
  if (!table[code]) return;
  table[code].used = Number(table[code].used || 0) + 1;
  await run(db, 'INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at', COUPONS, JSON.stringify(table), Date.now());
}

export async function orderById(db, id) {
  must(/^[a-f0-9-]{36}$/.test(String(id)), 'سفارش پیدا نشد.', 404);
  return one(db, 'SELECT * FROM orders WHERE id=?', id);
}

export async function customerOrder(db, env, id, origin = '') {
  await closeExpired(db, env);
  const row = await orderById(db, id);
  must(row, 'سفارش پیدا نشد.', 404);
  return publicOrder(db, env, row, {origin});
}

export async function setCoupon(db, env, id, code, origin = '') {
  await closeExpired(db, env);
  const row = await orderById(db, id);
  must(row, 'سفارش پیدا نشد.', 404);
  must(row.status === 'open' && row.kind !== 'topup', 'این سفارش دیگر قابل تغییر نیست.', 409);
  const base = isV2Row(row) ? quoteOf(row).amount : orderTotal(row.plan, row.users);
  const coupon = discountFor(code, base, await couponTable(db));
  must(coupon.code, 'این کد تخفیف معتبر نیست یا ظرفیتش پر شده.', 422);
  await run(db, 'UPDATE orders SET coupon=?,discount=?,amount=?,updated_at=? WHERE id=? AND status=?',
    coupon.code, coupon.toman * 10, await uniqueAmount(db, (base - coupon.toman) * 10, id), Date.now(), id, 'open');
  return publicOrder(db, env, await orderById(db, id), {origin});
}

/* The owner gives an expired order another 10 minutes (the customer paid late, or asked). */
export async function reopenOrder(db, id) {
  const row = await orderById(db, id);
  must(row, 'سفارش پیدا نشد.', 404);
  must(row.status === 'expired', 'فقط سفارش منقضی‌شده دوباره باز می‌شود.', 409);
  await run(db, "UPDATE orders SET status='open',expires_at=?,updated_at=? WHERE id=? AND status='expired'", Date.now() + ORDER_MINUTES * 60000, Date.now(), id);
  return orderById(db, id);
}

/* Confirmation. One UPDATE claims the order; only the call that claimed it does the work, so
   the payment site retrying (or the owner's emergency click at the same time) can never make
   two salons or grant credits twice. A paid plan whose salon was not provisioned (a crash
   mid-way) is repaired.
   `amount` is what the payment site reports (toman). When given, it must equal the order's
   amount. A webhook for an expired order (paid after the 10 minutes) confirms only with that
   proof; the owner reopens an expired order instead of confirming it. */
export async function confirmOrder(db, env, id, {by = 'owner', origin = '', amount} = {}) {
  await closeExpired(db, env);
  let row = await orderById(db, id);
  must(row, 'سفارش پیدا نشد.', 404);
  const now = Date.now();
  const reported = amount === undefined || amount === null || amount === '' ? null : Number(amount);
  if (reported !== null && reported !== toman(row.amount)) {
    if (row.status !== 'paid') await missed(env, row, 'مبلغ گزارش‌شده ' + (Number.isFinite(reported) ? reported.toLocaleString('fa-IR') : '؟') + ' تومان است، نه ' + toman(row.amount).toLocaleString('fa-IR'));
    must(false, 'مبلغ گزارش‌شده با مبلغ سفارش یکی نیست', 409);
  }
  let replacedPaid = null;
  if (row.status !== 'paid') {
    /* The proof-of-payment path: the owner's own تأیید in the bot counts like the site's webhook —
       with the amount she typed (row.amount/10 from worker/telegram.js), an expired order included. */
    const late = (by === 'webhook' || by === 'sms' || by === 'telegram') && reported !== null;
    const allowed = late ? ['open', 'reviewing', 'expired'] : ['open', 'reviewing'];
    /* A transfer to an order the same buyer replaced (a second click, a reload) may still be in
       flight: with the exact amount it is confirmed, unless an order that replaced it was paid
       already (then the money is a second payment for one purchase: the owner handles it). */
    if (late && row.status === 'cancelled' && row.replaced_by) {
      replacedPaid = await paidReplacement(db, row);
      if (!replacedPaid) allowed.push('cancelled');
    }
    if (!allowed.includes(row.status)) {
      if (by === 'webhook' || by === 'sms') await missed(env, row, replacedPaid ? 'سفارش جایگزین آن (' + replacedPaid.ref + ') قبلاً پرداخت شده؛ احتمالاً دو بار واریز شده و باید برگردانده شود'
        : row.status === 'expired' ? 'بعد از ۱۰ دقیقه رسید و مبلغ را گزارش نکرد' : row.replaced_by ? 'سفارش جایگزین شده بود و مبلغ گزارش نشد' : 'این سفارش لغو شده بود');
      must(false, 'این سفارش بسته شده و قابل تأیید نیست.', 409);
    }
    const claim = await run(db, "UPDATE orders SET status='paid',confirmed_by=?,confirmed_at=?,updated_at=? WHERE id=? AND status IN (" + allowed.map(() => '?').join(',') + ')', by, now, now, id, ...allowed);
    /* A coupon is spent once the money is in. Legacy 'reviewing' orders spent it on the receipt. */
    if (claim.meta.changes && row.coupon && row.status !== 'reviewing') await bumpCoupon(db, row.coupon);
    if (claim.meta.changes && row.status === 'cancelled')
      await missed(env, row, 'این سفارش با سفارش تازه‌تری جایگزین شده بود، ولی واریزش با مبلغ درست رسید و تأیید شد. اگر سفارش تازه هم پرداخت شود، دو بار واریز شده است.', 'good');
    row = await orderById(db, id);
    if (!claim.meta.changes) return {order: await publicOrder(db, env, row, {origin}), claimed: false};
  } else {
    /* Already paid. Only a plan whose grant never landed (a crash mid-way) is repaired; a
       renewal carries its salon_id from the start, so the ledger is what says it was applied. */
    const applied = await one(db, 'SELECT 1 FROM credit_ledger WHERE order_id=? LIMIT 1', id);
    if (applied || row.kind === 'topup' || row.kind === 'test' || (row.salon_id && row.note !== 'renewal'))
      return {order: await publicOrder(db, env, row, {origin}), claimed: false};
  }
  /* A regular customer's image pack: her own account, never a salon (worker/customers.js). */
  /* The owner's test transfer (/admin «سفارش آزمایشی»): proves the card → SMS → app → site path; opens nothing. */
  if (row.kind === 'test') {
    try { const {notifyOwner} = await import('./alerts.js'); await notifyOwner(env, {kind: 'order', level: 'good', text: 'سفارش آزمایشی ' + row.ref + ' با واریز ' + toman(row.amount).toLocaleString('fa-IR') + ' تومان خودکار تأیید شد'}); } catch {}
    return {claimed: true, order: await publicOrder(db, env, await orderById(db, id), {origin})};
  }
  if (row.kind === 'customer_pack') return {claimed: await confirmCustomerPack(db, env, row), order: await publicOrder(db, env, await orderById(db, id), {origin})};
  let salon;
  if (row.kind === 'topup') {
    salon = await one(db, 'SELECT id,name,slug FROM salons WHERE id=?', row.salon_id);
    must(salon, 'سالن این سفارش پیدا نشد.', 404);
    await grant(db, salon.id, Number(row.credits || 0), 'topup', row.id);
  } else if (isV2Row(row)) {
    /* Pricing v2: image credits on their own line, a subscription, or both (worker/credits.js applyOrder). */
    salon = await provisionSalon(db, row);
    await run(db, 'UPDATE orders SET salon_id=?,updated_at=? WHERE id=?', salon.id, Date.now(), id);
    await applyOrder(db, salon.id, {...row, salon_id: salon.id});
    if (row.kind === 'plan') await rewardReferral(db, env, row, salon).catch(e => console.error('referral reward', e?.message));
  } else {
    salon = await provisionSalon(db, row);
    await run(db, 'UPDATE orders SET salon_id=?,updated_at=? WHERE id=?', salon.id, Date.now(), id);
    const p = PLANS[row.plan] || {months: 1, credits: 0};
    await applyPlan(db, salon.id, {key: row.plan, months: p.months, credits: Number(row.credits || p.credits || 0)}, row.id);
    /* Bought through a referral link: both sides get their gift images, once (worker/rewards.js). */
    await rewardReferral(db, env, row, salon).catch(e => console.error('referral reward', e?.message));
  }
  const updated = await orderById(db, id);
  try {
    const {notifyOwner} = await import('./alerts.js');
    await notifyOwner(env, {
      kind: 'order', level: 'good',
      text: 'پرداخت ' + planName(row) + ' برای «' + salon.name + '» تأیید شد · ' + row.ref, /* ref: unique within the 6h dedup */
      detail: '🔗 صفحه: /s/' + salon.slug + '\n👤 ' + row.contact_name + '\n📞 ' + localPhone(row.phone) + '\n💳 ' + row.ref + ' · ' + toman(row.amount).toLocaleString('fa-IR') + ' تومان\n✅ تأیید با: ' + (by === 'webhook' ? 'سایت پرداخت' : by === 'sms' ? 'اعلان/پیامک بانک (آینه‌پی)' : by === 'telegram' ? 'تلگرام (دستی شما)' : 'پنل مدیر'),
    });
  } catch {}
  return {order: await publicOrder(db, env, updated, {origin}), claimed: true};
}

/* The first paid order in the chain of orders that replaced this one (replaced_by), or null. */
async function paidReplacement(db, row) {
  let next = row.replaced_by;
  for (let i = 0; next && i < 30; i++) {
    const r = await one(db, 'SELECT id,ref,status,replaced_by FROM orders WHERE id=?', next);
    if (!r) return null;
    if (r.status === 'paid') return r;
    next = r.replaced_by;
  }
  return null;
}

/* A payment the webhook reported but that opened nothing: the owner hears it at once, with the
   order code and the reason, so the customer who writes to support gets an answer. With level
   'good' it is a notice about a payment that DID open (a replaced order confirmed late). */
async function missed(env, row, reason, level = 'warn') {
  try {
    const {notifyOwner} = await import('./alerts.js');
    await notifyOwner(env, {
      kind: 'order', level,
      text: 'واریز سفارش ' + (row?.ref || 'ناشناس') + (level === 'good' ? ' دیر رسید و تأیید شد' : ' خودکار تأیید نشد'),
      detail: '⚠️ ' + reason + (row ? '\n💳 ' + row.ref + ' · ' + toman(row.amount).toLocaleString('fa-IR') + ' تومان\n👤 ' + row.contact_name + '\n📞 ' + localPhone(row.phone) : '') + '\nدر /admin یا همین‌جا با دکمه‌های پایین بررسی کنید.',
      /* فقط برای حالت خطا دکمه می‌گیرد: حالت good همان تأیید شده است و چیزی برای تصمیم ندارد. */
      markup: row && level !== 'good' ? orderKeys(row.id) : null,
    });
  } catch {}
}

/* The payment site's call, after its token was checked: body {ref} or {order}, optional status
   and amount (toman). A non-success status is ignored; an unknown order is a 404 and an alert. */
export async function webhookConfirm(db, env, b, origin = '') {
  const code = String(b?.ref || '').toUpperCase().slice(0, 12);
  const byRef = code ? await one(db, 'SELECT id FROM orders WHERE ref=?', code) : null;
  const id = byRef?.id || String(b?.order || '');
  const row = /^[a-f0-9-]{36}$/.test(id) ? await one(db, 'SELECT id FROM orders WHERE id=?', id) : null;
  if (!row) {
    await missed(env, null, 'کد ' + (code || id.slice(0, 40) || '—') + ' به هیچ سفارشی نمی‌خورد');
    must(false, 'سفارش پیدا نشد', 404);
  }
  if (b.status && !['paid', 'success', 'confirmed', 'ok'].includes(String(b.status).toLowerCase())) return {ignored: true};
  return confirmOrder(db, env, row.id, {by: 'webhook', origin, amount: b.amount});
}

/* The salon an earlier paid plan of this mobile opened (the one a new plan order renews). */
const priorSalon = (db, tel, notId = '') => one(db, "SELECT s.* FROM orders o JOIN salons s ON s.id=o.salon_id WHERE o.phone=? AND o.kind IN ('plan','images','pack') AND o.status='paid' AND o.id<>? ORDER BY o.confirmed_at DESC LIMIT 1", tel, notId);

/* The salon a plan unlocks. A returning buyer (same mobile, an earlier paid plan) renews the
   same salon instead of getting a second one. The slug comes from the salon's name when it is
   written in Latin letters, otherwise from the order code — never from a person's name. */
async function provisionSalon(db, row) {
  if (row.salon_id) {
    const own = await one(db, 'SELECT id,name,slug FROM salons WHERE id=?', row.salon_id);
    if (own) return own;
  }
  /* The free-signup page of the same mobile becomes the paid salon: same id, same address, the
     images already made stay. It stops being a trial (settings.trial off, trials.converted_at). */
  const fromTrial = /^trial:/.test(row.note || '') ? row.note.slice(6) : '';
  if (fromTrial) {
    const t = await one(db, 'SELECT t.id,t.phone,s.id AS sid,s.name,s.slug,s.settings FROM trials t JOIN salons s ON s.id=t.salon_id WHERE t.salon_id=?', fromTrial);
    if (t && t.phone === row.phone) {
      let cfg = {};
      try { cfg = JSON.parse(t.settings || '{}') || {}; } catch {}
      delete cfg.trial;
      cfg.service = row.service || cfg.service || '';
      cfg.panel_user = t.slug;
      if (row.pass_hash) cfg.panel_pass_hash = row.pass_hash;
      await run(db, 'UPDATE salons SET settings=?,owner_id=? WHERE id=?', JSON.stringify(cfg), 'order:' + row.id, t.sid);
      await run(db, 'UPDATE trials SET converted_at=? WHERE id=? AND converted_at IS NULL', Date.now(), t.id);
      return {id: t.sid, name: t.name, slug: t.slug};
    }
  }
  const prior = await priorSalon(db, row.phone, row.id);
  if (prior) return {id: prior.id, name: prior.name, slug: prior.slug};
  let draft = {};
  try { draft = cleanDraft(JSON.parse(row.draft || '{}')); } catch {}
  const latin = String(row.salon_name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 28);
  const base = draft.slug || (latin.length >= 3 ? latin : 'salon-' + String(row.ref).slice(2).toLowerCase());
  let slug = base, n = 1;
  while (await one(db, 'SELECT 1 FROM salons WHERE slug=?', slug)) slug = base + '-' + ++n;
  const id = uid(), now = Date.now();
  /* The buyer's own checkout name and mobile stay on the order and are never copied onto
     the public page; only explicit public page fields filled in the builder are applied. */
  const profile = {...(row.city ? {address: row.city} : {})};
  for (const k of ['bio', 'hours', 'address', 'phone', 'manager', 'instagram', 'telegram', 'website', 'map', 'brand']) {
    if (draft[k]) profile[k] = draft[k];
  }
  const settings = {
    generation_enabled: true, reference_verified: true, service: row.service || '',
    panel_user: slug, ...(row.pass_hash ? {panel_pass_hash: row.pass_hash} : {}),
  };
  await run(db, 'INSERT INTO salons(id,slug,owner_id,name,profile,settings,created_at) VALUES(?,?,?,?,?,?,?)',
    id, slug, 'order:' + row.id, text(row.salon_name, 100), JSON.stringify(profile), JSON.stringify(settings), now);
  return {id, slug, name: row.salon_name};
}

export async function checkOrderSlug(db, orderId, rawSlug) {
  const row = await one(db, 'SELECT id,salon_id,status FROM orders WHERE id=?', orderId);
  must(row, 'سفارش پیدا نشد.', 404);
  const sl = String(rawSlug || '').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (!/^[a-z][a-z0-9-]{1,44}[a-z0-9]$/.test(sl) || RESERVED_SLUGS.has(sl)) {
    return {available: false, slug: sl, reason: 'نشانی باید ۳ تا ۴۶ حرف انگلیسی، عدد یا خط تیره (-) باشد و با حرف شروع شود.'};
  }
  const taken = await one(db, 'SELECT id FROM salons WHERE slug=? AND id<>?', sl, row.salon_id || '');
  return {available: !taken, slug: sl, reason: taken ? 'این نشانی قبلاً انتخاب شده است؛ نشانی دیگری وارد کنید.' : ''};
}

export async function setupOrderSalon(db, env, orderId, b, origin = '') {
  const row = await one(db, 'SELECT * FROM orders WHERE id=?', orderId);
  must(row && row.status === 'paid', 'ابتدا باید پرداخت سفارش تأیید شود.', 400);
  must(row.salon_id, 'سالن برای این سفارش پیدا نشد.', 404);
  const k = String(b?.access_key || '').trim().toUpperCase().replace(/\s+/g, '');
  must(k && row.access_key_hash && same(await hashKey(k), row.access_key_hash), 'کلید دسترسی سفارش معتبر نیست.', 403);
  const salon = await one(db, 'SELECT * FROM salons WHERE id=?', row.salon_id);
  must(salon, 'سالن پیدا نشد.', 404);
  const name = text(String(b?.salon_name || ''), 100);
  must(name.length >= 2, 'نام مزون یا سالن را بنویسید.');
  const sl = String(b?.slug || '').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  must(/^[a-z][a-z0-9-]{1,44}[a-z0-9]$/.test(sl) && !RESERVED_SLUGS.has(sl), 'آدرس ساب‌دامین باید ۳ تا ۴۶ حرف انگلیسی، عدد یا خط تیره (-) باشد و با حرف شروع شود.');
  must(!await one(db, 'SELECT 1 FROM salons WHERE slug=? AND id<>?', sl, salon.id), 'این آدرس ساب‌دامین قبلاً توسط سالن دیگری ثبت شده است.', 409);
  const pass = String(b?.password || '');
  must(pass.length >= 6 && pass.length <= 64, 'رمز عبور باید حداقل ۶ کاراکتر باشد.');
  const tpl = TEMPLATES.has(String(b?.template || '')) ? String(b.template) : 'classic';
  let prof = {}; try { prof = JSON.parse(salon.profile || '{}') || {}; } catch {}
  let cfg = {}; try { cfg = JSON.parse(salon.settings || '{}') || {}; } catch {}
  const manager = text(String(b?.manager || ''), 80);
  const city = text(String(b?.city || ''), 40);
  const address = text(String(b?.address || ''), 240);
  const phoneVal = digits(String(b?.phone || '')).replace(/[\s()-]/g, '');
  if (phoneVal) must(/^\+?\d{5,15}$/.test(phoneVal), 'شماره تماس سالن معتبر نیست.');
  const ig = text(String(b?.instagram || '').replace(/^@/, '').replace(/^https?:\/\/(?:www\.)?instagram\.com\//i, '').replace(/\/.*$/, ''), 60);
  const hours = text(String(b?.hours || ''), 120);
  const bio = text(String(b?.bio || ''), 400);
  if (manager) prof.manager = manager;
  if (address || city) prof.address = address ? (city && !address.includes(city) ? city + '، ' + address : address) : city;
  if (phoneVal) prof.phone = phoneVal;
  if (ig) prof.instagram = 'https://instagram.com/' + ig;
  if (hours) prof.hours = hours;
  if (bio) prof.bio = bio;
  prof.template = tpl;
  cfg.panel_user = sl;
  cfg.panel_pass_hash = await hashPassword(pass);
  cfg.template = tpl;
  cfg.setup_done = true;
  await run(db, 'UPDATE salons SET slug=?,name=?,profile=?,settings=? WHERE id=?', sl, name, JSON.stringify(prof), JSON.stringify(cfg), salon.id);
  await run(db, 'UPDATE orders SET salon_name=?,city=? WHERE id=?', name, city || row.city || '', row.id);
  const updated = await one(db, 'SELECT * FROM orders WHERE id=?', row.id);
  return publicOrder(db, env, updated, {key: k, password: pass, origin});
}

/* ---------- panel sessions ---------- */
/* Either the access key (AY-...) or the salon's subdomain username + password is traded once
   for a random session token; only the token hash rests in the database. */
export async function panelLogin(db, input) {
  let row = null, salon = null;
  if (input && typeof input === 'object' && !input.key && (input.username || input.password)) {
    const user = String(input.username || '').trim().toLowerCase();
    const pass = String(input.password || '');
    must(/^[a-z][a-z0-9-]{1,45}[a-z0-9]$/.test(user) && pass.length >= 4 && pass.length <= 128, 'نام کاربری یا رمز عبور درست نیست.', 401);
    salon = await one(db, 'SELECT * FROM salons WHERE slug=?', user);
    let storedHash = '';
    try { storedHash = JSON.parse(salon?.settings || '{}').panel_pass_hash || ''; } catch {}
    must(salon && storedHash && await verifyPassword(pass, storedHash), 'نام کاربری یا رمز عبور درست نیست.', 401);
    row = await one(db, "SELECT * FROM orders WHERE salon_id=? AND kind IN ('plan','images','pack') AND status='paid' ORDER BY confirmed_at DESC LIMIT 1", salon.id);
    must(row, 'پلن فعالی برای این سالن پیدا نشد.', 401);
  } else {
    const rawKey = typeof input === 'object' && input ? input.key : input;
    const k = String(rawKey || '').trim().toUpperCase().replace(/\s+/g, '');
    must(/^AY-[2-9A-HJ-NP-Z]{9}$/.test(k), 'کلید ورود معتبر نیست.', 401);
    row = await one(db, "SELECT * FROM orders WHERE access_key_hash=? AND kind IN ('plan','images','pack') AND status='paid' ORDER BY confirmed_at DESC LIMIT 1", await hashKey(k));
    must(row && row.salon_id, 'این کلید یا تأیید نشده یا عوض شده است.', 401);
    salon = await one(db, 'SELECT * FROM salons WHERE id=?', row.salon_id);
    must(salon, 'سالن پیدا نشد.', 404);
  }
  const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, '0')).join('');
  const now = Date.now();
  await run(db, 'INSERT INTO panel_sessions(id,order_id,salon_id,expires_at,created_at) VALUES(?,?,?,?,?)', await hash('panel:' + token), row.id, salon.id, now + PANEL_DAYS * 86400000, now);
  return {order: row, salon, token, maxAge: PANEL_DAYS * 86400};
}

export async function panelSalon(req, db) {
  const raw = (req.headers.get('cookie') || '').match(/(?:^|; )ayneh_panel=([a-f0-9]{64})(?:;|$)/)?.[1];
  must(raw, 'برای دیدن پنل سالن وارد شوید.', 401);
  const s = await one(db, 'SELECT * FROM panel_sessions WHERE id=? AND expires_at>?', await hash('panel:' + raw), Date.now());
  must(s, 'نشست پنل منقضی شده؛ با کلید خود دوباره وارد شوید.', 401);
  const order = await one(db, "SELECT * FROM orders WHERE id=? AND status='paid'", s.order_id);
  const salon = await one(db, 'SELECT * FROM salons WHERE id=?', s.salon_id);
  must(order && salon, 'نشست پنل منقضی شده؛ با کلید خود دوباره وارد شوید.', 401);
  return {order, salon, session: s.id};
}

export async function panelLogout(req, db) {
  const raw = (req.headers.get('cookie') || '').match(/(?:^|; )ayneh_panel=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (raw) await run(db, 'DELETE FROM panel_sessions WHERE id=?', await hash('panel:' + raw));
}

/* A lost key: a new one for the order; every open panel session for it ends at once. */
export async function rekeyOrder(db, id) {
  const row = await one(db, "SELECT id FROM orders WHERE id=? AND kind IN ('plan','images','pack') AND status='paid'", id);
  must(row, 'این سفارش تأیید نشده است', 409);
  const fresh = newAccessKey();
  await run(db, 'UPDATE orders SET access_key_hash=?,updated_at=? WHERE id=?', await hashKey(fresh), Date.now(), row.id);
  await run(db, 'DELETE FROM panel_sessions WHERE order_id=?', row.id);
  return fresh;
}

/* «پنل شما باز شد»: the four things between a new panel and its first customer (owner's
   wording). Each one ticks itself when the server sees it done; the salon can also tick (or
   untick) any of them by hand, kept in salons.settings.checklist. The credit dates come from
   the plan, never from the browser. */
export const CHECKLIST = [
  {key: 'portfolio', label: 'نمونه‌های کارتان را اضافه کنید'},
  {key: 'bot', label: 'ربات تلگرام را وصل کنید'},
  {key: 'try', label: 'نمونه‌ای بسازید و نتیجه را ببینید'},
  {key: 'share', label: 'لینک خودتان را به مشتریان بدهید'},
];
function checklistOf(salon, seen, credit) {
  let ticks = {};
  try { ticks = JSON.parse(salon.settings || '{}').checklist || {}; } catch {}
  const auto = {portfolio: seen.portfolio, bot: seen.bot, try: seen.tried, share: seen.shared};
  /* Only the steps this plan has: an image-only salon has no gallery and no bot. */
  const items = CHECKLIST.filter(c => (c.key !== 'portfolio' || can(salon, 'gallery')) && (c.key !== 'bot' || can(salon, 'bot')))
    .map(c => ({...c, done: !!ticks[c.key] || !!auto[c.key], auto: !!auto[c.key]}));
  const plan = PLANS[credit?.plan] || {};
  return {
    items, done: items.filter(i => i.done).length, total: items.length,
    started_at: credit?.start || null, until: credit?.until || null,
    /* «پنل آرایشگاه» also invites colleagues: the users it is paid for now (the plan table's
       `seats`, or more bought on the order), 0 on a single-service plan. */
    users: seatsOf(salon),
  };
}
export async function tickChecklist(db, {salon}, key, done) {
  must(CHECKLIST.some(c => c.key === key), 'این مورد در فهرست نیست.', 400);
  await run(db, "UPDATE salons SET settings=json_set(COALESCE(settings,'{}'),'$.checklist',json_patch(COALESCE(json_extract(settings,'$.checklist'),'{}'),?)) WHERE id=?",
    JSON.stringify({[key]: !!done}), salon.id);
  return {ok: true, key, done: !!done};
}

/* What the salon panel shows: the page, the plan and its credits, the setup steps, the last
   requests and the first portfolio items — nothing that pretends work was done that was not. */
export async function panelDashboard(db, env, {order, salon}) {
  const [leads, portfolio, team, credit, topups, tried] = await Promise.all([
    all(db, 'SELECT id,status,created_at FROM leads WHERE salon_id=? ORDER BY created_at DESC LIMIT 5', salon.id),
    all(db, 'SELECT id,title,line,images FROM portfolio WHERE salon_id=? AND published=1 ORDER BY created_at DESC LIMIT 60', salon.id),
    all(db, 'SELECT id,name,specialty,is_manager FROM team WHERE salon_id=? AND active=1', salon.id),
    balance(db, salon),
    all(db, "SELECT id,ref,credits,amount,status,created_at FROM orders WHERE salon_id=? AND kind='topup' ORDER BY created_at DESC LIMIT 5", salon.id),
    one(db, "SELECT 1 n FROM generations WHERE salon_id=? AND state<>'fail' LIMIT 1", salon.id),
  ]);
  const origin = env.APP_ORIGIN || '';
  const p = (() => { try { return JSON.parse(salon.profile || '{}'); } catch { return {}; } })();
  /* The setup steps follow the plan (every paid plan has the bot today; the check stays so a
     plan without it would never be asked for one). */
  const hasBot = can(salon, 'bot');
  const cap = seatsOf(salon);
  const onSalonPlan = cap > 0;
  const hasPage = can(salon, 'page');
  const steps = [
    ...(hasPage ? [
      {key: 'profile', label: 'نشانی، ساعت کار و یک توضیح کوتاه برای صفحه بنویسید', done: !!(p.bio || p.hours)},
      {key: 'phone', label: 'شمارهٔ تماسی را که مشتری‌ها ببینند بنویسید', done: !!p.phone},
      {key: 'portfolio', label: 'اولین نمونه‌کارتان را اضافه کنید', done: portfolio.length > 0},
      {key: 'share', label: 'لینک صفحه را در بیو اینستاگرام بگذارید تا اولین درخواست برسد', done: leads.length > 0},
    ] : [{key: 'try', label: 'با لینک خودتان یک نمونه بسازید', done: !!tried}]),
    ...(hasBot ? [
      {key: 'telegram', label: 'ربات تلگرام را وصل کنید', done: !!salon.telegram_chat_id},
      {key: 'team', label: 'اگر همکار دارید، از ربات اضافه‌شان کنید (اختیاری)', done: team.length > 0},
    ] : []),
  ];
  const root = rootDomainOf(env, origin);
  return {
    salon: {name: salon.name, slug: salon.slug, url: origin + '/s/' + salon.slug, subdomain_url: 'https://' + salon.slug + '.' + root + '/', admin_url: 'https://' + salon.slug + '.' + root + '/admin'},
    plan: credit ? (credit.plan === 'images' ? 'فقط ساخت تصویر' : PLANS[credit.plan]?.name || credit.plan) : (PLANS[order.plan]?.name || order.plan),
    paid_at: order.confirmed_at, ref: order.ref,
    credits: credit, topup: {images: TOPUP.images, amount: TOPUP.amount},
    /* What this plan opens; a locked card names the plan that opens it and links to the plans. */
    features: featuresOf(salon), opened_by: OPENED_BY, service: (() => { try { return JSON.parse(salon.settings || '{}').service || order.service || 'hair'; } catch { return 'hair'; } })(),
    /* «پنل آرایشگاه»: users paid for (the manager is one) and how many are in use. */
    seats: onSalonPlan ? {cap, used: 1 + team.filter(t => !t.is_manager).length} : null,
    bot_linked: !!(salon.telegram_chat_id || salon.bale_chat_id),
    topups: topups.map(t => ({ref: t.ref, credits: t.credits, amount: toman(t.amount), status: t.status, created_at: t.created_at})),
    leads: leads.map(l => ({id: l.id, status: l.status, created_at: l.created_at})),
    portfolio: portfolio.map(x => ({id: x.id, title: x.title, line: x.line, image: (JSON.parse(x.images || '[]')[0]) || ''})),
    profile: {bio: p.bio || '', address: p.address || '', hours: p.hours || '', phone: p.phone || '', instagram: String(p.instagram || '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')},
    /* Plans the salon can renew to or upgrade to, straight from the panel. */
    /* A salon on «پنل آرایشگاه» is offered only those (going back to one service is a support call). */
    /* Pricing v2: what the salon has now and where it buys more (/pricing, worker/orders.js quote). */
    pricing: credit && credit.v2 ? {
      tier: tierNow(planOf(salon)), image_only: imageOnly(salon), active: credit.active, until: credit.until,
      sub: PLANS[credit.plan]?.tier === 'full' ? {key: credit.plan, name: PLANS[credit.plan].name, line: PLANS[credit.plan].line} : null,
      pool: credit.pool, staff: await staffCredits(db, salon), prices: Object.fromEntries(Object.entries(IMAGE_PRICES).map(([k, v]) => [k, v.single])),
      lines: credit.lines, offered: (() => { try { const l = JSON.parse(salon.settings || '{}').lines; return Array.isArray(l) ? l : []; } catch { return []; } })(),
    } : null,
    plans: Object.entries(PLANS).filter(([key, v]) => !isV2(key) && (!onSalonPlan || v.seats > 0))
      .map(([key, v]) => ({key, name: v.name, months: v.months, amount: planAmount(key), credits: v.credits, seats: v.seats, seat_amount: v.seat_amount})),
    setup: {steps, done: steps.filter(s => s.done).length, total: steps.length},
    checklist: checklistOf(salon, {portfolio: portfolio.length > 0, bot: !!(salon.telegram_chat_id || salon.bale_chat_id), tried: !!tried, shared: leads.length > 0}, credit),
    bot: {telegram: !!(env.TELEGRAM_BOT_TOKEN), bale: !!(env.BALE_BOT_TOKEN)},
  };
}

export {MONTH};
