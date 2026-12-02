import {cityFromCookie,cityOf} from './cities.js';
import {saveActivation,activationAsset} from './activation.js';
import {Problem,must,phone,text,safeLink,transferPrompt,uid,token,hash,digits,limited} from './domain.js';
import {styles} from './legacy.js';
import {identity,issueCookie,clearCookie,same,passwordLoginEnabled} from './auth.js';
import {bucketFor,putImage} from './storage.js';
import {botReady,deliverLead,deliverPending,newLinkCode,setWebhook,inboxes,followLinks,PLATFORMS,platformReady,baleSecret,staffInvite,notifyConflict,expireStates,askTransfer,transferTick} from './telegram.js';
import {LINE_KEYS,lineStyles,cleanOptions,linePrompt,optionText,LINE_LABEL} from './lines.js';
import {ownerLink,alertUnanswered,maybeDigest,setupStatus,digest,notifyOwner,setting} from './alerts.js';
import {attribute,ownerFor,createStaff,requestTransfer,cancelTransfer,pendingTransfer,report,team as teamOf,liveStaff,staffOf,SPECIALTIES} from './referral.js';
import {stats} from './stats.js';
import {smsReady,inviteReady,sendOtp} from './sms.js';
import {createTrial,trialOf,trialLive,trialPublic,spendTrialImage,trialByToken,maskPhone,TRIAL_IMAGES} from './trial.js';
import {mainOrigin} from './hosts.js';
const trialToken=req=>((req.headers.get('cookie')||'').match(/(?:^|;\s*)ayneh_trial=([a-f0-9]{48})/)||[])[1]||'';
function tehranRange(u){
 const fs=u.searchParams.get('from')||'',ts=u.searchParams.get('to')||'';
 const dayMs=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(s+'T00:00:00+03:30'):NaN;
 let f=dayMs(fs),t=dayMs(ts);
 if(Number.isNaN(f)&&Number.isNaN(t))return {};
 if(Number.isNaN(f))f=0;
 if(Number.isNaN(t))t=Date.now()+1;else t+=86400000;
 if(f>t){const tmp=f;f=t-86400000;t=tmp+86400000;}
 return {from:f,to:t};
}
import {PLANS as PLANS_TABLE} from './prices.js';
import {smsConfirm,newPairCode,redeemPairCode,orderDetails} from './paysms.js';
import {submitReview,listReviews,resolveReview} from './payreview.js';
import {createTestOrder} from './orders.js';
import {createOrder,createPurchase,createPanelPurchase,createStaffPurchase,staffInfo,capacity,createTopup,createRenewal,customerOrder,setCoupon,confirmOrder,webhookConfirm,reopenOrder,rekeyOrder,closeExpired,cardSetting,saveCard,
 webhookKey,rotateWebhookKey,cardList,removeCard,smsSenders,panelLogin,panelSalon,panelLogout,panelDashboard,tickChecklist,checkOrderSlug,setupOrderSalon,ORDER_MINUTES,SERVICE_LABEL} from './orders.js';
import {spendCredit,planOf} from './credits.js';
import {can,featuresOf,OPENED_BY,linesOf,imageOnly} from './plans.js';
import {panelApi,bookingTick} from './panelapi.js';
import {weeklySummaries} from './reports.js';
import {regularApi} from './regular.js';
import {payForImage,quotaView,isDirect,ownImage,accountFor,customerBalance} from './customers.js';
import {spendDemoImage} from './demo.js';
import {recordTiming} from './timing.js';
import {attachReferral,refOf} from './rewards.js';
import {IMAGE_COINS,EXPORT_COINS,EXPORT_KINDS,STORY_REWARD_COINS} from './customerprices.js';
/* Every model call (image jobs and the consultant's vision chat) lives in worker/ai.js:
   one provider door, one rate limiter, one result cache. */
import {createImageTask,uploadProvider,IMAGE_MODELS,recordInfo} from './ai.js';
export {IMAGE_MODELS};
/* The beauty consultant (phase 1): routes + the stylist's one-time share page. */
import {consultApi} from './consult.js';
export {putImage};

