// Adds the content saved by the editor into every HTML page before it reaches the visitor.
// Needs a KV namespace bound as SITE (Cloudflare Pages > Settings > Bindings).
export async function onRequest(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
    return ctx.next();
  }

  // Ask for a full response (not "304 Not Modified") so the saved content is always added.
  const headers = new Headers(request.headers);
  headers.delete('if-none-match');
  headers.delete('if-modified-since');
  const res = await ctx.next(new Request(request, { headers }));

  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html') || !env.SITE) return res;

  const editing = url.searchParams.has('edit');
  let data = null;
  try {
    // Visitors may see a change up to ~30 s late; the editor always reads the latest.
    data = await env.SITE.get('content', editing ? {} : { cacheTtl: 30 });
  } catch (e) { /* fall back to the built-in content */ }

  let out = res;
  if (data) {
    const safe = data.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    out = new HTMLRewriter()
      .on('head', { element(el) { el.append(`<script>window.__CONTENT__=${safe};</script>`, { html: true }); } })
      .transform(res);
  }
  out = new Response(out.body, out);
  out.headers.delete('etag');
  out.headers.set('cache-control', editing ? 'no-store' : 'public, max-age=0, must-revalidate');
  // basic hardening: the site can't be framed by other sites (clickjacking), and browsers mustn't guess file types
  out.headers.set('x-frame-options', 'DENY');
  out.headers.set('content-security-policy', "frame-ancestors 'none'");
  out.headers.set('x-content-type-options', 'nosniff');
  out.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  return out;
}
