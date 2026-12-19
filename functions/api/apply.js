// Public job applications from the Careers page (the only /api address besides login that
// needs no editor login; see api/_middleware.js). The CV is stored privately in KV and can
// only be downloaded by a logged-in editor (api/cv.js). Everything is deleted after 12 months.
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const MAX_CV = 5 * 1024 * 1024;
const KEEP = 365 * 86400;              // 12 months, as promised on the form
const PER_HOUR = 5;                    // applications allowed from one address per hour
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max);

function kindOf(bytes) {
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'pdf';            // %PDF
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return 'docx';           // zip (Word .docx)
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return 'doc';            // old Word .doc
  return '';
}

export async function onRequestPost({ request, env }) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > MAX_CV + 200000) return json({ error: 'Your CV is larger than 5 MB. Please upload a smaller file' }, 413);

  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const rlKey = 'applyrl:' + ip;
  const tries = Number((await env.SITE.get(rlKey)) || 0);
  if (tries >= PER_HOUR) return json({ error: 'Too many applications from your connection. Please try again in an hour' }, 429);

  let form;
  try { form = await request.formData(); } catch (e) { return json({ error: 'The form could not be read. Please try again' }, 400); }
  if (form.get('botcheck')) return json({ ok: true }); // robot filled the hidden box: pretend it worked

  const a = {
    name: clean(form.get('name'), 100),
    phone: clean(form.get('phone'), 20),
    email: clean(form.get('email'), 120),
    position: clean(form.get('position'), 120),
    location: clean(form.get('location'), 100),
    experience: clean(form.get('experience'), 40),
    message: clean(form.get('message'), 1500),
  };
  if (a.position === 'Others') a.position = clean('Others: ' + clean(form.get('position_other'), 100), 120);
  if (a.position === 'Others:') a.position = '';
  if (!a.name || !a.phone || !a.email || !a.position) return json({ error: 'Please fill in your name, phone, email and position' }, 400);
  if (!/^\S+@\S+\.\S+$/.test(a.email)) return json({ error: 'Please check your email address' }, 400);
  if (!/^[+\d][\d\s()-]{6,19}$/.test(a.phone)) return json({ error: 'Please check your phone number' }, 400);
  if (form.get('consent') !== 'yes') return json({ error: 'Please tick the box to agree to us storing your CV' }, 400);

  const cv = form.get('cv');
  if (!cv || typeof cv === 'string' || !cv.size) return json({ error: 'Please attach your CV' }, 400);
  if (cv.size > MAX_CV) return json({ error: 'Your CV is larger than 5 MB. Please upload a smaller file' }, 413);
  const buf = await cv.arrayBuffer();
  const kind = kindOf(new Uint8Array(buf.slice(0, 4)));
  if (!kind) return json({ error: 'Please upload your CV as a PDF, DOC or DOCX file' }, 400);

  const now = Date.now();
  const id = now.toString(36) + '-' + crypto.randomUUID().slice(0, 8);
  const base = (a.name.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Applicant').slice(0, 40);
  const fileName = `CV-${base}.${kind}`;

  await env.SITE.put('cv:' + id, buf, { expirationTtl: KEEP, metadata: { fileName, kind } });
  await env.SITE.put(rlKey, String(tries + 1), { expirationTtl: 3600 });

  let list = [];
  try { list = JSON.parse((await env.SITE.get('applications')) || '[]'); } catch (e) { list = []; }
  if (!Array.isArray(list)) list = [];
  list.unshift({ id, at: now, ...a, fileName, size: cv.size, country: (request.cf && request.cf.country) || '' });
  const cutoff = now - KEEP * 1000;
  list = list.filter((x) => x && x.at > cutoff).slice(0, 1000);
  await env.SITE.put('applications', JSON.stringify(list));
  return json({ ok: true });
}
