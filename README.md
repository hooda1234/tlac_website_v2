# TLAC Projexels Pvt. Ltd. — Website

Static company website (`index.html` + photos) hosted on **Cloudflare Pages**, with a built-in
**on-page editor**: anyone with the editor password can change text, photos, projects and contact
details directly on the live page, with no code.

```
index.html            the website
editor.js             the editor (only loads when the site is opened with ?edit)
functions/            small server code that runs on Cloudflare (login, saving, photo uploads)
  _middleware.js      adds the saved content to the page for every visitor
  api/login.js        checks the editor password
  api/content.js      saves changes (keeps every version in the history)
  api/history.js      lists / restores earlier versions
  api/upload.js       stores uploaded photos
  media/[name].js     serves uploaded photos
```

---

## One-time setup on Cloudflare (about 5 minutes)

The editor needs two things in the Cloudflare Pages project: a storage space (KV) and a password.

1. **Deploy this code** to the Cloudflare Pages project the usual way (push to the GitHub repo
   connected to Cloudflare Pages, or `npx wrangler pages deploy .`).
   *Drag-and-drop uploads in the dashboard do not run the `functions/` folder, so use Git or Wrangler.*
2. **Create the storage:** Cloudflare dashboard → **Storage & Databases → KV** → **Create** →
   name it `tlac-site`.
3. **Connect it to the site:** **Workers & Pages** → your Pages project → **Settings → Bindings** →
   **Add → KV namespace** → Variable name **`SITE`** → choose `tlac-site` → Save.
4. **Set the editor password:** same project → **Settings → Variables and Secrets** → **Add** →
   type **Secret**, name **`EDIT_PASSWORD`**, value = a strong password → Save.
5. **Redeploy** so the settings take effect: **Deployments** → latest deployment → **⋯ → Retry deployment**.
6. Open **`https://<your-site>/?edit`**, log in, and start editing.

To change the password later, edit `EDIT_PASSWORD` and redeploy. Anyone who is logged in is
logged out within 12 hours, or straight away after the password changes.

Everything runs on Cloudflare's free plan (KV: 100,000 reads and 1,000 saves per day).

---

## Editing guide (for the person updating the site)

1. Go to **`https://<your-site>/?edit`** and enter the password.
2. **Text:** anything with a dotted outline can be changed. Click it and type.
   *Enter* finishes a heading; in paragraphs it starts a new line.
3. **Photos:** click a photo and choose a new one from your computer or phone.
   Large photos are shrunk automatically.
4. **Cards and lists** (highlights, services, clients, gallery, equipment, directors…):
   point at a card and use the small dark bar above it:
   **◀ ▶** move it · **＋ Add similar** adds a copy you can change · **⤢ Size** (gallery) ·
   **✕ Remove**.
5. **Projects:** press **Projects** in the bottom bar (or the button in the Projects section).
   - When a project finishes, change **Status** to **Completed**. It moves to the Completed list,
     and the "projects underway" number updates by itself.
   - **＋ Add project** adds a new one at the top (new projects start as Ongoing).
   - Put the **state name** in *Location* (e.g. "Palwal, Haryana") so the project appears under
     that state in the filters.
6. **Contact details:** phone numbers, WhatsApp, email and the map location are changed in
   **Contact details**, and every link on the site updates together.
7. Press **Save & publish**. Visitors see the change within about a minute.
   - **Discard** throws away unsaved changes.
   - **History** lists every earlier save (kept 6 months). **Restore** puts one back live.

Some numbers fill themselves in and can't be typed over: the ongoing-projects count, fleet
totals and workforce total. They come from the project list and the equipment list.

---

## Notes for developers

- Saved content overrides the matching parts of `index.html` (elements marked `data-edit`,
  `data-list`, `data-img`, plus the project list and contact settings). Parts nobody has
  edited still come from `index.html`. If you restructure a section that has been edited, check
  it with `?edit` afterwards, or restore an earlier version from History.
- Local testing: `npx wrangler pages dev . --kv SITE` with a `.dev.vars` file containing
  `EDIT_PASSWORD=something` (never commit `.dev.vars`).
- **Enquiry form:** get a free key at web3forms.com for tlacprojexels@gmail.com and replace
  `YOUR_WEB3FORMS_ACCESS_KEY` in `index.html`. Until then the form opens the visitor's email app.
- Colours: the `:root{ ... }` block at the top of `index.html`.

