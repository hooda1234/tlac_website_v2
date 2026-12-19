// Every /api/* request except /api/login must carry a valid login token.
const enc = new TextEncoder();

async function sign(text, secret) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function same(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verifyToken(token, secret) {
  const [exp, sig] = String(token || '').split('.');
  if (!exp || !sig || !(Number(exp) > Date.now())) return false;
  return same(sig, await sign(exp, secret));
}

export async function makeToken(secret, hours = 2) {
  const exp = String(Date.now() + hours * 3600 * 1000);
  return `${exp}.${await sign(exp, secret)}`;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequest(ctx) {
  const { request, env } = ctx;
  if (!env.EDIT_PASSWORD) return json({ error: 'The editor password (EDIT_PASSWORD) has not been set in Cloudflare.' }, 500);
  if (!env.SITE) return json({ error: 'The KV storage binding (SITE) has not been set up in Cloudflare.' }, 500);

  const path = new URL(request.url).pathname;
  if (path === '/api/login' || path === '/api/apply') return ctx.next(); // public: editor login and Careers form

  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!(await verifyToken(token, env.EDIT_PASSWORD))) return json({ error: 'Please log in again.' }, 401);
  return ctx.next();
}
