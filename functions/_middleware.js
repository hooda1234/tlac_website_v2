// Adds the content saved by the editor into every HTML page before it reaches the visitor,
// and opens the editor only at the secret address set in Cloudflare.
// Needs: a KV namespace bound as SITE, a secret EDIT_PASSWORD, and (recommended) a secret EDIT_PATH,
// e.g. "my-secret-words" -> the editor opens at https://<site>/my-secret-words
// While EDIT_PATH is not set, the old address /?edit keeps working so nobody gets locked out.
export async function onRequest(ctx) {
  const { request, env } = ctx;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/media/')) {
    return ctx.next();
  }

  // Forgiving match: only letters, digits, - and _ count; capitals, spaces, slashes, "?" and a pasted
  // full link are all ignored. Works as /words and as /?words.
  const norm = (v) => { let t = String(v || ''); try { t = decodeURIComponent(t); } catch (e) {} return t.toLowerCase().replace(/[^a-z0-9_-]/g, ''); };
  let raw = String(env.EDIT_PATH || '').trim();
  if (/^https?:\/\//i.test(raw)) { try { const u = new URL(raw); raw = u.pathname + u.search; } catch (e) {} }
  const secret = norm(raw);
  const useSecret = secret.length >= 6;
  const pathKey = norm(url.pathname);
  const queryKey = norm(url.search);

  // The secret address with a trailing slash: send it to the address without one (keeps photo links working).
  if (useSecret && pathKey === secret && url.pathname.endsWith('/')) {
    return Response.redirect(new URL('/' + secret + url.hash, url).toString(), 302);
  }

  const editing = useSecret
    ? (pathKey === secret || (url.pathname === '/' && queryKey === secret))
    : url.searchParams.has('edit');
  const editPath = useSecret;

  // Ask for a full response (not "304 Not Modified") so the saved content is always added.
  const headers = new Headers(request.headers);
  headers.delete('if-none-match');
  headers.delete('if-modified-since');
  const res = editPath && editing
    ? await env.ASSETS.fetch(new Request(new URL('/', url).toString(), { headers }))
    : await ctx.next(new Request(request, { headers }));

  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) return res;

  let data = null;
  if (env.SITE) {
    try {
      // Visitors may see a change up to ~30 s late; the editor always reads the latest.
      data = await env.SITE.get('content', editing ? {} : { cacheTtl: 30 });
    } catch (e) { /* fall back to the built-in content */ }
  }

  let head = '';
  if (data) {
    const safe = data.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    head += `<script>window.__CONTENT__=${safe};</script>`;
  }
  if (editing) head += '<script>window.__TLAC_EDIT__=true;</script><meta name="robots" content="noindex, nofollow">';

  let out = res;
  if (head) {
    out = new HTMLRewriter()
      .on('head', { element(el) { el.append(head, { html: true }); } })
      .transform(res);
  }
  out = new Response(out.body, out);
  out.headers.delete('etag');
  out.headers.set('cache-control', editing ? 'no-store' : 'public, max-age=0, must-revalidate');
  if (editing) out.headers.set('x-robots-tag', 'noindex, nofollow');
  // basic hardening: the site can't be framed by other sites (clickjacking), and browsers mustn't guess file types
  out.headers.set('x-frame-options', 'DENY');
  out.headers.set('content-security-policy', "frame-ancestors 'none'");
  out.headers.set('x-content-type-options', 'nosniff');
  out.headers.set('referrer-policy', 'strict-origin-when-cross-origin');
  return out;
}