const J=(v,s=200,h={})=>new Response(JSON.stringify(v),{status:s,headers:{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store',...h}});
const parse=s=>{try{return JSON.parse(s||'{}')}catch{return {}}};
const one=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const run=(db,sql,...args)=>db.prepare(sql).bind(...args).run();

/* Anonymous landing-funnel telemetry. Values are clamped before text() so a
   malicious payload cannot overflow a column or smuggle a long identifier. */
const LANDING_EVENTS=['cta_click','demo_open','wizard_start','wizard_step_complete',
 'wizard_skip','preview_ready','activation_available','otp_sent','otp_verified',
 'lead_submit','lead_submit_failed',
 /* the checkout: a priced plan opens an order, an unpriced «خرید» sends the visitor to the
    demo form, and a paid order is what the salon panel is made of */
 'order_intent','order_open','order_receipt','order_paid','buy_unpriced'];
const attributionOf=b=>{
 const a=b&&typeof b==='object'&&b.attribution&&typeof b.attribution==='object'&&!Array.isArray(b.attribution)?b.attribution:{};
 const val=(k,max)=>text(String(a[k]??'').slice(0,max),max);
 return JSON.stringify({utm_source:val('utm_source',60),utm_medium:val('utm_medium',60),
  utm_campaign:val('utm_campaign',80),utm_content:val('utm_content',80),utm_term:val('utm_term',80),
  referrer:val('referrer',120),landing:val('landing',60),host:val('host',80)});
};
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
const cookie=t=>'ayneh='+t+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800';
const PROFILE_TEXT=['bio','address','hours','manager'],PROFILE_LINKS=['map','instagram','website','telegram'],PROFILE_IMAGES=['logo','cover','portrait'];
const botInfo=env=>({token:botReady(env),secret:!!env.TELEGRAM_WEBHOOK_SECRET,username:PLATFORMS.telegram.user(env),telegram:{ready:platformReady(env,'telegram'),username:PLATFORMS.telegram.user(env)},bale:{ready:platformReady(env,'bale'),username:PLATFORMS.bale.user(env),secret:!!baleSecret(env)}});
// The salon's own work is tryable on customers by default; an owner may switch it off.
const refOn=cfg=>cfg.reference_verified!==false;
// Output shape follows the customer's photo (a hand or an eye close-up is rarely 3:4).
const RATIOS=['1:1','2:3','3:2','3:4','4:3','4:5','5:4','9:16','16:9'];
// Each person gets a few images per service (trial and demo pages have their own budgets) (hairstyle, hair colour, nails, lashes) on a salon page,
// so a test day cannot run up the image bill. A person is this session, this browser id and, once
// verified, this mobile. Failed images do not count; the 360 view counts as a hairstyle image.
// Images a salon page may make per day across all its customers (owner setting; 0 = no cap).
export const DAILY_LIMIT=50;
export const DIRECT_GIFT_PER_IP=6; // gift images per connection per day on the customers' studio
const dailyLimit=cfg=>Number.isInteger(cfg?.daily_limit)?cfg.daily_limit:DAILY_LIMIT;
// The 360 view: the front is her own result photo; only her left profile, the back of her head and
// her right profile are made, three large tiles in one row, so no face is redrawn from the front.
export const VIEWS_PROMPT='Hair consultation turnaround of the SAME woman as photo 1. Exactly 3 equal tiles side by side in one row, no gaps, borders, labels or numbers: tile 1 = exact side profile with her nose pointing to the LEFT edge of the image, tile 2 = the BACK of her head (180 degrees) showing the whole hairstyle from behind, tile 3 = exact side profile with her nose pointing to the RIGHT edge of the image. The two profiles face opposite directions, like a turntable. Each tile: head and shoulders, the same scale and framing, the same plain light background and soft even light. HAIR: in every tile the haircut, length, layers, parting, volume, texture, styling and hair COLOUR, roots and highlights are exactly as in photo 1, seen from that side. FACE: in the profiles keep her real nose, lips, chin, jawline, ear and skin tone from photo 1, natural and unretouched; never beautify, slim or change her face; same clothing neckline as photo 1. Photorealistic, high detail. No text, watermark or collage frame.';
export const QUOTA_PER_LINE=3;
async function quotaUsed(db,salon,s,visitor){
 const rows=await all(db,"SELECT line,COUNT(*) n FROM generations WHERE salon_id=? AND state<>'fail' AND (session_id=? OR (?<>'' AND visitor=?) OR (? IS NOT NULL AND session_id IN (SELECT id FROM sessions WHERE salon_id=? AND verified_phone=?))) GROUP BY line",salon.id,s.id,visitor,visitor,s.verified_phone||null,salon.id,s.verified_phone||null);
 const used={hair:0,color:0,nails:0,lashes:0};for(const r of rows)used[LINE_KEYS.includes(r.line)?r.line:'hair']+=Number(r.n);
 return used;
}
const quotaLeft=used=>Object.fromEntries(LINE_KEYS.map(k=>[k,Math.max(0,QUOTA_PER_LINE-used[k])]));
async function spendQuota(db,salon,s,visitor,line){
 const left=quotaLeft(await quotaUsed(db,salon,s,visitor));
 if(left[line]>0)return;
 const offered=salonLines(salon)||LINE_KEYS;const others=offered.filter(k=>k!==line&&left[k]>0).map(k=>'«'+LINE_LABEL[k]+'»');
 throw new Problem(429,'سهم امتحان «'+LINE_LABEL[line]+'» برای تو تمام شد ('+QUOTA_PER_LINE.toLocaleString('fa-IR')+' تصویر). '+(others.length?'هنوز می‌توانی '+others.join('، ')+' را امتحان کنی، یا همین نتیجه‌ها را برای سالن بفرستی.':'سهم امتحان همهٔ بخش‌ها تمام شده؛ می‌توانی همین نتیجه‌ها را برای سالن بفرستی تا با تو تماس بگیرند.'));
}
// The project's own team: verified mobiles listed in app_settings 'unlimited_phones' (a JSON list,
// kept in the database, never in the code) have no image limits at all.
async function unlimited(db,s){if(!s?.verified_phone)return false;try{const list=JSON.parse(await setting(db,'unlimited_phones')||'[]');return Array.isArray(list)&&list.includes(s.verified_phone)}catch{return false}}
const visitorOf=b=>/^[a-f0-9]{16,32}$/.test(String(b?.v||''))?String(b.v):'';
const refLink=(env,origin,salon,t)=>(env.APP_ORIGIN||origin)+'/s/'+salon.slug+'?r='+t.ref_code;
async function teamView(db,env,salon,origin){return Promise.all((await teamOf(db,salon.id)).map(async t=>{const pt=await pendingTransfer(db,salon.id,t.id);return {id:t.id,name:t.name,specialty:t.specialty,telegram:!!t.telegram_chat_id,bale:!!t.bale_chat_id,invite_pending:!!t.invite_hash&&t.invite_expires>Date.now(),ref:refLink(env,origin,salon,t),transfer:pt?{id:pt.id,to:pt.to_staff,expires_at:pt.expires_at,asked:!!pt.notified}:null}}))}
// Anonymous usage events for the dashboard. The visitor id is random and made by the browser.
export const TRACK_KINDS=['view','tour_start','tour_done','tour_skip','about','photo','look','color','generate','result','gen_fail','view360','send_open','sent','follow','rating','demo','share_open','share','line','color_on_hair','save','wallet','cta','consult','consult_save','consult_ok','export_open','story_reward'];
export async function logEvent(db,salonId,kind,visitor='',meta=''){await run(db,'INSERT INTO events_log(id,salon_id,visitor,kind,meta,created_at) VALUES(?,?,?,?,?,?)',uid(),salonId,/^[a-f0-9]{16,32}$/.test(visitor)?visitor:'',kind,String(meta||'').slice(0,80),Date.now())}
// Ayneh's own pages (the visitor demo and the /try direct salon) show as «سالن آینه» with the site's
// logo and cover (owner's decision); the URLs are static assets, never a customer upload.
function publicSalon(s){const own=s.owner_id==='system'||s.owner_id==='direct';const profile=parse(s.profile);
 if(own)Object.assign(profile,{logo_url:'/landing/ayneh-logo-lg.webp',cover_url:'/landing/salon-cover.webp',bio:profile.bio||'مدل مو، رنگ مو، ناخن و مژه را روی عکس خودتان ببینید.'});
 return {id:s.id,slug:s.slug,name:own?'سالن آینه':s.name,profile};}
// A salon that bought a single-service plan offers that service only (hair = hairstyle, color =
// hair colour; a salon that bought «مدل و رنگ مو» before the split keeps both). «پنل آرایشگاه»,
// salons without a plan, or with no recorded service keep all four lines (worker/plans.js linesOf).
export const salonLines=s=>linesOf(s);

// The salon panel is gone; only the project owner manages salons.
export async function owner(req,env){const who=await identity(req,env);must(who,'برای ورود، رمز مدیر را وارد کنید',401);must(who.via==='password'||(env.OWNER_EMAIL&&who.email===env.OWNER_EMAIL),'فقط مدیر آینه به این بخش دسترسی دارد',403);return who;}
export async function session(req,db,salon){const t=(req.headers.get('cookie')||'').match(/(?:^|; )ayneh=([a-f0-9]{64})(?:;|$)/)?.[1];must(t,'جلسه پیدا نشد؛ صفحه را تازه کنید',401);const s=await one(db,'SELECT * FROM sessions WHERE token_hash=? AND salon_id=? AND expires_at>?',await hash(t),salon.id,Date.now());must(s,'جلسه منقضی شده؛ صفحه را تازه کنید',401);return s;}
async function newSession(db,salon){const raw=token(),s={id:uid(),salon_id:salon.id,customer_id:null,token_hash:await hash(raw),expires_at:Date.now()+7*86400000,created_at:Date.now()};await run(db,'INSERT INTO sessions(id,salon_id,customer_id,token_hash,expires_at,created_at) VALUES(?,?,?,?,?,?)',...Object.values(s));return {s,raw};}
/* The payment apps' token: the Authorization header (Android, any server), or the iPhone page's
   SameSite=Strict cookie — accepted only from a same-origin request, since /api/pay/* skips the
   general Origin check. */
const payToken=(req,u)=>{const h=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'')||req.headers.get('x-webhook-key')||'';if(h)return h;if(req.headers.get('origin')!==u.origin)return '';return decodeURIComponent((req.headers.get('cookie')||'').match(/(?:^|; )aynehpay=([^;]+)/)?.[1]||'')};
const clientIp=req=>req.headers.get('cf-connecting-ip')||(req.headers.get('x-forwarded-for')||'').split(',')[0].trim()||req.headers.get('x-real-ip')||'unknown';
// A customer may only use their own uploads, or published portfolio items the salon marked for try-on.
async function ownMedia(db,s,id){must(/^[a-f0-9-]{36}$/.test(String(id||'')),'عکس معتبر نیست؛ دوباره عکس بگذارید',400);const m=await one(db,'SELECT * FROM media WHERE id=? AND salon_id=?',id,s.salon_id);must(m,'عکس یافت نشد');if(m.session_id!==s.id&&!(s.verified_phone&&m.session_id&&await one(db,'SELECT 1 FROM sessions WHERE id=? AND salon_id=? AND verified_phone=?',m.session_id,s.salon_id,s.verified_phone)))must(await one(db,"SELECT 1 FROM portfolio WHERE salon_id=? AND published=1 AND try_on=1 AND EXISTS(SELECT 1 FROM json_each(images) WHERE value=?)",s.salon_id,id),'عکس متعلق به این جلسه نیست',403);return m;}

// Retention: customer photos, simulations and submissions are kept (the owner asked for permanent
// records: referrals and customer ownership depend on them). Only expired technical rows go.
async function cleanup(env){const now=Date.now();
 await run(env.DB,'DELETE FROM sessions WHERE expires_at<? AND id NOT IN(SELECT session_id FROM requests) AND id NOT IN(SELECT session_id FROM leads) AND id NOT IN(SELECT session_id FROM generations) AND id NOT IN(SELECT session_id FROM media WHERE session_id IS NOT NULL)',now);
 await run(env.DB,'DELETE FROM limits WHERE expires_at<?',now);
 await run(env.DB,'DELETE FROM otps WHERE expires_at<?',now);
 await run(env.DB,'DELETE FROM events_log WHERE created_at<?',now-400*86400000);
 await run(env.DB,'DELETE FROM bot_seen WHERE created_at<?',now-3*86400000);
 await run(env.DB,'DELETE FROM activity WHERE created_at<?',now-400*86400000);
 await run(env.DB,'DELETE FROM ai_cache WHERE created_at<?',now-30*86400000);
 return {media:0,leads:0};
}
export async function tick(env,origin){if(!env.DB)return {ready:false};const delivered=await deliverPending(env,origin);
 // Booking reminders and follow-ups, and the Saturday summary for plan salons; neither may stop the rest.
 const bookings=await bookingTick(env,origin).catch(e=>{console.error('bookings tick',e?.message);return null});
 const weekly=await weeklySummaries(env).catch(e=>{console.error('weekly',e?.message);return 0});
 const expired=await expireStates(env).catch(e=>{console.error('expire',e?.message);return 0});
 const transfers=await transferTick(env).catch(e=>{console.error('transfers',e?.message);return 0});
 const unanswered=await alertUnanswered(env).catch(e=>{console.error('unanswered',e?.message);return 0});
 const digestSent=await maybeDigest(env).catch(e=>{console.error('digest',e?.message);return false});
 const cleaned=await cleanup(env);return {ready:true,delivered,expired,unanswered,digest:digestSent,bookings,weekly,...cleaned};}

export async function api(req,env){const u=new URL(req.url),path=u.pathname;must(env.DB,'پایگاه داده هنوز آماده نیست',503);const db=env.DB;
 /* The origin check is what makes the cookie-authenticated routes safe: a browser always
    sends Origin on a cross-site POST. A server-to-server caller (the payment site's webhook)
    sends none, and carries a bearer token instead, so the check is skipped only for that one
    path — where the token, not a cookie, is the credential. */
 if(req.method!=='GET'){if(!['/api/pay/confirm','/api/pay/sms','/api/pay/pair','/api/pay/ping','/api/pay/history'].includes(path))must(req.headers.get('origin')===u.origin,'مبدأ درخواست مجاز نیست',403);must(Number(req.headers.get('content-length')||0)<12000000,'حجم درخواست زیاد است',413);}
 if(path==='/api/event'&&req.method==='POST'){
  await limited(db,'event:'+clientIp(req),1200);
  const b=await req.json().catch(()=>({}));
  must(LANDING_EVENTS.includes(b.kind),'رویداد معتبر نیست',400);
  const session=String(b.session||'').slice(0,64);
  must(/^[a-f0-9-]{8,64}$/.test(session),'نشست معتبر نیست',400);
  const meta=typeof b.meta==='string'?b.meta.slice(0,300):'';
  const step=Number.isInteger(b.step)&&b.step>=0&&b.step<=20?b.step:null;
  const attribution=attributionOf(b),source=(parse(attribution).utm_source||'').slice(0,60);
  await run(db,'INSERT INTO landing_events(id,session,kind,step,meta,utm_source,attribution,created_at) VALUES(?,?,?,?,?,?,?,?)',
   uid(),session,b.kind,step,meta,source,attribution,Date.now());
  return J({ok:true});
 }
 if(path==='/api/activation'&&req.method==='GET'){
  must(smsReady(env),'تأیید شماره هنوز فعال نشده است.',503);
  must(await one(db,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='salon_activations'"),'ثبت فعال‌سازی هنوز در این محیط راه‌اندازی نشده است.',503);
  return J({ok:true});
 }
 if(path==='/api/activation'&&req.method==='POST'){
  const demo=await one(db,"SELECT id FROM salons WHERE slug='demo' AND owner_id='system'");
  must(demo,'ابتدا شمارهٔ موبایل را تأیید کنید.',401);
  const verified=await session(req,db,demo);
  await limited(db,'activation:'+verified.id,12);
  return J(await saveActivation(req,db,verified));
 }
 if(path==='/api/owner/activations'&&req.method==='GET'){
  await owner(req,env);
  const before=u.searchParams.get('before');
  const cursor=before?.match(/^(\d{1,15})\.([a-f0-9-]{36})$/);
  must(!before||cursor,'صفحهٔ درخواست‌ها معتبر نیست.');
  const rows=cursor
   ?await all(db,'SELECT * FROM salon_activations WHERE (created_at,id)<(?,?) ORDER BY created_at DESC,id DESC LIMIT 31',Number(cursor[1]),cursor[2])
   :await all(db,'SELECT * FROM salon_activations ORDER BY created_at DESC,id DESC LIMIT 31');
  const page=rows.slice(0,30),last=page.at(-1);
  return J({requests:page.map(row=>({...row,draft:parse(row.draft)})),next:rows.length>30?last.created_at+'.'+last.id:null});
 }
 const activationMedia=path.match(/^\/api\/owner\/activations\/([a-f0-9-]{36})\/(logo|cover|portrait|work-[0-5])$/);
 if(activationMedia&&req.method==='GET'){
  await owner(req,env);
  return activationAsset(db,activationMedia[1],activationMedia[2]);
 }
 /* ---------- paid plans: order → transfer → confirm → salon panel ---------- */
 // POST /api/order: opens the 10-minute window and returns the amount, card and deadline.
 if(path==='/api/order'&&req.method==='POST'){
  await limited(db,'order:'+clientIp(req),12,'سفارش‌های زیادی از این شبکه باز شده؛ کمی بعد دوباره امتحان کنید');
  const b=await req.json().catch(()=>({}));
  if(String(b.website||'').trim())return J({ok:true,id:'x'});// honeypot
  const made=await createOrder(db,env,b,u.origin);
  /* A plan bought through someone's link (?ref= cookie): rewarded only once it is confirmed. */
  await attachReferral(db,made.id,refOf(req,b)).catch(e=>console.error('referral',e?.message));
  return J(made);
 }
 // POST /api/buy: «خرید اشتراک و اعتبار» (pricing v2) for a buyer who is not signed in — name and
 // mobile only; the amount comes from worker/prices.js on the server (worker/orders.js quote).
 if(path==='/api/buy'&&req.method==='POST'){
  await limited(db,'order:'+clientIp(req),12,'سفارش‌های زیادی از این شبکه باز شده؛ کمی بعد دوباره امتحان کنید');
  const b=await req.json().catch(()=>({}));
  if(String(b.website||'').trim())return J({ok:true,id:'x'});// honeypot
  /* A professional who signed up for the free images: the purchase goes to the same mobile and
     the same page; name and mobile come from the signup, never from the request. */
  /* A member's own credit link (/pricing?for=<member id>). */
  if(b.staff)return J(await createStaffPurchase(db,env,String(b.staff),{...b,city_code:cityFromCookie(req)},u.origin));
  const t=await trialByToken(db,trialToken(req));
  const signup=t&&!t.converted_at?t:null;
  const made=await createPurchase(db,env,{...(signup?{...b,name:t.salon_name||t.name,phone:t.phone}:b),city_code:cityFromCookie(req)},u.origin,signup?.salon_id||'');
  await attachReferral(db,made.id,refOf(req,b)).catch(e=>console.error('referral',e?.message));
  return J(made);
 }
 // The member behind a credit link: her name, the salon's name and lines (nothing private).
 /* Salons on a top tier, for Ayneh's customers («سالن‌های پیشنهادی آینه»): public page data only. */
 if(path==='/api/featured'&&req.method==='GET'){
  const rows=(await db.prepare("SELECT slug,name,settings,profile FROM salons WHERE settings LIKE '%promoted_until%'").all()).results||[];
  const now=Date.now(),out=[];
  for(const r of rows){const st=parse(r.settings),pr=parse(r.profile);if(!(Number(st.promoted_until)>now))continue;out.push({slug:r.slug,name:r.name,logo:pr.logo||'',address:String(pr.address||'').slice(0,80),lines:Array.isArray(st.lines)?st.lines:[]})}
  out.sort(()=>Math.random()-.5);
  return J({salons:out.slice(0,12)},200,{'Cache-Control':'public,max-age=300'});
 }
 /* The live capacity counter in the business header (src/capacity.js): real places left this month. */
 if(path==='/api/capacity'&&req.method==='GET'){
  const cookieCity=cityFromCookie(req);
  if(u.searchParams.get('view')==='banner'){
   const p=await panelSalon(req,db).catch(()=>null);
   const t=p?null:await trialByToken(db,trialToken(req));
   if(p||t||cookieCity){
    let myCity=cookieCity;
    if(p){const ord=await one(db,"SELECT city FROM orders WHERE salon_id=? AND status='paid' AND COALESCE(city,'')<>'' ORDER BY created_at DESC LIMIT 1",p.salon.id);if(ord?.city)myCity=cityOf(ord.city)||myCity}
    else if(t?.campaign){myCity=cityOf(t.campaign)||myCity}
    const c=await capacity(db,myCity);
    return J({city:c.city,city_fa:c.city_fa,total:c.total,left:c.left,rotating:false},200,{'Cache-Control':'no-store'});
   }
   const list=['thr','mhd','isf','shz','tbz','krj','ahv','qom','rsh','kish'];
   const cities=await Promise.all(list.map(async code=>{const c=await capacity(db,code);return {city:c.city,city_fa:c.city_fa,total:c.total,left:c.left}}));
   return J({...cities[0],rotating:true,cities},200,{'Cache-Control':'no-store'});
  }
  const c=await capacity(db,cookieCity);
  return J({city:c.city,city_fa:c.city_fa,total:c.total,left:c.left},200,{'Cache-Control':'no-store'});
 }
 /* A place request when the month is full (src/capacity.js form). One per mobile (a repeat updates it). */
 if(path==='/api/reserve'&&req.method==='POST'){
  await limited(db,'reserve:'+clientIp(req),10,'درخواست‌های زیادی از این شبکه رسیده؛ کمی بعد دوباره امتحان کنید');
  const b=await req.json().catch(()=>({}));
  const first=text(String(b.first_name||''),40),last=text(String(b.last_name||''),40),tel=phone(b.phone);
  must(first.length>=2&&last.length>=2,'نام و نام خانوادگی را بنویسید.');
  const role=b.role==='salon'?'salon':'stylist',line=['hair','color','nails','lashes','salon'].includes(b.line)?b.line:'';
  await run(db,"INSERT INTO reservations(id,first_name,last_name,phone,role,line,status,created_at,campaign) VALUES(?,?,?,?,?,?,'new',?,?) ON CONFLICT(phone) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,role=excluded.role,line=excluded.line,created_at=excluded.created_at",uid(),first,last,tel,role,line,Date.now(),cityFromCookie(req));
  return J({ok:true});
 }
 if(path==='/api/owner/reservations'&&req.method==='GET'){await owner(req,env);return J({reservations:await all(db,'SELECT first_name,last_name,phone,role,line,created_at FROM reservations ORDER BY created_at DESC LIMIT 300')})}
 /* Campaign visits from the business pages (src/capacity.js): once per browser per campaign per day. */
 if(path==='/api/campaign/hit'&&req.method==='POST'){
  const b=await req.json().catch(()=>({}));const c=cityOf(String(b.c||''))||'',v=String(b.v||'');
  if(!/^[a-z0-9]{16,40}$/.test(v))return J({ok:false});
  const day=Math.floor((Date.now()+12600000)/86400000);
  await run(db,"INSERT OR IGNORE INTO events_log(id,salon_id,visitor,kind,meta,created_at) VALUES(?,?,?,'cvisit',?,?)",'cv:'+c+':'+v+':'+day,'business',v,c,Date.now());
  return J({ok:true});
 }
 if(path==='/api/owner/live'&&req.method==='GET'){await owner(req,env);const {liveStatus}=await import('./campaigns.js');return J(await liveStatus(db))}
 if(path==='/api/owner/campaigns'&&req.method==='GET'){await owner(req,env);const {campaignReport}=await import('./campaigns.js');const r=tehranRange(u);return J(await campaignReport(db,{days:Number(u.searchParams.get('days'))||0,...r}))}
 /* Clarity and Google Analytics ids (business pages only; worker/index.js injects them). */
 if(path==='/api/owner/analytics'){await owner(req,env);
  if(req.method==='POST'){const b=await req.json().catch(()=>({}));const v={clarity:String(b.clarity||'').trim(),ga4:String(b.ga4||'').trim().toUpperCase(),main_clarity:String(b.main_clarity||'').trim(),main_ga4:String(b.main_ga4||'').trim().toUpperCase()};
   must(!v.clarity||/^[a-z0-9]{6,20}$/i.test(v.clarity),'شناسهٔ Clarity معتبر نیست (مثل ab12cd34ef).');must(!v.ga4||/^G-[A-Z0-9]{6,14}$/.test(v.ga4),'شناسهٔ Google Analytics باید مثل G-XXXXXXXXXX باشد.');must(!v.main_clarity||/^[a-z0-9]{6,20}$/i.test(v.main_clarity),'شناسهٔ Clarity سایت اصلی معتبر نیست.');must(!v.main_ga4||/^G-[A-Z0-9]{6,14}$/.test(v.main_ga4),'شناسهٔ Google Analytics سایت اصلی معتبر نیست.');
   await run(db,"INSERT INTO app_settings(key,value,updated_at) VALUES('analytics',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at",JSON.stringify(v),Date.now());return J(v)}
  return J(JSON.parse((await one(db,"SELECT value FROM app_settings WHERE key='analytics'"))?.value||'{}'))}
 const staffGet=path.match(/^\/api\/staff-credit\/([a-f0-9-]{36})$/);
 if(staffGet&&req.method==='GET'){const i=await staffInfo(db,staffGet[1]);return J({member:i.member,salon:i.salon,lines:i.lines,subscribed:i.subscribed,sub:i.sub})}
 // The same purchase from a signed-in salon panel: no form; same salon, same panel key.
 if(path==='/api/panel/buy'&&req.method==='POST'){
  await limited(db,'renew:'+clientIp(req),20,'درخواست‌های زیادی فرستاده‌اید؛ کمی بعد دوباره امتحان کنید');
  const ctx=await panelSalon(req,db);const b=await req.json().catch(()=>({}));
  return J(await createPanelPurchase(db,env,ctx,{...b,city_code:cityFromCookie(req)},u.origin));
 }
 const orderGet=path.match(/^\/api\/order\/([a-f0-9-]{36})$/);
 if(orderGet&&req.method==='GET')return J(await customerOrder(db,env,orderGet[1],u.origin));
 const orderSlug=path.match(/^\/api\/order\/([a-f0-9-]{36})\/slug$/);
 if(orderSlug&&req.method==='GET')return J(await checkOrderSlug(db,orderSlug[1],u.searchParams.get('slug')||''));
 const orderSetup=path.match(/^\/api\/order\/([a-f0-9-]{36})\/setup$/);
 if(orderSetup&&req.method==='POST'){
  await limited(db,'order-setup:'+clientIp(req),30);
  const b=await req.json().catch(()=>({}));
  return J(await setupOrderSalon(db,env,orderSetup[1],b,u.origin));
 }
 // The coupon is the customer's only action on an open order. There is no receipt step: the
 // payment site's webhook alone confirms a payment (worker/orders.js).
 const orderAct=path.match(/^\/api\/order\/([a-f0-9-]{36})\/coupon$/);
 if(orderAct&&req.method==='POST'){
  await limited(db,'order-act:'+clientIp(req),40);
  const b=await req.json().catch(()=>({}));
  return J(await setCoupon(db,env,orderAct[1],b.coupon,u.origin));
 }
 // The payment site's door. A single token in Authorization (Bearer) or X-Webhook-Key;
 // body {ref} or {order}, plus optional amount/status. Constant-time compare, never a cookie.
 if(path==='/api/pay/confirm'&&req.method==='POST'){
  const expected=await webhookKey(db);
  const given=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'')||req.headers.get('x-webhook-key')||'';
  must(expected&&same(String(given),expected),'توکن وب‌هوک معتبر نیست',401);
  const b=await req.json().catch(()=>({}));
  const r=await webhookConfirm(db,env,b,u.origin);
  if(r.ignored)return J({ok:true,ignored:true});
  return J({ok:true,status:r.order.status,ref:r.order.ref,page:r.order.page_url});
 }

 // The bank's deposit SMS, forwarded from the owner's phone (iPhone Shortcut or any SMS
 // forwarder): same token as /api/pay/confirm; body JSON {text} or the plain SMS text.
 // The amount alone picks the order (worker/paysms.js); no match opens nothing and alerts.
 if(path==='/api/pay/sms'&&req.method==='POST'){
  const expected=await webhookKey(db);
  const given=payToken(req,u);
  must(expected&&same(String(given),expected),'توکن وب‌هوک معتبر نیست',401);
  const raw=await req.text();let t=raw;
  if(/json/i.test(req.headers.get('content-type')||'')){try{const b=JSON.parse(raw);t=b.text??b.message??b.body??b.sms??''}catch{t=raw}}
  return J({ok:true,...await smsConfirm(db,env,t,u.origin)});
 }

 // The owner's Android payment app (android/): a one-time 6-digit code from /admin buys the
 // payment token; /api/pay/ping lets the app check its token still works (after a rotation).
 if(path==='/api/pay/pair'&&req.method==='POST'){
  await limited(db,'pair:'+clientIp(req),15,'تلاش زیادی شد؛ کمی بعد دوباره امتحان کنید');
  const b=await req.json().catch(()=>({}));
  must(await redeemPairCode(db,b.code),'کد درست نیست یا تمام شده؛ در پنل مدیر کد تازه بسازید',403);
  const o=env.APP_ORIGIN||u.origin;
  await notifyOwner(env,{kind:'order',level:'good',text:'اپ اندروید پرداخت به سایت وصل شد'});
  const key=await webhookKey(db);
  /* The iPhone page keeps the token in a first-party, HttpOnly, SameSite=Strict cookie (Safari keeps it, page scripts cannot read it). */
  const cookie=b.web?{'Set-Cookie':'aynehpay='+encodeURIComponent(key)+'; HttpOnly; Secure; SameSite=Strict; Path=/api/pay; Max-Age=34560000'}:{};
  return J({ok:true,key:b.web?'':key,sms_url:o+'/api/pay/sms',origin:o,senders:await smsSenders(db)},200,cookie);
 }
 if(path==='/api/pay/ping'&&req.method==='POST'){
  const expected=await webhookKey(db);
  const given=payToken(req,u);
  must(expected&&same(String(given),expected),'اتصال اپ باطل شده؛ دوباره با کد تازه وصل شوید',401);
  return J({ok:true,card:(await cardSetting(db)).valid,senders:await smsSenders(db)});
 }
 // The payment apps' list: what each forwarded SMS became (newest first), for the owner only.
 if(path==='/api/pay/history'&&req.method==='POST'){
  const expected=await webhookKey(db);
  const given=payToken(req,u);
  must(expected&&same(String(given),expected),'اتصال باطل شده؛ دوباره با کد تازه وصل شوید',401);
  const rows=await all(db,"SELECT p.amount AS sms_amount,p.result,p.created_at AS sms_at,p.sample,o.* FROM pay_sms p LEFT JOIN orders o ON o.id=p.order_id ORDER BY p.created_at DESC LIMIT 60");
  const items=[];for(const r of rows){const d=r.ref?await orderDetails(r):{};items.push({amount:Math.round(Number(r.sms_amount||0)/10),result:r.result,at:r.sms_at,sample:r.sample||'',name:d.salon||d.buyer||'',label:d.service||'',...d});}
  const reviews=await listReviews(db);
  return J({items,reviews});
 }
 // A customer whose automatic confirmation did not land within the 10-minute window can report what
 // they paid (amount, name, phone, note) so the owner reviews it in the AynehPay app. Public but
 // rate-limited and honeypot-guarded; the owner is alerted with every detail.
 if(path==='/api/pay/review'&&req.method==='POST'){
  await limited(db,'review:'+clientIp(req),5,'درخواست‌های زیادی فرستاده‌اید؛ کمی بعد دوباره امتحان کنید');
  const b=await req.json().catch(()=>({}));
  if(String(b.website||'').trim())return J({ok:true}); // honeypot: bots fill it, people never see it
  const r=await submitReview(db,env,{ref:b.ref,amount:b.amount,name:b.name,phone:b.phone,note:b.note});
  return J(r);
 }
 // Owner marks a review request as handled (AynehPay app).
 const reviewResolve=path.match(/^\/api\/pay\/review\/([a-f0-9-]{36})\/resolve$/);
 if(reviewResolve&&req.method==='POST'){
  const expected=await webhookKey(db);
  const given=payToken(req,u);
  must(expected&&same(String(given),expected),'اتصال باطل شده؛ دوباره با کد تازه وصل شوید',401);
  await resolveReview(db,reviewResolve[1]);
  return J({ok:true});
 }
 if(path==='/api/owner/app-code'&&req.method==='POST'){await owner(req,env);return J(await newPairCode(db));}
 if(path==='/api/owner/test-order'&&req.method==='POST'){await owner(req,env);const b=await req.json().catch(()=>({}));return J(await createTestOrder(db,env,b.amount,u.origin));}

 /* ---------- salon panel (the door the plan opens) ---------- */
 // Requests, bot link, bookings, report, archive and support (worker/panelapi.js).
 {const pa=await panelApi(req,env,u,path);if(pa)return pa;}
 // Regular customers (/api/c/*), the panel referral card and the owner's timing (worker/regular.js).
 {const ra=await regularApi(req,env,u,path,{owner,clientIp});if(ra)return ra;}
 if(path==='/api/panel/login'&&req.method==='POST'){
  await limited(db,'panel-login:'+clientIp(req),20,'تلاش‌های زیاد؛ کمی بعد دوباره امتحان کنید');
  const b=await req.json().catch(()=>({}));
  const {token,maxAge}=await panelLogin(db,b.key?b.key:{username:b.username,password:b.password});
  return J({ok:true},200,{'Set-Cookie':'ayneh_panel='+token+'; HttpOnly'+(u.protocol==='https:'?'; Secure':'')+'; SameSite=Lax; Path=/; Max-Age='+maxAge});
 }
 if(path==='/api/panel/logout'&&req.method==='POST'){await panelLogout(req,db);return J({ok:true},200,{'Set-Cookie':'ayneh_panel=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'});}
 // A salon with a plan buys more images from its own panel, through the same checkout.
 if(path==='/api/panel/topup'&&req.method==='POST'){
  await limited(db,'topup:'+clientIp(req),20,'درخواست‌های زیادی فرستاده‌اید؛ کمی بعد دوباره امتحان کنید');
  const ctx=await panelSalon(req,db);const b=await req.json().catch(()=>({}));
  return J(await createTopup(db,env,ctx,b.packs,u.origin));
 }
 // Renew or upgrade the plan from the panel: same salon, same panel key, same checkout.
 if(path==='/api/panel/renew'&&req.method==='POST'){
  await limited(db,'renew:'+clientIp(req),20,'درخواست‌های زیادی فرستاده‌اید؛ کمی بعد دوباره امتحان کنید');
  const ctx=await panelSalon(req,db);const b=await req.json().catch(()=>({}));
  return J(await createRenewal(db,env,ctx,String(b.plan||''),u.origin,b.users));
 }
 if(path==='/api/panel/me'&&req.method==='GET'){
  try{const ctx=await panelSalon(req,db);return J(await panelDashboard(db,env,ctx))}
  catch(e){if(e.status===401)return J({salon:null});throw e}
 }
 // «پنل شما باز شد» checklist: the salon ticks or unticks one of the four steps by hand.
 if(path==='/api/panel/checklist'&&req.method==='POST'){
  const ctx=await panelSalon(req,db);const b=await req.json().catch(()=>({}));
  return J(await tickChecklist(db,ctx,String(b.key||''),b.done!==false));
 }
 if(path==='/api/pay/config'&&req.method==='GET'){
  const card=await cardSetting(db);
  return J({card:card.number,owner:card.owner,ready:card.valid,minutes:ORDER_MINUTES});
 }

 if(path==='/api/inquiry'&&req.method==='POST'){
  await limited(db,'inquiry:'+clientIp(req),5,'درخواست‌های زیادی فرستاده‌ای؛ کمی بعد دوباره امتحان کن');
  const b=await req.json().catch(()=>({}));
  if(String(b.website||'').trim())return J({ok:true});// honeypot: bots fill it, people never see it
  must(b.consent===true,'برای ارسال، تأیید تماس لازم است');
  const name=text(String(b.name||''),60),salon=text(String(b.salon||''),80),city=text(String(b.city||''),40),note=text(String(b.note||''),300),chosen=text(String(b.chosen||''),90);
  must(name.length>=2,'نام را بنویس');must(salon.length>=2,'نام سالن را بنویس');
  const tel=phone(b.phone),id=uid();
  await run(db,'INSERT INTO inquiries(id,name,salon,city,phone,note,chosen,created_at,attribution) VALUES(?,?,?,?,?,?,?,?,?)',id,name,salon,city,tel,note,chosen,Date.now(),attributionOf(b));
  await notifyOwner(env,{kind:'inquiry',level:'good',text:'درخواست معرفی آینه از «'+salon+'»'+(city?' ('+city+')':'')+' ثبت شد',detail:'👤 '+name+'\n📞 '+tel+(chosen?'\n✨ انتخاب در آینه: '+chosen:'')+(note?'\n📝 '+note:'')});
  return J({ok:true});
 }
 if(path==='/api/trial'&&req.method==='POST'){
  await limited(db,'trial:'+clientIp(req),8,'از این شبکه امروز چند ثبت‌نام انجام شده؛ فردا دوباره امتحان کنید');
  const b=await req.json().catch(()=>({}));
  if(String(b.website||'').trim())return J({ok:true,path:'/'});// honeypot
  const {token,...made}=await createTrial(db,env,u.origin,{...b,campaign:cityFromCookie(req)});
  return J(made,200,token?{'Set-Cookie':'ayneh_trial='+token+'; HttpOnly'+(u.protocol==='https:'?'; Secure':'')+'; SameSite=Lax; Path=/; Max-Age='+90*86400}:{});
 }
 // Who signed up for the free images on this browser (cookie «ayneh_trial»): /pricing buys for
 // them without a form. Only a masked mobile leaves the server.
 if(path==='/api/trial/me'&&req.method==='GET'){
  const t=await trialByToken(db,trialToken(req));
  if(!t)return J({trial:null});
  return J({trial:{name:t.salon_name||t.name,phone:maskPhone(t.phone),line:t.line||'',page_url:mainOrigin(u,env)+'/s/'+t.slug,images:t.images_limit,images_left:Math.max(0,t.images_limit-t.images_used),free:TRIAL_IMAGES,converted:!!t.converted_at}});
 }
 if(path==='/api/me'){const who=await identity(req,env);const isOwner=!!who&&(who.via==='password'||(!!env.OWNER_EMAIL&&who.email===env.OWNER_EMAIL));return J({user:!!who,owner:isOwner,email:who?.email||'',passwordLogin:passwordLoginEnabled(env)});}
 if(path==='/api/login'&&req.method==='POST'){must(passwordLoginEnabled(env),'ورود با رمز روی این میزبان فعال نیست',503);await limited(db,'login:'+clientIp(req),20);const b=await req.json();const given=await hash(String(b?.password||''));const expected=env.OWNER_PASSWORD_HASH?String(env.OWNER_PASSWORD_HASH).toLowerCase():await hash(String(env.OWNER_PASSWORD));must(same(given,expected),'رمز عبور نادرست است',401);return J({ok:true},200,{'Set-Cookie':await issueCookie(env,env.OWNER_ID||'owner',env.OWNER_EMAIL||'',u.protocol==='https:')});}
 if(path==='/api/logout'&&req.method==='POST')return J({ok:true},200,{'Set-Cookie':clearCookie(u.protocol==='https:')});
 if(path==='/api/owner'&&req.method==='GET'){await owner(req,env);const rows=await all(db,"SELECT id,slug,name,profile,telegram_chat_id IS NOT NULL AS telegram,bale_chat_id IS NOT NULL AS bale,(SELECT count(*) FROM portfolio p WHERE p.salon_id=salons.id AND p.published=1) AS portfolio,(SELECT count(*) FROM leads l WHERE l.salon_id=salons.id) AS leads,(SELECT count(*) FROM team t WHERE t.salon_id=salons.id AND t.active=1) AS team,(SELECT count(*) FROM team t WHERE t.salon_id=salons.id AND t.active=1 AND (t.telegram_chat_id IS NOT NULL OR t.bale_chat_id IS NOT NULL)) AS team_linked,(SELECT count(*) FROM leads l WHERE l.salon_id=salons.id AND l.waiting=1) AS waiting,(SELECT count(*) FROM leads l WHERE l.salon_id=salons.id AND l.status='sent' AND l.salon_status='new' AND l.created_at<"+(Date.now()-86400000)+") AS overdue FROM salons ORDER BY created_at DESC");
  return J({salons:rows.map(r=>{const st=setupStatus(r);const {profile,...rest}=r;return {...rest,setup:{filled:st.filled.length,total:st.total,missing:st.missing}}}),alerts:{chats:(await all(db,'SELECT platform FROM owner_chats')).map(x=>x.platform)},activity:await all(db,'SELECT a.kind,a.level,a.text,a.created_at FROM activity a ORDER BY a.created_at DESC LIMIT 60'),bot:botInfo(env),image:!!env.KIE_API_KEY,sms:{otp:smsReady(env),invite:inviteReady(env)}});}
 if(path==='/api/owner/stats'&&req.method==='GET'){await owner(req,env);const days=[1,7,30,90].includes(Number(u.searchParams.get('days')))?Number(u.searchParams.get('days')):30;const r=tehranRange(u);const slug=u.searchParams.get('salon')||'';let sid=null;if(slug){const x=await one(db,'SELECT id FROM salons WHERE slug=?',slug);must(x,'سالن پیدا نشد',404);sid=x.id}return J(await stats(db,{days,...r,salonId:sid,styles}));}
 if(path==='/api/owner/referrals'&&req.method==='GET'){await owner(req,env);const slug=u.searchParams.get('salon')||'';let sid=null;if(slug){const x=await one(db,'SELECT id FROM salons WHERE slug=?',slug);must(x,'سالن پیدا نشد',404);sid=x.id}return J(await report(db,{salonId:sid}));}
 if(path==='/api/owner/alerts-link'&&req.method==='POST'){await owner(req,env);return J({links:await ownerLink(db,env)});}
 if(path==='/api/owner/alerts-unlink'&&req.method==='POST'){await owner(req,env);await run(db,'DELETE FROM owner_chats');return J({ok:true});}
 if(path==='/api/owner/payment'&&req.method==='GET'){await owner(req,env);
  const card=await cardSetting(db);
  return J({card:card.number,owner:card.owner,valid:card.valid,cards:(await cardList(db)).map(c=>({number:c.number,owner:c.owner,sender:c.sender})),minutes:ORDER_MINUTES,
   webhook:{url:(env.APP_ORIGIN||u.origin)+'/api/pay/confirm',sms_url:(env.APP_ORIGIN||u.origin)+'/api/pay/sms',key:await webhookKey(db)},
   plans:PLANS_TABLE});}
 if(path==='/api/owner/payment'&&req.method==='POST'){await owner(req,env);
  const b=await req.json().catch(()=>({}));
  if(b.rotate)return J({key:await rotateWebhookKey(db)});
  if(b.remove){await removeCard(db,b.remove);return J({ok:true});}
  return J({ok:true,card:await saveCard(db,b.card,b.owner,b.sender)});}
 if(path==='/api/owner/orders'&&req.method==='GET'){await owner(req,env);
  await closeExpired(db, env);
  const rows=await all(db,'SELECT id,ref,plan,kind,service,users,credits,amount,salon_name,contact_name,phone,city,status,receipt_note,confirmed_by,created_at,expires_at FROM orders ORDER BY created_at DESC LIMIT 100');
  // The console speaks Persian: plan name and a local-looking mobile, never a raw slug or +98.
  return J({orders:rows.map(r=>({...r,amount:Math.round(r.amount/10),
   plan:r.kind==='topup'?'اعتبار '+Number(r.credits).toLocaleString('fa-IR')+' عکس':(PLANS_TABLE[r.plan]?.name||r.plan),
   service_label:(SERVICE_LABEL[r.service]||'')+(r.users?' · '+Number(r.users).toLocaleString('fa-IR')+' کاربر':''),
   contact_phone:String(r.phone||'').replace(/^\+98/,'0')}))});}
 const adminOrder=path.match(/^\/api\/owner\/orders\/([a-f0-9-]{36})\/(confirm|cancel|rekey|reopen)$/);
 if(adminOrder&&req.method==='POST'){await owner(req,env);
  if(adminOrder[2]==='cancel'){await run(db,"UPDATE orders SET status='cancelled',updated_at=? WHERE id=? AND status<>'paid'",Date.now(),adminOrder[1]);return J({ok:true})}
  // A lost key: a new one for the shop. The old one and every open panel session stop at once.
  if(adminOrder[2]==='rekey')return J({ok:true,key:await rekeyOrder(db,adminOrder[1])});
  // The customer paid after the 10 minutes ran out: another 10 minutes, same order.
  if(adminOrder[2]==='reopen'){await reopenOrder(db,adminOrder[1]);return J({ok:true});}
  const r=await confirmOrder(db,env,adminOrder[1],{by:'owner',origin:u.origin});
  return J({ok:true,order:r.order});}
 if(path==='/api/owner/digest'&&req.method==='GET'){await owner(req,env);return J({text:await digest(env)});}
 if(path==='/api/owner/webhook'&&req.method==='POST'){await owner(req,env);return J(await setWebhook(env,env.APP_ORIGIN||u.origin));}
 if(path==='/api/salons'&&req.method==='POST'){const who=await owner(req,env);const b=await req.json(),id=uid();
  // Capitals, spaces and underscores are normalised ("Aliadli Salon" → "aliadli-salon").
  b.slug=String(b.slug||'').trim().toLowerCase().replace(/[\s_]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'');
  must(/^[a-z][a-z0-9-]{2,45}$/.test(b.slug),'نشانی صفحه فقط حروف انگلیسی، عدد و خط تیره (-) دارد، با حرف شروع می‌شود و حداقل ۳ حرف است؛ مثل aliadli-salon');
  must(!await one(db,'SELECT 1 FROM salons WHERE slug=?',b.slug),'این نشانی را سالن دیگری گرفته؛ یک نشانی دیگر بنویسید');must(text(b.name||'',100).length>=2,'نام سالن را بنویسید');await run(db,'INSERT INTO salons(id,slug,owner_id,name,created_at,settings) VALUES(?,?,?,?,?,?)',id,b.slug,who.user||'owner',text(b.name,100),Date.now(),JSON.stringify({generation_enabled:true,reference_verified:true}));return J({id,slug:b.slug});}
 /* A photo for the analysis model to read: a short-lived signed link (worker/consult.js aiImageUrl),
    so the provider fetches it from here — no public bucket, nothing listed, 10 minutes only. */
 const aiImg=path.match(/^\/api\/ai-img\/([a-f0-9-]{36})\.(\d{10,13})\.([a-f0-9]{64})\.jpg$/);
 if(aiImg&&req.method==='GET'){
  must(Number(aiImg[2])>Date.now()&&aiImg[3]===await hash('ai-img:'+(env.SESSION_SECRET||env.KIE_API_KEY||'')+':'+aiImg[1]+':'+aiImg[2]),'پیدا نشد',404);
  const m=await one(db,'SELECT object_key,mime FROM media WHERE id=?',aiImg[1]);must(m,'پیدا نشد',404);
  const o=await bucketFor(env).get(m.object_key);must(o,'پیدا نشد',404);
  return new Response(o.body,{headers:{'Content-Type':m.mime||'image/jpeg','Cache-Control':'private,no-store','X-Robots-Tag':'noindex'}});
 }
 const match=path.match(/^\/api\/s\/([a-z0-9-]+)(?:\/(.*))?$/);must(match,'مسیر پیدا نشد',404);let salon=await one(db,'SELECT * FROM salons WHERE slug=?',match[1]);
 // The public demo salon behind the landing page is created on first visit; owner_id 'system' marks it.
 if(!salon&&match[1]==='demo'){await run(db,'INSERT OR IGNORE INTO salons(id,slug,owner_id,name,profile,settings,created_at) VALUES(?,?,?,?,?,?,?)',uid(),'demo','system','آینه (نسخهٔ نمونه)','{}',JSON.stringify({generation_enabled:true,reference_verified:false,demo:true}),Date.now());salon=await one(db,'SELECT * FROM salons WHERE slug=?','demo')}
 must(salon,'سالن پیدا نشد',404);const route=match[2]||'',cfg=parse(salon.settings),trial=cfg.trial?await trialOf(db,salon.id):null,demo=salon.owner_id==='system';
 if(trial&&!trialLive(trial)&&route!=='public'&&!route.startsWith('owner'))throw new Problem(410,'مهلت صفحهٔ رایگان تمام شده است؛ برای ادامه بسته یا اشتراک بخرید');
 const readOnly=route==='public'||route==='owner'||route==='requests'||route==='looks'||route==='trending'||route.startsWith('media/')||route.startsWith('generation/');
 const consultRoute=route==='consult'||route.startsWith('consult/')||route==='consults'||route.startsWith('consults/');
 must(route==='session'||route==='me'||route==='saves'||consultRoute?['GET','POST'].includes(req.method):req.method===(readOnly?'GET':'POST'),'متد مجاز نیست',405);
 if(route==='public')return J({salon:publicSalon(salon),portfolio:await all(db,'SELECT id,title,category,description,stylist,staff_id AS maker,line,images,try_on,1 AS published FROM portfolio WHERE salon_id=? AND published=1 AND permission=1 ORDER BY created_at DESC',salon.id),generation:!!env.KIE_API_KEY&&!!cfg.generation_enabled,reference:refOn(cfg),telegram:!imageOnly(salon)&&(inboxes(env,salon).length>0||!!planOf(salon)||!!await one(db,'SELECT 1 FROM team WHERE salon_id=? AND active=1',salon.id)),follow:Object.keys(followLinks(env,'x')),otp:smsReady(env)&&!demo&&!trial,notice:'خروجی شبیه‌سازی پیشنهادی است و تضمین اجرا نیست.',trial:trialPublic(trial),demo,direct:isDirect(salon),lines:salonLines(salon)});
 if(route==='session'&&req.method==='POST'){await limited(db,'session:'+salon.id+':'+clientIp(req),30);const {raw}=await newSession(db,salon);return J({ok:true},200,{'Set-Cookie':cookie(raw)});}
 if(route.startsWith('owner')){
  await owner(req,env);const r=route.slice(6),b=req.method==='GET'?{}:await req.json();
  if(!r&&req.method==='GET')return J({salon:{...publicSalon(salon),settings:{...cfg,reference_verified:refOn(cfg)},telegram:!!salon.telegram_chat_id,bale:!!salon.bale_chat_id,link_pending:!!salon.telegram_code_hash&&salon.telegram_code_expires>Date.now()},portfolio:await all(db,'SELECT id,title,category,images,created_at,line,stylist FROM portfolio WHERE salon_id=? AND published=1 ORDER BY created_at DESC',salon.id),leads:await all(db,'SELECT l.id,l.name,l.look,l.status,l.salon_status,l.attempts,l.last_error,l.created_at,l.waiting,t.name AS staff FROM leads l LEFT JOIN team t ON t.id=l.staff_id WHERE l.salon_id=? ORDER BY l.created_at DESC LIMIT 50',salon.id),team:await teamView(db,env,salon,u.origin),specialties:SPECIALTIES,setup:(st=>({filled:st.filled.length,total:st.total,missing:st.missing}))(setupStatus(salon)),bot:botInfo(env),image:!!env.KIE_API_KEY});
  if(r==='profile'){const p={...parse(salon.profile),...(b.profile||{})};for(const k of PROFILE_LINKS)p[k]=safeLink(p[k]||'');for(const k of PROFILE_TEXT)p[k]=text(p[k]||'',1000);p.phone=digits(p.phone||'').replace(/[\s()-]/g,'');must(!p.phone||/^\+?\d{5,15}$/.test(p.phone),'شمارهٔ تماس سالن معتبر نیست');for(const k of PROFILE_IMAGES)if(p[k])must(await one(db,"SELECT 1 FROM media WHERE id=? AND salon_id=? AND kind='brand'",p[k],salon.id),'عکس برند معتبر نیست');await run(db,'UPDATE salons SET name=?,profile=? WHERE id=?',text(b.name||salon.name,100),JSON.stringify(p),salon.id);return J({ok:true});}
  if(r==='settings'){const lim=Number(b.daily_limit);const s={...cfg,generation_enabled:!!b.generation_enabled,reference_verified:!!b.reference_verified,image_model:b.image_model==='fast'?'fast':'pro',daily_limit:b.daily_limit===undefined?dailyLimit(cfg):(Number.isInteger(lim)&&lim>=0&&lim<=100000?lim:DAILY_LIMIT)};await run(db,'UPDATE salons SET settings=? WHERE id=?',JSON.stringify(s),salon.id);return J({ok:true});}
  if(r==='telegram-link')return J(await newLinkCode(db,salon,env));
  if(r==='telegram-unlink'){const col=b.platform==='bale'?'bale_chat_id':b.platform==='telegram'?'telegram_chat_id':null;if(col)await run(db,'UPDATE salons SET '+col+'=NULL WHERE id=?',salon.id);else await run(db,'UPDATE salons SET telegram_chat_id=NULL,bale_chat_id=NULL,telegram_code_hash=NULL,telegram_code_expires=NULL WHERE id=?',salon.id);return J({ok:true});}
  if(r==='team'){const t=await createStaff(db,salon,b.name,b.specialty);return J({member:t,links:await staffInvite(db,env,t),ref:refLink(env,u.origin,salon,t)});}
  if(r==='team/link'){const t=await one(db,'SELECT * FROM team WHERE id=? AND salon_id=? AND active=1',String(b.id||''),salon.id);must(t,'نیرو پیدا نشد',404);return J({links:await staffInvite(db,env,t),ref:refLink(env,u.origin,salon,t)});}
  if(r==='team/remove'){
   const out=await requestTransfer(db,salon.id,String(b.id||''),b.to?String(b.to):null);
   if(out.done){for(const id of out.ids){const l=await one(db,'SELECT * FROM leads WHERE id=?',id);if(l)await deliverLead(env,l)}return J({ok:true,moved:out.ids.length,pending:false});}
   const sent=await askTransfer(env,salon,out.request).catch(e=>{console.error('transfer ask',e?.message);return false});
   return J({ok:true,pending:true,request:out.request.id,sent,expires_at:out.request.expires_at});
  }
  if(r==='team/remove/cancel'){return J({ok:true,cancelled:await cancelTransfer(db,salon.id,String(b.id||''))});}
  // Portfolio added from the owner console (same row the bot makes): a photo uploaded with
  // upload?kind=portfolio, its title and its service line. Published and usable for try-on.
  if(r==='portfolio/add'){
   const media=String(b.media_id||''),line=LINE_KEYS.includes(b.line)?b.line:'hair';
   must(await one(db,"SELECT 1 FROM media WHERE id=? AND salon_id=? AND kind='portfolio'",media,salon.id),'عکس نمونه‌کار معتبر نیست');
   must(!await one(db,'SELECT 1 FROM portfolio WHERE salon_id=? AND EXISTS(SELECT 1 FROM json_each(images) WHERE value=?)',salon.id,media),'این عکس قبلاً اضافه شده');
   const title=text(String(b.title||'').slice(0,150),150)||'نمونه‌کار',id=uid();
   await run(db,'INSERT INTO portfolio(id,salon_id,title,category,description,stylist,images,published,try_on,permission,created_at,staff_id,media_group,line,look) VALUES(?,?,?,?,?,?,?,1,1,1,?,NULL,NULL,?,?)',id,salon.id,title,text(String(b.category||'').slice(0,60),60),text(String(b.description||'').slice(0,500),500),text(String(b.stylist||'').slice(0,80),80),JSON.stringify([media]),Date.now(),line,text(String(b.look||'').slice(0,600),600));
   return J({id});
  }
  if(r==='portfolio/look'){await run(db,'UPDATE portfolio SET look=? WHERE id=? AND salon_id=?',text(String(b.look||'').slice(0,600),600),String(b.id||''),salon.id);return J({ok:true});}
  if(r==='portfolio/line'){must(LINE_KEYS.includes(b.line),'خدمت معتبر نیست');await run(db,'UPDATE portfolio SET line=? WHERE id=? AND salon_id=?',b.line,b.id,salon.id);return J({ok:true});}
  if(r==='portfolio/delete'){await run(db,'DELETE FROM portfolio WHERE id=? AND salon_id=?',b.id,salon.id);return J({ok:true});}
  if(r==='leads/retry'){await run(db,"UPDATE leads SET status='retry',attempts=0 WHERE id=? AND salon_id=? AND status='failed'",b.id,salon.id);const l=await one(db,'SELECT * FROM leads WHERE id=? AND salon_id=?',b.id,salon.id);must(l,'درخواست یافت نشد',404);return J({delivered:await deliverLead(env,l)});}
  throw new Problem(404,'مسیر مدیریت یافت نشد');
 }
 if(route==='upload'&&req.method==='POST'){const kind=u.searchParams.get('kind')||'original';let s=null;if(kind==='brand'||kind==='portfolio')await owner(req,env);else{must(['original','reference'].includes(kind));s=await session(req,db,salon);await limited(db,'upload:'+s.id,30);}const bytes=new Uint8Array(await req.arrayBuffer());return J({id:await putImage(env,salon,s,bytes,kind)});}
 if(route.startsWith('media/')){const id=route.slice(6),m=await one(db,'SELECT * FROM media WHERE id=? AND salon_id=?',id,salon.id);must(m,'عکس یافت نشد',404);const profile=parse(salon.profile);let visible=m.kind==='brand'&&PROFILE_IMAGES.some(k=>profile[k]===id);if(!visible)visible=!!await one(db,'SELECT 1 FROM portfolio WHERE salon_id=? AND published=1 AND permission=1 AND EXISTS(SELECT 1 FROM json_each(images) WHERE value=?)',salon.id,id);if(!visible){let isOwner=false;try{await owner(req,env);isOwner=true}catch{}if(!isOwner){const s=await session(req,db,salon);await ownMedia(db,s,id);}}const object=await bucketFor(env).get(m.object_key);must(object,'عکس در دسترس نیست',410);return new Response(object.body,{headers:{'Content-Type':m.mime,'Cache-Control':visible?'public,max-age=300':'private,no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'"}});}
 if(route==='ref'&&req.method==='POST'){const b=await req.json().catch(()=>({}));await limited(db,'ref:'+salon.id+':'+clientIp(req),3000);return J(await attribute(db,salon,String(b.v||''),String(b.r||'')));}
 if(route==='track'&&req.method==='POST'){const b=await req.json().catch(()=>({}));must(TRACK_KINDS.includes(b.kind)&&b.kind!=='sent','رویداد معتبر نیست');await limited(db,'track:'+salon.id+':'+clientIp(req),800);await logEvent(db,salon.id,b.kind,String(b.v||''),typeof b.meta==='string'||typeof b.meta==='number'?String(b.meta):'');return J({ok:true});}
 /* «ترند»: the looks tried and liked most in the last 30 days, per service. */
 if(route==='trending'){
  const since=Date.now()-30*864e5;
  const tried=await all(db,"SELECT line,style,COUNT(*) n FROM generations WHERE salon_id=? AND created_at>? AND style IS NOT NULL AND state<>'fail' GROUP BY line,style",salon.id,since);
  const liked=await all(db,"SELECT item,kind,COUNT(*) n FROM customer_saves WHERE salon_id=? AND created_at>? AND item NOT LIKE 'img:%' AND owner NOT LIKE 's:%' GROUP BY item,kind",salon.id,since);
  const score={};for(const r of tried){const k=r.line+':'+r.style;score[k]=(score[k]||0)+Number(r.n)}
  for(const r of liked){score[r.item]=(score[r.item]||0)+2*Number(r.n)}
  const likes={};for(const r of liked)if(r.kind==='like')likes[r.item]=(likes[r.item]||0)+Number(r.n);
  for(const k of Object.keys(score))if(score[k]<3)delete score[k];
  return J({score,likes});
 }
 const s=await session(req,db,salon);
 /* The consultant: analysis, ranked suggestions, saved records and the one-time share link.
    Everything AI-shaped inside consultApi goes through worker/ai.js (cap + cache). */
 if(route.startsWith('consult'))return consultApi(req,env,{u,route,salon,s,clientIp:clientIp(req)});
 if(route==='session')return J({ok:true,verified:!!s.verified_phone,name:s.verified_name||'',phone:s.verified_phone||'',quota:trial||demo||await unlimited(db,s)?null:await (async v=>quotaView(db,env,salon,s,v,{per:QUOTA_PER_LINE,left:quotaLeft(await quotaUsed(db,salon,s,v))}))(/^[a-f0-9]{16,32}$/.test(u.searchParams.get('v')||'')?u.searchParams.get('v'):'')});
 // Mobile verification: a one-time code texted by Melipayamak. Only the hash of the code is stored.
 if(route==='otp/send'){
  must(smsReady(env),'تأیید شماره هنوز فعال نشده است',503);
  const b=await req.json();let first=text(String(b.first_name||''),40),last=text(String(b.last_name||''),60),city=text(String(b.city||''),40);
  const number=phone(b.phone),now=Date.now();
  /* «ثبت‌نام»: name, family name and city are all required. */
  if(b.signup===true)must(city.length>=2,'شهر محل زندگی‌ات را بنویس');
  /* Sign-in (the studio's «ورود یا ثبت‌نام»): a returning mobile needs no name again. The name she
     gave before is reused here and never sent back before the code is verified. */
  if(!first&&!last&&b.signin===true){
   const prof=await one(db,'SELECT first_name,last_name FROM customer_profiles WHERE salon_id=? AND phone=?',salon.id,number);
   const known=prof?null:await one(db,"SELECT verified_name FROM sessions WHERE verified_phone=? AND verified_name<>'' ORDER BY created_at DESC LIMIT 1",number);
   if(prof){first=prof.first_name;last=prof.last_name}
   else if(known){const bits=String(known.verified_name).trim().split(/\s+/);first=bits[0]||'';last=bits.slice(1).join(' ')||'-';}
   else return J({need_name:true,need_signup:true});
  }
  must(first.length>=2&&last.length>=1,'نام و نام خانوادگی را کامل بنویس');
  const prev=await one(db,'SELECT created_at FROM otps WHERE session_id=? ORDER BY created_at DESC LIMIT 1',s.id);
  must(!prev||now-prev.created_at>=60000,'برای گرفتن دوبارهٔ کد یک دقیقه صبر کن',429);
  await limited(db,'otp-session:'+s.id,5,'چند بار کد گرفتی؛ فردا دوباره امتحان کن');
  await limited(db,'otp-phone:'+number,5,'برای این شماره امروز چند بار کد فرستاده شده؛ فردا دوباره امتحان کن');
  await limited(db,'otp-ip:'+clientIp(req),20,'سقف درخواست کد برای امروز پر شده است');
  await limited(db,'otp-salon:'+salon.id,300,'سقف ارسال کد برای امروز پر شده است');
  const code=await sendOtp(env,number),id=uid();
  await run(db,'DELETE FROM otps WHERE session_id=?',s.id);
  await run(db,'INSERT INTO otps(id,session_id,phone,first_name,last_name,city,code_hash,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?,?)',id,s.id,number,first,last,b.signup===true?city:'',await hash(id+':'+code),now+10*60000,now);
  return J({ok:true,expires_in:600,resend_in:60});
 }
 if(route==='otp/verify'){
  const b=await req.json(),given=digits(String(b.code||'')).replace(/\s/g,'');
  must(/^\d{3,12}$/.test(given),'کد را درست وارد کن');
  const o=await one(db,'SELECT * FROM otps WHERE session_id=? ORDER BY created_at DESC LIMIT 1',s.id);
  must(o,'اول کد تأیید بگیر');
  must(o.expires_at>Date.now(),'کد منقضی شده؛ کد تازه بگیر',410);
  const spent=await run(db,'UPDATE otps SET attempts=attempts+1 WHERE id=? AND attempts<5',o.id);
  must(spent.meta.changes,'تعداد تلاش‌ها تمام شد؛ کد تازه بگیر',429);
  must(same(await hash(o.id+':'+given),o.code_hash),'کد درست نیست');
  const name=o.first_name+' '+o.last_name;
  await run(db,'UPDATE sessions SET verified_phone=?,verified_name=? WHERE id=?',o.phone,name,s.id);
  await run(db,'DELETE FROM otps WHERE session_id=?',s.id);
  /* Her profile: a sign-up writes name and city; a sign-in only fills what is missing. */
  const t=Date.now();
  await run(db,"INSERT INTO customer_profiles(salon_id,phone,first_name,last_name,city,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(salon_id,phone) DO UPDATE SET first_name=CASE WHEN excluded.city<>'' THEN excluded.first_name ELSE first_name END,last_name=CASE WHEN excluded.city<>'' THEN excluded.last_name ELSE last_name END,city=CASE WHEN excluded.city<>'' THEN excluded.city ELSE city END,updated_at=excluded.updated_at",salon.id,o.phone,o.first_name,o.last_name,o.city||'',t,t);
  /* Looks she saved or liked before signing in move to her mobile. */
  await run(db,"INSERT OR IGNORE INTO customer_saves(salon_id,owner,kind,item,created_at) SELECT salon_id,?,kind,item,created_at FROM customer_saves WHERE salon_id=? AND owner=?",o.phone,salon.id,'s:'+s.id);
  await run(db,'DELETE FROM customer_saves WHERE salon_id=? AND owner=?',salon.id,'s:'+s.id);
  return J({ok:true,name,phone:o.phone});
 }
 /* «آلبوم من»: her finished images, newest first — this browser's, and every session where she
    verified the same mobile (so signing in on another phone brings her album too). */
 /* Studio exports (owner's price, Nov 2026): a template or the unmarked download costs
    EXPORT_COINS once per result and format — paying twice for the same file never happens. */
 if(route==='export'&&req.method==='POST'){
  must(isDirect(salon),'پیدا نشد',404);
  const b=await req.json().catch(()=>({}));const kind=String(b.kind||'');
  must(EXPORT_KINDS.includes(kind),'قالب معتبر نیست',400);
  const g=await one(db,"SELECT result_id FROM generations WHERE salon_id=? AND result_id=? AND state='success' AND (session_id=? OR (? IS NOT NULL AND session_id IN (SELECT id FROM sessions WHERE salon_id=? AND verified_phone=?)))",salon.id,String(b.result_id||''),s.id,s.verified_phone||null,salon.id,s.verified_phone||null);
  must(g,'این عکس پیدا نشد',404);
  if(EXPORT_COINS<=0)return J({ok:true,paid:false,coins:0});
  const acc=await accountFor(db,env,s,visitorOf(b));
  const key=g.result_id+':'+kind;
  if(acc&&await one(db,"SELECT 1 FROM customer_ledger WHERE account_id=? AND reason='export' AND order_id=?",acc.id,key))return J({ok:true,paid:false});
  if(!acc||(await customerBalance(db,acc.id)).coins<EXPORT_COINS){const e=new Problem(402,acc?'برای این قالب '+EXPORT_COINS.toLocaleString('fa-IR')+' سکه لازم است؛ کیف سکه‌ات را شارژ کن.':'برای این قالب وارد حسابت شو و کیف سکه را شارژ کن.');e.code='export_coins';throw e}
  await run(db,"INSERT OR IGNORE INTO customer_ledger(id,account_id,delta,reason,order_id,created_at) VALUES(?,?,?,'export',?,?)",uid(),acc.id,-EXPORT_COINS,key,Date.now());
  return J({ok:true,paid:true,coins:EXPORT_COINS});
 }
 /* Story reward: her screenshot of an Instagram story with her Ayneh result and a link sticker to
    the site. A vision model reads it; approved once per account → STORY_REWARD_COINS. */
 if(route==='story-reward'&&req.method==='POST'){
  must(isDirect(salon),'پیدا نشد',404);
  must(s.verified_phone,'اول وارد حسابت شو',401);
  const b=await req.json().catch(()=>({}));
  const acc=await accountFor(db,env,s,visitorOf(b),{create:true});must(acc,'حساب پیدا نشد',400);
  if(await one(db,"SELECT 1 FROM customer_ledger WHERE account_id=? AND reason='story-reward'",acc.id))return J({ok:false,reason:'done',message:'هدیهٔ استوری را قبلاً گرفته‌ای.'});
  await limited(db,'story-reward:'+s.verified_phone,5,'امروز چند بار فرستادی؛ فردا دوباره امتحان کن.');
  const m=await ownMedia(db,s,b.media_id);
  const {visionJSON}=await import('./ai.js');
  const obj=await bucketFor(env).get(m.object_key);
  const bytes=obj?new Uint8Array(await obj.arrayBuffer()):null;
  const exp=Date.now()+600000;
  const url=(env.APP_ORIGIN||u.origin).replace(/\/$/,'')+'/api/ai-img/'+m.id+'.'+exp+'.'+await hash('ai-img:'+(env.SESSION_SECRET||env.KIE_API_KEY||'')+':'+m.id+':'+exp)+'.jpg';
  const r=await visionJSON(env,db,{system:'You verify screenshots for a reward. Reply with ONE JSON object only: {"instagram_story":true|false (the screenshot shows an Instagram story being viewed or posted: story progress bar / profile name at top / story UI),"link_sticker":true|false,"link_text":"the text on the link sticker or empty","beauty_photo":true|false (a woman\'s or man\'s hairstyle, hair colour, nails or lashes photo),"ayneh_mark":true|false (the word آینه or ayneh or the Ayneh mirror logo is visible),"edited_or_fake":true|false,"confidence":0.0-1.0}. Be strict: a plain photo, a draft editor without being posted, or another app is false.',user:'Check this screenshot.',image:{url,bytes,mime:m.mime},tryLimit:null,okLimit:null,netLimit:null,reasoningEffort:'low'});
  if(!r.ok)return J({ok:false,reason:'unavailable',message:'بررسی عکس الان ممکن نشد؛ چند دقیقه بعد دوباره بفرست.'});
  const v=r.value||{},link=String(v.link_text||'').toLowerCase();
  const pass=v.instagram_story===true&&v.beauty_photo===true&&v.edited_or_fake!==true&&Number(v.confidence)>=0.5&&(v.link_sticker===true&&/ayneh|آینه/.test(link)||v.ayneh_mark===true&&v.link_sticker===true);
  if(!pass)return J({ok:false,reason:'rejected',message:!v.instagram_story?'این اسکرین‌شات استوری اینستاگرام نیست؛ از استوری منتشرشده‌ات اسکرین‌شات بگیر.':!v.link_sticker?'لینک سایت آینه در استوری دیده نمی‌شود؛ استیکر Link با آدرس ayneh-salon.site بگذار.':'عکس آینه‌ات در استوری پیدا نشد؛ عکس نتیجه‌ات را در استوری بگذار.'});
  const ins=await run(db,"INSERT OR IGNORE INTO customer_ledger(id,account_id,delta,reason,order_id,created_at) VALUES(?,?,?,'story-reward','once',?)",uid(),acc.id,STORY_REWARD_COINS,Date.now());
  return J({ok:true,coins:STORY_REWARD_COINS});
 }
 if(route==='looks'){if(!s.verified_phone)return J({looks:[],signed_in:false});const rows=await all(db,"SELECT id,result_id,line,style,transfer,color,created_at FROM generations WHERE salon_id=? AND state='success' AND result_id IS NOT NULL AND kind<>'views' AND (session_id=? OR (? IS NOT NULL AND session_id IN (SELECT id FROM sessions WHERE salon_id=? AND verified_phone=?))) ORDER BY created_at DESC LIMIT 60",salon.id,s.id,s.verified_phone||null,salon.id,s.verified_phone||null);return J({looks:rows.map(r=>({id:r.id,image:r.result_id,line:r.line,style:r.style,mode:r.transfer,text:r.transfer==='text'||r.transfer==='salon'?String(r.color||'').slice(0,40):'',at:r.created_at}))})}
 /* «پروفایل من»: her account page — name, city, mobile, coins history, saved and liked looks. */
 if(route==='me'&&req.method==='GET'){
  if(!s.verified_phone)return J({signed_in:false});
  const p=await one(db,'SELECT first_name,last_name,city,created_at FROM customer_profiles WHERE salon_id=? AND phone=?',salon.id,s.verified_phone);
  const bits=String(s.verified_name||'').trim().split(/\s+/);
  const acc=await one(db,'SELECT id FROM customer_accounts WHERE phone=?',s.verified_phone);
  const ledger=acc?await all(db,'SELECT delta,reason,created_at FROM customer_ledger WHERE account_id=? ORDER BY created_at DESC LIMIT 30',acc.id):[];
  const spent=acc?await all(db,"SELECT line,kind,created_at FROM generations WHERE paid_by=? AND state<>'fail' ORDER BY created_at DESC LIMIT 30",acc.id):[];
  const gifts=await all(db,"SELECT line,kind,created_at FROM generations WHERE salon_id=? AND paid_by IS NULL AND state<>'fail' AND session_id IN (SELECT id FROM sessions WHERE salon_id=? AND verified_phone=?) ORDER BY created_at DESC LIMIT 10",salon.id,salon.id,s.verified_phone);
  const made=Number((await one(db,"SELECT COUNT(*) n FROM generations WHERE salon_id=? AND state='success' AND kind<>'views' AND (session_id=? OR session_id IN (SELECT id FROM sessions WHERE salon_id=? AND verified_phone=?))",salon.id,s.id,salon.id,s.verified_phone))?.n||0);
  return J({signed_in:true,phone:s.verified_phone,first_name:p?.first_name||bits[0]||'',last_name:p?.last_name||bits.slice(1).join(' '),city:p?.city||'',since:p?.created_at||null,made,
   history:[...ledger.map(r=>({kind:r.reason,coins:r.delta,at:r.created_at})),...gifts.map(r=>({kind:'gift',views:r.kind==='views',line:r.line,coins:0,at:r.created_at})),...spent.map(r=>({kind:'image',views:r.kind==='views',line:r.line,coins:-IMAGE_COINS,at:r.created_at}))].sort((a,b)=>b.at-a.at).slice(0,30)});
 }
 if(route==='me'&&req.method==='POST'){
  must(s.verified_phone,'اول وارد حسابت شو',401);
  const b=await req.json();const first=text(String(b.first_name||''),40),last=text(String(b.last_name||''),60),city=text(String(b.city||''),40);
  must(first.length>=2&&last.length>=1,'نام و نام خانوادگی را کامل بنویس');must(city.length>=2,'شهر محل زندگی‌ات را بنویس');
  const t=Date.now();
  await run(db,'INSERT INTO customer_profiles(salon_id,phone,first_name,last_name,city,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(salon_id,phone) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,city=excluded.city,updated_at=excluded.updated_at',salon.id,s.verified_phone,first,last,city,t,t);
  await run(db,'UPDATE sessions SET verified_name=? WHERE id=?',first+' '+last,s.id);
  return J({ok:true,name:first+' '+last});
 }
 /* Saved («ذخیره») and liked («لایک») looks: item is "<line>:<catalog index>" or "img:<image id>". */
 if(route==='saves'&&req.method==='GET'){if(!s.verified_phone)return J({saved:[],liked:[],signed_in:false});const owner=s.verified_phone;const rows=await all(db,'SELECT kind,item FROM customer_saves WHERE salon_id=? AND owner=? ORDER BY created_at DESC LIMIT 300',salon.id,owner);return J({saved:rows.filter(r=>r.kind==='save').map(r=>r.item),liked:rows.filter(r=>r.kind==='like').map(r=>r.item)})}
 if(route==='saves'&&req.method==='POST'){
  const b=await req.json();const kind=b.kind==='like'?'like':'save',item=String(b.item||'');
  must(/^(hair|color|nails|lashes):\d{1,3}$|^img:[A-Za-z0-9_-]{6,64}$/.test(item),'مورد معتبر نیست');
  must(s.verified_phone,'برای ذخیره و پسندیدن، اول وارد حسابت شو',401);
  await limited(db,'saves:'+s.verified_phone,400);
  const owner=s.verified_phone;
  if(b.on===false)await run(db,'DELETE FROM customer_saves WHERE salon_id=? AND owner=? AND kind=? AND item=?',salon.id,owner,kind,item);
  else await run(db,'INSERT OR IGNORE INTO customer_saves(salon_id,owner,kind,item,created_at) VALUES(?,?,?,?,?)',salon.id,owner,kind,item,Date.now());
  return J({ok:true});
 }
 /* «خروج از حساب»: this browser forgets the mobile; her coins stay with her mobile for the next sign-in. */
 if(route==='otp/logout'&&req.method==='POST'){await run(db,'UPDATE sessions SET verified_phone=NULL,verified_name=NULL WHERE id=?',s.id);return J({ok:true})}
 if(route==='requests'){const rows=await all(db,'SELECT id,look,salon_status,handled_at,created_at,follow_chat IS NOT NULL AS followed FROM leads WHERE session_id=? ORDER BY created_at DESC LIMIT 5',s.id);const prof=parse(salon.profile);return J({requests:rows,phone:prof.phone||''});}
 if(route==='leads'&&req.method==='POST'){
  const b=await req.json();must(b.data_consent===true,'رضایت ارسال عکس برای سالن لازم است');must(/^[a-f0-9-]{36}$/.test(b.idem),'شناسه درخواست معتبر نیست');
  must(!smsReady(env)||s.verified_phone,'اول شمارهٔ موبایلت را تأیید کن',403);
  const old=await one(db,'SELECT id,status FROM leads WHERE session_id=? AND idem=?',s.id,b.idem);if(old)return J({id:old.id,delivered:old.status==='sent'});
  const cut=(v,n)=>String(v??'').slice(0,n);const name=s.verified_name||text(cut(b.name,100),100);must(name.length>=2,'نام را وارد کنید');const number=s.verified_phone||phone(b.phone);
  const visitorIn=/^[a-f0-9]{16,32}$/.test(String(b.v||''))?String(b.v):'';
  const hasTeam=!!await one(db,'SELECT 1 FROM team WHERE salon_id=? AND active=1',salon.id);
  must(!imageOnly(salon)&&(inboxes(env,salon).length||hasTeam||!!planOf(salon)),'این سالن هنوز ارسال آنلاین را فعال نکرده؛ مستقیم با سالن تماس بگیرید',503);
  let handle=text(String(b.telegram||''),40).replace(/^@/,'').replace(/^https?:\/\/t\.me\//,'');if(handle)must(/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(handle),'آیدی تلگرام معتبر نیست');
  const original=await ownMedia(db,s,b.original_id);must(original.kind==='original','عکس خودتان لازم است');
  if(b.reference_id)await ownMedia(db,s,b.reference_id);
  if(b.preview_id){const p=await ownMedia(db,s,b.preview_id);must(p.kind==='simulation','نتیجهٔ معتبر انتخاب کنید');must(await one(db,"SELECT 1 FROM generations WHERE result_id=? AND original_id=? AND COALESCE(reference_id,'')=? AND salon_id=?",b.preview_id,b.original_id,b.reference_id||'',salon.id),'نتیجه باید با عکس و مدل انتخابی مطابقت داشته باشد');}
  await limited(db,'lead:'+s.id,10);await limited(db,'lead-ip:'+salon.id+':'+clientIp(req),20);
  const id=uid(),visitor=visitorIn;
  // The request's service: one the salon offers (a single-service salon's own line when none is sent).
  const offered=salonLines(salon),line=LINE_KEYS.includes(b.line)?b.line:(offered?offered[0]:'hair');
  if(offered)must(offered.includes(line),'این سالن فقط «'+offered.map(k=>LINE_LABEL[k]).join('» و «')+'» را ارائه می‌دهد.',403);
  // The server decides who owns the request (referral tree and mobile lock); the client cannot.
  const own=await ownerFor(db,env,salon,visitor,number);
  // The follow token lets this customer (and only her) link a bot chat for status updates.
  const follow=Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>x.toString(16).padStart(2,'0')).join('');
  await run(db,'INSERT INTO leads(id,salon_id,session_id,name,phone,telegram,original_id,reference_id,preview_id,look,color,note,idem,created_at,follow_hash,visitor,staff_id,line) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,salon.id,s.id,name,number,handle,b.original_id,b.reference_id||null,b.preview_id||null,text(cut(b.look,150),150),text(cut(b.color,120),120),text(cut(b.note,1000),1000),b.idem,Date.now(),await hash(follow),visitor,own.staff,line);
  if(visitor)await run(db,'UPDATE ref_visitors SET name=? WHERE salon_id=? AND visitor=?',name,salon.id,visitor);
  await logEvent(db,salon.id,'sent',visitor,b.preview_id?'sim':'plain');
  const delivered=await deliverLead(env,await one(db,'SELECT * FROM leads WHERE id=?',id));
  if(own.conflict)await notifyConflict(env,await one(db,'SELECT * FROM leads WHERE id=?',id),own.conflict).catch(e=>console.error('conflict notice',e?.message));
  const waiting=!!(await one(db,'SELECT waiting FROM leads WHERE id=?',id))?.waiting;
  return J({id,delivered,waiting,follow:followLinks(env,follow)});
 }
 if(route==='views'&&req.method==='POST'){
  const b=await req.json();must(!demo,'نمای ۳۶۰ در سالن آینه فعال نیست');must(env.KIE_API_KEY&&cfg.generation_enabled,'تولید فعال نیست',503);must(/^[a-f0-9-]{36}$/.test(b.idem));const existing=await one(db,'SELECT id,state FROM generations WHERE session_id=? AND idem=?',s.id,b.idem);if(existing)return J(existing);const base=await one(db,"SELECT * FROM generations WHERE id=? AND session_id=? AND salon_id=? AND state='success'",b.parent,s.id,salon.id);must(base?.result_id,'عکس پایه معتبر نیست');must((base.line||'hair')==='hair','نمای ۳۶۰ فقط برای مو است');const m=await ownMedia(db,s,base.result_id),id=uid(),now=Date.now();const visitor=visitorOf(b),free=await unlimited(db,s);const staffId=!demo?await staffOf(db,env,salon,visitor,s.verified_phone).catch(()=>null):null;const paidBy=!trial&&!free?await payForImage(db,env,{salon,s,visitor,quota:()=>spendQuota(db,salon,s,visitor,'hair')}):null;if(!trial&&!free&&!paidBy)await spendCredit(db,env,salon,'hair',staffId);if(dailyLimit(cfg)>0&&!free&&!paidBy)await limited(db,'views:'+salon.id,Math.min(20,dailyLimit(cfg)));await spendTrialImage(db,trial);await run(db,"INSERT INTO generations(id,salon_id,session_id,idem,kind,state,original_id,created_at,updated_at,visitor,paid_by,staff_id) VALUES(?,?,?,?,'views','creating',?,?,?,?,?,?)",id,salon.id,s.id,b.idem,base.original_id,now,now,visitor,paidBy||null,staffId||null);
  try{const img=await uploadProvider(env,m);const task=await createImageTask(env,cfg,{prompt:VIEWS_PROMPT,image_input:[img],aspect_ratio:'16:9',resolution:'2K',output_format:'jpg'});await run(db,"UPDATE generations SET state='waiting',task_id=? WHERE id=?",task.taskId,id);return J({id,state:'waiting'});}catch{await run(db,"UPDATE generations SET state='unknown' WHERE id=?",id);throw new Problem(502,'ارسال نامشخص؛ بدون بازتولید خودکار');}
 }
 if(route==='generate'&&req.method==='POST'){
  const b=await req.json();const line=LINE_KEYS.includes(b.line)?b.line:'hair';
  {const allowed=salonLines(salon);if(allowed)must(allowed.includes(line),'این سالن فقط «'+allowed.map(k=>LINE_LABEL[k]).join('» و «')+'» را ارائه می‌دهد.',403);}
  // The visitor demo asks for no mobile (owner's decision): worker/demo.js caps it instead. A free
  // signup page asks none either: its mobile was verified at signup and its 3 images cap it.
  must(demo||trial||!smsReady(env)||s.verified_phone,'اول شمارهٔ موبایلت را تأیید کن',403);
  must(b.image_consent===true,'رضایت ارسال عکس برای پردازش لازم است');
  must(cfg.generation_enabled&&env.KIE_API_KEY,'تولید واقعی این سالن هنوز فعال نشده است',503);
  must(/^[a-f0-9-]{36}$/.test(b.idem));
  const old=await one(db,'SELECT * FROM generations WHERE session_id=? AND idem=?',s.id,b.idem);if(old)return J({id:old.id,state:old.state});
  const original=await ownMedia(db,s,b.original_id);must(original.kind==='original','عکس چهره لازم است');
  const color=text(String(b.color||'').slice(0,120),120),opts=cleanOptions(line,b.opts),ratio=RATIOS.includes(b.ratio)?b.ratio:'3:4';
  let reference=null;
  // A salon work with a written look is tried on from the text alone: one photo, hers.
  let look='';
  if(b.reference_id){
   look=(await one(db,"SELECT look FROM portfolio WHERE salon_id=? AND published=1 AND line=? AND look<>'' AND EXISTS(SELECT 1 FROM json_each(images) WHERE value=?)",salon.id,line,b.reference_id))?.look||'';
   if(!look){must(refOn(cfg),'انتقال عکس مرجع برای این سالن خاموش است',503);reference=await ownMedia(db,s,b.reference_id);}
  }
  // A look she searched for and typed herself (not in the catalog) is tried on from her words alone.
  else if(typeof b.custom==='string'&&b.custom.trim().length>=2)look=text(b.custom.trim().slice(0,120),120);
  else if(line==='color'&&!Number.isInteger(b.style))must(color.length>=2,'یک رنگ انتخاب کن یا اسمش را بنویس');
  else must(Number.isInteger(b.style)&&(line==='hair'?styles:lineStyles(line))[b.style],'مدل معتبر انتخاب کنید');
  // Hair colour can be tried on her new hairstyle: a hair result of this session made from the same photo.
  let base=original,baseId=null;
  if(line==='color'&&b.base_id){
   must(await one(db,"SELECT 1 FROM generations WHERE result_id=? AND original_id=? AND session_id=? AND salon_id=? AND state='success' AND line='hair'",b.base_id,b.original_id,s.id,salon.id),'مدل موی انتخابی معتبر نیست');
   base=await ownMedia(db,s,b.base_id);baseId=b.base_id;
  }
  // Every photo this build sends must still be in storage, checked before any quota, credit or provider call.
  for(const [m,msg] of [[base,'عکست دیگر در دسترس نیست؛ دوباره عکس بگذار.'],[reference,'عکس این مدل در دسترس نیست؛ یک مدل دیگر انتخاب کن.']]){if(m&&typeof bucketFor(env).head==='function')must(await bucketFor(env).head(m.object_key),msg,410);else if(m)must(await bucketFor(env).get(m.object_key),msg,410);}
  // The per-person quota first; past it, images the customer bought herself (worker/customers.js).
  const visitor=visitorOf(b),free=await unlimited(db,s);
  /* The salon's own buyer (her verified mobile is the one that paid for this salon) makes images
     for her customers in the salon: no per-person quota, every image is taken from the salon's
     credit (owner's decision, Nov 2026). */
  const buyer=!trial&&!demo&&!free&&!!s.verified_phone&&!!await one(db,"SELECT 1 FROM orders WHERE salon_id=? AND phone=? AND status='paid' LIMIT 1",salon.id,s.verified_phone);
  let paidBy=!trial&&!demo&&!free&&!buyer?await payForImage(db,env,{salon,s,visitor,quota:()=>spendQuota(db,salon,s,visitor,line)}):null;
  // A salon on a paid plan spends one image credit per image; none left, or the plan ended, stops it here.
  // An image the customer paid for is never taken from the salon's credit.
  const staffId=!trial&&!demo?await staffOf(db,env,salon,visitor,s.verified_phone).catch(()=>null):null;
  if(!trial&&!demo&&!free&&!paidBy)await spendCredit(db,env,salon,line,buyer?null:staffId);
  if(demo&&!free)await spendDemoImage(db,{salon,s,visitor,ip:clientIp(req)});
  // The salon's daily cap guards its own free images; an image the customer paid for from her own pack
  // (paidBy) is hers and is never blocked by other visitors' free images (e.g. on the shared /try salon).
  // When the cap stops a free image and she has images of her own, one of hers is used instead.
  /* Gift images of the customers' studio cost the owner real money (~20,000 toman each): one
     connection cannot drain the day's shared gift pool by opening new private windows. */
  if(isDirect(salon)&&!free&&!paidBy){try{await limited(db,'direct-gift:'+clientIp(req)+':'+new Date().toISOString().slice(0,10),DIRECT_GIFT_PER_IP)}catch(e){if(!(e instanceof Problem)||e.status!==429)throw e;paidBy=await ownImage(db,env,s,visitor);if(!paidBy)throw new Problem(429,'عکس‌های هدیهٔ امروز از این اینترنت تمام شده؛ برای عکس بیشتر کیف سکه‌ات رو شارژ کن.')}}
  if(dailyLimit(cfg)>0&&!free&&!paidBy){try{await limited(db,'generation:'+salon.id+':'+new Date().toISOString().slice(0,10),dailyLimit(cfg))}catch(e){if(!(e instanceof Problem)||e.status!==429||trial||demo)throw e;paidBy=await ownImage(db,env,s,visitor);if(!paidBy)throw e}}
  if(!free)await spendTrialImage(db,trial);
  const id=uid(),now=Date.now();
  // Hairstyle copies only the cut from a reference photo; colour only the colour.
  const mode=look?'salon':line==='hair'?(reference?'style':'catalog'):(reference?'reference':(line==='color'&&!Number.isInteger(b.style)?'text':'catalog'));
  // paid_by is written with the row itself: a crash between two statements must never leave a customer-paid image charged to the salon credit.
  await run(db,'INSERT INTO generations(id,salon_id,session_id,idem,state,original_id,reference_id,style,transfer,color,created_at,updated_at,line,opts,base_id,visitor,paid_by,staff_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,salon.id,s.id,b.idem,'creating',b.original_id,b.reference_id||null,reference?null:(Number.isInteger(b.style)?b.style:null),mode,color,now,now,line,JSON.stringify(opts),baseId,visitor,paidBy||null,staffId||null);
  try{
   const images=[await uploadProvider(env,base)];if(reference)images.push(await uploadProvider(env,reference));
   const prompt=look?(line==='hair'?transferPrompt('catalog',look,''):line==='color'?linePrompt('color','catalog',look,{},''):linePrompt(line,line==='nails'?'salon':'catalog',look,opts,color))
    :line==='hair'?transferPrompt(reference?'style':'catalog',styles[b.style]?.[1]||'',demo&&b.apply_color===true?color:'')
    :line==='color'?linePrompt('color',mode,mode==='catalog'?lineStyles('color')[b.style][3]:'',{},color)
    :linePrompt(line,reference?'reference':'catalog',reference?'':lineStyles(line)[b.style][3],opts,color);
   const job=await createImageTask(env,cfg,{prompt,image_input:images,aspect_ratio:ratio,resolution:'2K',output_format:'jpg'});
   await run(db,"UPDATE generations SET state='waiting',task_id=? WHERE id=?",job.taskId,id);return J({id,state:'waiting'});
  }catch{await run(db,"UPDATE generations SET state='unknown' WHERE id=?",id);throw new Problem(502,'وضعیت ارسال نامشخص است؛ برای جلوگیری از هزینه تکراری، درخواست تازه خودکار ساخته نمی‌شود');}
 }
 if(route.startsWith('generation/')){const id=route.slice(11),g=await one(db,'SELECT * FROM generations WHERE id=? AND salon_id=? AND session_id=?',id,salon.id,s.id);must(g,'درخواست تولید یافت نشد',404);if(g.result_id)return J({state:'success',result_id:g.result_id});if(!g.task_id)return J({state:g.state});const d=await recordInfo(env,g.task_id);if(d.state==='success'){const link=parse(d.resultJson).resultUrls?.[0];must(link&&new URL(link).protocol==='https:','خروجی سرویس معتبر نیست',502);const res=await fetch(link,{signal:AbortSignal.timeout(20000)});must(res.ok,'دریافت خروجی ممکن نشد',502);must(Number(res.headers.get('content-length')||0)<=12*1024*1024,'خروجی بیش از حد بزرگ است',502);const bytes=new Uint8Array(await res.arrayBuffer());const media=await putImage(env,salon,s,bytes,'simulation');const win=await run(db,"UPDATE generations SET state='success',result_id=?,updated_at=? WHERE id=? AND result_id IS NULL",media,Date.now(),g.id);if(!win.meta.changes){await bucketFor(env).delete(salon.id+'/'+media);await run(db,'DELETE FROM media WHERE id=?',media);}else await recordTiming(db,g,d);const done=await one(db,'SELECT result_id FROM generations WHERE id=?',g.id);return J({state:'success',result_id:done.result_id});}await run(db,'UPDATE generations SET state=?,updated_at=? WHERE id=?',d.state,Date.now(),g.id);return J({state:d.state});}
 throw new Problem(404,'مسیر یافت نشد');
}
export function errorResponse(e){if(String(e.message).includes('UNIQUE constraint'))return J({error:'این مورد قبلاً ثبت شده است؛ صفحه را تازه کنید'},409);return J({error:e instanceof Problem?e.message:'خطای داخلی؛ درخواست تازه تکراری ارسال نکنید',...(e instanceof Problem&&e.code?{code:e.code}:{})},e.status||500);}
