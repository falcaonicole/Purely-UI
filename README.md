# Purely Web Extension

Purely reads product labels from Blinkit, Zepto and Amazon India. The popup shows a product summary and ingredient analysis. Select an ingredient for its usage, risks, associated diseases, studies and last analysis date. Open **Workspace** for settings and saved pages. The side panel and dashboard let you search, annotate, pin, export and delete saved pages.

## Local development

Use Node.js 22.13 or later. Run `npm ci` to install the locked dependencies and generate WXT types. Run `npm run postinstall` to refresh those types after adding an entry point or public script.

The [analysis API](src/docs/api.md) defaults to `http://127.0.0.1:8000`. To use a different backend, set `VITE_API_BASE_URL` in `.env` and rebuild. Reload the extension after changing the backend so the browser picks up the new host permission.

- `npm run dev:chrome` starts development mode.
- `npm run build:chrome` creates `.output/chrome-mv3`. Load this folder as an unpacked extension in Chrome.
- `npm run build:safari` creates `.output/safari-mv2`. Safari opens the workspace in a tab. The native Chrome side panel manifest entry is omitted.
- `npm run safari:xcode` uses the Xcode converter on macOS. The converter can overwrite an existing generated project.

## Data flow and permissions

The content script runs on the supported storefront hosts, including listings where a click may navigate to a product without a page reload. It automatically extracts product pages, and the background process validates the result against the originating tab. Product extraction is independent of the metadata setting.

On other sites the extension can save the browser tab title and URL. With metadata enabled, the extension requests the page title and description when displaying the current page. It uses temporary active-tab access where available. Chrome uses the scripting permission for this one-time read. If injection is unavailable, the tab title and URL still work.

The background process registers a client with `POST /v1/clients` and reuses its token for up to 24 hours. After a successful automatic or manual extraction, it sends the flat product JSON shown in the popup to `POST /v1/analyse`. Workspace notes, URLs and browser settings stay out of the request. Local capture still works if the backend is offline. Expand the store’s product details below the report and choose **Re-extract Details** to resubmit a product.

The extension keeps the token and each tab’s analysis state in local storage. If the submission returns HTTP 200, the popup uses that result immediately and skips polling. Only an HTTP 202 submission schedules a browser alarm to check `GET /v1/analyse/{jobId}?requestId={requestId}` every 30 seconds while the original tab stays on the same product. Checks continue when the popup is closed or another tab is active. Transient errors are retried on the next alarm.

An HTTP 200 response with `complete` or `partial` saves the report fields used by the popup. A `failed` response stops polling and offers a retry. The popup updates when results arrive. Navigating to another product, closing the tab or deleting the saved product removes its analysis. Re-extracting replaces the previous job for that tab.

Product caches and workspace entries are local. Browser sync storage holds settings. Treat exported JSON as private because it includes saved URLs, notes, fields and settings.

- New entries put extracted fields in `product.fields`. User notes have a separate 2,000-character limit. Existing notes are preserved, including any product JSON saved by previous versions.
- Repeated captures of a product use the marketplace and product ID to match entries. Pinned state and notes survive extraction.
- Workspace and cache changes share a Web Lock and use one local storage batch per capture. Without Web Locks, writes are serialized only within the current extension context.
- Deleting a product removes its cache entry when no other workspace item links to it. Confirming Clear removes all items and product caches. The extension does not automatically evict older items.
- The toolbar opens the popup. The shortcut preference highlights a button in the popup. The page badge is optional and appears on supported product pages.

## Verification

Run `npm run typecheck`, `npm run lint`, `npm test` and both browser builds. Vitest uses DOM fixtures and simulated browser APIs. Before distribution, also check the installed builds against current storefronts.

1. Visit each store directly and through a listing. Confirm the popup name, ingredients and product ID match after switching products quickly.
2. Add a note and pin a product. Re-extract, reopen the dashboard and check the note, pin, search and exported fields.
3. Toggle metadata capture on an unrelated page and the badge on a product page. Verify that the Safari workspace tab keeps the originating page as its context.
4. With a disposable profile, delete a product and verify that the popup no longer displays its cached fields.
