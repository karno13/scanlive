# BookFlip — working brief for coding agents

Everything needed to start a task without re-asking. Read this, then the one file the task touches.
UI text, docs and changelog are **Polish**; code, comments and commit messages are English.

## Settled — do not re-ask or re-propose

Since 2026-11-21 the owner wants the agent team to think freely (`docs/AGENT-TEAM.md`, „Filozofia zespołu”): any item below may be challenged with arguments, and alternatives are welcome (see the free-hand note right below for what may be changed).

**Free hand (owner, 2026-11-21):** the owner explicitly allows changing the project substantially, including the items below, without asking each time; the labels feature stays (do not remove it). What stays fixed are the safety rules (owner's data and database, marketplace gate and CAPTCHA, existing migrations, no push or merge without being asked). A change of a settled item is recorded here and in `docs/PRODUCT-DIRECTION.md` in the same commit.

- **What it is:** a local Windows app for one person (the owner). Node (no framework, no bundler, no runtime dependencies) + `node:sqlite` + vanilla ES-module frontend, opened at `http://127.0.0.1:4317`. Not a service: no multi-user, hosting, accounts or cloud.
- **Purpose and focus:** find and buy used fantasy and science-fiction books — for the owner's collection and, later, resale on Vinted (Vinted prices are the reference; Polish editions only by default). Niche plus chosen titles, not whole authors (measured 2026-11-27). Since 2026-11-29 the catalogue keeps only fantasy and SF (`genre-focus.mjs`, reversible; the owner's restore wins). Direction and its history: `docs/PRODUCT-DIRECTION.md`.
- **Two modes (since 2026-11-28):** „Mój” is the collector module „Kolekcja” (`collector*.mjs`, `app/views/collector.js`) — the current main line of work; collector features (copies, completeness, reading) are wanted there, the owner asked for „najlepszy na rynku”. „Piaskownica” is the whole market app: scanner, queue, catalogue, labels, series canon, deals, market, sniper, Odkrywca, Łowca.
- **Parked:** the selling side and trading — profit, costs, fees, ledger, listing drafts, sale-chance calibration (owner, 23.11 and 26.11). Hidden behind `body.trading-mode` (localStorage `bookflip.tradingMode=1`). Deals compare a price with the edition valuation or with a price the owner named („Kupuję do”, volume price alarm), never costs or profit; the stock register keeps states and dates, no amounts.
- **Browser extension writes (2026-12-01, owner's free hand, approved by the coordinator):** since 0.8.0 the extension may write, but only through one exact route, `POST /api/extension/action` ("Ustaw Kupuję do", "Kupione — w drodze"), only with the pairing token from `npm run extension-token` (SHA-256 in `app_preferences`, header `X-BookFlip-Token`, read only by `background.js`) and only for a certain match (the offer's match or a checksum-valid ISBN, never a title). Everything else stays GET. Rules in `docs/FEATURE-NOTES.md`.
- **Labels stay** (owner, 2026-11-21): „Etykiety” are the owner's manual collections in the sandbox; organisation only, never ISBN evidence.
- **Feature invariants** (what each module may and may not do, owner requests, measured numbers): `docs/FEATURE-NOTES.md` — read the section of the area you touch, update it when the feature changes.
- **Sources:** Allegro, OLX and Dedalus (since 2026-11-17) have no legal access (`docs/SOURCES-ACCESS-2026-11.md`) — they are not scanned and that is not a bug. Never work around CAPTCHA or blocks; every marketplace request goes through `marketplace-gate.mjs`.
- **Maintenance goal:** future work must stay simple and cheap — small files per area, a fast `verify`, behaviour tests, no new dependencies or tooling without a clear saving.
- **Git:** remote `origin` = GitHub `karno13/scanlive`, private since 2026-12-02 and the only GitHub repo of the project (owner's order: one repo, one branch `main`; the other repos and branches were deleted, the history before 2026-11-07 is no longer kept). Database copies go to that repo only as release assets (`db-YYYY-MM-DD`, gzipped backup), never as committed files; README „Przeniesienie na inny komputer”. Push only when the owner asks. Workflows run only on push to `main`, on pull requests or by hand; `npm run verify` is the check. No configured git identity: commit with `-c user.name=… -c user.email=…` taken from `git log -1 --format='%an %ae'`.

## How to work

- Local continuous agent-team workflow: `docs/AGENT-TEAM.md`; specialist subagents live in `.claude/agents/`; they exchange questions, hand-offs and findings through `docs/TABLICA-ZESPOLU.md` (read before work, appended after). The coordinator remains the main Claude Code session; keep delegation bounded and preserve all safety rules below.
- Work autonomously: choose sensible defaults, implement, verify, report at the end. Do not stop for confirmation between steps of an agreed task.
- Ask first only before: deleting or overwriting the owner's data, touching the live database, anything outside this repository, removing a feature.
- Stay on the current branch; commit each finished, verified step (short English message).
- Done means: `npm run verify` passes, the change has a `CHANGELOG.md` entry if the owner can see it, and the docs listed under “Keep in sync” are updated.
- Report in Polish, with real numbers and what was not checked.

## Commands

- **`npm run verify`** (~35 s): lint, typecheck, `format:check`, tests — stops at the first failure. `npm install` once; never commit a `package-lock.json`.
- `npm test` — all tests on an isolated temp data dir (never the owner's DB). One file: `npm test -- test/rejected-offers.test.mjs`.
- `npm run lint` (`no-undef`; globals listed by hand in `eslint.config.mjs`) · `npm run typecheck` (files starting with `// @ts-check`, each listed in `tsconfig.typecheck.json` — a test enforces it) · `npm run format` (Prettier; `app/**/*.js` and HTML are not formatted because tests read their text).
- Run the app for a check without the owner's data: `node --import ./scripts/isolated-runtime.mjs src/local-app.mjs --no-open` with `BOOKFLIP_LOCAL_PORT` other than 4317 (empty database). On real data, work on a copy: `node scripts/backup-catalog.mjs <tmp>/copy.sqlite`, then `BOOKFLIP_CATALOG_DB=<tmp>/copy.sqlite`; delete the copy afterwards.
- UI smoke (Edge instead of Chromium, which cannot be downloaded here: `BOOKFLIP_BROWSER_CHANNEL=msedge`): `node scripts/browser-smoke.mjs` (once: `npm install --no-save --no-package-lock playwright@1.55.1` and `npx playwright install chromium`).
- CSS: `node scripts/css-snapshot.mjs <port> <dir> --verify` compares computed styles of every view and state for HEAD against the working tree (command in the script header; full run ~1.5 h — use `--only <regex>` for the area you changed).
- Shell: Git Bash / PowerShell on Windows; **no Python** — helper scripts in Node. Put text with backticks or `$` into a file, not into a shell-quoted `node -e`.

## Where things are

One line per file: `docs/REPOSITORY-MAP.md`. Database: `docs/SCHEMA.sql` (generated; read it instead of the migrations). Env vars: the table in `PRODUCTION-CATALOG.md`.

- Server code lives in `src/` (since 2026-11-30): a module named in this file without a folder is `src/<name>`, routes are `src/routes/`, metadata adapters `src/metadata-sources/`. Outside `src/`: `app/` (frontend), `test/`, `scripts/`, `migrations/`, `extension/` (browser extension), `fixtures/`.
- `local-app.mjs` — HTTP server: dispatcher, static files, process start, and the routes that need the running scan's state (`/api/search`, `/api/today`, `/api/events`).
- `routes/<area>-routes.mjs` (image, review, catalog, offer, source) — the other routes; `api-routes.mjs` — one-line JSON routes whose handler returns the result.
- `scan-engine.mjs` — the scan (`searchOffers`, `searchAndStore`); `marketplaces.mjs` — source adapters and `readSourceHtml`; `local-scan.mjs` — the list of sources (`localSourceHosts`).
- `offer-ingest.mjs` — the only way scanned offers are saved (`ScannedOffer`, one shape); `sqlite-single-store.mjs` — the scan write.
- `catalog-resolver.mjs` + `identification-worker.mjs` — ISBN → edition; `metadata-sources/*` — BN, Open Library, e-ISBN, Google Books adapters.
- `background-jobs.mjs` — `schedule*` jobs after each identification pass; `startup-jobs.mjs` — data repairs at start.
- `catalog-api.mjs` — read models for lists (works, offers, groups); `review-queue.mjs` — review queue (jobs, buckets, sure plan, decisions); `sqlite-catalog-repository.mjs` — writes.
- `app-runtime.mjs` — the open catalogue (`getProductionCatalog`), `send` / `readJson`, event log, history write lock.
- Frontend: `app/index.html`, `app/app.js` (shell, tabs, wiring), `app/views/<area>.js`, `app/core/*`, `app/styles/*.css`.
- Tests: `test/` (server), next to the module in `app/` (frontend units), `scripts/*.test.mjs`.

## Recipes

- **API route.** Result is plain JSON from the repository → one line in `apiRoutes` (`api-routes.mjs`): `.add('GET', '/api/x/:id', ({ repo, input, params }) => fn(repo, params.id))`; throw `Object.assign(Error('CODE'), { statusCode: 400 })` for errors. Needs the request, a status other than 200 or a stream → `routes/<area>-routes.mjs`: `.add(method, path, async ({ catalog, request, response, url, params }) => …)`; naming `catalog` gives the open catalogue or ends the request with 503. No two routes may match the same request (the order of tables is not a tie-breaker). Test over HTTP with `createLocalAppServer({ catalogProvider })`.
- **Schema change.** New file `migrations/NNN_name.sql` with the next number (last: 161); existing migrations are immutable (checksums are stored in user databases). The owner starts the app from this working tree, so a migration file applies to the owner's database as soon as it exists on disk, even uncommitted: write it in its final form, never edit it afterwards (2026-11-27: a draft of 152 stopped the owner's app with `MIGRATION_CHECKSUM_MISMATCH`; `REBUILDABLE_DRAFTS` in `catalog-migrations.mjs` repairs only that one). Then `node scripts/dump-schema.mjs`. Data fix for existing rows → a one-time job in `startup-jobs.mjs` via `runOnce(repository, 'key_v1', job)`; bump the key's version when the rule changes.
- **Background job.** A `schedule*` function in `background-jobs.mjs` (one run at a time, own pacing, pause a source that blocked it), called from `scheduleCatalogResolution`; an env switch `BOOKFLIP_X=0` in the `PRODUCTION-CATALOG.md` table and, if it reads the network, a default-off line in `scripts/isolated-runtime.mjs`.
- **Automatic decision.** Must be reversible and visible in „Ostatnie decyzje”: write a `review_decisions` row with a `created_by` marker; never change manual assignments or sets; an undone decision is not repeated.
- **Source.** Host in `localSourceHosts` (`local-scan.mjs`), search URL and parser in `marketplaces.mjs`, a captured page in `fixtures/marketplaces/` with a test; requests only through `readSourceHtml` (the gate). Detail-page facts: `source-details.mjs`. A shop read by category (no search) is one entry in `ANTIQUARIAN_SOURCES` (`antiquarian-sources.mjs`): category paths, page URL / page number, card marker, parser; the scan reads it once and matches phrases afterwards.
- **Metadata source.** Adapter in `metadata-sources/` returning the shape of `metadata-record.mjs`, wired in `catalog-production.mjs`; BN stays first, others are asked only after BN's `not_found`.
- **View or UI change.** `app/styles/design.css` is the last stylesheet and overrides earlier ones (floating sidebar, pill buttons, gradient hero, deal/market card grids, switches): to change how those look, edit it there; an edit to the older rule of the same selector has no effect. Markup in `app/index.html`, logic in `app/views/<area>.js`, wiring in `app/app.js`, requests through `app/core/api.js`, HTML through `escapeHtml` (`app/core/formatters.js`). Styles: edit the existing rule of the selector in its area file (`app/styles/`, cascade order = link order in `index.html`; one rule per selector and context; colours only as tokens from `tokens.css`); a rule that must come after a later file sits there under a `/* Z obszaru „…” … */` note. Then `browser-smoke` and, for CSS, `css-snapshot --only`.
- **New module.** In `src/` next to its area's files (routes in `src/routes/`), a row in `docs/REPOSITORY-MAP.md`, `// @ts-check` on the first line plus an entry in `tsconfig.typecheck.json` when it type-checks cleanly, a test in `test/`.
- **Test.** Behaviour, not source text: call the function or the HTTP route on `new SqliteCatalogRepository(':memory:')` / `createProductionCatalog({ databasePath: ':memory:' })`. No network: inject `fetcher` / `search`.

## Rules

- Never touch the owner's live database or `%LOCALAPPDATA%\BookFlip\data` (reading it through `scripts/backup-catalog.mjs` is the only allowed contact). Since 2026-11-22 (owner's order) the project has its own working copy of it, `data/bookflip-catalog.sqlite` (gitignored; a snapshot taken 2026-11-22, refreshed only by a new backup, never written back): agents may run, migrate and measure on this copy (`BOOKFLIP_CATALOG_DB=<repo>\data\bookflip-catalog.sqlite`, a port other than 4317); tests still use isolated temp data.
- Manual assignments and sets always win over automation.
- ISBN evidence only — no assignment from title similarity alone; a title proposal only fills the ISBN field.
- Offer prices are integer grosze (`offers.current_price`, `offer_price_history.price`); a price of 10 000 zł or more is treated as unknown. Trading and buyback amounts are złoty.
- No request path that bypasses `marketplace-gate.mjs`; provider rate limits stay.

