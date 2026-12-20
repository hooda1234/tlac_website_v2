// Adds the content saved by the editor into every HTML page before it reaches the visitor,
// and opens the editor only at the secret address set in Cloudflare.
// Needs: a KV namespace bound as SITE, a secret EDIT_PASSWORD, and (recommended) a secret EDIT_PATH,
// e.g. "my-secret-words" -> the editor opens at https://<site>/my-secret-words
// While EDIT_PATH is not set, the old address /?edit keeps working so nobody gets locked out.
export async function onRequest(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
    return secure(await ctx.next());
  }

  // Forgiving match: only letters, digits, - and _ count; capitals, spaces, slashes, "?" and a pasted
  // full link are all ignored. Works as /words and as /?words.
  const norm = (v) => { let t = String(v || ''); try { t = decodeURIComponent(t); } catch (e) {} return t.toLowerCase().replace(/[^a-z0-9_-]/g, ''); };
  let raw = String(env.EDIT_PATH || '').trim();
  if (/^https?:\/\//i.test(raw)) { try { const u = new URL(raw); raw = u.pathname + u.search; } catch (e) {} }
  const secret = norm(raw);
  const useSecret = secret.length >= 6;
  const pathKey = norm(url.pathname);
  const queryKey = norm(url.search);

  // The secret address with a trailing slash: send it to the address without one (keeps photo links working).
  if (useSecret && pathKey === secret && url.pathname.endsWith('/')) {
    return Response.redirect(new URL('/' + secret + url.hash, url).toString(), 302);
  }

  const editing = useSecret
    ? (pathKey === secret || (url.pathname === '/' && queryKey === secret))
    : url.searchParams.has('edit');
  const editPath = useSecret;

  // Ask for a full response (not "304 Not Modified") so the saved content is always added.
  const headers = new Headers(request.headers);
  headers.delete('if-none-match');
  headers.delete('if-modified-since');
  const res = editPath && editing
    ? await env.ASSETS.fetch(new Request(new URL('/', url).toString(), { headers }))
    : await ctx.next(new Request(request, { headers }));

  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) return secure(res);

  let data = null;
  if (env.SITE) {
    try {
      // Visitors may see a change up to ~30 s late; the editor always reads the latest.
      data = await env.SITE.get('content', editing ? {} : { cacheTtl: 30 });
    } catch (e) { /* fall back to the built-in content */ }
  }

  // Maintenance mode: visitors get a "back soon" page; the editor address keeps working.
  if (!editing && env.SITE) {
    let m = null;
    try { const raw = await env.SITE.get('maintenance', { cacheTtl: 30 }); m = raw ? JSON.parse(raw) : null; } catch (e) {}
    if (m && m.on) return maintenancePage(m, data);
  }

  // Count the visit in the background (never slows the page; the editor address isn't counted).
  if (!editing && env.SITE && res.status === 200 && !url.hostname.endsWith('.pages.dev')) {
    ctx.waitUntil(countVisit(request, env).catch(() => {}));
  }

  let head = '';
  if (data) {
    const safe = data.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    head += `<script>window.__CONTENT__=${safe};</script>`;
  }
  if (editing) head += '<script>window.__TLAC_EDIT__=true;</script><meta name="robots" content="noindex, nofollow">';
  else head += companyData(data);

  let out = res;
  if (head) {
    out = new HTMLRewriter()
      .on('head', { element(el) { el.append(head, { html: true }); } })
      .transform(res);
  }
  out = new Response(out.body, out);
  out.headers.delete('etag');
  out.headers.set('cache-control', editing ? 'no-store' : 'public, max-age=0, must-revalidate');
  if (editing) out.headers.set('x-robots-tag', 'noindex, nofollow');
  // Only www.tlacprojexels.com should appear in Google, not the Cloudflare test address
  else if (url.hostname.endsWith('.pages.dev')) out.headers.set('x-robots-tag', 'noindex');
  // basic hardening: the site can't be framed by other sites (clickjacking), and browsers mustn't guess file types
  for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
  return out;
}

