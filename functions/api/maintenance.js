// Maintenance mode switch (only logged-in editors reach this; see api/_middleware.js).
// GET: current state.  POST {on: true|false, message: "..."}: turn it on or off right away.
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestGet({ env }) {
  const raw = await env.SITE.get('maintenance');
  let m = {};
  try { m = raw ? JSON.parse(raw) : {}; } catch (e) {}
  return json({ on: !!m.on, message: m.message || '', since: m.since || 0 });
}

export async function onRequestPost({ request, env }) {
  let body = {};
  try { body = await request.json(); } catch (e) { return json({ error: 'Bad request' }, 400); }
  const message = String(body.message || '').slice(0, 600);
  if (body.on) {
    const m = { on: true, message, since: Date.now() };
    await env.SITE.put('maintenance', JSON.stringify(m));
    return json(m);
  }
  await env.SITE.delete('maintenance');
  return json({ on: false, message, since: 0 });
}
