import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {database,memoryBucket} from '../scripts/local-adapter.mjs';
import app from '../worker/index.js';
import {PLANS} from '../worker/prices.js';
import {amountMode} from '../worker/paysms.js';

const origin='https://test.example';
const OWNER={user:'owner-a',email:'owner@test'};
const migrations=readdirSync(new URL('../drizzle/',import.meta.url)).filter(f=>f.endsWith('.sql')).sort();
function fixture(){const DB=database();for(const f of migrations)DB.sql.exec(readFileSync(new URL('../drizzle/'+f,import.meta.url),'utf8'));DB.sql.exec("INSERT INTO app_settings(key,value,updated_at) VALUES('legacy_plans','1',0)");return {DB,BUCKET:memoryBucket(),OWNER_EMAIL:'owner@test',JOB_TOKEN:'job-test',TRUST_PLATFORM_IDENTITY:'true'};}
const orderBody=(plan='pro',extra={})=>({plan,service:PLANS[plan]?.seats?'all':'hair',salon:'سالن نمونه',name:'سارا محمدی',phone:'۰۹۱۲۱۲۳۴۵۶۷',city:'تهران',consent:true,...extra});
function priced(plan,amount,quota=30){const before={...PLANS[plan]};PLANS[plan].amount=amount;PLANS[plan].quota=quota;return()=>Object.assign(PLANS[plan],before);}
async function call(env,path,body,{user='',email='',headers:extra={}}={}){const headers={origin,'oai-authenticated-user-id':user,'oai-authenticated-user-email':email,...extra};let payload;if(body!==undefined){headers['content-type']='application/json';payload=JSON.stringify(body)}const res=await app.fetch(new Request(origin+path,{method:body===undefined?'GET':'POST',headers,body:payload}),env);let d;try{d=await res.json()}catch{d=null}return {status:res.status,data:d};}

test('pay review: customer reports a missed confirmation; owner sees and resolves it',async()=>{
 const e=fixture();
 const restore=priced('pro',1100000);
 amountMode.roundFirst=true;          // keep the round price so the review can match by amount
 try{
  const o=await call(e,'/api/order',orderBody());
  assert.equal(o.status,200,'order opens');
  const key=(await call(e,'/api/owner/payment',undefined,OWNER)).data.webhook.key;

  // Public, no token: a customer reports the exact paid amount.
  const r1=await call(e,'/api/pay/review',{amount:o.data.amount,name:'رضا کریمی',phone:'09127654321',note:'واریز کردم ولی تأیید نشد'});
  assert.equal(r1.status,200);
  assert.equal(r1.data.ok,true);
  assert.equal(r1.data.matched,true,'review matches the open order by amount');
  assert.equal(r1.data.ref,o.data.ref);

  // A wrong amount does not match any order.
  const r2=await call(e,'/api/pay/review',{amount:777,phone:'09123334455'});
  assert.equal(r2.data.matched,false);

  // Honeypot bots fill is swallowed.
  const h=await call(e,'/api/pay/review',{website:'spam',phone:'09123334455'});
  assert.equal(h.status,200);

  // A report without name/phone (the panel checkout hides those fields) is enriched from the
  // matched order, so the owner's app always gets the full picture.
  const r3=await call(e,'/api/pay/review',{amount:o.data.amount});
  assert.equal(r3.data.ok,true);
  assert.equal(r3.data.matched,true);

  // The owner's app gets the open reviews through the same token as /api/pay/sms.
  const hist=await call(e,'/api/pay/history',{},{headers:{authorization:'Bearer '+key}});
  assert.equal(hist.status,200);
  const rev=hist.data.reviews.find(x=>x.phone.endsWith('654321'));
  assert.ok(rev,'owner app sees the review with name/phone/amount');
  assert.ok(rev.order_id,'review is linked to the matching order');
  assert.equal(rev.name,'رضا کریمی');
  const rev2=hist.data.reviews.find(x=>x.amount===o.data.amount*10&&x.name==='سارا محمدی');
  assert.ok(rev2,'the bare report is linked and named from the order');
  assert.equal(rev2.phone,'09121234567','the order buyer’s mobile, in the shape the app shows');
  assert.ok(rev2.order_id);

  // Owner marks it handled; it leaves the open list.
  const res=await call(e,'/api/pay/review/'+rev.id+'/resolve',{},{headers:{authorization:'Bearer '+key}});
  assert.equal(res.status,200);
  const hist2=await call(e,'/api/pay/history',{},{headers:{authorization:'Bearer '+key}});
  assert.equal(hist2.data.reviews.find(x=>x.id===rev.id),undefined,'resolved review leaves the open list');

    // The review endpoint rejects nothing public but a missing amount AND ref is allowed (owner decides).
    assert.equal((await call(e,'/api/pay/review',{phone:'09129998877'})).data.ok,true);
 }finally{restore();amountMode.roundFirst=true;}
});