// Visitor counter. One count per person per day (India time): the same phone or computer
// opening several pages, or coming back later the same day, counts once. Nothing personal is
// stored: only a scrambled one-day code to recognise a repeat visit, deleted after 2 days.
const BOTS = /bot|crawl|spider|slurp|archiver|preview|facebookexternalhit|whatsapp|telegram|skype|discord|curl|wget|python|java\/|go-http|okhttp|axios|headless|phantom|lighthouse|pagespeed|gtmetrix|monitor|uptime|pingdom|scan/i;
async function countVisit(request, env) {
  const ua = request.headers.get('user-agent') || '';
  if (ua.length < 20 || BOTS.test(ua)) return;
  const ip = request.headers.get('cf-connecting-ip') || '';
  const day = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  const salt = String(env.EDIT_PASSWORD || 'tlac');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + day + '|' + ip + '|' + ua));
  const id = [...new Uint8Array(hash)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
  const seenKey = 'seen:' + day + ':' + id;
  if (await env.SITE.get(seenKey)) return; // already counted today
  await env.SITE.put(seenKey, '1', { expirationTtl: 172800 });
  let st = {};
  try { st = JSON.parse((await env.SITE.get('stats')) || '{}') || {}; } catch (e) { st = {}; }
  st.since = st.since || day;
  st.total = (st.total || 0) + 1;
  st.days = st.days || {};
  st.days[day] = (st.days[day] || 0) + 1;
  const keep = Object.keys(st.days).sort().slice(-400); // about 13 months of daily numbers
  st.days = Object.fromEntries(keep.map((k) => [k, st.days[k]]));
  const cc = (request.cf && request.cf.country) || '??';
  st.countries = st.countries || {};
  st.countries[cc] = (st.countries[cc] || 0) + 1;
  // Approximate state / region (worked out by Cloudflare from the connection; only the running total is kept)
  const region = String((request.cf && request.cf.region) || '').slice(0, 60) || 'Unknown';
  const rk = cc + '|' + region;
  if (!st.regions) { st.regions = {}; st.regionsFrom = day; }
  st.regions[rk] = (st.regions[rk] || 0) + 1;
  // Approximate city (Cloudflare has no district names; the city usually tells the district)
  const city = String((request.cf && request.cf.city) || '').slice(0, 60) || 'Unknown';
  const ck = rk + '|' + city;
  st.cities = st.cities || {};
  st.cities[ck] = (st.cities[ck] || 0) + 1;
  const ckeys = Object.keys(st.cities);
  if (ckeys.length > 300) { // keep the stored list small: drop the least-visited cities
    st.cities = Object.fromEntries(Object.entries(st.cities).sort((a, b) => b[1] - a[1]).slice(0, 250));
  }
  await env.SITE.put('stats', JSON.stringify(st));
}

// Security headers added to every page and file
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob:",
  "connect-src 'self' https://api.web3forms.com https://cloudflareinsights.com",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' mailto:",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join('; ');
const SECURITY = {
  'strict-transport-security': 'max-age=31536000; includeSubDomains',
  'content-security-policy': CSP,
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
  'cross-origin-opener-policy': 'same-origin',
};
function secure(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
  return out;
}

const escHtml = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function maintenancePage(m, data) {
  let c = {};
  try { c = data ? JSON.parse(data) : {}; } catch (e) {}
  const st = c.settings || {};
  const phone = st.phone1 || '+91 80530 32139';
  const email = st.email || 'tlacprojexels@gmail.com';
  const email2 = String(st.email2 || '').trim();
  const logo = (c.images && c.images.logo) || '/logo.jpg';
  const txt = c.text || {};
  const plain = (h) => String(h || '').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]*>/g, '').replace(/&middot;/g, '·').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&ndash;/g, '–').replace(/\s+/g, ' ').trim();
  const address = (st.address ? String(st.address).split(/\s*\n\s*/).map((l) => l.replace(/,\s*$/, '')).filter(Boolean).join(', ') : '')
    || plain(txt['contact.address'] || txt['corp.office']) || 'NH-19, Delhi–Mathura Road, Near Pappan Plaza, Palwal, Haryana 121102, India';
  const legal = plain(txt['footer.info'] || String(txt['footer.legal'] || '').split(/\s*(?:&middot;|·)\s*Registered office\s*:/i)[0])
    || 'TLAC Projexels Private Limited · CIN U70200HR2026PTC140272 · RoC Delhi';
  const year = new Date().getFullYear();
  const msg = m.message || 'Our website is being updated and will be back shortly. For anything urgent, please call or email us.';
  const tel = 'tel:' + phone.replace(/[^\d+]/g, '');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="/favicon.ico"><title>Under maintenance | TLAC Projexels Pvt. Ltd.</title><meta name="robots" content="noindex">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0}
