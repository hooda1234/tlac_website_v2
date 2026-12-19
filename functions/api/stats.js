// Visitor numbers for the editor (only logged-in editors reach this; see api/_middleware.js).
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export async function onRequestGet({ env }) {
  let st = {};
  try { st = JSON.parse((await env.SITE.get('stats')) || '{}') || {}; } catch (e) { st = {}; }
  const days = st.days || {};
  const dayOf = (offset) => new Date(Date.now() + 5.5 * 3600 * 1000 - offset * 86400000).toISOString().slice(0, 10);
  const sum = (n) => { let t = 0; for (let i = 0; i < n; i++) t += days[dayOf(i)] || 0; return t; };
  const recent = [];
  for (let i = 29; i >= 0; i--) { const d = dayOf(i); recent.push({ day: d, visitors: days[d] || 0 }); }
  const countries = Object.entries(st.countries || {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return json({
    since: st.since || null,
    total: st.total || 0,
    today: days[dayOf(0)] || 0,
    yesterday: days[dayOf(1)] || 0,
    last7: sum(7),
    last30: sum(30),
    recent,
    countries,
  });
}
