// GET: latest saved content.  POST: save content (and keep a copy in the history).
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const HISTORY_DAYS = 180;

// Remove anything that could run code. Only logged-in editors can save, but be safe anyway.
function cleanHtml(v) {
  return String(v == null ? '' : v)
    .replace(/<\s*(script|style|iframe|object|embed|link|meta|base|form)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*\/?\s*(script|style|iframe|object|embed|link|meta|base|form)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|xlink:href)\s*=\s*(["']?)\s*(javascript|vbscript|data):/gi, '$1=$2#')
    .slice(0, 200000);
}
const text = (v, max = 500) => String(v == null ? '' : v).slice(0, max);
const okImage = v => typeof v === 'string' && (/^\/media\/[\w.-]+$/.test(v) || /^[\w-]+\.(jpe?g|png|webp)$/i.test(v));

function cleanMap(obj, fn) {
  const out = {};
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (/^[\w.-]{1,60}$/.test(k)) { const c = fn(v); if (c !== undefined) out[k] = c; }
    }
  }
  return out;
}

export function sanitize(c) {
  const out = {
    text: cleanMap(c.text, cleanHtml),
    lists: cleanMap(c.lists, cleanHtml),
    images: cleanMap(c.images, v => (okImage(v) ? v : undefined)),
    settings: cleanMap(c.settings, v => text(v, 300)),
  };
  if (Array.isArray(c.projects)) {
    out.projects = c.projects.slice(0, 500).map(p => ({
      n: text(p.n, 200), l: text(p.l, 120), cl: text(p.cl, 120), d: text(p.d, 60),
      s: p.s === 'done' ? 'done' : 'on', c: text(p.c || 'im', 20), w: text(p.w, 600),
    }));
  }
  return out;
}

export async function onRequestGet({ env }) {
  const data = await env.SITE.get('content');
  return json(data ? JSON.parse(data) : {});
}

export async function onRequestPost({ request, env }) {
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: 'Could not read the changes.' }, 400); }
  const content = sanitize(body || {});
  content.savedAt = new Date().toISOString();
  const data = JSON.stringify(content);
  if (data.length > 5_000_000) return json({ error: 'The page content is too large to save.' }, 413);

  await env.SITE.put('content', data);
  await env.SITE.put(`history:${content.savedAt}`, data, {
    expirationTtl: HISTORY_DAYS * 86400,
    metadata: { savedAt: content.savedAt },
  });
  return json({ ok: true, savedAt: content.savedAt });
}