body{min-height:100vh;display:grid;place-items:center;padding:24px;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#E9EEF3;background:#1E3553 radial-gradient(1200px 600px at 80% -10%,rgba(111,143,126,.35),transparent 60%);-webkit-font-smoothing:antialiased}
.card{width:100%;max-width:560px;text-align:center}
.logo{display:inline-block;background:#fff;border-radius:14px;padding:12px 18px;box-shadow:0 10px 30px rgba(0,0,0,.25)}
.logo img{height:52px;width:auto;display:block}
.name{margin-top:14px;font-size:.78rem;letter-spacing:.16em;text-transform:uppercase;color:#A9BCB1;font-weight:600}
.bar{width:56px;height:3px;background:#D7A246;border-radius:3px;margin:30px auto 26px}
h1{font-family:Fraunces,Georgia,serif;font-weight:600;font-size:clamp(1.9rem,6vw,2.6rem);line-height:1.15;color:#fff}
p{margin-top:16px;line-height:1.7;color:#C9D4DE;font-size:1rem}
.contact{margin-top:30px;display:flex;flex-wrap:wrap;gap:12px;justify-content:center;align-items:flex-start}
.emails{display:flex;flex-direction:column;align-items:stretch;gap:12px}
.emails a{justify-content:flex-start}
.contact a{display:inline-flex;align-items:center;gap:8px;padding:11px 18px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:#fff;text-decoration:none;font-weight:500;font-size:.95rem}
.contact a:hover{background:rgba(215,162,70,.18);border-color:#D7A246}
.contact svg{width:17px;height:17px;stroke:#D7A246;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.foot{margin-top:44px;padding-top:22px;border-top:1px solid rgba(255,255,255,.1);font-size:.78rem;line-height:1.7;color:#8EA3B5}
.foot .lbl{display:block;font-size:.66rem;letter-spacing:.16em;text-transform:uppercase;color:#A9BCB1;font-weight:600;margin-bottom:4px}
.foot .addr{color:#C9D4DE;font-size:.85rem}
.foot .legal{margin-top:12px;opacity:.85}
</style></head>
<body><main class="card">
<span class="logo"><img src="${escHtml(logo)}" alt="TLAC logo" onerror="this.parentNode.style.display='none'"></span>
<div class="name">TLAC Projexels Pvt. Ltd.</div>
<div class="bar"></div>
<h1>We&rsquo;ll be back soon</h1>
<p>${escHtml(msg)}</p>
<div class="contact">
<a href="${escHtml(tel)}"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>${escHtml(phone)}</a>
<div class="emails"><a href="mailto:${escHtml(email)}"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>${escHtml(email)}</a>${email2 ? `
<a href="mailto:${escHtml(email2)}"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>${escHtml(email2)}</a>` : ''}</div>
</div>
<div class="foot"><span class="lbl">Registered office</span><div class="addr">${escHtml(address)}</div><div class="legal">&copy; ${year} ${escHtml(legal)}</div></div>
</main></body></html>`;
  return new Response(html, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'retry-after': '3600',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
      ...SECURITY,
    },
  });
}

// Company details for Google (name, logo, address, phone), built from the saved Contact details
function companyData(data) {
  let c = {};
  try { c = data ? JSON.parse(data) : {}; } catch (e) {}
  const st = c.settings || {};
  const txt = c.text || {};
  const plain = (h) => String(h || '').replace(/<br\s*\/?>/gi, ', ').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&ndash;/g, '–').replace(/\s+/g, ' ').trim();
  const address = (st.address ? String(st.address).split(/\s*\n\s*/).map((l) => l.replace(/,\s*$/, '')).filter(Boolean).join(', ') : '')
    || plain(txt['contact.address'] || txt['corp.office']) || 'NH-19, Delhi–Mathura Road, Near Pappan Plaza, Palwal, Haryana 121102, India';
  const pin = (address.match(/\b(\d{6})\b/) || [])[1];
  const phones = [st.phone1 || '+91 80530 32139', st.phone2].filter(Boolean);
  const org = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'TLAC Projexels Pvt. Ltd.',
    legalName: 'TLAC Projexels Private Limited',
    alternateName: ['TLAC Projexels', 'TLAC'],
    slogan: 'Driving The Economy',
    url: 'https://www.tlacprojexels.com/',
    logo: 'https://www.tlacprojexels.com/logo.jpg',
    email: st.email || 'tlacprojexels@gmail.com',
    telephone: phones[0],
    address: { '@type': 'PostalAddress', streetAddress: address, addressLocality: 'Palwal', addressRegion: 'Haryana', postalCode: pin, addressCountry: 'IN' },
    contactPoint: phones.map((t) => ({ '@type': 'ContactPoint', telephone: t, contactType: 'customer service', areaServed: 'IN' })),
  };
  return '<script type="application/ld+json">' + JSON.stringify(org).replace(/</g, '\\u003c') + '</script>';
}
