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
  const cities = Object.entries(st.cities || {}).sort((a, b) => b[1] - a[1]) // every city
    .map(([k, n]) => { const [country, region, city] = k.split('|'); return { country, region, city, visitors: n }; });
  const countries = Object.entries(st.countries || {}).sort((a, b) => b[1] - a[1]); // every country, so it always matches the states list
  const regions = Object.entries(st.regions || {}).sort((a, b) => b[1] - a[1]) // every state
    .map(([k, n]) => { const i = k.indexOf('|'); return { country: k.slice(0, i), region: k.slice(i + 1), visitors: n }; });
  return json({
    since: st.since || null,
    total: st.total || 0,
    today: days[dayOf(0)] || 0,
    yesterday: days[dayOf(1)] || 0,
    last7: sum(7),
    last30: sum(30),
    recent,
    countries,
    regions,
    cities,
    regionsFrom: st.regionsFrom || null,
  });
}
