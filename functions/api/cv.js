// Download one applicant's CV (only logged-in editors reach this; see api/_middleware.js).
// Always sent as a download, never opened inside the website, so a bad file can't run here.
export async function onRequestGet({ request, env }) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[a-z0-9]+-[a-f0-9]{8}$/.test(id)) return new Response('Unknown CV', { status: 400 });
  const { value, metadata } = await env.SITE.getWithMetadata('cv:' + id, { type: 'arrayBuffer' });
  if (!value) return new Response('This CV is no longer stored (CVs are deleted after 12 months).', { status: 404 });
  const name = (metadata && metadata.fileName) || 'CV';
  return new Response(value, {
    headers: {
      'content-type': 'application/octet-stream',
      'content-disposition': `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  });
}
