import { makeToken } from './_middleware.js';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const MAX_TRIES = 5;          // wrong passwords allowed per address...
const LOCK_SECONDS = 15 * 60; // ...within this window, then that address is locked out for it

export async function onRequestPost({ request, env }) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const lockKey = `lock:${ip}`;
  const tries = Number((await env.SITE.get(lockKey)) || 0);
  if (tries >= MAX_TRIES) {
    return json({ error: 'Too many wrong passwords. Please wait 15 minutes and try again.' }, 429);
  }

  let password = '';
  try { password = String((await request.json()).password || ''); } catch (e) {}

  const enc = new TextEncoder();
  const [a, b] = await Promise.all([password, env.EDIT_PASSWORD].map(v => crypto.subtle.digest('SHA-256', enc.encode(v))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];

  if (diff !== 0) {
    await env.SITE.put(lockKey, String(tries + 1), { expirationTtl: LOCK_SECONDS });
    await new Promise(r => setTimeout(r, 1000)); // slow down password guessing
    const left = MAX_TRIES - tries - 1;
    return json({ error: left > 0 ? `Wrong password. ${left} ${left === 1 ? 'try' : 'tries'} left before a 15-minute lockout.` : 'Too many wrong passwords. Please wait 15 minutes and try again.' }, 401);
  }
  if (tries) await env.SITE.delete(lockKey);
  return json({ token: await makeToken(env.EDIT_PASSWORD) });
}