## Keep in sync

| Change                       | Update                                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Anything the owner can see   | Numbered entry at the top of `CHANGELOG.md` (Polish, a few lines, „**Błąd:**” for fixes, real numbers when measured) |
| New, renamed or removed file | `docs/REPOSITORY-MAP.md`                                                                                             |
| Migration                    | `node scripts/dump-schema.mjs`; the “last: NNN” number above                                                         |
| Env var                      | Table „Konfiguracja” in `PRODUCTION-CATALOG.md` (the only list)                                                      |
| How to run, back up, restore | `README.md`                                                                                                          |
| Feature behaviour or limits  | Its bullet in `docs/FEATURE-NOTES.md`                                                                                |
| A settled decision changed   | The first section of this file and `docs/PRODUCT-DIRECTION.md`                                                       |

Other docs: `docs/DATA-MIGRATION.md` (updating, migrations, legacy tools), `docs/TAILSCALE.md` (phone access). `docs/archive/` is history — never a source of current rules. `test/documentation-current.test.mjs` pins a few phrases of README, `PRODUCTION-CATALOG.md` and `DATA-MIGRATION.md`.

## Open items (known, not decided)

- 24 test files still read the source text of `app/` files; replacing them needs a DOM harness.
- 38 backend modules (`src/`, `src/routes/`, `src/metadata-sources/`) have no `// @ts-check` yet (mostly default-parameter typing).
- `css-snapshot --verify` on a copy of the real data (2026-11-22, `--only catalog`) showed differences in every state between two captures of the same CSS (list lengths, sizes, `--cover-hue`), so it gave no verdict; on real data it needs stable rendering first (fixed clock, deterministic lists) — until then run it on a small seeded database.
