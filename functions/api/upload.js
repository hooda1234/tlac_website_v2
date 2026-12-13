// Stores an uploaded photo in KV and returns its public address (/media/...).
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_BYTES = 8 * 1024 * 1024;

export async function onRequestPost({ request, env }) {
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!TYPES[type]) return json({ error: 'Please upload a JPG, PNG or WebP photo.' }, 415);

  const body = await request.arrayBuffer();
  if (!body.byteLength) return json({ error: 'The photo is empty.' }, 400);
  if (body.byteLength > MAX_BYTES) return json({ error: 'The photo is too large (max 8 MB).' }, 413);

  const rand = Array.from(crypto.getRandomValues(new Uint8Array(5)), b => b.toString(16).padStart(2, '0')).join('');
  const name = `${Date.now().toString(36)}-${rand}.${TYPES[type]}`;
  await env.SITE.put(`media:${name}`, body, { metadata: { type } });
  return json({ url: `/media/${name}` });
}
