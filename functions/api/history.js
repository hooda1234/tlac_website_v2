// GET: list of earlier saved versions.  POST {id}: put an earlier version back live.
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestGet({ env }) {
  const list = await env.SITE.list({ prefix: 'history:' });
  const items = list.keys
    .map(k => ({ id: k.name.slice(8), savedAt: (k.metadata && k.metadata.savedAt) || k.name.slice(8) }))
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1))
    .slice(0, 50);
  return json({ items });
}

export async function onRequestPost({ request, env }) {
  let id = '';
  try { id = String((await request.json()).id || ''); } catch (e) {}
  if (!/^[\w:.-]+$/.test(id)) return json({ error: 'Unknown version.' }, 400);

  const data = await env.SITE.get(`history:${id}`);
  if (!data) return json({ error: 'That version is no longer available.' }, 404);

  const content = JSON.parse(data);
  content.savedAt = new Date().toISOString();
  content.restoredFrom = id;
  const out = JSON.stringify(content);
  await env.SITE.put('content', out);
  await env.SITE.put(`history:${content.savedAt}`, out, { expirationTtl: 180 * 86400, metadata: { savedAt: content.savedAt } });
  return json({ ok: true });
}