test('pay review on a closed order: matched by ref, the order flips to reviewing',async()=>{
 const e=fixture();
 const restore=priced('pro',1100000);
 amountMode.roundFirst=true;
 try{
  const o=await call(e,'/api/order',orderBody());
  assert.equal(o.status,200,'order opens');
  // The 10 minutes pass with no confirmation — the state the review button appears in.
  await e.DB.prepare("UPDATE orders SET status='expired',expires_at=? WHERE id=?").bind(Date.now()-1000,o.data.id).run();

  // The customer's own page sends its ref: the request finds the order whatever else matches.
  const r=await call(e,'/api/pay/review',{ref:o.data.ref,amount:o.data.amount,name:'سارا محمدی',phone:'09121234567',note:'واریز کردم، تأیید نیامد'});
  assert.equal(r.status,200);
  assert.equal(r.data.ok,true);
  assert.equal(r.data.matched,true,'matched by the order ref');
  assert.equal(r.data.ref,o.data.ref);

  // A closed order nobody can confirm flips to reviewing: manual confirm accepts that state,
  // and the customer's page keeps waiting for the owner instead of showing a dead end.
  const after=await call(e,'/api/order/'+o.data.id);
  assert.equal(after.data.status,'reviewing');

  // The owner's app receives the request with every detail.
  const key=(await call(e,'/api/owner/payment',undefined,OWNER)).data.webhook.key;
  const hist=await call(e,'/api/pay/history',{},{headers:{authorization:'Bearer '+key}});
  const rev=hist.data.reviews.find(x=>x.order_id===o.data.id);
  assert.ok(rev,'app sees the review');
  assert.equal(rev.amount,o.data.amount*10,'amount stored in rials');
  assert.equal(rev.name,'سارا محمدی');
  assert.equal(rev.phone,'09121234567');
  assert.equal(rev.note,'واریز کردم، تأیید نیامد');
 }finally{restore();amountMode.roundFirst=true;}
});

test('pay review on customer_pack (ayneh-salon.site): expired order flips to reviewing and sheet ships review UI',async()=>{
 const e=fixture();
 const {packsJS}=await import('../worker/regularpage.js');
 assert.ok(packsJS.includes('/api/pay/review'),'coin sheet posts to /api/pay/review');
 assert.ok(packsJS.includes("o.status==='reviewing'"),'coin sheet handles reviewing state');
 const o=await call(e,'/api/c/order',{toman:100000,v:'a'.repeat(32)});
 assert.equal(o.status,200,'customer_pack order opens');
 await e.DB.prepare("UPDATE orders SET status='expired',expires_at=? WHERE id=?").bind(Date.now()-1000,o.data.id).run();
 const r=await call(e,'/api/pay/review',{ref:o.data.ref,amount:o.data.amount,phone:'09121112233',note:'سکه'});
 assert.equal(r.status,200);
 assert.equal(r.data.matched,true);
 const after=await call(e,'/api/c/order/'+o.data.id);
 assert.equal(after.data.status,'reviewing');
});
