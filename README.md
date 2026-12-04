# Projects & Invoices

A simple phone app for a landscape designer: project folders with photos, materials with her cost and the client's price (markup fills in automatically), hours for her and her crew, and PDF invoices.

**Everything stays on the device.** There is no server, no account and no internet requirement. Data and photos are stored in the browser's on-device storage (IndexedDB). Invoices are made as PDFs on the phone and sent through the normal share sheet.

## Using it

1. Open the app's link in Safari on the iPhone (or iPad).
2. Tap Share, then **Add to Home Screen**. From then on it opens like an app and works with no signal.
3. Back up from **Settings → Save backup** and choose "Save to Files" (iCloud Drive). The app reminds you if it has been 30 days.
4. To move to a new phone, iPad or computer: open the app there and use **Settings → Restore from a backup file**. Each device keeps its own copy; they don't sync on their own.

## For developers

- Vite + React + TypeScript. Dexie for IndexedDB, jsPDF for invoices, fflate for backup zips.
- `npm run dev` to run locally, `npm test` for unit tests, `npm run build` for the static site in `dist/`.
- `sw/sw.js` is the offline service worker. The build fills in the exact file list (see `vite.config.ts`).
- Money is stored in cents. Rates and prices are copied onto each entry, so changing a rate never changes past work. Items on an invoice are locked until that invoice is deleted.
- Markup lookup: a price typed for one item, then this job's category markup, then this job's markup, then the category default, then the overall default.
- Pushing to `main` builds and publishes to GitHub Pages through `.github/workflows/deploy.yml` (Settings → Pages → Source: GitHub Actions).
