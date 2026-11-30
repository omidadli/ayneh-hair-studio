// The owner's order buttons in the bot (worker/telegram.js «ord:», worker/orders.js orderKeys):
// every order reaches her chat with the full details, and she confirms or rejects it by hand —
// two taps for تأیید so a stray tap never opens a paid plan, one for رد.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {database, memoryBucket} from '../scripts/local-adapter.mjs';
import app from '../worker/index.js';
import {PLANS} from '../worker/prices.js';
import {amountMode} from '../worker/paysms.js';

const origin = 'https://test.example';
const OWNER = {user: 'owner-a', email: 'owner@test'};
const OWNER_CHAT = '555';
const migrations = readdirSync(new URL('../drizzle/', import.meta.url)).filter(f => f.endsWith('.sql')).sort();
function fixture() {
  const DB = database();
  for (const f of migrations) DB.sql.exec(readFileSync(new URL('../drizzle/' + f, import.meta.url), 'utf8'));
  DB.sql.exec("INSERT INTO app_settings(key,value,updated_at) VALUES('legacy_plans','1',0)");
  return {DB, BUCKET: memoryBucket(), OWNER_EMAIL: 'owner@test', JOB_TOKEN: 'job-test', TRUST_PLATFORM_IDENTITY: 'true'};
}
const orderBody = (plan = 'pro', extra = {}) => ({plan, service: PLANS[plan]?.seats ? 'all' : 'hair', salon: 'سالن نمونه', name: 'سارا محمدی', phone: '۰۹۱۲۱۲۳۴۵۶۷', city: 'تهران', consent: true, ...extra});
async function call(env, path, body, {user = '', email = '', headers: extra = {}} = {}) {
  const headers = {origin, 'oai-authenticated-user-id': user, 'oai-authenticated-user-email': email, ...extra};
  let payload;
  if (body !== undefined) {headers['content-type'] = 'application/json'; payload = JSON.stringify(body);}
  const res = await app.fetch(new Request(origin + path, {method: body === undefined ? 'GET' : 'POST', headers, body: payload}), env);
  let d; try {d = await res.json();} catch {d = null;}
  return {status: res.status, data: d};
}
// Telegram stand-in: records every call, never reaches the network (same as app.test.mjs).
function mockTelegram() {
  const calls = [], previous = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (!u.startsWith('https://api.telegram.org/')) return previous(url, init);
    const method = u.split('/').pop();
    let body = init?.body; body = typeof body === 'string' ? JSON.parse(body || '{}') : body;
    calls.push({method, body});
    return Response.json({ok: true, result: {message_id: 1}});
  };
  return {calls, restore() {globalThis.fetch = previous;}, sent(text) {return calls.filter(c => c.method === 'sendMessage' && (!text || text.test(c.body.text || '')));}, answers() {return calls.filter(c => c.method === 'answerCallbackQuery').map(c => c.body.text || '');}};
}
const tgEnv = e => Object.assign(e, {TELEGRAM_BOT_TOKEN: '123:abc', TELEGRAM_WEBHOOK_SECRET: 'hook-secret', TELEGRAM_BOT_USERNAME: 'ayneh_bot'});
const hook = (env, update, secret = 'hook-secret') => app.fetch(new Request(origin + '/api/telegram/webhook', {method: 'POST', headers: {'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret}, body: JSON.stringify(update)}), env);
const tap = (env, data, chat = 555, id = 'q' + Math.random().toString(36).slice(2)) => hook(env, {callback_query: {id, data, message: {chat: {id: chat}, message_id: 9}}});
const order = (db, id) => db.sql.prepare('SELECT * FROM orders WHERE id=?').get(id);
const reviewStatus = (db, orderId) => db.sql.prepare("SELECT status s FROM pay_review WHERE order_id=? ORDER BY created_at DESC LIMIT 1").get(orderId)?.s;
const keys = msg => (msg?.body?.reply_markup?.inline_keyboard || []).flat().map(b => b.callback_data);

test('every order reaches the owner chat with full details; تأیید/رد work there, strangers cannot', async () => {
  const e = tgEnv(fixture());
  e.DB.sql.exec("INSERT INTO owner_chats(platform,chat_id,created_at) VALUES('telegram','" + OWNER_CHAT + "',0)");
  const tg = mockTelegram();
  try {
    // 1. A new plan order tells the owner: name, mobile, ref, amount — and the two buttons.
    const o = await call(e, '/api/order', orderBody());
    assert.equal(o.status, 200, JSON.stringify(o));
    const opened = tg.sent(/باز شد/).find(m => m.body.chat_id === OWNER_CHAT);
    assert(opened, 'the opened order is sent to the owner chat');
    const text = opened.body.text;
    for (const part of [/سارا محمدی/, /09121234567/, new RegExp(o.data.ref), /تومان/, /دقیقه/]) assert.match(text, part);
    assert.deepEqual(keys(opened), ['ord:ok:' + o.data.id, 'ord:no:' + o.data.id]);

    // 2. A stranger's tap on the same buttons changes nothing.
    await tap(e, 'ord:ok:' + o.data.id, 999);
    assert.match(tg.answers().at(-1), /فقط برای صاحب آینه/);
    assert.equal(order(e.DB, o.data.id).status, 'open', 'a stranger cannot confirm');

    // 3. تأیید is two taps: the first swaps the keyboard and asks for «بله».
    await tap(e, 'ord:ok:' + o.data.id);
    assert.match(tg.answers().at(-1), /«بله» را بزنید/);
    assert.equal(order(e.DB, o.data.id).status, 'open', 'the preview tap confirms nothing');
    const preview = tg.calls.filter(c => c.method === 'editMessageReplyMarkup').at(-1);
    assert.deepEqual(keys({body: preview.body}), ['ord:ok2:' + o.data.id, 'ord:back:' + o.data.id]);

    // 4. The second tap pays: the order opens, the review list is cleared and the paid message
    //    carries the mobile, the amount, the ref and who confirmed.
    await tap(e, 'ord:ok2:' + o.data.id);
    assert.match(tg.answers().at(-1), /پرداخت تأیید شد/);
    const paidRow = order(e.DB, o.data.id);
    assert.equal(paidRow.status, 'paid');
    assert.equal(paidRow.confirmed_by, 'telegram');
    const paid = tg.sent(/تأیید شد · /).find(m => m.body.chat_id === OWNER_CHAT);
    assert(paid, 'the paid confirmation is sent too');
    for (const part of [new RegExp(o.data.ref), /09121234567/, /تومان/, /تلگرام \(دستی شما\)/]) assert.match(paid.body.text, part);
    const done = tg.calls.filter(c => c.method === 'editMessageReplyMarkup').at(-1);
    assert.match(keys({body: done.body})[0], /^ord:done:/);

    // 5. رد is one tap plus «بله»; a second order proves it, and a paid order refuses to be rejected.
    const o2 = await call(e, '/api/order', orderBody('pro', {name: 'کسی دیگر', phone: '۰۹۱۲۰۰۰۰۰۰۱'}));
    assert.equal(o2.status, 200);
    await tap(e, 'ord:no:' + o2.data.id);
    assert.match(tg.answers().at(-1), /«بله» را بزنید/);
    await tap(e, 'ord:no2:' + o2.data.id);
    assert.match(tg.answers().at(-1), /رد شد/);
    assert.equal(order(e.DB, o2.data.id).status, 'cancelled');
    await tap(e, 'ord:no:' + o.data.id);
    assert.match(tg.answers().at(-1), /قابل رد نیست/, 'paid orders refuse rejection');
    assert.equal(order(e.DB, o.data.id).status, 'paid');
  } finally {tg.restore();}
});

test('the 10-minute window closing reaches the bot too, and a late payment is decided from Telegram', async () => {
  const e = tgEnv(fixture());
  e.DB.sql.exec("INSERT INTO owner_chats(platform,chat_id,created_at) VALUES('telegram','" + OWNER_CHAT + "',0)");
  const tg = mockTelegram();
  try {
    const o = await call(e, '/api/order', orderBody());
    assert.equal(o.status, 200);
    // The window passes; the next poll closes it and the owner hears it with the same buttons.
    e.DB.sql.prepare('UPDATE orders SET expires_at=? WHERE id=?').run(Date.now() - 1000, o.data.id);
    await call(e, '/api/order/' + o.data.id);
    assert.equal(order(e.DB, o.data.id).status, 'expired');
    const exp = tg.sent(/مهلت پرداخت/).find(m => m.body.chat_id === OWNER_CHAT);
    assert(exp, 'the expiry alert is sent');
    for (const part of [/سارا محمدی/, /09121234567/, new RegExp(o.data.ref), /تومان/]) assert.match(exp.body.text, part);
    assert.deepEqual(keys(exp), ['ord:ok:' + o.data.id, 'ord:no:' + o.data.id]);

    // The money arrived late: the owner taps تأیید — with the order's amount as the proof — and
    // the expired order is paid (confirmOrder, by 'telegram').
    await tap(e, 'ord:ok:' + o.data.id);
    await tap(e, 'ord:ok2:' + o.data.id);
    assert.match(tg.answers().at(-1), /پرداخت تأیید شد/);
    const row = order(e.DB, o.data.id);
    assert.equal(row.status, 'paid');
    assert.equal(row.confirmed_by, 'telegram');

    // A second expired order the customer reported through /api/pay/review: the review message
    // carries the same buttons, and رد both cancels the order and clears the review.
    const o2 = await call(e, '/api/order', orderBody('pro', {name: 'مریم احمدی', phone: '۰۹۱۲۳۳۳۴۴۵۵'}));
    e.DB.sql.prepare('UPDATE orders SET expires_at=? WHERE id=?').run(Date.now() - 1000, o2.data.id);
    await call(e, '/api/order/' + o2.data.id);
    const r = await call(e, '/api/pay/review', {amount: o2.data.amount, name: 'مریم احمدی', phone: '09123334455', note: 'واریز کردم'});
    assert.equal(r.data.matched, true, 'the review matches the expired order');
    const review = tg.sent(/درخواست بررسی/).find(m => m.body.chat_id === OWNER_CHAT);
    assert(review, 'the review request reaches the bot');
    assert.match(review.body.text, /مریم احمدی/);
    assert.deepEqual(keys(review), ['ord:ok:' + o2.data.id, 'ord:no:' + o2.data.id]);
    await tap(e, 'ord:no:' + o2.data.id);
    await tap(e, 'ord:no2:' + o2.data.id);
    assert.equal(order(e.DB, o2.data.id).status, 'cancelled');
    assert.equal(reviewStatus(e.DB, o2.data.id), 'resolved', 'rejecting clears the review request');
    // Confirming another reviewed order pays it and clears its review as well.
    const o3 = await call(e, '/api/order', orderBody('pro', {name: 'نگار شریفی', phone: '۰۹۱۲۴۴۴۵۵۶۶'}));
    e.DB.sql.prepare('UPDATE orders SET expires_at=? WHERE id=?').run(Date.now() - 1000, o3.data.id);
    await call(e, '/api/order/' + o3.data.id);
    await call(e, '/api/pay/review', {amount: o3.data.amount, name: 'نگار شریفی', phone: '09124445566'});
    await tap(e, 'ord:ok:' + o3.data.id);
    await tap(e, 'ord:ok2:' + o3.data.id);
    assert.equal(order(e.DB, o3.data.id).status, 'paid');
    assert.equal(reviewStatus(e.DB, o3.data.id), 'resolved', 'confirming clears the review request');
  } finally {tg.restore();}
});
