# Purely Web Extension

Purely reads product labels from Blinkit, Zepto and Amazon India. The popup shows a product summary and ingredient analysis. Select an ingredient for its usage, risks, associated diseases, studies and last analysis date. Open **Workspace** for settings and saved pages. The side panel and dashboard let you search, annotate, pin, export and delete saved pages.

## Set up on a new computer

### 1. Install the prerequisites

- Install [Git](https://git-scm.com/downloads) and make sure you have access to the GitHub repository.
- Install [Node.js](https://nodejs.org/en/download) with npm. Node.js 24 is recommended. Node.js 22.x also works from 22.13.0 onward. A lint dependency excludes Node.js 23.
- Install Google Chrome for the Chrome workflow, or use Safari on macOS. The build targets Chrome 120+ and Safari 16+.

Open a terminal or Windows PowerShell and check that all three commands print version numbers.

```sh
git --version
node --version
npm --version
```

### 2. Clone the extension

Clone **`feature/dev_nicole`** to get the extension source and `package.json`.

```sh
git clone --branch feature/dev_nicole https://github.com/falcaonicole/Purely-UI.git
cd Purely-UI
```

If you already cloned `main`, run `git fetch origin` and then `git switch feature/dev_nicole` inside `Purely-UI`. Run all remaining commands from this folder.

### 3. Configure the analysis API

Copy [`.env.example`](.env.example) to `.env` once using the command for your system.

**macOS or Linux**

```sh
cp .env.example .env
```

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

**Product capture and Workspace work without a backend.** Leave the defaults in place to try them. Ingredient reports require a separate service that implements the [analysis API](src/docs/api.md). This repository contains the extension only.

- If the API runs on the new computer, start it separately and keep `VITE_API_BASE_URL="http://127.0.0.1:8000"` in `.env`.
- If it runs elsewhere, set `VITE_API_BASE_URL` to the service's reachable base URL. Omit `/v1` because the extension adds it. The address `127.0.0.1` always refers to the computer running the browser.

The extension registers its own client. Keep secrets out of `VITE_*` variables because they are bundled into the extension. After changing the API URL, restart development mode or rebuild, then reload the extension to update its host permission.

### 4. Install dependencies

```sh
npm ci
```

This installs the versions in `package-lock.json` and runs `wxt prepare` automatically to generate types in `.wxt/`. You can now [run in Chrome](#run-in-chrome) or [run in Safari](#run-in-safari-on-macos).

## Run in Chrome

Choose one of the following workflows. Purely runs from the browser's **Extensions** menu under **yoursPurely**.

### Development with live updates

```sh
npm run dev:chrome
```

Keep the terminal running. WXT starts a development server and tries to open Chrome with the extension loaded. If **yoursPurely** is missing, follow the manual loading steps below using `.output/chrome-mv3-dev`. Press `Ctrl+C` to stop the server.

### Standalone build

```sh
npm run build:chrome
```

This creates `.output/chrome-mv3`. The build runs without a development server. After editing the code, repeat the build and click **Reload** on the extension at `chrome://extensions`.

### Load the extension manually

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the folder containing `manifest.json` for your workflow. Use `.output/chrome-mv3` for the standalone build or `.output/chrome-mv3-dev` for development.
3. Open Chrome's **Extensions** menu and pin **yoursPurely** for easy access. Refresh any product tabs that were already open.

If `.output` is hidden in the folder picker, press `Cmd+Shift+.` on macOS or `Ctrl+H` on Linux. See [Chrome's local installation guide](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) for screenshots.

## Run in Safari on macOS

For a temporary installation, build the Safari extension first.

```sh
npm run build:safari
```

1. In **Safari → Settings → Advanced**, enable **Show features for web developers**.
2. In **Settings → Developer**, choose **Add Temporary Extension**, follow the prompt and select `.output/safari-mv2`. Press `Cmd+Shift+.` to show hidden folders.
3. In **Settings → Extensions**, enable **yoursPurely** and grant access to the storefront you want to test.

If your Safari version lacks **Add Temporary Extension**, use the Xcode workflow below. Safari opens Workspace in a tab, so the WXT warning about omitting the side panel is expected.

### Install through Xcode

Install Xcode, open it once to finish setup and make sure its command line tools are available. **Back up any changes in `safari-xcode/` first.** The [conversion script](scripts/build-safari.sh) rebuilds the extension and can overwrite the generated project.

```sh
npm run safari:xcode
open "safari-xcode/Purely UI/Purely UI.xcodeproj"
```

Select the macOS app scheme and choose **Product → Run**. Enable **yoursPurely** in **Safari → Settings → Extensions**. For unsigned local builds, follow [Apple's instructions for running a Safari web extension](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

## Check your installation

1. Open a packaged food product on [Blinkit](https://blinkit.com/), [Zepto](https://www.zepto.com/) or [Amazon India](https://www.amazon.in/). Wait for the product details to load.
2. Click **yoursPurely** and expand the store's product details. Check that the name and label fields match the page. If capture hasn't started, select **Extract Now**.
3. Open **Workspace → Dashboard** and confirm that the product was saved.
4. If you configured the API, check for an ingredient report in the popup. If you see **Analysis unavailable**, check the API address and service, then select **Try again**.

## Development commands

| Command                                    | Purpose                                                                                    |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `npx wxt prepare` or `npm run postinstall` | Regenerate missing WXT types or refresh them after adding an entry point or public script. |
| `npm run typecheck`                        | Check TypeScript without emitting files.                                                   |
| `npm run lint`                             | Run ESLint.                                                                                |
| `npm test`                                 | Run the test suite once.                                                                   |
| `npm run test:watch`                       | Rerun tests as files change.                                                               |
| `npm run dev:chrome`                       | Start Chrome development mode.                                                             |
| `npm run build:chrome`                     | Build the standalone Chrome extension.                                                     |
| `npm run build:safari`                     | Build the Safari extension.                                                                |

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
