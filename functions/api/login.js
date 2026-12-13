import { makeToken } from './_middleware.js';

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env }) {
  let password = '';
  try { password = String((await request.json()).password || ''); } catch (e) {}

  const enc = new TextEncoder();
  const [a, b] = await Promise.all([password, env.EDIT_PASSWORD].map(v => crypto.subtle.digest('SHA-256', enc.encode(v))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];

  if (diff !== 0) {
    await new Promise(r => setTimeout(r, 1000)); // slow down password guessing
    return json({ error: 'Wrong password.' }, 401);
  }
  return json({ token: await makeToken(env.EDIT_PASSWORD) });
}
