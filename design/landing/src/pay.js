/* Checkout: plan panel → bank transfer → a 10-minute countdown → automatic confirmation.
 *
 * Everything that matters (amount, card, deadline, access key) comes from the server. The
 * page only draws what it is told: POST /api/order opens an order, GET /api/order/<id>
 * reports its state, and the timer is a local echo of expires_at, never the authority.
 * There is no receipt and no manager step: the payment site's webhook confirms the order
 * and this page, polling, opens the panel door. A transfer that lands after the clock can
 * still be confirmed, so an expired order keeps being watched for a while.
 * If a plan has no approved amount, or the server is not reachable, the button stays a
 * demo request — the page never invents a price or a card number.
 */
(() => {
  const $ = id => document.getElementById(id);
  const section = $('pay');
  if (!section) return;
  const fa = n => new Intl.NumberFormat('fa-IR').format(n);
  const money = n => fa(n) + ' تومان';
  /* Server error text is already Persian and user-facing (worker/domain.js Problem). */
  const err = (node, message) => {
    if (!node) return;
    node.textContent = message || '';
    node.hidden = !message;
  };
  const call = async (path, body) => {
    const init = body === undefined ? {} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)};
    let res;
    try {
      res = await fetch(path, init);
    } catch {
      throw new Error('ارتباط با سرور برقرار نشد؛ اینترنت را بررسی کنید.');
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'درخواست انجام نشد.');
    return data;
  };
  const track = (kind, meta) => window.__AYN_TRACK?.(kind, meta);

  const state = {order: null, plan: null, buy: null, service: '', poll: null, tick: null, done: false, key: '', pass: '', entered: false, activated: false, reviewed: false, reviewNote: null, setupStep: 1, setupTpl: 'classic', setupSlugOk: null};
  /* The order and its panel credentials are kept in this browser until the panel opens. A customer who
     switches to the bank app, or reloads, comes back to the same order with the same credentials;
     another browser (or another person with the same mobile) gets nothing from it. */
  const STORE = 'ayneh-order';
  const remember = (id, key, pass) => { try { localStorage.setItem(STORE, JSON.stringify({id, key, pass: pass || '', at: Date.now()})); } catch {} };
  const recall = () => { try { const v = JSON.parse(localStorage.getItem(STORE) || 'null'); return v && /^[a-f0-9-]{36}$/.test(v.id) ? v : null; } catch { return null; } };
  const view = {
    form: $('payForm'), live: $('payLive'), done: $('payDone'), expired: $('payExpired'),
  };
  /* A late webhook is still welcome: an expired order is watched for this long after its clock. */
  const LATE = 60 * 60000;
  const LATE_LEAD = $('payLateLead').textContent;
  /* «پلن مدل مو · ۳ ماهه» (+ «· ۵ کاربر» on a multi-user plan); a top-up is just its name. */
  const summaryOf = order => {
    const s = order.summary || {};
    const title = s.title || order.plan_name || '';
    if (order.kind === 'topup' || !s.months) return title;
    /* The mark after a Latin name (PRO) keeps «· ۳ ماهه» from jumping to its other side in RTL. */
    return 'پلن ' + title + '\u200f · ' + fa(s.months) + ' ماهه' + (s.users > 1 ? ' · ' + fa(s.users) + ' کاربر' : '');
  };

  /* The heading before the server answers: the same «پلن مدل مو · ۳ ماهه» from the card's own
     data (build.py writes it from the plan table). */
  const headOf = (title, months) => title ? 'پلن ' + title + (months ? '\u200f · ' + fa(months) + ' ماهه' : '') : '';

  /* ---------- «پنل آرایشگاه»: the user count ----------
     A preview only: total = base + max(0, users − seats) × seat_amount, all three numbers from the
     card (the plan table). The server computes the amount again and its answer is what is paid. */
  const usersBox = $('payUsersBox'), usersIn = $('payUsers');
  const seatsOf = btn => Number(btn?.dataset.seats || 0);
  const usersWanted = () => {
    const n = Number(String(usersIn.value).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
    return Number.isInteger(n) && n >= 1 ? n : 0;
  };
  function drawUsers() {
    const btn = state.buy, seats = seatsOf(btn);
    usersBox.hidden = !seats;
    if (!seats) return;
    const base = Number(btn.dataset.amount), rate = Number(btn.dataset.seatAmount), n = usersWanted();
    if (!n) { $('payUsersTotal').textContent = 'تعداد کاربر را با عدد بنویسید.'; return; }
    const extra = Math.max(0, n - seats);
    $('payUsersTotal').textContent = extra
      ? 'جمع: ' + money(base + extra * rate) + ' (' + money(base) + ' برای ' + fa(seats) + ' نفر + ' + fa(extra) + ' × ' + money(rate) + ')'
      : 'جمع: ' + money(base) + ' برای تا ' + fa(seats) + ' کاربر';
  }
  usersIn.addEventListener('input', drawUsers);

  /* ---------- what each plan may do right now ---------- */
  const buyButtons = [...document.querySelectorAll('[data-buy]')];
  function syncPlans() {
    for (const btn of buyButtons) {
      const key = btn.dataset.buy;
      const open = (btn.dataset.buy === 'v2' || btn.dataset.state === 'open') && Number(btn.dataset.amount) > 0;
      const card = btn.closest('.plan');
      if (card) card.dataset.open = String(open);
      /* Not aria-disabled: an unpriced button still works, it opens the demo form. */
      btn.setAttribute('aria-disabled', 'false');
      /* The panel already says the amount is being finalized (build.py fills it), so the
         note stays empty here and only speaks up if the visitor clicks the buy button. */
      const note = card?.querySelector('.plan__state');
      if (note && !open) note.hidden = true;
    }
  }

  /* ---------- pricing v2 (/pricing): what to buy, never how much ----------
     A [data-buy="v2"] button carries kind + line + count / sub / pack. The form then asks only for
     a name and a mobile (none at all when a salon panel is signed in: window.__AYN_PANEL), and its
     button is the confirmation. The amount on it is a preview; the server's answer is what is paid. */
  const LITE = ['paySalon', 'payCity'].map(id => $(id)?.closest('label')).filter(Boolean);
  const nameLabel = $('payName')?.closest('label')?.querySelector('span');
  const NAME_TEXT = nameLabel?.textContent || '';
  const START_TEXT = $('payStart').textContent;
  let who = null;
  const STEP_TEXT = [];
  function liteForm(btn) {
    const v2 = !!btn && btn.dataset.buy === 'v2';
    const panel = v2 && window.__AYN_PANEL;
    /* A professional who signed up for the free images: the same mobile and page, no form. */
    const free = v2 && !panel && window.__AYN_TRIAL;
    /* Credit for one member of a salon (/pricing?for=…): no form; the salon pays its own way. */
    const staff = v2 && window.__AYN_STAFF;
    LITE.forEach(l => { l.hidden = v2; });
    $('payConsent').closest('label').hidden = v2;
    [$('payName'), $('payPhone')].forEach(i => { i.closest('label').hidden = !!(panel || free || staff); });
    if (nameLabel) nameLabel.textContent = v2 ? 'نام سالن یا نام کاری شما' : NAME_TEXT;
    if (!who) { who = document.createElement('p'); who.className = 'pay-who'; $('payForm').prepend(who); }
    who.hidden = !(panel || free || staff);
    if (staff) who.textContent = 'خرید اعتبار برای «' + staff.name + '» در «' + staff.salon + '»؛ این اعتبار به سهم او اضافه می‌شود.';
    else if (panel) who.textContent = 'خرید برای «' + panel.name + '»؛ نیازی به وارد کردن مشخصات نیست.';
    else if (free) who.textContent = 'خرید برای «' + free.name + '» با شمارهٔ ' + free.phone + '؛ روی همین شماره و همان صفحه فعال می‌شود.';
    $('payStart').textContent = v2 ? 'تأیید خرید · ' + money(Number(btn.dataset.amount)) : START_TEXT;
    const steps = section.querySelectorAll('#paySteps li span');
    if (!STEP_TEXT.length) steps.forEach(x => STEP_TEXT.push(x.textContent));
    steps.forEach((x, i) => { x.textContent = v2 ? ['مشخصات', 'واریز کارت‌به‌کارت', 'فعال‌سازی'][i] || STEP_TEXT[i] : STEP_TEXT[i]; });
    if (panel && steps[0]) steps[0].textContent = 'تأیید';
  }
  const v2Body = btn => {
    const d = btn.dataset, b = {kind: d.kind};
    if (d.line) b.line = d.line;
    if (d.count) b.count = Number(d.count);
    if (d.sub) b.sub = d.sub;
    if (d.pack && d.pack !== '0') b.pack = Number(d.pack);
    return b;
  };

  /* ---------- step 1 → 2: open the order on the server ---------- */
  async function open(plan) {
    state.plan = plan;
    err($('payErr'), '');
    if (state.buy?.dataset.buy === 'v2') return openV2();
    const body = {
      plan,
      /* the service of the card that was clicked (hair, color, nails, lashes; 'all' on the salon tab) */
      service: state.service,
      salon: $('paySalon').value.trim(),
      name: $('payName').value.trim(),
      phone: $('payPhone').value.trim(),
      city: $('payCity').value.trim(),
      consent: $('payConsent').checked,
    };
    const built = window.__AYN_BUILDER?.();
    if (built && built.draft && Object.keys(built.draft).length) body.draft = built.draft;
    if (body.salon.length < 2) return err($('payErr'), 'نام سالن را بنویسید.');
    if (body.name.length < 2) return err($('payErr'), 'نام و نام خانوادگی را بنویسید.');
    if (seatsOf(state.buy)) {
      body.users = usersWanted();
      if (!body.users) return err($('payErr'), 'تعداد کاربر را با عدد بنویسید.');
    }
    if (!body.consent) return err($('payErr'), 'برای هماهنگی راه‌اندازی، تأیید تماس لازم است.');
    $('payStart').disabled = true;
    try {
      const order = await call('/api/order', body);
      state.order = order;
      /* The server hands the panel key and password out once, here. Kept in this browser
         so the done screen can show them even after a reload. */
      if (order.access_key) state.key = order.access_key;
      if (order.panel_password) state.pass = order.panel_password;
      remember(order.id, state.key, state.pass);
      track('order_open', plan);
      draw(order);
      view.form.hidden = true;
      section.scrollIntoView({behavior: 'smooth', block: 'start'});
    } catch (e) {
      err($('payErr'), e.message);
    } finally {
      $('payStart').disabled = false;
    }
  }

  async function openV2() {
    const panel = window.__AYN_PANEL;
    const body = v2Body(state.buy);
    if (window.__AYN_STAFF) body.staff = window.__AYN_STAFF.id;
    if (!panel && !window.__AYN_TRIAL && !window.__AYN_STAFF) {
      body.name = $('payName').value.trim();
      body.phone = $('payPhone').value.trim();
      if (body.name.length < 2) return err($('payErr'), 'نام سالن یا نام کاری خود را بنویسید.');
      if (!body.phone) return err($('payErr'), 'شمارهٔ موبایل را بنویسید.');
    }
    $('payStart').disabled = true;
    try {
      const order = await call(panel ? '/api/panel/buy' : '/api/buy', body);
      state.order = order;
      if (order.access_key) state.key = order.access_key;
      if (order.panel_password) state.pass = order.panel_password;
      remember(order.id, state.key, state.pass);
      track('order_open', body.kind + ':' + (body.sub || body.line || ''));
      draw(order);
    } catch (e) {
      err($('payErr'), e.message);
    } finally {
      $('payStart').disabled = false;
    }
  }

  /* ---------- the visible states ---------- */
  /* The page's sticky demo bar hides while a payment is in flight: a "free demo" button
     over a checkout is the one place it would be actively misleading. */
  const paying = on => {
    if (document.body.classList.contains('is-paying') === on) return;
    document.body.classList.toggle('is-paying', on);
    dispatchEvent(new CustomEvent('ayneh:pay-state'));
  };
  /* Closed by the buyer (× / outside / Esc on /pricing): the 3-second poll must not open it again.
     Only the confirmed payment («پرداخت شما با موفقیت تأیید شد») opens it on its own. */
  addEventListener('ayneh:pay-close', () => { state.closed = true; });
  const reveal = which => { if (!state.closed || which === 'done') { state.closed = false; section.hidden = false; } };
  function show(which) {
    for (const [name, node] of Object.entries(view)) if (node) node.hidden = name !== which;
    reveal(which);
    paying(which !== 'form');
    const step = which === 'form' ? 1 : which === 'done' ? 3 : 2;
    section.querySelectorAll('#paySteps li').forEach(li => {
      const n = Number(li.dataset.step);
      li.classList.toggle('is-on', n === step);
      li.classList.toggle('is-done', n < step);
    });
  }

  function draw(order) {
    state.done = false;
    state.reviewed = false;
    state.reviewNote = null;
    reveal('live');
    const sum = order.summary || {};
    $('payPlan').textContent = (order.kind !== 'topup' && sum.months ? headOf(sum.title, sum.months) : '') || order.plan_name || '';
    $('paySummary').textContent = summaryOf(order);
    $('payAmount').textContent = fa(order.amount);
    if ($('payRial')) $('payRial').textContent = fa(order.amount * 10);
    $('payDiscount').hidden = !order.discount;
    if (order.discount) $('payDiscount').textContent = 'با تخفیف ' + money(order.discount);
    $('payRef').textContent = order.ref;
    $('payCard').textContent = order.card ? group(order.card) : '•••• •••• •••• ••••';
    $('payCardOwner').textContent = order.card_owner || 'صاحب حساب: —';
    $('payCardWarn').hidden = !!order.card;
    $('payCopy').disabled = !order.card;
    /* No card saved yet: nothing can be paid, so no clock and no "confirmed automatically" line. */
    $('payAuto').hidden = !order.card;
    view.live.querySelector('.pay-figure--timer').hidden = !order.card;
    view.live.querySelector('.pay-timer').hidden = !order.card;
    /* The countdown is driven by expires_at, so a reload or a slow phone cannot extend it. */
    clearInterval(state.tick);
    const end = Number(order.expires_at);
    const total = Math.max(1, end - Number(order.created_at));
    const tick = () => {
      const left = end - Date.now();
      if (left <= 0) {
        clearInterval(state.tick);
        if (!state.done) drawState({...state.order, status: 'expired'});
        return;
      }
      const s = Math.ceil(left / 1000);
      /* Persian digits with a leading zero, so the clock reads ۰۹:۱۹ and not 9:19. */
      const two = n => fa(n).padStart(2, '۰');
      $('payClock').textContent = two(Math.floor(s / 60)) + ':' + two(s % 60);
      const pct = Math.max(0, Math.min(100, left / total * 100));
      $('payTimerBar').style.width = pct + '%';
      $('payLive').classList.toggle('is-low', left < 120000);
      view.live.querySelector('.pay-figure--timer').classList.toggle('is-low', left < 120000);
    };
    tick();
    state.tick = setInterval(tick, 1000);
    show('live');
    poll();
  }

  const group = digits => digits.replace(/(\d{4})(?=\d)/g, '$1 ');

  /* «پرداخت شما با موفقیت تأیید شد»: what was switched on, for which mobile, and what the salon
     has now (orders.js activatedView). Text only; nothing here changes anything. */
  function drawActivated(a) {
    let box = $('payActivated');
    if (!a) { if (box) box.hidden = true; return; }
    if (!box) {
      box = document.createElement('div'); box.id = 'payActivated'; box.className = 'pay-activated'; box.setAttribute('role', 'status');
      const title = $('payDoneTitle'); title?.parentNode?.insertBefore(box, title.nextSibling);
    }
    box.hidden = false;
    $('payDoneTitle').textContent = 'پرداخت شما با موفقیت تأیید شد.';
    const li = t => { const x = document.createElement('li'); x.textContent = t; return x; };
    const rows = [];
    if (a.phone) rows.push(li('فعال‌شده روی شمارهٔ \u2066' + a.phone + '\u2069'));
    if (a.sub) rows.push(li(a.sub.name + (a.sub.until ? ' تا ' + new Date(a.sub.until).toLocaleDateString('fa-IR', {day: 'numeric', month: 'long'}) : '') + ' فعال است'));
    if (a.images) rows.push(li(fa(a.images) + ' عکس ' + (a.line_label || '') + ' به اعتبار شما اضافه شد'));
    for (const l of a.lines || []) rows.push(li('موجودی ' + l.label + ': ' + fa(l.left) + ' عکس'));
    const ul = document.createElement('ul'); ul.append(...rows);
    const parts = [ul];
    if (a.sub?.features?.length) {
      const h = document.createElement('p'); h.className = 'pay-activated__h'; h.textContent = 'با اشتراک شما این‌ها باز است:';
      const f = document.createElement('ul'); f.className = 'pay-activated__perks'; f.append(...a.sub.features.map(li));
      parts.push(h, f);
    }
    box.replaceChildren(...parts);
  }

  function drawState(order) {
    reveal(order.status === 'paid' ? 'done' : 'live');
    if (order.status === 'paid') {
      state.done = true;
      clearInterval(state.tick);
      clearInterval(state.poll);
      const shown = state.key || order.access_key || '';
      const pass = state.pass || order.panel_password || '';
      $('payAccessKey').textContent = shown || '—';
      $('payKeyCopy').hidden = !shown;
      $('payDoneNote').hidden = !!shown;
      const creds = $('payCreds'), guide = $('payGuide'), sub = $('payDoneSub');
      /* A top-up or a renewal from the panel: the salon already has its key and its panel. */
      if (!shown && order.same_key) {
        $('payDoneNote').textContent = 'با همان مشخصات قبلی‌تان وارد پنل شوید؛ پلن و اعتبار جدید همان‌جاست.';
        $('payAccessKey').closest('.pay-done__key').hidden = true;
        $('payDoneTitle').textContent = order.kind === 'topup' || order.kind === 'images' || order.kind === 'pack' ? 'پرداخت تأیید شد. اعتبار عکس به پنل شما اضافه شد.' : order.summary && !order.summary.months ? 'پرداخت تأیید شد. اشتراک شما فعال شد.' : 'پرداخت تأیید شد. پنل شما تمدید شد.';
        if (sub) sub.hidden = true;
        if (creds) creds.hidden = true;
        if (guide) guide.hidden = true;
      } else if (order.subdomain_url && order.image_only) {
        /* «فقط ساخت تصویر»: a try-on link and a panel for credits; no page setup to do. */
        $('paySubUrl').textContent = order.subdomain_url;
        $('payAdminUrl').textContent = order.subdomain_admin_url || '';
        $('payUser').textContent = order.panel_username || order.slug || '—';
        $('payPass').textContent = pass || '—';
        const pr = $('payPassRow'); if (pr) pr.hidden = !pass;
        if (creds) creds.hidden = false;
        if (guide) guide.hidden = true;
        $('payDoneTitle').textContent = 'پرداخت تأیید شد. اعتبار عکس شما فعال شد.';
        if (sub) { sub.hidden = false; sub.textContent = 'با لینک زیر، مشتری‌ها روی عکس خودشان امتحان می‌کنند و از اعتبار شما یکی کم می‌شود. اعتبار و خرید دوباره در پنل است.'; }
      } else if (order.subdomain_url) {
        $('paySubUrl').textContent = order.subdomain_url;
        $('payAdminUrl').textContent = order.subdomain_admin_url || '';
        $('payUser').textContent = order.panel_username || order.slug || '—';
        $('payPass').textContent = pass || '—';
        const pr = $('payPassRow'); if (pr) pr.hidden = !pass;
        if (creds) creds.hidden = false;
        if (guide) guide.hidden = false;
        if (sub) sub.hidden = false;
      }
      const panel = $('payPanelLink'), page = $('payPageLink');
      panel.href = order.panel_url || '/panel';
      page.href = order.page_url || '#';
      panel.hidden = false;
      page.hidden = !order.page_url;
      if (shown && !state.entered) {
        state.entered = true;
        panel.href = '/panel?key=' + encodeURIComponent(shown);
      }
      drawActivated(order.activated); dispatchEvent(new CustomEvent('ayneh:capacity'));
      const act = $('payActivating'), ready = $('payReady'), setup = $('paySetup');
      show('done');
      if (order.needs_setup && shown && setup) {
        if (act) act.hidden = true;
        if (ready) ready.hidden = true;
        setup.hidden = false;
        initSetupWizard(order);
        track('order_paid', order.ref);
        return;
      }
      if (setup) setup.hidden = true;
      if (act && ready && !state.activated && !order.same_key) {
        state.activated = true;
        act.hidden = false; ready.hidden = true;
        setTimeout(() => { act.hidden = true; ready.hidden = false; }, 2100);
      } else if (act && ready) {
        act.hidden = true; ready.hidden = false;
      }
      track('order_paid', order.ref);
      return;
    }
    /* A replaced or cancelled order is over. An expired one is still watched for a late
       webhook (see LATE): the transfer may have been made in time and reported after. */
    if (order.status === 'expired' || order.status === 'cancelled' || order.status === 'reviewing') {
      clearInterval(state.tick);
      const watching = order.status === 'reviewing' || (order.status === 'expired' && Date.now() - Number(order.expires_at || 0) < LATE);
      if (!watching) clearInterval(state.poll);
      /* An order left from the retired receipt step: no clock, it only waits for confirmation. */
      $('payLateTitle').textContent = order.status === 'reviewing' ? 'پرداخت شما خودکار تأیید می‌شود.' : order.status === 'cancelled' ? 'این سفارش بسته شد' : 'مهلت پرداخت تمام شد';
      $('payLateLead').textContent = order.status === 'cancelled' ? 'سفارش تازه‌تری جای این سفارش را گرفته یا لغو شده است. به این سفارش واریز نکنید.' : order.status === 'reviewing' ? 'به‌محض تأیید، همین صفحه پنل شما را باز می‌کند.' : LATE_LEAD;
      $('payAgain').hidden = order.status === 'reviewing';
      /* While a review request is possible the restart button steps aside for it (and comes back
         as the primary action once the report is in or the order was replaced). */
      $('payAgain').className = 'btn btn--lg' + (order.status === 'expired' && !state.reviewed ? ' btn--ghost' : '');
      /* After the window closed without a confirmation the customer reports the payment: the
         request (amount, name, phone and the order's own details) goes to the owner's app. */
      const rv = $('payReview'), rn = $('payReviewNote');
      if (rv) rv.hidden = order.status !== 'expired' || state.reviewed;
      if (rn) {
        rn.hidden = !state.reviewNote;
        rn.textContent = state.reviewNote ? state.reviewNote.text : '';
        rn.classList.toggle('is-err', !!(state.reviewNote && state.reviewNote.err));
      }
      show('expired');
      return;
    }
    /* Still open: stay on the live screen. Redraw only when the owner has just saved the
       card, so the warning gives way to the real number. */
    if (view.live.hidden || ($('payCardWarn').hidden !== !!order.card)) draw(order);
  }

  /* ---------- polling: the payment site's webhook flips the status ---------- */
  function poll() {
    clearInterval(state.poll);
    state.poll = setInterval(async () => {
      if (!state.order || state.done) return;
      try {
        const fresh = await call('/api/order/' + state.order.id);
        state.order = fresh;
        drawState(fresh);
      } catch {
        /* A dropped poll is not a failed payment; the next one will catch up. */
      }
    }, 5000);
  }

  /* ---------- wiring ---------- */
  for (const btn of buyButtons) {
    btn.addEventListener('click', e => {
      const key = btn.dataset.buy;
      const open = (btn.dataset.buy === 'v2' || btn.dataset.state === 'open') && Number(btn.dataset.amount) > 0;
      /* No approved amount yet: the button still says «خرید», so the click must not look
         broken and must not open a checkout that cannot take money. It follows the anchor
         to the note under the panels and says the same thing in the panel itself. */
      if (!open) {
        const note = btn.closest('.plan')?.querySelector('.plan__state');
        if (note) {
          note.textContent = 'مبلغ این پلن هنوز نهایی نشده است؛ به‌محض نهایی‌شدن، همین‌جا نوشته می‌شود. تا آن روز چیزی پرداخت نمی‌کنید.';
          note.hidden = false;
        }
        track('buy_unpriced', key);
        return; // the anchor still carries the visitor to #plan-note
      }
      e.preventDefault();
      if (key === 'v2') {
        state.plan = key; state.buy = btn; state.service = btn.dataset.line || '';
        state.order = null; state.closed = false; clearInterval(state.poll); clearInterval(state.tick);
        liteForm(btn);
        $('payPlan').textContent = btn.dataset.title || '';
        $('paySub').textContent = 'کارت‌به‌کارت واریز کنید؛ پرداخت شما خودکار تأیید می‌شود.';
        usersBox.hidden = true;
        err($('payErr'), '');
        show('form');
        track('order_intent', btn.dataset.kind);
        const known = window.__AYN_PANEL || window.__AYN_TRIAL;
        const first = !known && !$('payName').value.trim() ? $('payName') : !known && !$('payPhone').value.trim() ? $('payPhone') : $('payStart');
        setTimeout(() => first?.focus({preventScroll: true}), 60);
        return;
      }
      liteForm(null);
      /* The chosen plan is remembered here, so the details form below knows what it is for
         even when the customer fills it by hand. */
      state.plan = key;
      state.buy = btn;
      state.service = btn.dataset.service || document.body.dataset.service || '';
      window.__AYN_BUILDER?.();
      state.closed = false;
      section.hidden = false;
      $('payPlan').textContent = headOf(btn.dataset.title, Number(btn.dataset.months)) || (btn.closest('.plan')?.querySelector('h3')?.textContent || '').trim();
      drawUsers();
      $('paySub').textContent = 'کارت‌به‌کارت واریز کنید؛ پرداخت شما خودکار تأیید می‌شود.';
      show('form');
      section.scrollIntoView({behavior: 'smooth', block: 'start'});
      /* Details already typed and consent checked: go straight on, except on «پنل آرایشگاه». */
      if (!seatsOf(btn) && $('paySalon').value.trim() && $('payName').value.trim() && $('payPhone').value.trim() && $('payConsent').checked) open(key);
      else setTimeout(() => {
        const target = !$('paySalon').value.trim() ? $('paySalon')
          : !$('payName').value.trim() ? $('payName')
          : !$('payPhone').value.trim() ? $('payPhone')
          : $('payConsent');
        target?.focus();
      }, 350);
      track('order_intent', key);
    });
  }
  $('payForm').addEventListener('submit', e => {
    e.preventDefault();
    if (state.plan) open(state.plan);
  });

  $('payAmountCopy')?.addEventListener('click', async () => {
    if (!state.order?.amount) return;
    try {
      await navigator.clipboard.writeText(String(state.order.amount));
      $('payAmountCopy').textContent = 'کپی شد';
      setTimeout(() => ($('payAmountCopy').textContent = 'کپی به تومان'), 1800);
    } catch {}
  });
  /* Most bank apps take the amount in rials; the rial figure is the same exact amount × 10. */
  $('payRialCopy')?.addEventListener('click', async () => {
    if (!state.order?.amount) return;
    try {
      await navigator.clipboard.writeText(String(state.order.amount * 10));
      $('payRialCopy').textContent = 'کپی شد';
      setTimeout(() => ($('payRialCopy').textContent = 'کپی به ریال'), 1800);
    } catch {}
  });
  $('payCouponToggle')?.addEventListener('click', () => {
    const form = $('payCoupon'), openNow = form.hidden;
    form.hidden = !openNow;
    $('payCouponToggle').setAttribute('aria-expanded', String(openNow));
    if (openNow) $('payCouponCode')?.focus();
  });
  $('payCopy').addEventListener('click', async () => {
    if (!state.order?.card) return;
    try {
      await navigator.clipboard.writeText(state.order.card);
      $('payCopy').textContent = 'کپی شد';
      setTimeout(() => ($('payCopy').textContent = 'کپی شمارهٔ کارت'), 1800);
    } catch {
      err($('payErr'), 'کپی نشد؛ شماره را دستی بردارید.');
    }
  });
  $('payKeyCopy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('payAccessKey').textContent);
      $('payKeyCopy').textContent = 'کپی شد';
      setTimeout(() => ($('payKeyCopy').textContent = 'کپی کلید'), 1800);
    } catch {}
  });
  section.querySelectorAll('[data-copy]').forEach(btn => btn.addEventListener('click', async () => {
    const t = $(btn.dataset.copy)?.textContent?.trim();
    if (!t || t === '—') return;
    try {
      await navigator.clipboard.writeText(t);
      btn.textContent = 'کپی شد';
      setTimeout(() => (btn.textContent = 'کپی'), 1600);
    } catch {}
  }));
  $('payCredsCopy')?.addEventListener('click', async () => {
    const lines = [
      'لینک اختصاصی سالن شما: ' + ($('paySubUrl')?.textContent || ''),
      'لینک اختصاصی مدیریت: ' + ($('payAdminUrl')?.textContent || ''),
      'نام کاربری: ' + ($('payUser')?.textContent || ''),
      ...($('payPassRow')?.hidden ? [] : ['رمز عبور: ' + ($('payPass')?.textContent || '')]),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      $('payCredsCopy').textContent = 'همهٔ مشخصات کپی شد';
      setTimeout(() => ($('payCredsCopy').textContent = 'کپی همهٔ مشخصات'), 2000);
    } catch {}
  });

  $('payCoupon').addEventListener('submit', async e => {
    e.preventDefault();
    err($('payCouponErr'), '');
    if (!state.order) return;
    try {
      const fresh = await call('/api/order/' + state.order.id + '/coupon', {coupon: $('payCouponCode').value.trim()});
      state.order = fresh;
      draw(fresh);
      if (!fresh.discount) err($('payCouponErr'), 'این کد معتبر نیست یا استفاده شده است.');
      else err($('payCouponErr'), '');
    } catch (e2) {
      err($('payCouponErr'), e2.message);
    }
  });

  $('payAgain').addEventListener('click', () => {
    state.order = null;
    state.reviewed = false;
    state.reviewNote = null;
    clearInterval(state.poll);
    show('form');
    section.scrollIntoView({behavior: 'smooth', block: 'start'});
  });

  /* After the 10-minute window: report the payment for manual review. The request carries the
     amount, name, phone and the order's own details to the owner's AynehPay app (POST
     /api/pay/review); when it lines up with this order, the order flips to «در حال بررسی» so the
     owner can confirm it and this page opens the panel. */
  $('payReview').addEventListener('click', async () => {
    const order = state.order;
    if (!order || state.reviewed) return;
    const btn = $('payReview');
    btn.disabled = true;
    try {
      const name = (($('payName') && $('payName').value) || '').trim() || order.contact || order.salon || '';
      const phone = (($('payPhone') && $('payPhone').value) || '').trim();
      const info = [];
      if (order.salon) info.push('سالن: ' + order.salon);
      const sum = summaryOf(order);
      if (sum) info.push(sum);
      const r = await call('/api/pay/review', {ref: order.ref, amount: order.amount, name, phone, note: info.join(' · ')});
      state.reviewed = true;
      state.reviewNote = {text: r.matched
        ? 'درخواست بررسی ثبت شد و با این سفارش پیوند خورد؛ پرداخت شما در حال بررسی است و به‌محض تأیید، همین صفحه پنل شما را باز می‌کند.'
        : 'درخواست بررسی ثبت شد؛ مبلغ، نام و شمارهٔ شما برای ما ارسال شد و به‌زودی بررسی می‌کنیم.'};
      track('order_review', order.ref);
      /* A matched order now reads «در حال بررسی»: re-read it so the page says so at once. */
      if (r.matched) { try { state.order = await call('/api/order/' + order.id); } catch {} }
    } catch (e) {
      state.reviewNote = {text: e.message || 'درخواست ارسال نشد؛ دوباره تلاش کنید.', err: true};
    } finally {
      btn.disabled = false;
      drawState(state.order);
    }
  });

  const TPL_NAME = {classic: 'آینهٔ کلاسیک', blush: 'گالری رز و مروارید', noir: 'استودیو مدرن مینیمال', royal: 'بوتیک یاقوت و مرمر'};
  let setupInit = false, slugTimer = null;
  function initSetupWizard(order) {
    const root = $('paySetup');
    if (root && !root.childElementCount) {
      root.innerHTML = '<div class="pay-done__tick" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="m5 12.5 4.2 4.2L19 7" stroke-linecap="round" stroke-linejoin="round"/></svg></div>'
        + '<h3>پرداخت تأیید شد! وب‌سایت اختصاصی‌تان را بسازید</h3>'
        + '<p class="pay-done__sub">اطلاعات مزون و قالب دلخواه را وارد کنید تا ساب‌دامین و پنل مدیریت اختصاصی شما با همین مشخصات ساخته شود.</p>'
        + '<div class="setup-steps" id="setupSteps" role="tablist"><button type="button" class="is-on" data-s="1">۱. آدرس و رمز</button><button type="button" data-s="2">۲. اطلاعات مزون</button><button type="button" data-s="3">۳. انتخاب قالب</button><button type="button" data-s="4">۴. بازبینی و ساخت</button></div>'
        + '<div class="setup-pane" data-sp="1"><label><span>نام مزون / سالن زیبایی</span><input id="setupSalon" required maxlength="100" placeholder="مثلاً: مزون زیبایی نیلوفر"></label><label><span>آدرس اختصاصی وب‌سایت (فقط حروف انگلیسی و خط تیره)</span><div class="setup-url"><bdi dir="ltr">.ayneh-salon.site</bdi><input id="setupSlug" dir="ltr" required maxlength="46" placeholder="niloofar-salon"></div><small class="setup-slug-msg" id="setupSlugMsg"></small></label><label><span>رمز عبور پنل مدیریت (حداقل ۶ کاراکتر)</span><div class="setup-pass"><input id="setupPass" type="password" dir="ltr" required minlength="6" maxlength="64" placeholder="••••••••"><button type="button" class="btn btn--ghost btn--sm" id="setupPassToggle">نمایش</button></div></label></div>'
        + '<div class="setup-pane" data-sp="2" hidden><div class="setup-grid2"><label><span>نام مدیر / آرایشگر اصلی</span><input id="setupManager" maxlength="80" placeholder="نام و نام خانوادگی"></label><label><span>شهر</span><input id="setupCity" maxlength="40" placeholder="مثلاً: تهران، شیراز، مشهد"></label></div><div class="setup-grid2"><label><span>شماره تماس رزرو مشتریان</span><input id="setupPhone" type="tel" dir="ltr" inputmode="tel" maxlength="16" placeholder="09121234567"></label><label><span>آیدی اینستاگرام (اختیاری)</span><input id="setupInstagram" dir="ltr" maxlength="60" placeholder="niloofar.beauty"></label></div><label><span>ساعات کاری سالن (اختیاری)</span><input id="setupHours" maxlength="120" placeholder="مثلاً: شنبه تا پنج‌شنبه ۱۰ تا ۲۰"></label><label><span>آدرس سالن (اختیاری)</span><input id="setupAddress" maxlength="240" placeholder="خیابان، کوچه، پلاک"></label><label><span>معرفی کوتاه مزون و تخصص‌ها (اختیاری)</span><textarea id="setupBio" rows="2" maxlength="400" placeholder="تخصص ما در رنگ و لایت، کراتین و طراحی ناخن..."></textarea></label></div>'
        + '<div class="setup-pane" data-sp="3" hidden><p class="setup-tpl-note">یکی از قالب‌های تخصصی سالن‌های زنانه را انتخاب کنید:</p><div class="setup-tpls" id="setupTpls"><button type="button" class="tpl-card is-on" data-tpl="classic"><span class="tpl-prev tpl-prev--classic"><i></i><b></b></span><strong>آینهٔ کلاسیک</strong><small>زمردی و کرم عاجی، طاق آینه اصیل و آرام</small></button><button type="button" class="tpl-card" data-tpl="blush"><span class="tpl-prev tpl-prev--blush"><i></i><b></b></span><strong>گالری رز و مروارید</strong><small>رزگلد و صورتی مرواریدی، ظریف و عروسی</small></button><button type="button" class="tpl-card" data-tpl="noir"><span class="tpl-prev tpl-prev--noir"><i></i><b></b></span><strong>استودیو مدرن مینیمال</strong><small>مشکی ذغالی و طلایی شامپاینی، لوکس و VIP</small></button><button type="button" class="tpl-card" data-tpl="royal"><span class="tpl-prev tpl-prev--royal"><i></i><b></b></span><strong>بوتیک یاقوت و مرمر</strong><small>مرمر روشن و لاجوردی سلطنتی، مدرن و پرانرژی</small></button></div></div>'
        + '<div class="setup-pane" data-sp="4" hidden><div class="setup-review" id="setupReview"></div></div>'
        + '<p class="pay-err" id="setupErr" role="alert" hidden></p>'
        + '<div class="setup-nav"><button type="button" class="btn btn--ghost" id="setupPrev" hidden>مرحلهٔ قبل</button><button type="button" class="btn btn--lg" id="setupNext">مرحلهٔ بعد</button></div>';
    }
    const salonIn = $('setupSalon'), slugIn = $('setupSlug'), passIn = $('setupPass'), slugMsg = $('setupSlugMsg');
    const mgrIn = $('setupManager'), cityIn = $('setupCity'), telIn = $('setupPhone'), igIn = $('setupInstagram');
    const hrsIn = $('setupHours'), addrIn = $('setupAddress'), bioIn = $('setupBio'), errEl = $('setupErr');
    const prevBtn = $('setupPrev'), nextBtn = $('setupNext');
    if (!setupInit) {
      setupInit = true;
      salonIn.value = order.salon || '';
      slugIn.value = order.slug || '';
      mgrIn.value = order.contact || '';
      cityIn.value = order.city || '';
      if (order.template) state.setupTpl = order.template;
      $('setupPassToggle')?.addEventListener('click', () => {
        const showP = passIn.type === 'password';
        passIn.type = showP ? 'text' : 'password';
        $('setupPassToggle').textContent = showP ? 'مخفی' : 'نمایش';
      });
      const checkSlug = async () => {
        const val = slugIn.value.trim().toLowerCase();
        if (!val || !state.order) { slugMsg.textContent = ''; slugMsg.className = 'setup-slug-msg'; state.setupSlugOk = null; return; }
        try {
          const r = await call('/api/order/' + state.order.id + '/slug?slug=' + encodeURIComponent(val));
          state.setupSlugOk = r.available;
          slugMsg.textContent = r.available ? '✓ آدرس ' + r.slug + '.ayneh-salon.site آزاد است' : (r.reason || 'این آدرس قابل استفاده نیست.');
          slugMsg.className = 'setup-slug-msg ' + (r.available ? 'is-ok' : 'is-err');
        } catch { state.setupSlugOk = null; }
      };
      slugIn.addEventListener('input', () => {
        slugIn.value = slugIn.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
        clearTimeout(slugTimer);
        slugTimer = setTimeout(checkSlug, 400);
      });
      slugIn.addEventListener('blur', checkSlug);
      $('setupTpls')?.querySelectorAll('[data-tpl]').forEach(b => b.addEventListener('click', () => {
        state.setupTpl = b.dataset.tpl;
        $('setupTpls').querySelectorAll('[data-tpl]').forEach(x => x.classList.toggle('is-on', x === b));
      }));
      $('setupSteps')?.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => {
        const target = Number(b.dataset.s);
        if (target < state.setupStep) goSetup(target);
      }));
      prevBtn?.addEventListener('click', () => { if (state.setupStep > 1) goSetup(state.setupStep - 1); });
      nextBtn?.addEventListener('click', async () => {
        err(errEl, '');
        if (state.setupStep === 1) {
          if (salonIn.value.trim().length < 2) return err(errEl, 'نام مزون یا سالن زیبایی را بنویسید.');
          const sl = slugIn.value.trim().toLowerCase();
          if (!/^[a-z][a-z0-9-]{1,44}[a-z0-9]$/.test(sl)) return err(errEl, 'آدرس اختصاصی باید ۳ تا ۴۶ حرف انگلیسی، عدد یا خط تیره (-) باشد و با حرف شروع شود.');
          if (state.setupSlugOk === false) return err(errEl, 'این آدرس ساب‌دامین قبلاً انتخاب شده؛ آدرس دیگری بنویسید.');
          if (passIn.value.length < 6) return err(errEl, 'رمز عبور پنل مدیریت باید حداقل ۶ کاراکتر باشد.');
          return goSetup(2);
        }
        if (state.setupStep === 2) return goSetup(3);
        if (state.setupStep === 3) return goSetup(4);
        nextBtn.disabled = true;
        try {
          const payload = {
            access_key: state.key || state.order.access_key || '',
            salon_name: salonIn.value.trim(),
            slug: slugIn.value.trim().toLowerCase(),
            password: passIn.value,
            manager: mgrIn.value.trim(),
            city: cityIn.value.trim(),
            phone: telIn.value.trim(),
            instagram: igIn.value.trim(),
            hours: hrsIn.value.trim(),
            address: addrIn.value.trim(),
            bio: bioIn.value.trim(),
            template: state.setupTpl,
          };
          const updated = await call('/api/order/' + state.order.id + '/setup', payload);
          state.order = updated;
          state.pass = passIn.value;
          state.key = updated.access_key || state.key;
          remember(updated.id, state.key, state.pass);
          drawState(updated);
        } catch (e) {
          err(errEl, e.message || 'ذخیرهٔ اطلاعات انجام نشد؛ دوباره تلاش کنید.');
        } finally {
          nextBtn.disabled = false;
        }
      });
    }
    goSetup(state.setupStep || 1);
  }
  function goSetup(step) {
    state.setupStep = step;
    err($('setupErr'), '');
    $('paySetup')?.querySelectorAll('[data-sp]').forEach(p => { p.hidden = Number(p.dataset.sp) !== step; });
    $('setupSteps')?.querySelectorAll('[data-s]').forEach(b => { b.classList.toggle('is-on', Number(b.dataset.s) === step); });
    if ($('setupPrev')) $('setupPrev').hidden = step === 1;
    if ($('setupNext')) $('setupNext').textContent = step === 4 ? 'تایید و ساخت نهایی وب‌سایت' : 'مرحلهٔ بعد';
    if (step === 4) {
      const sl = $('setupSlug').value.trim().toLowerCase();
      const rows = [
        ['نام مزون / سالن', $('setupSalon').value.trim()],
        ['آدرس وب‌سایت اختصاصی', sl + '.ayneh-salon.site'],
        ['آدرس پنل مدیریت', sl + '.ayneh-salon.site/admin'],
        ['نام کاربری ورود', sl],
        ['رمز عبور انتخاب‌شده', $('setupPass').value],
        ['قالب وب‌سایت', TPL_NAME[state.setupTpl] || 'آینهٔ کلاسیک'],
      ];
      if ($('setupManager').value.trim()) rows.push(['نام مدیر', $('setupManager').value.trim()]);
      if ($('setupCity').value.trim()) rows.push(['شهر', $('setupCity').value.trim()]);
      if ($('setupPhone').value.trim()) rows.push(['شماره تماس', $('setupPhone').value.trim()]);
      if ($('setupInstagram').value.trim()) rows.push(['اینستاگرام', '@' + $('setupInstagram').value.trim().replace(/^@/, '')]);
      if ($('setupHours').value.trim()) rows.push(['ساعات کاری', $('setupHours').value.trim()]);
      if ($('setupAddress').value.trim()) rows.push(['آدرس سالن', $('setupAddress').value.trim()]);
      $('setupReview').replaceChildren(...rows.map(([k, v]) => {
        const row = document.createElement('div'); row.className = 'setup-review__row';
        const s = document.createElement('span'); s.textContent = k;
        const b = document.createElement('b'); b.textContent = v;
        if (/[a-z0-9.-]+\.[a-z]{2,}/i.test(v)) b.dir = 'ltr';
        row.append(s, b);
        return row;
      }));
    }
  }

  /* Coming back: ?order= (a top-up from the panel, or a shared link) or the order this
     browser opened earlier. The key is only ever restored from this browser's own store. */
  const kept = recall();
  const wanted = new URLSearchParams(location.search).get('order') || (kept && Date.now() - kept.at < 7 * 86400000 ? kept.id : '');
  if (wanted) {
    call('/api/order/' + encodeURIComponent(wanted))
      .then(order => {
        /* An expired order this browser opened is shown again only while a late payment can
           still arrive (LATE); after that the visitor simply starts over. */
        const asked = !!new URLSearchParams(location.search).get('order');
        if (order.status === 'cancelled' || (order.status === 'expired' && !asked && Date.now() - Number(order.expires_at) > LATE)) return;
        state.order = order;
        if (kept && kept.id === order.id && kept.key) state.key = kept.key;
        if (kept && kept.id === order.id && kept.pass) state.pass = kept.pass;
        if (order.status === 'paid') state.activated = true;
        draw(order);
        if (order.status !== 'open') drawState(order);
        /* Arriving with ?order= (a top-up from the panel, a shared link) means the checkout is
           the point of the visit: take the reader straight to it. */
        if (new URLSearchParams(location.search).get('order')) requestAnimationFrame(() => section.scrollIntoView({block: 'start'}));
      })
      .catch(() => {});
  }
  syncPlans();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.order && !state.done) call('/api/order/' + state.order.id).then(o => {state.order = o; drawState(o)}).catch(() => {});
  });
})();
