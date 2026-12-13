// Serves photos uploaded through the editor.
export async function onRequestGet({ params, env }) {
  const name = String(params.name || '');
  if (!env.SITE || !/^[\w.-]+$/.test(name)) return new Response('Not found', { status: 404 });

  const { value, metadata } = await env.SITE.getWithMetadata(`media:${name}`, { type: 'arrayBuffer', cacheTtl: 86400 });
  if (!value) return new Response('Not found', { status: 404 });

  return new Response(value, {
    headers: {
      'content-type': (metadata && metadata.type) || 'image/jpeg',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
    },
  });
}
