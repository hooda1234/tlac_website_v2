/* TLAC website editor
 * Open the site at its secret editor address (set as EDIT_PATH in Cloudflare),
 * log in with the editor password, click on text to change it, click photos to replace them,
 * then press "Save & publish".
 */
(function () {
  'use strict';
  if (window.__tlacEditor) return;
  window.__tlacEditor = true;

  const T = window.TLAC;
  const TOKEN_KEY = 'tlac-editor-token';
  const LOGIN_AT_KEY = 'tlac-editor-login-at';
  const SESSION_MS = 2 * 3600 * 1000; // stay logged in for at most 2 hours
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = v => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const h = (html) => { const d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; };

  // Ask for the password every time the editor page is opened or refreshed: the login is kept
  // only in memory, never in the browser's storage.
  try { sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(LOGIN_AT_KEY); } catch (e) {}
  let token = '';
  let loginAt = 0;
  let dirty = false, started = false;
  let settings = null, projectsChanged = false, settingsChanged = false;
  const snapshot = { text: {}, lists: {}, images: {} };
  const imgs = new WeakSet();

  /* ---------------------------------------------------------------- styles */
  document.head.appendChild(h(`<style id="tl-style">
  .tl-editing{padding-bottom:76px}
  .tl-editing .wa-float{display:none}
  .tl-editing .reveal{opacity:1!important;transform:none!important}
  .tl-editing [contenteditable="true"]{outline:1.5px dashed rgba(111,143,126,.55);outline-offset:3px;border-radius:3px;cursor:text;transition:outline-color .15s,background .15s}
  .tl-editing [contenteditable="true"]:hover{outline-color:#D7A246;background:rgba(215,162,70,.07)}
  .tl-editing [contenteditable="true"]:focus{outline:2px solid #D7A246;background:rgba(215,162,70,.1)}
  .tl-editing [data-count]{outline:none!important}
  .tl-editing [data-set],.tl-editing a.tl-contact{outline:1.5px dashed rgba(111,143,126,.55);outline-offset:3px;border-radius:3px;cursor:pointer;transition:outline-color .15s,background .15s}
  .tl-editing [data-set]:hover,.tl-editing a.tl-contact:hover{outline-color:#D7A246;background:rgba(215,162,70,.1)}
  .tl-flash-in{animation:tlFlashIn 1.6s ease}
  @keyframes tlFlashIn{0%,40%{box-shadow:0 0 0 3px #D7A246}100%{box-shadow:0 0 0 0 rgba(215,162,70,0)}}
  .tl-check{display:flex;gap:8px;align-items:center;font-size:13px;margin:-4px 0 14px;cursor:pointer}
  .tl-editing img.tl-img{cursor:pointer}
  .tl-editing .client-row .c-logo:not([src]){display:block;width:28px;height:28px;border:1.5px dashed #6F8F7E;border-radius:7px;cursor:pointer;background:#fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236F8F7E' stroke-width='2.4' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E") center/14px no-repeat}
  .tl-editing .client-row .c-logo{filter:none;opacity:1}
  .tl-editing .client-row span.has-logo i{position:static;width:auto;height:auto;clip:auto}
  .tl-editing img.tl-img:hover{outline:3px solid #D7A246;outline-offset:-3px;filter:brightness(.92)}
  .tl-flash{animation:tlflash 1.4s ease}
  .tl-editing [data-list] .ic{cursor:pointer;outline:1.5px dashed rgba(215,162,70,.8);outline-offset:3px}
  .tl-editing [data-list] .ic:hover{outline-color:#D7A246;transform:scale(1.05)}
  .tl-icons{display:grid;grid-template-columns:repeat(auto-fill,minmax(98px,1fr));gap:8px}
  .tl-icons button{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px;border:1.5px solid transparent;border-radius:12px;background:#F5F7F4;cursor:pointer;font:500 11.5px/1.25 Inter,system-ui,sans-serif;color:#27313D;text-align:center}
  .tl-icons button:hover{border-color:#D7A246;background:#FBF4E6}
  .tl-icons button.on{border-color:#1E3553;background:#EEF2F6}
  .tl-icons i{width:44px;height:44px;border-radius:12px;background:#1E3553;display:grid;place-items:center}
  .tl-icons svg{width:22px;height:22px;stroke:#fff;fill:none;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  .tl-editing [data-list]>.tl-has-del{position:relative}
  .tl-del{position:absolute;top:-9px;right:-9px;z-index:30;width:24px;height:24px;border-radius:50%;border:2px solid #fff;background:#A2402F;color:#fff;font:700 12px/1 Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25);opacity:0;transform:scale(.8);transition:opacity .15s,transform .15s;padding:0}
  .tl-has-del:hover>.tl-del,.tl-has-del:focus-within>.tl-del,.tl-del:focus{opacity:1;transform:scale(1)}
  .tl-del:hover{background:#7F2F22;transform:scale(1.1)!important}
  .tl-del.in{top:8px;right:8px}
  .tl-drag{position:absolute;top:-9px;left:-9px;z-index:30;width:24px;height:24px;border-radius:50%;border:2px solid #fff;background:#1E3553;color:#fff;font:700 13px/1 Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;cursor:grab;box-shadow:0 2px 8px rgba(0,0,0,.25);opacity:0;transform:scale(.8);transition:opacity .15s,transform .15s;padding:0;touch-action:none;user-select:none;-webkit-user-select:none}
  .tl-drag.in{top:8px;left:8px}
  .tl-has-del:hover>.tl-drag,.tl-drag:focus{opacity:1;transform:scale(1)}
  .tl-drag:hover{background:#D7A246;color:#16283F}
  .tl-dragging{opacity:.3!important;outline:2px dashed #D7A246!important;outline-offset:2px}
  .tl-ghost{position:fixed;z-index:9500;pointer-events:none;opacity:.92;box-shadow:0 18px 40px rgba(8,20,36,.35);border-radius:12px;transform:rotate(1.5deg) scale(1.02);transition:none!important;margin:0!important}
  .tl-ghost .tl-del,.tl-ghost .tl-drag,.tl-ghost .tl-cat{display:none!important}
  body.tl-drag-on,body.tl-drag-on *{cursor:grabbing!important;user-select:none!important;-webkit-user-select:none!important}
  @media(pointer:coarse){.tl-del,.tl-drag{opacity:1;transform:none;width:30px;height:30px;font-size:14px;top:-11px}.tl-del{right:-11px}.tl-drag{left:-11px}.tl-del.in{top:8px;right:8px}.tl-drag.in{top:8px;left:8px}}
  .tl-editing .eq-pane[data-p=m] .eq>b{order:2}
  .tl-cat{order:1;margin-left:auto;flex:0 1 auto;max-width:48%;overflow:hidden;text-overflow:ellipsis;align-self:center;font:600 11px/1.6 Inter,system-ui,sans-serif;color:#3E6B55;background:#E9EFEA;border:1px solid transparent;border-radius:999px;padding:1px 8px 1px 9px;cursor:pointer;white-space:nowrap}
  .tl-cat::after{content:" ▾";font-size:9px;opacity:.7}
  .tl-cat:hover,.tl-cat[aria-expanded=true]{border-color:#6F8F7E;background:#DCE8DF}
  .tl-cat.none{color:#8E2F20;background:#FBE9E5}
  @media(pointer:coarse){.tl-cat{font-size:12px;padding:5px 10px}}
  /* small phones: the section label goes on its own line under the name, and corner buttons stay on screen */
  @media(max-width:430px){
    .tl-editing .eq-pane[data-p=m] .eq{flex-wrap:wrap;row-gap:4px}
    .tl-editing .eq-pane[data-p=m] .eq>span:first-child{flex:1 1 calc(100% - 64px);min-width:0}
    .tl-editing .eq-pane[data-p=m] .eq>b{flex:0 0 auto}
    .tl-cat{order:3;flex:0 0 auto;margin:0 auto 0 0;max-width:100%}
    .tl-del:not(.in){right:-5px}.tl-drag:not(.in){left:-5px}
    .tl-editing .eq-pane .eq>.tl-del,.tl-editing .eq-pane .eq>.tl-drag{top:auto;bottom:4px;width:28px;height:28px}
    .tl-editing .eq-pane .eq>.tl-del{right:0}
    .tl-editing .eq-pane .eq>.tl-drag{left:auto;right:36px}
    .tl-editing .eq-pane[data-p=w] .eq{padding-bottom:40px}
  }
  #tl-catmenu{position:absolute;z-index:9001;min-width:200px;background:#fff;border:1px solid #DDE3DD;border-radius:12px;box-shadow:0 12px 30px rgba(22,40,63,.18);padding:6px;font:500 13.5px/1.3 Inter,system-ui,sans-serif;color:#27313D}
  #tl-catmenu .hd{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#6B7785;padding:6px 10px 4px}
  #tl-catmenu button{display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;text-align:left;border:0;background:none;padding:9px 10px;border-radius:8px;cursor:pointer;font:inherit;color:inherit}
  #tl-catmenu button:hover{background:#F2F5F2}
  #tl-catmenu button.on{background:#E9EFEA;font-weight:600}
  #tl-catmenu button.on::after{content:"✓";color:#3E6B55}
  .tl-fleet-edit{margin-top:14px;align-self:flex-start;font:600 12.5px Inter,system-ui,sans-serif;color:#1E3553;background:#F6EBD5;border:1px solid #E8D3A8;border-radius:999px;padding:7px 12px;cursor:pointer}
  .tl-fleet-edit:hover{background:#F0DDB7}
  .tl-fleet-edit.tl-kpi-edit{margin-top:8px;font-size:11.5px;padding:5px 10px}
  @keyframes tlflash{0%,40%{box-shadow:0 0 0 4px #D7A246}100%{box-shadow:0 0 0 4px rgba(215,162,70,0)}}
  #tl-bar,#tl-itembar,#tl-overlay,#tl-toast{font:500 14px/1.4 Inter,system-ui,sans-serif;color:#27313D}
  #tl-bar{position:fixed;left:0;right:0;bottom:0;z-index:9000;display:flex;align-items:center;gap:8px;flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:#16283F;color:#fff;box-shadow:0 -6px 24px rgba(0,0,0,.18)}
  #tl-bar .tl-title{font-weight:700;margin-right:4px;white-space:nowrap}
  #tl-bar::-webkit-scrollbar{display:none}
  #tl-bar .tl-hint{opacity:.7;font-size:13px;margin-right:auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;flex:1 1 auto}
  #tl-bar .tl-btn{flex:0 0 auto}
  @media(max-width:1180px){#tl-bar .tl-hint{display:none}#tl-bar .tl-title{order:-2}#tl-bar [data-a=save]{order:-1}#tl-bar .tl-status{order:-1}}
  #tl-bar .tl-status{font-size:13px;padding:4px 10px;border-radius:999px;background:rgba(255,255,255,.1);white-space:nowrap}
  #tl-bar .tl-status.dirty{background:#D7A246;color:#16283F;font-weight:700}
  #tl-bar [data-a=maint].on{background:#B4412F;border-color:#B4412F;color:#fff;font-weight:700}
  .tl-mstate{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:10px;margin-bottom:14px;font-weight:600}
  .tl-mstate.live{background:#E7F0EA;color:#2F5A43}.tl-mstate.on{background:#FBE9E5;color:#8E2F20}
  .tl-mstate i{width:10px;height:10px;border-radius:50%;background:currentColor;flex:none}
  .tl-btn{font:600 13.5px Inter,system-ui,sans-serif;padding:8px 14px;border-radius:999px;border:1px solid rgba(30,53,83,.2);background:#fff;color:#1E3553;cursor:pointer;white-space:nowrap}
  .tl-btn:hover{background:#E9EFEA}
  #tl-bar .tl-btn{background:rgba(255,255,255,.08);color:#fff;border-color:rgba(255,255,255,.25)}
  #tl-bar .tl-btn:hover{background:rgba(255,255,255,.18)}
  .tl-btn.primary,#tl-bar .tl-btn.primary{background:#D7A246;border-color:#D7A246;color:#16283F}
  .tl-btn.primary:hover,#tl-bar .tl-btn.primary:hover{background:#E2B45E}
  .tl-btn.danger{color:#A2402F;border-color:rgba(162,64,47,.3)}
  .tl-btn[disabled]{opacity:.55;cursor:wait}
  #tl-itembar{position:absolute;z-index:8999;display:none;gap:2px;padding:3px;max-width:calc(100vw - 8px);flex-wrap:wrap;justify-content:center;background:#16283F;border-radius:999px;box-shadow:0 6px 18px rgba(0,0,0,.25)}
  #tl-itembar button{font:600 12px Inter,system-ui,sans-serif;border:0;background:none;color:#fff;padding:5px 9px;border-radius:999px;cursor:pointer;white-space:nowrap}
  #tl-itembar button:hover{background:rgba(255,255,255,.16)}
  #tl-itembar button.del:hover{background:#A2402F}
  @media(pointer:coarse){#tl-itembar{gap:4px;padding:4px}#tl-itembar button{font-size:13px;min-height:38px;min-width:40px;padding:8px 12px}}
  #tl-overlay{position:fixed;inset:0;z-index:9500;background:rgba(22,40,63,.55);display:grid;place-items:center;padding:16px}
  #tl-overlay .tl-card{background:#fff;border-radius:16px;width:min(880px,100%);max-height:calc(100vh - 32px);display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(0,0,0,.3)}
  #tl-overlay .tl-head{display:flex;align-items:center;gap:12px;padding:18px 22px;border-bottom:1px solid #DDE3DD}
  #tl-overlay .tl-head h3{font:600 20px Fraunces,Georgia,serif;color:#1E3553;margin:0;flex:1}
  #tl-overlay .tl-body{padding:18px 22px;overflow:auto}
  #tl-overlay .tl-foot{padding:14px 22px;border-top:1px solid #DDE3DD;display:flex;justify-content:flex-end;gap:8px}
  #tl-overlay .tl-card{min-width:0}
  #tl-overlay .tl-foot{flex-wrap:wrap}
  @media(max-width:420px){#tl-overlay .tl-foot .tl-btn{white-space:normal;flex:1 1 auto;text-align:center}}
  .tl-in{font:400 14px Inter,system-ui,sans-serif;color:#27313D;padding:9px 11px;border:1px solid #DDE3DD;border-radius:9px;background:#F4F6F3;width:100%}
  .tl-in:focus{outline:0;border-color:#6F8F7E;background:#fff;box-shadow:0 0 0 3px #E9EFEA}
  .tl-lbl{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;color:#1E3553;text-transform:uppercase;letter-spacing:.04em}
  .tl-note{font-size:13px;color:#5D6874;margin:0 0 14px}
  .tl-err{color:#A2402F;font-size:13px;min-height:1.2em;margin-top:8px}
  .tl-proj-top{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}
  .tl-proj-top input{flex:1;min-width:180px}.tl-proj-top select{width:auto}
  .tl-prow{border:1px solid #DDE3DD;border-left:5px solid #6F9C85;border-radius:12px;padding:14px;margin-bottom:12px;display:grid;grid-template-columns:repeat(4,1fr);gap:10px;background:#fff}
  .tl-prow.done{border-left-color:#D7A246;background:#FFFCF5}
  .tl-prow .wide2{grid-column:span 2}.tl-prow .full{grid-column:1/-1}
  .tl-prow .acts{grid-column:1/-1;display:flex;gap:6px;align-items:center;flex-wrap:wrap}
  .tl-prow .acts .warn{color:#A2402F;font-size:12.5px;margin-right:auto}
  .tl-prow .acts .ok{color:#5D6874;font-size:12.5px;margin-right:auto}
  .tl-prow select.tl-in{font-weight:700}
  @media(max-width:640px){.tl-prow{grid-template-columns:1fr 1fr}#tl-bar{padding:8px 10px calc(8px + env(safe-area-inset-bottom))}#tl-bar .tl-status{display:none}}
  @media(max-width:420px){.tl-prow{grid-template-columns:1fr}.tl-prow .wide2{grid-column:auto}}
  .tl-proj-btn{white-space:normal!important;text-align:center;max-width:100%;line-height:1.3}
  .tl-hist{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #DDE3DD}
  #tl-toast{position:fixed;left:50%;bottom:86px;transform:translateX(-50%);z-index:9600;background:#1E3553;color:#fff;padding:10px 18px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.25);display:none;max-width:90vw;text-align:center}
  #tl-toast.err{background:#A2402F}
  .tl-login{max-width:380px}
  </style>`));

  /* ---------------------------------------------------------------- helpers */
  const toast = (() => {
    const el = h('<div id="tl-toast"></div>'); document.body.appendChild(el); let t;
    return (msg, err, ms = 3500) => { el.textContent = msg; el.className = err ? 'err' : ''; el.style.display = 'block'; clearTimeout(t); if (ms) t = setTimeout(() => (el.style.display = 'none'), ms); };
  })();

  function tokenValid(t) {
    const exp = Number(String(t).split('.')[0]);
    const at = loginAt;
    return exp > Date.now() + 60000 && at > 0 && Date.now() - at < SESSION_MS;
  }
  function logout() { token = ''; loginAt = 0; }

  async function api(path, opts = {}) {
    if (!tokenValid(token)) { logout(); showLogin('For safety you are logged out after 2 hours. Log in again, then press Save again. Your changes are still on the page.'); throw new Error('Please log in again.'); }
    const res = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
    let body = {}; try { body = await res.json(); } catch (e) {}
    if (res.status === 401) { logout(); showLogin('Your session has expired. Log in again, then press Save again. Your changes are still on the page.'); }
    if (!res.ok) throw new Error(body.error || ('Error ' + res.status));
    return body;
  }

  function panel(title, bodyEl, footButtons = []) {
    closePanel();
    const ov = h(`<div id="tl-overlay"><div class="tl-card"><div class="tl-head"><h3>${esc(title)}</h3><button class="tl-btn" data-x>Close ✕</button></div><div class="tl-body"></div><div class="tl-foot"></div></div></div>`);
    $('.tl-body', ov).appendChild(bodyEl);
    const foot = $('.tl-foot', ov);
    if (footButtons.length) footButtons.forEach(b => foot.appendChild(b)); else foot.remove();
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-x]')) closePanel(); });
    document.body.appendChild(ov);
    return ov;
  }
  function closePanel() { const o = $('#tl-overlay'); if (o && !o.dataset.locked) o.remove(); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(); });

  function markDirty() {
    dirty = true;
    const s = $('#tl-bar .tl-status'); if (s) { s.textContent = 'Unsaved changes'; s.classList.add('dirty'); }
  }
  function markClean(msg) {
    dirty = false;
    const s = $('#tl-bar .tl-status'); if (s) { s.textContent = msg || 'All changes saved'; s.classList.remove('dirty'); }
  }
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------------------------------------------------------- login */
  function showLogin(message) {
    const body = h(`<form class="tl-login">
      <p class="tl-note">${esc(message || 'Enter the editor password to change the website.')}</p>
      <label class="tl-lbl">Password<input class="tl-in" type="password" name="pw" autocomplete="current-password" required></label>
      <p class="tl-err"></p>
      <button class="tl-btn primary" type="submit" style="width:100%;margin-top:6px">Log in</button>
    </form>`);
    const ov = panel('Edit website', body);
    if (!started) ov.dataset.locked = '1';
    $('[data-x]', ov).onclick = () => { if (!started) location.href = '/' + location.hash; else ov.remove(); };
    const input = $('input', body); setTimeout(() => input.focus(), 50);
    body.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('button[type=submit]', body), err = $('.tl-err', body);
      btn.disabled = true; btn.textContent = 'Checking…'; err.textContent = '';
      try {
        const res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: input.value }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || 'Login failed (' + res.status + ')');
        token = j.token; loginAt = Date.now();
        delete ov.dataset.locked; ov.remove();
        if (!started) start();
      } catch (ex) { err.textContent = ex.message === 'Failed to fetch' ? 'Could not reach the server.' : ex.message; }
      finally { btn.disabled = false; btn.textContent = 'Log in'; }
    });
  }

  /* ---------------------------------------------------------------- cleaning (what gets saved) */
  function cleanInner(el) {
    const c = el.cloneNode(true);
    c.querySelectorAll('script,style,iframe,object,embed,.tl-del,.tl-cat,.tl-drag').forEach(x => x.remove());
    [c, ...c.querySelectorAll('*')].forEach(x => {
      if (x !== c) {
        x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck');
        if (/^Click to (replace this photo|add or change this logo)$/.test(x.getAttribute('title') || '')) x.removeAttribute('title');
        x.classList.remove('tl-img', 'tl-flash', 'in', 'tl-has-del', 'tl-dragging');
        if (x.getAttribute('class') === '') x.removeAttribute('class');
        Array.from(x.attributes).forEach(a => { if (/^on/i.test(a.name)) x.removeAttribute(a.name); });
      }
    });
    return c.innerHTML.trim();
  }

  /* ---------------------------------------------------------------- making things editable */
  const LINE_BREAK_OK = el => /^(P|DD)$/.test(el.tagName) || el.dataset.edit === 'contact.address' || el.dataset.edit === 'footer.legal';

  function makeEditable(el) {
    if (el.hasAttribute('data-count')) return;
    el.setAttribute('contenteditable', 'true');
    el.setAttribute('spellcheck', 'true');
    el.querySelectorAll('[data-count]').forEach(x => x.setAttribute('contenteditable', 'false'));
  }

  function makeImg(img) {
    if (imgs.has(img)) return;
    imgs.add(img); img.classList.add('tl-img'); img.title = img.classList.contains('c-logo') ? 'Click to add or change this logo' : 'Click to replace this photo';
  }

  function prepareItem(item, sel) {
    $$(sel, item).forEach(t => { if (!t.hasAttribute('data-count')) makeEditable(t); });
    $$('img', item).forEach(makeImg);
    $$(':scope > .tl-del', item).forEach(b => b.remove());
    const del = document.createElement('button');
    del.type = 'button'; del.className = 'tl-del'; del.textContent = '✕';
    del.title = 'Remove this item'; del.setAttribute('aria-label', 'Remove this item'); del.setAttribute('contenteditable', 'false');
    $$(':scope > .tl-drag', item).forEach(b => b.remove());
    const grip = document.createElement('button');
    grip.type = 'button'; grip.className = 'tl-drag'; grip.textContent = '⠿';
    grip.title = 'Drag to move'; grip.setAttribute('aria-label', 'Drag to move this item'); grip.setAttribute('contenteditable', 'false');
    // cards that clip their edges get the buttons just inside the corners instead
    if (getComputedStyle(item).overflow !== 'visible') { del.classList.add('in'); grip.classList.add('in'); }
    item.classList.add('tl-has-del'); item.appendChild(del); item.appendChild(grip);
    if (item.matches('.eq-pane[data-p=m] .eq')) addCatButton(item);
  }

  /* ---------------------------------------------------------------- icon picker for cards (e.g. Services) */
  const ICONS = [["Toll barrier", "<rect x=\"3\" y=\"8\" width=\"6\" height=\"13\" rx=\"1\"/><path d=\"M3 12h6M9 11.5h12M12 11.5v2.5M15 11.5v2.5M18 11.5v2.5M2 21h8M6 8V5\"/>"], ["Incident / alert", "<path d=\"M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z\"/><path d=\"M12 8v5M12 16h.01\"/>"], ["Road", "<path d=\"M4 20L9 4M20 20L15 4M12 6v2M12 11v2M12 16v2\"/>"], ["Wrench / maintenance", "<path d=\"M14.7 6.3a4 4 0 0 0-5.4 5.4L3.5 17.5a2 2 0 0 0 3 3l5.8-5.8a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z\"/>"], ["Building", "<path d=\"M3 21h18M5 21V10l7-5 7 5v11M9 21v-6h6v6\"/>"], ["Bridge / structures", "<path d=\"M2 18h20M2 13.5c5.5-6 14.5-6 20 0M5 18v-6M19 18v-6M9 18v-7.6M15 18v-7.6M12 18v-8\"/>"], ["Crane", "<path d=\"M5 21V4h2l12 4M7 4l-2 3M7 8h12M17 8v4M15.5 12h3l-1.5 2.5z\"/><path d=\"M3 21h7\"/>"], ["Hard hat", "<path d=\"M3 18h18M5 18a7 7 0 0 1 14 0M10 11V6.5h4V11\"/>"], ["People / manpower", "<circle cx=\"9\" cy=\"8\" r=\"3\"/><path d=\"M3 20c.8-3.4 3.2-5 6-5s5.2 1.6 6 5\"/><circle cx=\"17\" cy=\"9\" r=\"2.4\"/><path d=\"M16 15c2.4 0 4.2 1.2 5 4\"/>"], ["Security guard", "<path d=\"M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z\"/><circle cx=\"12\" cy=\"10\" r=\"2.2\"/><path d=\"M8.6 16.2c.8-1.7 2-2.5 3.4-2.5s2.6.8 3.4 2.5\"/>"], ["Mining / pickaxe", "<path d=\"M4 20l9.5-9.5\"/><path d=\"M7.5 6c3-2.6 7.6-3 10.8-1.3 1.7 3.2 1.3 7.8-1.3 10.8\"/><path d=\"M12 8.5l3.5 3.5\"/>"], ["Rocks / aggregates", "<path d=\"M2 20l5-8 3.5 3 4-7L22 20z\"/><path d=\"M10.5 15l1.5 5\"/>"], ["Truck / transport", "<path d=\"M2 6h11v10H2zM13 9h4l4 4v3h-8z\"/><circle cx=\"6\" cy=\"17.5\" r=\"1.8\"/><circle cx=\"17\" cy=\"17.5\" r=\"1.8\"/>"], ["Ambulance", "<path d=\"M2 7h12v10H2zM14 10h4l3 3v4h-7z\"/><circle cx=\"6\" cy=\"17.5\" r=\"1.8\"/><circle cx=\"17\" cy=\"17.5\" r=\"1.8\"/><path d=\"M8 9.5v4M6 11.5h4\"/>"], ["Leaf / horticulture", "<path d=\"M5 19C5 10.5 11 5 20 5c0 9-6 14.5-14 14.5\"/><path d=\"M5 19.5l8-8\"/>"], ["Electrical", "<path d=\"M13 2L4.5 13.5H11L10 22l8.5-11.5H12z\"/>"], ["Water", "<path d=\"M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z\"/><path d=\"M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5\"/>"], ["Housekeeping", "<path d=\"M15 3l-4.5 9\"/><path d=\"M7 12h7.5l1.5 9H5.5z\"/><path d=\"M8.5 16v5M12 16v5\"/>"], ["Quality / checklist", "<rect x=\"5\" y=\"4\" width=\"14\" height=\"17\" rx=\"2\"/><path d=\"M9 4V3h6v1M9 11.5l2 2 4-4M9 17h6\"/>"], ["Briefcase", "<rect x=\"3\" y=\"9\" width=\"18\" height=\"11\" rx=\"1\"/><path d=\"M7 9V5h10v4M9 14h6\"/>"]];
  function openIconPicker(ic) {
    const item = ic.closest('[data-list] > *'), list = item && item.parentElement; if (!list) return;
    const cur = (ic.querySelector('svg') || {}).innerHTML || '';
    const norm = t => String(t).replace(/\s+/g, '').replace(/"/g, "'");
    const body = h(`<div><p class="tl-note">Choose the icon for “${esc(((item.querySelector('h3') || {}).textContent || 'this card').trim())}”.</p>
      <div class="tl-icons">${ICONS.map(([n, d], i) => `<button type="button" data-i="${i}" class="${norm(d) === norm(cur) ? 'on' : ''}" title="${esc(n)}"><i><svg viewBox="0 0 24 24">${d}</svg></i>${esc(n)}</button>`).join('')}</div></div>`);
    body.addEventListener('click', e => {
      const b = e.target.closest('button[data-i]'); if (!b) return;
      ic.innerHTML = '<svg viewBox="0 0 24 24">' + ICONS[+b.dataset.i][1] + '</svg>';
      afterListChange(list); closePanel();
      item.classList.add('tl-flash'); setTimeout(() => item.classList.remove('tl-flash'), 1200);
      toast('Icon changed. Press Save & publish to make it live.', false, 2200);
    });
    const cancel = h('<button class="tl-btn" type="button">Cancel</button>'); cancel.onclick = closePanel;
    panel('Change icon', body, [cancel]);
  }

  /* ---------------------------------------------------------------- drag to reorder (mouse and touch) */
  let drag = null;
  document.addEventListener('pointerdown', e => {
    const grip = e.target.closest && e.target.closest('.tl-drag'); if (!grip || e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    const item = grip.parentElement, list = item.parentElement, r = item.getBoundingClientRect();
    const ghost = item.cloneNode(true); ghost.classList.add('tl-ghost'); ghost.removeAttribute('id');
    $$('[contenteditable]', ghost).forEach(x => x.removeAttribute('contenteditable'));
    Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' });
    document.body.appendChild(ghost);
    item.classList.add('tl-dragging'); document.body.classList.add('tl-drag-on');
    itembar.style.display = 'none'; closeCatMenu && closeCatMenu();
    drag = { item, list, ghost, dx: e.clientX - r.left, dy: e.clientY - r.top, start: listItems(list).indexOf(item), x: e.clientX, y: e.clientY, raf: 0 };
    try { grip.setPointerCapture(e.pointerId); } catch (_) {}
  }, true);
  function dragMove(x, y) {
    const d = drag; if (!d) return;
    d.ghost.style.left = (x - d.dx) + 'px'; d.ghost.style.top = (y - d.dy) + 'px';
    const under = document.elementFromPoint(x, y);
    const target = under && under.closest && under.closest('[data-list] > *');
    if (!target || target === d.item || target.parentElement !== d.list) return;
    const items = listItems(d.list), from = items.indexOf(d.item), to = items.indexOf(target);
    d.list.insertBefore(d.item, to > from ? target.nextElementSibling : target);
  }
  function autoScroll() {
    const d = drag; if (!d) return;
    const edge = 70, bottomBar = ($('#tl-bar') || { offsetHeight: 0 }).offsetHeight;
    let v = 0;
    if (d.y < edge) v = -Math.ceil((edge - d.y) / 4);
    else if (d.y > innerHeight - bottomBar - edge) v = Math.ceil((d.y - (innerHeight - bottomBar - edge)) / 4);
    if (v) { scrollBy(0, v); dragMove(d.x, d.y); }
    d.raf = requestAnimationFrame(autoScroll);
  }
  document.addEventListener('pointermove', e => {
    if (!drag) return; e.preventDefault();
    drag.x = e.clientX; drag.y = e.clientY; dragMove(e.clientX, e.clientY);
    if (!drag.raf) drag.raf = requestAnimationFrame(autoScroll);
  }, { passive: false });
  function dragEnd() {
    const d = drag; if (!d) return; drag = null;
    cancelAnimationFrame(d.raf); d.ghost.remove();
    d.item.classList.remove('tl-dragging'); document.body.classList.remove('tl-drag-on');
    if (listItems(d.list).indexOf(d.item) !== d.start) {
      afterListChange(d.list);
      d.item.classList.add('tl-flash'); setTimeout(() => d.item.classList.remove('tl-flash'), 1200);
      toast('Moved. Press Save & publish to make it live.', false, 2200);
    }
  }
  document.addEventListener('pointerup', dragEnd);
  document.addEventListener('pointercancel', dragEnd);

  /* ---------------------------------------------------------------- fleet section picker on equipment rows */
  // Labels always use the card's own title, so renaming a card renames its labels too
  const fleetCats = () => $$('#fleetGrid .fleet[data-cat]').map(c => ({ cat: c.dataset.cat, name: (($('h4', c) || {}).textContent || '').replace(/\s+/g, ' ').trim() || 'Untitled card' }));
  function catLabel(cat) { const f = fleetCats().find(x => x.cat === cat); return f ? f.name : 'Choose section'; }
  function refreshAllCats() { $$('.eq-pane[data-p=m] .eq').forEach(refreshCat); }
  function addCatButton(row) {
    $$(':scope > .tl-cat', row).forEach(b => b.remove());
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tl-cat'; b.setAttribute('contenteditable', 'false'); b.setAttribute('aria-haspopup', 'menu');
    b.title = 'Change which fleet card this item is counted in';
    const num = row.querySelector(':scope > b'); row.insertBefore(b, num || null);
    refreshCat(row);
  }
  function refreshCat(row) {
    const b = row.querySelector(':scope > .tl-cat'); if (!b) return;
    b.textContent = catLabel(row.dataset.cat); b.classList.toggle('none', !fleetCats().some(x => x.cat === row.dataset.cat));
  }
  let catMenu = null;
  function closeCatMenu() { if (catMenu) { const o = catMenu._btn; catMenu.remove(); catMenu = null; if (o) o.setAttribute('aria-expanded', 'false'); } }
  function openCatMenu(btn) {
    closeCatMenu();
    const row = btn.parentElement;
    const m = h(`<div id="tl-catmenu" role="menu"><div class="hd">Count this item in</div>${fleetCats().map(f =>
      `<button type="button" role="menuitemradio" data-cat="${esc(f.cat)}" class="${f.cat === row.dataset.cat ? 'on' : ''}">${esc(f.name)}</button>`).join('')}</div>`);
    document.body.appendChild(m); catMenu = m; m._btn = btn; btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
    const below = r.bottom + mh + 8 < innerHeight;
    m.style.top = (scrollY + (below ? r.bottom + 6 : r.top - mh - 6)) + 'px';
    m.style.left = (scrollX + Math.max(6, Math.min(r.right - mw, document.documentElement.clientWidth - mw - 6))) + 'px';
    m.addEventListener('click', e => {
      const o = e.target.closest('button[data-cat]'); if (!o) return;
      if (row.dataset.cat !== o.dataset.cat) {
        row.dataset.cat = o.dataset.cat; refreshCat(row);
        afterListChange(row.parentElement);
        row.classList.add('tl-flash'); setTimeout(() => row.classList.remove('tl-flash'), 1200);
        toast('Moved to “' + o.textContent + '”. Its card total has been updated.', false, 2500);
      }
      closeCatMenu();
    });
  }
  function removeItem(item) {
    const list = item.parentElement; if (!list) return;
    if (listItems(list).length <= 1) { toast('This is the last one, so it can’t be removed. Change its text instead.', true); return; }
    if (!confirm('Remove this item?')) return;
    item.remove(); itembar.style.display = 'none'; current = null;
    afterListChange(list);
    toast('Removed. Press Save & publish to make it live, or Discard to undo.', false, 3000);
  }

  function listItems(list) { return Array.from(list.children); }

  /* ---------------------------------------------------------------- per-item toolbar (move, copy, remove) */
  const itembar = h(`<div id="tl-itembar">
    <button data-m="prev" title="Move earlier">◀</button>
    <button data-m="next" title="Move later">▶</button>
    <button data-m="dup" title="Add another one like this">＋ Add similar</button>
    <button data-m="size" title="Change photo size">⤢ Size</button>
    <button data-m="nologo" title="Show the name instead of a logo">Remove logo</button>
    <button data-m="del" class="del" title="Remove">✕ Remove</button>
  </div>`);
  let current = null, hideTimer = null;

  function showItembar(item) {
    if (typeof drag !== 'undefined' && drag) return;
    clearTimeout(hideTimer);
    const list = item.parentElement;
    if (!list || !list.hasAttribute('data-list') || !item.offsetParent) return;
    current = item;
    $('[data-m=size]', itembar).style.display = list.dataset.listSizes ? '' : 'none';
    $('[data-m=nologo]', itembar).style.display = item.querySelector('img.c-logo[src]') ? '' : 'none';
    itembar.style.display = 'flex';
    if (matchMedia('(pointer:coarse)').matches) {
      // Touch screens: dock the card toolbar just above the bottom bar so it never covers the card.
      const bar = $('#tl-bar');
      Object.assign(itembar.style, { position: 'fixed', top: 'auto', bottom: ((bar ? bar.offsetHeight : 0) + 8) + 'px',
        left: Math.max(4, (document.documentElement.clientWidth - itembar.offsetWidth) / 2) + 'px' });
      $('#tl-toast').style.bottom = ((bar ? bar.offsetHeight : 0) + itembar.offsetHeight + 18) + 'px';
      document.body.style.paddingBottom = ((bar ? bar.offsetHeight : 0) + itembar.offsetHeight + 24) + 'px';
      item.classList.add('tl-flash'); setTimeout(() => item.classList.remove('tl-flash'), 900);
      return;
    }
    itembar.style.position = 'absolute'; itembar.style.bottom = 'auto';
    const r = item.getBoundingClientRect(), bw = itembar.offsetWidth;
    itembar.style.top = Math.max(scrollY + 76, r.top + scrollY - itembar.offsetHeight - 6) + 'px';
    itembar.style.left = Math.max(4, Math.min(r.right + scrollX - bw, document.documentElement.clientWidth - bw - 4)) + 'px';
  }
  function hideItembarSoon() { clearTimeout(hideTimer); hideTimer = setTimeout(() => { itembar.style.display = 'none'; current = null; }, 400); }

  function afterListChange(list) {
    markDirty();
    if (/^eq-[mw]$/.test(list.dataset.list)) T.recalcCapacity();
  }

  itembar.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  itembar.addEventListener('mouseleave', () => { if (!matchMedia('(pointer:coarse)').matches) hideItembarSoon(); });
  itembar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !current) return;
    const item = current, list = item.parentElement, m = b.dataset.m;
    if (m === 'prev' && item.previousElementSibling) list.insertBefore(item, item.previousElementSibling);
    else if (m === 'next' && item.nextElementSibling) list.insertBefore(item.nextElementSibling, item);
    else if (m === 'dup') {
      const copy = item.cloneNode(true);
      // a copied equipment row is a new item: it must not take over a headline figure or its short label
      if (copy.classList.contains('eq')) { copy.removeAttribute('data-key'); copy.removeAttribute('data-short'); }
      item.after(copy);
      prepareItem(copy, list.dataset.listEdit);
      copy.classList.add('tl-flash'); setTimeout(() => copy.classList.remove('tl-flash'), 1500);
      const first = copy.querySelector('[contenteditable="true"]');
      if (first) { first.focus(); const r = document.createRange(); r.selectNodeContents(first); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
      toast(copy.querySelector('img') ? 'Copy added. Type the new text and click its photo to replace it.' : 'Copy added. Type over the text to change it.');
    }
    else if (m === 'size') {
      const sizes = ['', ...list.dataset.listSizes.split(',')];
      const cur = sizes.findIndex(s => s && item.classList.contains(s));
      sizes.forEach(s => s && item.classList.remove(s));
      const next = sizes[(Math.max(cur, 0) + 1) % sizes.length];
      if (next) item.classList.add(next);
      toast('Size: ' + ({ '': 'normal', tall: 'tall', wide: 'wide' }[next] || next), false, 1500);
    }
    else if (m === 'nologo') {
      const lg = item.querySelector('img.c-logo'); if (lg) { lg.removeAttribute('src'); lg.alt = ''; }
      item.classList.remove('has-logo'); toast('Logo removed. The name will show instead.', false, 2000);
    }
    else if (m === 'del') { removeItem(item); return; }
    else return;
    afterListChange(list);
    showItembar(item.isConnected ? item : list.firstElementChild);
  });

  /* ---------------------------------------------------------------- photo upload */
  const fileInput = h('<input type="file" accept="image/jpeg,image/png,image/webp" hidden>');
  let imgTarget = null;

  async function shrink(file) {
    const bmp = await createImageBitmap(file).catch(() => null);
    if (!bmp) throw new Error('This photo type isn’t supported. Please use a JPG or PNG.');
    const max = 2000, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise(r => cv.toBlob(r, type, 0.85));
    if (type === 'image/png' && blob.size > 3e6) return new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
    return blob;
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0]; const img = imgTarget; fileInput.value = '';
    if (!file || !img) return;
    toast('Uploading photo…', false, 0);
    try {
      const blob = await shrink(file);
      const j = await api('/api/upload', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
      const key = img.dataset.img;
      (key ? $$(`[data-img="${key}"]`) : [img]).forEach(x => { x.src = j.url; });
      if (img.classList.contains('c-logo')) { const chip = img.closest('span'); if (chip) { chip.classList.add('has-logo'); img.alt = (chip.querySelector('i') || chip).textContent.trim(); } }
      markDirty(); toast('Photo replaced. Press “Save & publish” to make it live.');
    } catch (ex) { toast(ex.message, true, 6000); }
  });

  /* ---------------------------------------------------------------- page-wide event handling */
  function wireEvents() {
    document.addEventListener('click', e => {
      if (e.target.closest('#tl-bar,#tl-itembar,#tl-overlay,#tl-catmenu')) return;
      if (e.target.closest('.tl-drag')) { e.preventDefault(); e.stopPropagation(); return; }
      const ic = e.target.closest('[data-list] .ic');
      if (ic) { e.preventDefault(); e.stopPropagation(); openIconPicker(ic); return; }
      const catBtn = e.target.closest('.tl-cat');
      if (catBtn) { e.preventDefault(); e.stopPropagation(); if (catMenu && catMenu._btn === catBtn) closeCatMenu(); else openCatMenu(catBtn); return; }
      if (catMenu && !e.target.closest('#tl-catmenu')) closeCatMenu();
      const del = e.target.closest('.tl-del');
      if (del) { e.preventDefault(); e.stopPropagation(); removeItem(del.parentElement); return; }
      const img = e.target.closest('img');
      if (img && imgs.has(img)) { e.preventDefault(); e.stopPropagation(); imgTarget = img; fileInput.click(); return; }
      const contact = e.target.closest('[data-set],a[href*="wa.me/"]');
      if (contact) {
        e.preventDefault(); e.stopPropagation();
        openSettings(contact.dataset.set || 'whatsapp'); return;
      }
      if (e.target.closest('[contenteditable="true"]') && e.target.closest('a')) e.preventDefault();
    }, true);

    document.addEventListener('keydown', e => {
      const el = e.target.closest && e.target.closest('[contenteditable="true"]');
      if (!el || e.key !== 'Enter') return;
      e.preventDefault();
      if (LINE_BREAK_OK(el)) document.execCommand('insertLineBreak');
      else el.blur();
    });

    document.addEventListener('paste', e => {
      const el = e.target.closest && e.target.closest('[contenteditable="true"]');
      if (!el) return;
      e.preventDefault();
      let t = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
      if (!LINE_BREAK_OK(el)) t = t.replace(/\s*\n\s*/g, ' ');
      document.execCommand('insertText', false, t);
    });

    let capT;
    document.addEventListener('input', e => {
      const el = e.target.closest && e.target.closest('[contenteditable="true"]');
      if (!el) return;
      markDirty();
      const row = el.closest('.eq');
      if (row) { row.removeAttribute('data-short'); clearTimeout(capT); capT = setTimeout(() => T.recalcCapacity(), 300); }
    });

    const itemOf = t => { const i = t.closest && t.closest('[data-list] > *'); return i && !i.closest('#tl-overlay') ? i : null; };
    let touchMode = false;
    document.addEventListener('touchstart', e => {
      touchMode = true;
      if (e.target.closest('#tl-itembar,#tl-bar,#tl-overlay')) return;
      const item = itemOf(e.target);
      if (item) showItembar(item); else { clearTimeout(hideTimer); itembar.style.display = 'none'; current = null; }
    }, { passive: true, capture: true });
    document.addEventListener('mouseover', e => {
      if (touchMode || e.target.closest('#tl-itembar')) return;
      const item = itemOf(e.target);
      if (item) showItembar(item); else if (current) hideItembarSoon();
    });
    document.addEventListener('focusin', e => { const item = itemOf(e.target); if (item) showItembar(item); });
    addEventListener('resize', () => { if (current) showItembar(current); closeCatMenu(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCatMenu(); });
    document.addEventListener('input', e => { if (e.target.closest && e.target.closest('#fleetGrid h4')) refreshAllCats(); });
  }

  /* ---------------------------------------------------------------- projects panel */
  const monthYear = () => new Date().toLocaleString('en-GB', { month: 'short', year: 'numeric' });

  function openProjects() {
    const list = T.getProjects();
    const body = h(`<div>
      <div class="tl-proj-top">
        <input class="tl-in" type="search" placeholder="Search by name, client or place…">
        <select class="tl-in"><option value="all">All projects</option><option value="on">Ongoing only</option><option value="done">Completed only</option></select>
        <button class="tl-btn primary" type="button" data-add>＋ Add project</button>
      </div>
      <p class="tl-note">Change the <b>Status</b> to <b>Completed</b> when a project finishes. It moves to the Completed list and the “projects underway” number updates by itself. Changes show on the page straight away; press <b>Save &amp; publish</b> to make them live.</p>
      <div data-rows></div></div>`);
    const rows = $('[data-rows]', body), search = $('input', body), show = $('select', body);

    const stateNote = p => {
      const st = T.statesOf(p.l);
      return st.length ? `<span class="ok">Shows under: ${esc(st.join(', '))}</span>`
        : `<span class="warn">⚠ Add the state name to “Location” (e.g. Haryana) so it appears in the state filters.</span>`;
    };
    const rowHTML = (p, i) => `<div class="tl-prow${p.s === 'done' ? ' done' : ''}" data-i="${i}">
      <label class="tl-lbl">Status<select class="tl-in" data-f="s"><option value="on"${p.s !== 'done' ? ' selected' : ''}>Ongoing</option><option value="done"${p.s === 'done' ? ' selected' : ''}>Completed</option></select></label>
      <label class="tl-lbl">Date / period<input class="tl-in" data-f="d" value="${esc(p.d)}" placeholder="e.g. Apr 2024 – Jun 2026"></label>
      <label class="tl-lbl wide2">Client<input class="tl-in" data-f="cl" value="${esc(p.cl)}"></label>
      <label class="tl-lbl wide2">Project name<input class="tl-in" data-f="n" value="${esc(p.n)}"></label>
      <label class="tl-lbl wide2">Location<input class="tl-in" data-f="l" value="${esc(p.l)}" placeholder="e.g. Palwal, Haryana"></label>
      <label class="tl-lbl full">Work done<textarea class="tl-in" rows="2" data-f="w">${esc(p.w)}</textarea></label>
      <div class="acts">${stateNote(p)}
        <button class="tl-btn" type="button" data-up title="Move up">↑</button>
        <button class="tl-btn" type="button" data-down title="Move down">↓</button>
        <button class="tl-btn danger" type="button" data-del>Delete</button></div>
    </div>`;

    function draw() {
      const q = search.value.trim().toLowerCase(), f = show.value;
      rows.innerHTML = list.map((p, i) => ({ p, i }))
        .filter(({ p }) => (f === 'all' || p.s === f) && (!q || [p.n, p.cl, p.l, p.w, p.d].join(' ').toLowerCase().includes(q)))
        .map(({ p, i }) => rowHTML(p, i)).join('') || '<p class="tl-note">No projects match.</p>';
    }
    function commit() { T.setProjects(list.map(p => ({ ...p }))); projectsChanged = true; markDirty(); }

    rows.addEventListener('input', e => {
      const f = e.target.dataset.f, row = e.target.closest('[data-i]'); if (!f || !row) return;
      const p = list[+row.dataset.i]; p[f] = e.target.value;
      if (f === 's') {
        row.classList.toggle('done', p.s === 'done');
        toast(p.s === 'done' ? 'Marked as completed.' : 'Marked as ongoing.', false, 1800);
      }
      if (f === 'l') row.querySelector('.acts .ok, .acts .warn').outerHTML = stateNote(p);
      commit();
    });
    rows.addEventListener('click', e => {
      const row = e.target.closest('[data-i]'); if (!row) return; const i = +row.dataset.i;
      if (e.target.closest('[data-del]')) { if (!confirm(`Delete “${list[i].n}”?`)) return; list.splice(i, 1); }
      else if (e.target.closest('[data-up]') && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
      else if (e.target.closest('[data-down]') && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
      else return;
      draw(); commit();
    });
    $('[data-add]', body).onclick = () => {
      list.unshift({ n: 'New project', l: '', cl: '', d: monthYear(), s: 'on', c: 'im', w: '' });
      search.value = ''; show.value = 'all'; draw(); commit();
      const first = $('[data-f="n"]', rows); first.focus(); first.select();
    };
    search.oninput = draw; show.onchange = draw;
    draw();
    const done = h('<button class="tl-btn primary" type="button">Done</button>'); done.onclick = closePanel;
    panel('Projects', body, [done]);
  }

  /* ---------------------------------------------------------------- contact details panel */
  function openSettings(focusKey) {
    const digits = v => String(v || '').replace(/\D/g, '');
    const waFromPhone = v => { let d = digits(v).replace(/^0+/, ''); if (d.length === 10) d = '91' + d; return d; };
    const f = [['address', 'Registered office address (press Enter to start a new line)', 'Building, road, city, state PIN'], ['phone1', 'Main phone', '+91 80530 32139'], ['phone2', 'Second phone (leave empty to hide)', '01275-242043'],
      ['whatsapp', 'WhatsApp number (with country code, digits only)', '918053032139'], ['email', 'Main email (receives the "Get in touch" enquiries)', 'name@example.com'], ['email2', 'Second email (optional, also receives enquiries; leave empty to hide)', 'info@example.com'],
      ['mapAddress', 'Address Google Maps should find for "Get directions"', 'Pappan Plaza, Palwal, Haryana']];
    const oneLine = v => String(v || '').split(/\s*\n\s*/).map(x => x.replace(/,\s*$/, '')).filter(Boolean).join(', ');
    let dirLinked = !settings.mapAddress || settings.mapAddress === oneLine(settings.address);
    let linked = !settings.whatsapp || digits(settings.whatsapp) === waFromPhone(settings.phone1);
    const body = h(`<div><p class="tl-note">These update every phone, WhatsApp, email and directions link on the site, including the green WhatsApp button and the "Get in touch" form. </p>
      ${f.map(([k, l, ph]) => `<label class="tl-lbl" style="margin-bottom:12px">${esc(l)}${k === 'address'
          ? `<textarea class="tl-in" rows="3" data-k="${k}" placeholder="${esc(ph)}">${esc(settings[k])}</textarea>`
          : `<input class="tl-in" data-k="${k}" value="${esc(settings[k])}" placeholder="${esc(ph)}"${k.startsWith('email') ? ' type="email"' : k.startsWith('phone') || k === 'whatsapp' ? ' inputmode="tel"' : ''}>`}</label>`
        + (k === 'address' ? `<p class="tl-note" style="margin:-6px 0 14px">Updates the Contact section, the Corporate details and the footer.</p>` : '')
        + (k === 'whatsapp' ? `<label class="tl-check"><input type="checkbox" data-link${linked ? ' checked' : ''}> WhatsApp uses the main phone number</label>` : '')
        + (k === 'mapAddress' ? `<label class="tl-check"><input type="checkbox" data-dirlink${dirLinked ? ' checked' : ''}> "Get directions" uses the registered office address</label>` : '')).join('')}</div>`);
    const waIn = $('[data-k="whatsapp"]', body);
    const syncWa = () => {
      waIn.disabled = linked; waIn.style.opacity = linked ? '.6' : '';
      if (linked) { const w = waFromPhone(settings.phone1); if (w && w !== settings.whatsapp) { settings.whatsapp = w; waIn.value = w; T.applySettings(settings); settingsChanged = true; markDirty(); } }
    };
    const dirIn = $('[data-k="mapAddress"]', body);
    const syncDir = () => {
      dirIn.disabled = dirLinked; dirIn.style.opacity = dirLinked ? '.6' : '';
      if (dirLinked) { const a = oneLine(settings.address); if (a && a !== settings.mapAddress) { settings.mapAddress = a; dirIn.value = a; T.applySettings(settings); settingsChanged = true; markDirty(); } }
    };
    body.addEventListener('input', e => {
      const k = e.target.dataset.k; if (!k) return;
      settings[k] = k === 'address' ? e.target.value.split('\n').map(x => x.trim()).filter(Boolean).join('\n') : e.target.value.trim();
      if (k === 'address') syncDir();
      if (k === 'whatsapp') settings[k] = digits(settings[k]);
      T.applySettings(settings); settingsChanged = true; markDirty();
      if (k === 'phone1') syncWa();
    });
    body.addEventListener('change', e => {
      if (e.target.matches('[data-link]')) { linked = e.target.checked; syncWa(); if (!linked) waIn.focus(); }
      if (e.target.matches('[data-dirlink]')) { dirLinked = e.target.checked; syncDir(); if (!dirLinked) dirIn.focus(); }
    });
    syncWa(); syncDir();
    const done = h('<button class="tl-btn primary" type="button">Done</button>'); done.onclick = closePanel;
    panel('Contact details', body, [done]);
    const target = focusKey && $(`[data-k="${focusKey}"]`, body);
    if (target) {
      const el = target.disabled ? $(focusKey === 'mapAddress' ? '[data-dirlink]' : '[data-link]', body) : target;
      setTimeout(() => { el.focus(); if (el.select) el.select(); target.classList.add('tl-flash-in'); target.scrollIntoView({ block: 'center' }); }, 60);
    }
  }

  /* ---------------------------------------------------------------- maintenance mode */
  const MAINT_DEFAULT = 'Our website is being updated and will be back shortly. For anything urgent, please call or email us.';
  let maint = { on: false, message: '' };
  function showMaint(m) {
    maint = m || maint;
    const b = $('#tl-bar [data-a=maint]'); if (!b) return;
    b.classList.toggle('on', !!maint.on);
    b.textContent = maint.on ? '⚠ Maintenance ON' : 'Site: live';
  }
  function openMaintenance() {
    const on = !!maint.on;
    const since = on && maint.since ? new Date(maint.since).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const body = h(`<div>
      <div class="tl-mstate ${on ? 'on' : 'live'}"><i></i>${on ? 'Visitors currently see the maintenance page' + (since ? ' (since ' + esc(since) + ')' : '') + '.' : 'The website is live for everyone.'}</div>
      <p class="tl-note">While maintenance is on, every visitor sees a simple "We'll be back soon" page with your phone number and email. You can keep editing here at your secret address, and switch it off any time. It takes effect within about a minute.</p>
      <label class="tl-lbl">Message for visitors<textarea class="tl-in" rows="3" data-msg placeholder="${esc(MAINT_DEFAULT)}">${esc(maint.message || '')}</textarea></label>
      <p class="tl-note" style="margin-top:6px">Leave it empty to use the standard message.</p></div>`);
    const label = on ? 'Bring the website back online' : 'Turn on maintenance page';
    const go = h(`<button class="tl-btn primary" type="button">${label}</button>`);
    const cancel = h('<button class="tl-btn" type="button">Cancel</button>'); cancel.onclick = closePanel;
    go.onclick = async () => {
      const turnOn = !on;
      if (turnOn && !confirm('Hide the website from all visitors and show the maintenance page?')) return;
      go.disabled = true; go.textContent = 'Please wait…';
      try {
        const m = await api('/api/maintenance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on: turnOn, message: $('[data-msg]', body).value.trim() }) });
        showMaint(m); closePanel();
        toast(turnOn ? 'Maintenance page is ON. Visitors will see it within about a minute.' : 'The website is back online. Visitors will see it within about a minute.', false, 5000);
      } catch (ex) { toast(ex.message, true, 6000); go.disabled = false; go.textContent = label; }
    };
    panel('Maintenance mode', body, [cancel, go]);
  }

  /* ---------------------------------------------------------------- visitors panel */
  async function openVisitors() {
    const body = h('<div><p class="tl-note">Loading visitor numbers…</p></div>');
    panel('Website visitors', body);
    try {
      const v = await api('/api/stats');
      const n = (x) => Number(x || 0).toLocaleString('en-IN');
      const fmt = (d) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      let names = null; try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) {}
      const cname = (c) => { if (!c || c === '??' || c === 'XX' || c === 'T1') return 'Unknown'; try { return names ? names.of(c) : c; } catch (e) { return c; } };
      const max = Math.max(1, ...v.recent.map(r => r.visitors));
      const bars = v.recent.map(r => `<div title="${esc(fmt(r.day))}: ${n(r.visitors)}" style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;height:100%"><i style="display:block;background:#2F5D8A;border-radius:3px 3px 0 0;min-height:${r.visitors ? 3 : 0}px;height:${(r.visitors / max * 100).toFixed(1)}%"></i></div>`).join('');
      const tile = (num, label) => `<div style="background:#F3F6F9;border:1px solid #DCE3EA;border-radius:10px;padding:12px 14px"><b style="display:block;font-size:24px;color:#1E3553;line-height:1.1">${n(num)}</b><span style="font-size:12.5px;color:#5D6874">${label}</span></div>`;
      const regs = (v.regions || []).length ? v.regions.map(r => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-top:1px solid #E6EBE7;font-size:13.5px"><span>${esc(r.region === 'Unknown' ? 'Unknown state' : r.region)}${r.country && r.country !== 'IN' ? ' <span style="color:#5D6874">(' + esc(cname(r.country)) + ')</span>' : ''}</span><b>${n(r.visitors)}</b></div>`).join('') : '<p class="tl-note">No states counted yet. States are counted from now on.</p>';
      const cits = (v.cities || []).length ? v.cities.map(c => `<div style="display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-top:1px solid #E6EBE7;font-size:13.5px"><span>${esc(c.city === 'Unknown' ? 'Unknown city' : c.city)}<span style="color:#5D6874">${c.region && c.region !== 'Unknown' ? ', ' + esc(c.region) : ''}${c.country && c.country !== 'IN' ? ' (' + esc(cname(c.country)) + ')' : ''}</span></span><b>${n(c.visitors)}</b></div>`).join('') : '<p class="tl-note">No cities counted yet. Cities are counted from now on.</p>';
      const ctry = v.countries.length ? v.countries.map(([c, k]) => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-top:1px solid #E6EBE7;font-size:13.5px"><span>${esc(cname(c))}</span><b>${n(k)}</b></div>`).join('') : '<p class="tl-note">No visits counted yet.</p>';
      body.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:10px">
          ${tile(v.total, 'Total visitors' + (v.since ? ' since ' + esc(fmt(v.since)) : ''))}${tile(v.today, 'Today')}${tile(v.yesterday, 'Yesterday')}${tile(v.last7, 'Last 7 days')}${tile(v.last30, 'Last 30 days')}
        </div>
        <p style="margin:16px 0 6px;font-weight:600;color:#1E3553;font-size:14px">Visitors per day, last 30 days</p>
        <div style="display:flex;align-items:flex-end;gap:3px;height:110px;padding:6px 0;border-bottom:1px solid #C9D2DB">${bars}</div>
        <div style="display:flex;justify-content:space-between;font-size:11.5px;color:#5D6874;margin-top:4px"><span>${esc(fmt(v.recent[0].day))}</span><span>Today</span></div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:4px 24px">
          <div><p style="margin:16px 0 4px;font-weight:600;color:#1E3553;font-size:14px">States${v.regionsFrom ? ' <span style="font-weight:400;color:#5D6874;font-size:12px">(since ' + esc(fmt(v.regionsFrom)) + ')</span>' : ''}</p><div style="max-height:320px;overflow-y:auto;padding-right:4px">${regs}</div></div>
          <div><p style="margin:16px 0 4px;font-weight:600;color:#1E3553;font-size:14px">Countries</p>${ctry}</div>
        </div>
        <p style="margin:16px 0 4px;font-weight:600;color:#1E3553;font-size:14px">Cities / districts <span style="font-weight:400;color:#5D6874;font-size:12px">(all, most visits first)</span></p><div style="max-height:320px;overflow-y:auto;padding-right:4px">${cits}</div>
        <p class="tl-note" style="margin-top:14px">Each person is counted once per day (India time), however many pages they open. Search engines and bots are left out, and your visits to the editor address don't count. State and city are approximate, based on the visitor's internet connection: home and office Wi-Fi is usually right, but mobile data often shows the nearest big city of the network (for example Delhi or Jaipur) instead. Numbers may be slightly lower than the real figure on very busy days.</p>`;
    } catch (ex) { body.innerHTML = `<p class="tl-note">Could not load visitor numbers: ${esc(ex.message)}</p>`; }
  }

  /* ---------------------------------------------------------------- job applications panel */
  const SEEN_KEY = 'tlac-apps-seen';
  const seenAt = () => { try { return Number(localStorage.getItem(SEEN_KEY) || 0); } catch (e) { return 0; } };
  function showAppsCount(items) {
    const b = $('#tl-bar [data-a=apps]'); if (!b) return;
    const fresh = items.filter(x => x.at > seenAt()).length;
    b.textContent = fresh ? `Applications (${fresh} new)` : 'Applications';
    b.classList.toggle('on', fresh > 0);
  }
  async function downloadCv(id, name, btn) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = 'Downloading…';
    try {
      if (!tokenValid(token)) { logout(); showLogin('Please log in again.'); return; }
      const r = await fetch('/api/cv?id=' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error(r.status === 404 ? 'This CV is no longer stored.' : 'Download failed (' + r.status + ')');
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = name || 'CV'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (ex) { toast(ex.message, true, 5000); }
    finally { btn.disabled = false; btn.textContent = old; }
  }
  async function openApplications() {
    const body = h('<div><p class="tl-note">Loading applications…</p></div>');
    panel('Job applications', body);
    let items = [];
    try { ({ items } = await api('/api/applications')); } catch (ex) { body.innerHTML = `<p class="tl-note">Could not load applications: ${esc(ex.message)}</p>`; return; }
    const lastSeen = seenAt();
    try { localStorage.setItem(SEEN_KEY, String(Date.now())); } catch (e) {}
    showAppsCount([]);
    const render = () => {
      if (!items.length) { body.innerHTML = '<p class="tl-note">No applications yet. They will appear here when people apply on the Careers page.</p>'; return; }
      const when = (t) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
      const row = (k, v) => v ? `<div style="display:flex;gap:8px;font-size:13.5px;line-height:1.5"><span style="flex:0 0 92px;color:#5D6874">${k}</span><span style="min-width:0;overflow-wrap:anywhere">${v}</span></div>` : '';
      body.innerHTML = `<p class="tl-note" style="margin-bottom:12px">${items.length} application${items.length > 1 ? 's' : ''}. Applications and CVs are deleted automatically after 12 months.</p>` + items.map(x => `
        <div data-app="${esc(x.id)}" style="border:1px solid #DCE3EA;border-radius:12px;padding:14px 16px;margin-bottom:10px;background:${x.at > lastSeen ? '#FBF6EA' : '#fff'}">
          <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline">
            <b style="font-size:16px;color:#1E3553">${esc(x.name)}${x.at > lastSeen ? ' <span style="font-size:11px;background:#C2912F;color:#fff;border-radius:6px;padding:2px 6px;vertical-align:middle">NEW</span>' : ''}</b>
            <span style="font-size:12.5px;color:#5D6874">${esc(when(x.at))}</span>
          </div>
          <div style="margin:8px 0 10px;display:flex;flex-direction:column;gap:2px">
            ${row('Position', esc(x.position))}
            ${row('Phone', `<a href="tel:${esc(String(x.phone).replace(/[^\d+]/g, ''))}">${esc(x.phone)}</a>`)}
            ${row('Email', `<a href="mailto:${esc(x.email)}">${esc(x.email)}</a>`)}
            ${row('Location', esc(x.location))}
            ${row('Experience', esc(x.experience))}
            ${row('Message', esc(x.message).replace(/\n/g, '<br>'))}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="tl-btn primary" type="button" data-dl>Download CV (${x.size < 1048576 ? Math.max(1, Math.round(x.size / 1024)) + ' KB' : (x.size / 1048576).toFixed(1) + ' MB'})</button>
            <button class="tl-btn" type="button" data-del>Delete</button>
          </div>
        </div>`).join('');
      $$('[data-app]', body).forEach(card => {
        const x = items.find(i => i.id === card.dataset.app);
        $('[data-dl]', card).onclick = e => downloadCv(x.id, x.fileName, e.currentTarget);
        $('[data-del]', card).onclick = async e => {
          if (!confirm(`Delete the application from ${x.name}, including their CV? This can't be undone.`)) return;
          e.currentTarget.disabled = true;
          try { await api('/api/applications?id=' + encodeURIComponent(x.id), { method: 'DELETE' }); items = items.filter(i => i.id !== x.id); render(); toast('Application deleted.'); }
          catch (ex) { toast(ex.message, true, 5000); e.currentTarget.disabled = false; }
        };
      });
    };
    render();
  }

  /* ---------------------------------------------------------------- history panel */
  async function openHistory() {
    const body = h('<div><p class="tl-note">Every save is kept for 6 months. Restoring puts that version back on the live site.</p><div data-list-h>Loading…</div></div>');
    panel('Earlier versions', body);
    try {
      const { items } = await api('/api/history');
      const box = $('[data-list-h]', body);
      if (!items.length) { box.textContent = 'Nothing saved yet.'; return; }
      box.innerHTML = items.map((it, i) => `<div class="tl-hist"><span>${esc(new Date(it.savedAt).toLocaleString())}${i === 0 ? ' <b>(current)</b>' : ''}</span>
        ${i === 0 ? '' : `<button class="tl-btn" data-id="${esc(it.id)}">Restore</button>`}</div>`).join('');
      box.addEventListener('click', async e => {
        const b = e.target.closest('[data-id]'); if (!b) return;
        if (!confirm('Put this earlier version back on the live site?' + (dirty ? '\n\nYour unsaved changes on this page will be lost.' : ''))) return;
        b.disabled = true; b.textContent = 'Restoring…';
        try { await api('/api/history', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.dataset.id }) }); dirty = false; location.reload(); }
        catch (ex) { toast(ex.message, true); b.disabled = false; b.textContent = 'Restore'; }
      });
    } catch (ex) { $('[data-list-h]', body).textContent = ex.message; }
  }

  /* ---------------------------------------------------------------- save */
  async function save(btn) {
    const C = T.content || {};
    const out = { text: {}, lists: {}, images: {} };
    $$('[data-edit]').forEach(el => { const k = el.dataset.edit, v = cleanInner(el); if (v !== snapshot.text[k] || (C.text && k in C.text)) out.text[k] = v; });
    $$('[data-list]').forEach(el => { const k = el.dataset.list, v = cleanInner(el); if (v !== snapshot.lists[k] || (C.lists && k in C.lists)) out.lists[k] = v; });
    $$('[data-img]').forEach(el => { const k = el.dataset.img, v = el.getAttribute('src'); if (!(k in out.images) && (v !== snapshot.images[k] || (C.images && k in C.images))) out.images[k] = v; });
    if (projectsChanged || Array.isArray(C.projects)) out.projects = T.getProjects();
    if (settingsChanged || C.settings) out.settings = settings;

    btn.disabled = true; const label = btn.textContent; btn.textContent = 'Saving…';
    try {
      await api('/api/content', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(out) });
      T.content = out;
      markClean('Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      toast('Saved! The live website updates within about a minute.');
    } catch (ex) { if (token) toast('Not saved: ' + ex.message, true, 7000); }
    finally { btn.disabled = false; btn.textContent = label; }
  }

  /* ---------------------------------------------------------------- start */
  function start() {
    started = true;
    // Remember how things looked before editing, so only real changes are saved.
    $$('[data-edit]').forEach(el => (snapshot.text[el.dataset.edit] = cleanInner(el)));
    $$('[data-list]').forEach(el => (snapshot.lists[el.dataset.list] = cleanInner(el)));
    $$('[data-img]').forEach(el => { if (!(el.dataset.img in snapshot.images)) snapshot.images[el.dataset.img] = el.getAttribute('src'); });
    settings = Object.assign(T.readSettings(), (T.content && T.content.settings) || {});

    document.body.classList.add('tl-editing');
    $$('.reveal').forEach(el => el.classList.add('in'));
    $$('[data-edit]').forEach(makeEditable);
    $$('[data-list]').forEach(list => listItems(list).forEach(item => prepareItem(item, list.dataset.listEdit)));
    $$('img[data-img]').forEach(makeImg);
    $$('a[href*="wa.me/"]').forEach(a => a.classList.add('tl-contact'));

    // Projects button inside the Projects section
    const ph = $('#projects .sec-head');
    if (ph) { const b = h('<button class="tl-btn primary tl-proj-btn" type="button" style="align-self:center">✎ Edit projects (add, remove, mark completed)</button>'); b.onclick = openProjects; ph.appendChild(b); }
    // Capacity cards are built from (or summarise) the full equipment list: give each a button that jumps to its rows there
    const jumpTo = (tabKey, rowSel, msg) => {
      const tab = $(`#eqTabs [data-t=${tabKey}]`); if (tab) tab.click();
      const pane = $(`.eq-pane[data-p=${tabKey}]`); if (!pane) return;
      const rows = $$(rowSel, pane);
      (rows[0] || pane).scrollIntoView({ behavior: 'smooth', block: 'center' });
      rows.forEach(r => { r.classList.remove('tl-flash'); void r.offsetWidth; r.classList.add('tl-flash'); setTimeout(() => r.classList.remove('tl-flash'), 1500); });
      toast(msg, false, 6500);
    };
    const addJumpButton = (card, label, title, onClick) => {
      if (!card) return;
      const b = h(`<button type="button" class="tl-fleet-edit" title="${esc(title)}">${esc(label)}</button>`);
      b.onclick = onClick; card.appendChild(b); return b;
    };
    $$('#fleetGrid .fleet').forEach(card => addJumpButton(card, '✎ Edit these items', 'Add, remove or change the items in this card', () =>
      jumpTo('m', `.eq[data-cat="${card.dataset.cat}"]`, 'Change names and numbers here. To add an item to this card, point at one of its rows and click “+ Add similar”.')));
    addJumpButton($('.wf-card'), '✎ Edit workforce numbers', 'The bar, the groups and the total come from the Manpower list', () =>
      jumpTo('w', '.eq', 'Change the groups and numbers here: the bar, the legend and the total update by themselves. Use “+ Add similar” to add a group.'));
    // Headline numbers in the dark strip are totals of the equipment list: jump to the rows behind each one
    const kpiJump = {
      workforce: ['.eq', 'This number is the Manpower total, rounded down (for example 1,719 shows as 1,700+). Change the groups and numbers here and it updates by itself.', 'w'],
      fleet: ['.eq', 'This number is the total of every row in the Machinery list. Change a number here, or use “+ Add similar” / “✕ Remove”, and the total updates by itself.'],
      rpv: ['.eq[data-key="rpv"]', 'This number comes from the highlighted row. Change its number and the headline updates by itself.'],
      crane: ['.eq[data-key="crane"]', 'This number comes from the highlighted row. Change its number and the headline updates by itself.'],
      amb: ['.eq[data-key="amb"]', 'This number comes from the highlighted row. Change its number and the headline updates by itself.'],
    };
    $$('.kpi').forEach(k => {
      const n = $('b[data-count]', k); const cfg = n && kpiJump[n.dataset.count]; if (!cfg) return;
      n.title = 'Worked out from the equipment list';
      const b = addJumpButton(k, '✎ Edit in list', 'Open the rows this number is added up from', () => jumpTo(cfg[2] || 'm', cfg[0], cfg[1]));
      b.classList.add('tl-kpi-edit');
    });
    // Equipment list opens so it can be edited
    const eq = $('#eqFull'), tg = $('#eqToggle'); if (eq && eq.hidden) { eq.hidden = false; tg.setAttribute('aria-expanded', 'true'); tg.firstChild.textContent = 'Hide full equipment list '; }

    const bar = h(`<div id="tl-bar">
      <span class="tl-title">✎ Editing</span>
      <span class="tl-hint">Click outlined text to edit · click a photo to replace it</span>
      <span class="tl-status">No changes yet</span>
      <button class="tl-btn" data-a="projects">Projects</button>
      <button class="tl-btn" data-a="settings">Contact details</button>
      <button class="tl-btn" data-a="maint" title="Show an under-maintenance page to visitors">Site: live</button>
      <button class="tl-btn" data-a="visitors" title="See how many people visited the website">Visitors</button>
      <button class="tl-btn" data-a="apps" title="See job applications and download CVs">Applications</button>
      <button class="tl-btn" data-a="history">History</button>
      <button class="tl-btn" data-a="discard">Discard</button>
      <button class="tl-btn primary" data-a="save">Save &amp; publish</button>
      <button class="tl-btn" data-a="exit" title="Leave editing mode and log out">Exit &amp; log out</button>
    </div>`);
    bar.addEventListener('click', e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a;
      if (a === 'projects') openProjects();
      else if (a === 'settings') openSettings();
      else if (a === 'history') openHistory();
      else if (a === 'visitors') openVisitors();
      else if (a === 'apps') openApplications();
      else if (a === 'maint') openMaintenance();
      else if (a === 'save') save(b);
      else if (a === 'discard') { if (!dirty || confirm('Throw away all unsaved changes?')) { dirty = false; location.reload(); } }
      else if (a === 'exit') { if (!dirty || confirm('You have unsaved changes. Leave without saving?')) { dirty = false; logout(); location.href = '/' + location.hash; } }
    });
    document.body.append(bar, itembar, fileInput);
    const fitBar = () => { const hh = bar.offsetHeight; document.body.style.paddingBottom = (hh + 12) + 'px'; $('#tl-toast').style.bottom = (hh + 12) + 'px'; };
    fitBar(); addEventListener('resize', fitBar); if (window.ResizeObserver) new ResizeObserver(fitBar).observe(bar);
    wireEvents();
    toast('Editing mode is on. Click any outlined text to change it.');
    api('/api/maintenance').then(showMaint).catch(() => {});
    api('/api/applications').then(r => showAppsCount(r.items || [])).catch(() => {});
  }

  if (!T) { alert('The editor could not start: this page is missing its editor hooks.'); return; }
  if (token && tokenValid(token)) start(); else showLogin();
})();
