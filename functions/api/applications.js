// Job applications list for the editor (only logged-in editors reach this; see api/_middleware.js).
// GET: all applications, newest first.  DELETE ?id=...: remove one application and its CV.
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function load(env) {
  try { const l = JSON.parse((await env.SITE.get('applications')) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}

export async function onRequestGet({ env }) {
  const cutoff = Date.now() - 365 * 86400 * 1000;
  return json({ items: (await load(env)).filter((x) => x && x.at > cutoff) });
}

export async function onRequestDelete({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[a-z0-9]+-[a-f0-9]{8}$/.test(id)) return json({ error: 'Unknown application' }, 400);
  const list = (await load(env)).filter((x) => x && x.id !== id);
  await env.SITE.put('applications', JSON.stringify(list));
  await env.SITE.delete('cv:' + id);
  return json({ ok: true });
}
