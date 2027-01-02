# Running on Replit

- Keep the existing single-file HTML/CSS/JavaScript structure.
- Click Run to launch the `Start application` workflow (`npm run dev`).
- The command builds `index.html` from `src/npi-projects.html`, then runs
  `server.js` on `0.0.0.0:5000`. The server serves the app and the authenticated
  API backed by Replit PostgreSQL.
- Make UI changes in `src/npi-projects.html` and API changes in `server.js`,
  then restart Run to rebuild.
- `npm run build` rebuilds only; `npm start` serves the existing build.
- PostgreSQL schema is defined in `db/schema.sql` and is applied to the
  development database through the Replit database workflow. Do not add
  startup-time DDL or production migration scripts.
- The app uses the `DATABASE_URL` runtime variable. Do not request or set it.
- The Node server uses the built-in crypto module for password hashing and
  random, HttpOnly session cookies; `pg` is its only application dependency.
- On an uninitialized database, the Arabic first-run screen creates the general
  manager only with the owner secret `BOOTSTRAP_OWNER_TOKEN`. No demo data is
  automatically loaded. Without that secret, setup fails closed.

## Owner-only first setup

- The owner must generate a cryptographically random token (at least 32 bytes,
  represented as 64 hexadecimal characters) privately and store it as the
  `BOOTSTRAP_OWNER_TOKEN` secret in the environment running the app. Never put
  its value in source code, chat, URLs, or browser storage.
- The existing `NPI_SETUP_TOKEN` name remains supported when
  `BOOTSTRAP_OWNER_TOKEN` is absent. Configure only one; remove either name
  after setup. Missing/short secrets disable setup with HTTP 503. Never reuse
  `SESSION_SECRET` or database credentials. Existing sign-in does not depend
  on the setup secret; a reset database still requires owner authorization.
- Restart the server after setting the secret, open the setup page over HTTPS,
  and enter the same token in the masked owner-code field. This is separate
  from the new general manager's password.
- The token is sent only in a request header and is checked before accepting
  account details or a browser snapshot. Existing accounts always close setup;
  the transaction lock prevents concurrent requests creating two first admins.
- After successful setup, remove the bootstrap secret and restart the server.
  Keeping or changing the secret cannot reopen an initialized installation.
- `node --test tests/bootstrap-owner.test.js` checks the setup boundary with
  isolated database doubles; it does not modify company records.
  `node tests/bootstrap-owner.browser.js` checks the setup form at desktop and
  phone sizes with intercepted API responses and no company-data changes.

## Data and access

- On Replit (HTTP), authentication and data use the server and shared
  PostgreSQL database. Permissions are enforced by the server for reads and
  writes, including project assignment and financial-data redaction.
- `file://` still uses the original localStorage mode for offline preview and
  existing browser tests. That mode is not suitable for shared or secure use;
  a fresh local-only browser shows login and cannot create an account itself.
- First-run setup can import the current browser's `npi-local-v1` snapshot once.
  Import copies the records; the browser's original localStorage copy is left
  untouched. Local password hashes are upgraded to scrypt when those users
  first sign in.
- Preserve `npi-local-v1` until the shared records have been checked. Exports
  from other browsers should be reviewed and reconciled separately.
- Uploaded documents remain unavailable in this hosting mode without a separate
  storage integration.

## AI assistant (chat + voice)

- Enabled when the `ANTHROPIC_API_KEY` secret is set (restart after adding it).
  Optional: `AI_MODEL` (default `claude-sonnet-5-5`), `AI_MAX_REQUESTS_PER_10MIN`
  (default 120 per user, per server instance), `ANTHROPIC_BASE_URL` (tests only).
- `GET /api/ai/status` reports whether it is enabled. `POST /api/ai/chat` requires a
  signed-in session and same-origin request, validates the conversation shape
  (roles, block types, image types/sizes, tool definitions), stamps the real account
  into the system prompt and relays to the Anthropic Messages API. The key never
  reaches the browser.
- The relay performs no writes. The browser runs the model's tools: read tools use
  the user's already-filtered data; write tools only add steps to a plan. After the
  user approves the bullet summary, each step runs through the same UI actions as
  the buttons, so every write still goes through `/api/data` permission checks.
- Voice uses the browser's Web Speech API (`ar-SA`); the page's Permissions-Policy
  now allows `microphone=(self)`. No audio is uploaded to this server.
- `node tests/ai-server.browser.js` (with `TEST_DATABASE_URL` pointing at an empty
  database with `db/schema.sql` applied) runs the real server against a scripted
  Anthropic stand-in: voice → plan → approval → server-side writes, permission
  refusals, forged writes, and upstream errors.
- Demo seed note: the seed's `gm` username is shorter than the server's 3-character
  minimum, so it is not imported; the owner setup account becomes the GM.
- The optional demo seed is served at `/seed/seed.json`; see README.md for the
  manual import procedure. Do not use demo credentials for real company data.
- The web server deliberately serves only the app and optional demo seed, not
  repository files, configuration, or directory listings.

## Publishing

- Keep the existing Autoscale publishing target.
- Build command: `npm run build:publish`. This performs a clean install of
  production dependencies from the lockfile before building the HTML. Do not
  rely on the workspace's `node_modules` being included in a published image.
- Run command: `npm start`.
- Keep `node_modules/` ignored by Git, but not by `.replitignore`: publishing
  needs the production dependencies installed by the build.
- Apply `db/schema.sql` to development before publishing schema changes;
  Publish handles the development-to-production schema migration. Never add
  production DDL to the build command or server startup.
- The server listens on `0.0.0.0:5000`, matching the configured public port.
- Do not use an editor's single-file run command (`bash $file`) for publishing:
  it does not launch the application server.
- Publishing configuration changes take effect only after publishing again.

## Workflow permissions (server)

- `projects.create` (new): add leads, opportunities and projects and run lead
  negotiation. Default for GM, admin, projects manager and finance manager.
  Roles saved before this permission existed get it from their role default
  (role definitions now record the permission list they were saved with).
- New projects are authorised by `projects.create` and may only start at the
  `lead` or `study` stage. (Previously the "can see this project" check ran
  first and rejected every new project, so no one could add a lead/opportunity.)
- Roles that can see a project but not edit it (e.g. store) may only append to
  its activity log; any other change is still rejected.
- Users without `see.money` create receipts/stock movements without prices; the
  server fills them from the purchase order (or the item's reference cost) so
  supplier invoices and payments have the right values.
- `npm run test:server` runs the full cycle (`t7-server.browser.js`, 73 checks)
  and alternative paths (`t9-server.browser.js`, 45 checks) against the real
  server, logging in through the login screen for every hand-off. Each needs
  `TEST_DATABASE_URL` pointing at an empty database with `db/schema.sql`.

## Tests

Run `npm run test:release` before publishing. It requires Node/npm, Python 3,
and PostgreSQL tools (`initdb`, `pg_ctl`, `psql`) on PATH, as a non-root user.
It builds a disposable release with production-only dependencies and starts
`npm start` against its own temporary PostgreSQL cluster (private Unix socket,
no TCP listener). It ignores existing database credentials and secrets, checks
`/` and `/api/session`, verifies missing-table diagnostics, and removes the
temporary release/database afterward. It never applies DDL to development or
production. Missing schema is reported as HTTP 503 with
`DATABASE_SCHEMA_MISSING`; server logs point to the normal schema migration.
The release check also exercises login throttling across two server processes,
restart persistence, parallel guesses, expiration, cleanup and fail-closed behavior.

Login protection uses PostgreSQL, not process memory or forwarded IP headers.
Each account allows five attempts; the fifth starts a 60-second lockout.
Attempts are reserved atomically before password verification, so concurrent
guesses count toward the limit. A successful login clears its reservation only
if no later attempt has arrived. Partial failures expire after 60 seconds.
Unknown usernames share one separate bucket; storage is bounded to one row per
account plus one unknown bucket, with expired entries cleaned on login requests.

The repository's existing Playwright tests are under `tests/`. `npm test` runs
the imported test suite; its scripts may require adapting their original paths
and browser executable assumptions before they can run on Replit.

## Material sales to outside buyers (server rules)

- Collection `sales`; no schema change (records live in `npi_records`). New permissions:
  `sales.create` (default: store, GM, admin) and `sales.approve` (default: finance, GM, admin). Roles saved
  before this release receive them through the same "newer permission" fallback as `projects.create`.
- Read: holders of either permission, or `view.finance` + `see.money`. Users without `see.money` get the
  record with every amount removed, and any price they send on create is dropped.
- Create: `sales.create`, status `fin`, own user id, at least one line, no invoice fields.
- While `fin` / `rejected`: the preparer side may edit, resubmit or cancel; `sales.approve` + `see.money` may
  reject (reason required) or invoice. Invoicing requires unchanged buyer and quantities, a unique invoice
  number, SAR/JOD/USD with a rate, `local` (15%) or `export` (0%), a price on every line, totals that add up,
  and stock moves already written for every line.
- Stock moves of kind `sale` (`MAIN` → `SALE`) are accepted only from `sales.approve`, only for a sale still
  in `fin`, never above the requested quantity, and never above the main-store balance.
- After invoicing only one new payment at a time may be appended, never above the total; a paid invoice is closed.
- In server mode PDF and Excel files download straight from the browser (blob download).
- `node tests/t12-server.browser.js` (with `TEST_DATABASE_URL`) covers these rules against the real server.

## Three run modes (decided once at start-up)

- **Server** (Replit, any normal web host): Node + PostgreSQL, `/api/*`, server-side permissions.
- **Hosted Claude artifact** (`window.claude.use` exists): no `/api` calls; storage, downloads, the assistant
  and dictation come from the viewer's capabilities. The page must check this first, otherwise it would
  try to reach a server that is not there. `tests/t13.js` simulates it.
- **Local preview** (`file://`, or `?e2e=1` under automation): `localStorage` only.

## Company master data (users, items, suppliers)

- Source of truth: `seed/company.json` (from `seed/company-data.xlsx`). `npm run dev` and `npm run build`
  run `tools/sync-company.py`, which copies it into `src/npi-projects.html` between the `COMPANY_DATA`
  markers. Edit the JSON, restart, done. No passwords live in the repository.
- Nothing is inserted automatically. A user holding `admin.users`, `items.manage` and `suppliers.manage`
  (GM / admin) gets a dashboard notice and a card in Settings → Data; the action adds only what is missing
  (matched by id, username or name for users; id, code or name for items; id or name for suppliers).
- It uses the ordinary `PUT /api/data/...` calls, so the server's permission checks and audit apply and no
  new endpoint exists. Users are created with a random temporary password (`mustChange`), shown once in
  the browser; the server only ever stores the scrypt hash.
- `node tests/t14-server.browser.js` (with `TEST_DATABASE_URL`) covers it on an empty database.


## Review of December 2026 (server rules)

- **Stock integrity** (`stockRuleError` in `server.js`, checked on every `PUT /api/data/...` after the permission
  check; refusals are HTTP 409 with an Arabic reason):
  - an issue from the main warehouse must belong to an approved / partially issued material request, and the total
    issued per line can never exceed the requested quantity; without a request only site-to-site transfers exist;
  - a stock move of kind `issue` / `transfer` must mirror an open (`sent`) issue and cannot be recorded twice;
  - no move may take the main warehouse or a site below zero; returns are limited to what was not consumed;
  - balances that were already negative (old data) are brought to zero by `healNegativeStock()` at start-up and
    after the first-run import: one adjustment move per item/place (`kind: adj`, `auto: true`, `by: system`,
    ref «تصحيح آلي لرصيد سالب») plus an audit entry; it is a no-op once nothing is negative;
  - a work log is refused when the cumulative progress needs more of a material than the site has received
    (consumption = progress of the BOQ lines carrying the item's `boqCode` × the budget quantity).
- **One write at a time**: data writes run through an in-process queue (`serialized`), because each validation reads
  the whole data set. This assumes a single server process (the current Replit deployment).
- **Stock moves and visibility**: a move is readable (and, for the receiving engineer, writable) by whoever can see
  one of its two ends, so a transfer between two sites works for both engineers.
- **Attachments**: `POST /api/files` (signed-in, same origin, raw body, `X-File-Name`, 8 MB) stores the file in
  `npi_records` under the private collection `_file` (base64 in the JSON document; **no schema change**). Type is
  decided by content: JPEG / PNG / GIF / WebP / PDF are served inline; Office, CSV, DWG and similar by extension as
  downloads; everything else (HTML, SVG, scripts) is refused. `GET /_blob/<id>` needs a session; ids are random
  128-bit values. `_file` rows are excluded from `/api/data` and cannot be reached through `/api/data/_file/...`.
- **Plan before the advance**: `setup.earlyPlan` on the project (`gm` → `approved` / `rejected`); the stage moves to
  `planning` without the advance only when approved, and to `execution` only after the advance is recorded.
- No schema change in this release. `node tests/t15-server.browser.js` covers these rules against the real server.

## Actual cost and request date (10 December 2026)

- **No schema change.** Client-side calculation only, plus one server check.
- Material value of a project = for each item, what reached the site minus what left it, priced by
  `movePricer`: the move's own price when it has one, else the weighted average of priced purchase receipts
  (`buyPrices`), else the item's reference cost, else the project's budget price for that item (report rows
  carry `bp` and show «بسعر الموازنة»). Outgoing quantities are valued at the site's own average
  (`siteMaterials`). Moves recorded from now on store `outCost(...)` instead of the item card cost.
- `resLink(budget, line)` decides which work line a non-material budget line follows: the explicit `boqId`,
  `"direct"` = none (the user chose «مصروفات مباشرة»), otherwise the single work line whose kind the line's
  name points to. `actualCost` and `costLines` both use it.
- Material requests have a `date` (YYYY-MM-DD) chosen by the user; `mrDate(m)` falls back to the entry
  day for older requests. The server refuses a malformed or future date (`stockRuleError`).

## QR stamps, client links, overruns, expenses (12 December 2026)

- **No schema change.** Two new record kinds live in `npi_records`: the application collection `approvals`
  (client approval links) and the internal collection `_stamp` (document stamps). Collections whose name
  starts with `_` are never loaded into the application data.
  **Rollback note:** a server build older than this date fails on `/api/data` once `approvals` or `_stamp`
  rows exist. Roll forward, or delete those rows first.
- **QR on every PDF.** `openDoc` builds a stamp (`docStamp`: title, project, contract number, `signersOf`
  = who approved with date and time, `projectTrail` = the project's approvals in order) and asks the
  server for a link: `POST /api/stamps` (signed-in, project visibility checked) stores the snapshot and
  returns a 10-character id. The QR carries `<this server's address>/v/<id>`, so it is generated by the
  deployed server (Replit) and follows the address the user is on. Printing an unchanged document again
  returns the same stamp and counts the reprint. `GET /v/<id>` is public, read-only HTML with no scripts.
  Without a server (Claude preview, local file) the QR carries the approvers as text.
- **Client approval links.** A record in `approvals` whose id is 32 random hex characters; the id is the
  link: `GET /c/<id>` shows the snapshot (`view`) and three choices, `POST /c/<id>` records the answer once
  (name required; a note is required to refuse or ask for a review). Only roles with `projects.all`,
  `see.money` and `view.finance` read or create these records; staff can open or cancel a link, the answer
  (`decision`, `status`) is written only by the public page. Pages send `Referrer-Policy: same-origin` so
  the browser includes `Origin` on the form post (checked) and never leaks the link to another site.
  In preview mode the sheet offers «معاينة صفحة العميل», which records a trial answer.
- **Overruns.** A request may name a work line, a material line, or an item that is not in the budget
  (`kind: "new"`). The approver sets the unit cost, the client price and whether the client is billed.
  On final approval: quantity is added (`over`, `overRes`, or a new budget line flagged `added` and
  `inQuote:false`), so `bCost` grows (`bQty` = quantity + approved overrun); a billed overrun creates a
  claim with `kind:"extra"`, a `PF-` number and its lines (the proforma invoice, `DOCS.proforma`).
  `cTotals(p)` = quotation + approved additions; milestone amounts stay on the original contract.
  Cancelling a proforma keeps the record (`cancelled`, amounts zeroed, originals in `was`).
- **Advance waiver.** `setup.advWaiver` (requested by projects manager, finance or GM; decided by the GM).
  When approved `advOK` is true, the cycle continues, and an unpaid claim (`waived:true`) is created for
  the advance so it stays in the client's dues; collecting that claim sets `setup.advanceReceived`.
- **Expense vouchers.** Each `costs` record has a number (`EXP-YYYY-NNN`), `resId` (a non-material line of
  the project budget, required; enforced by `recordRuleError` on the server), `lineCode` and `lineName`.
  Budget lines carry a company-wide four-digit `code` by category (1xxx materials, 2xxx labour,
  3xxx equipment, 4xxx indirect), assigned by `lineCode` and stored on the next save of the project.
  A line that has vouchers counts them as its actual cost instead of the progress estimate.
  Reports gain the tab «حركات المصروفات حسب بند الموازنة».
- **Material issue date.** `issues.date` is chosen by the storekeeper (not after today, not before the
  request date; checked by the server). `isDate(i)` falls back to the entry day for older records.
- **Tasks.** `tasks()` rows carry `pj` (project), `title` (without the project) and the action. Opened
  tasks are remembered per user in `localStorage` (`npi-seen-<user id>`), so the state is per device.
- Documents shown automatically after an action (`autoDoc`) are skipped under browser automation unless
  `window.__npiAutoDoc` is set; the tests opt in where they check it.

## Contract groups, supplier payables, statistics (12 December 2026, second batch)

- **No schema change.** Everything below is stored in existing collections. One server rule was added:
  only the approvers of the `mreq` step may approve or refuse a waiting material request.
- **Material requests are approved by the general manager.** The default approver of the `mreq` step is
  `gm`; a matrix saved before this date is read as `gm` until the matrix is saved again (flag `mreqGm`).
  The record still uses `status:"pgm"` for "waiting for approval" (kept for old data); labels come from
  `stepWho('mreq')`. The projects manager can raise a request from the project page.
- **Supplier payables by purchase order.** A purchase request carries `terms`
  `{adv, mode: "receipt"|"days"|"inst", days, inst:[{pct,date}]}` (advance %, the rest after receipt,
  after N days of each receipt, or in dated instalments). `poPay(order)` builds the schedule: advance due
  on the order date, receipts from `grns`, payments from executed `spay` records linked by `poId`
  (oldest dues are settled first). Orders saved before terms existed are treated as "after receipt" and
  are never reported late. Finance tab «ذمم الموردين وأوامر الشراء» lists every order (value, received,
  paid, remaining, due now, overdue, next due date) with filters, export and a per-order statement.
  A payment request on an order cannot exceed what is left on it. Late dues appear as finance tasks.
- **Statistics dashboard.** Reports tab «لوحة الإحصاءات» for the general manager, finance and the
  projects manager (same permission as the other reports): twelve figures, value earned against contract
  value per project (click a project for its figures), collections against payments for the last six
  months, actual cost by category, most issued materials and a count of every recorded action.
  Charts are plain HTML/CSS; the two series colours were checked for colour-blind separation.
- **One contract for several projects.** Projects that share a contract carry `gid`, `gname`, `gno`
  (`G-YYYY-NNN`). Each keeps its own study, budget, quotation, plan, progress, claims and PDFs.
  The combined quotation (`DOCS.groupQuote`) goes to the client once every budget is approved; the
  client's acceptance moves all projects to the general manager with one contract text; one approval
  gives them the same contract number. The contract PDF lists the projects and the total; the client
  approval link is one per contract (`approvals.ref = "g:<gid>:<contract no>"`). Finance registers the
  client once: every waiting project is registered with its own cost centre, and the advance is one
  receipt split into a paid claim per project (same for an advance waiver). Later milestones are
  computed on each project's own value and fall due by its own progress. A project added after the
  contract is approved (`annex:true`) goes through its own budget and quotation and is approved as
  `<contract no>-M<n>`; it has its own advance. The client sheet shows client → contract → projects.

## E-mail notifications through Resend (12 December 2026)

- **Secrets / environment** (never in code, never sent to the browser):
  `RESEND_API_KEY` turns the feature on (restart or republish after adding it);
  `MAIL_FROM` sender, e.g. `NPI <notifications@verified-domain>` (default `NPI <onboarding@resend.dev>`,
  Resend's trial sender, which only delivers to the address of the Resend account itself);
  `MAIL_TEST_TO` optional trial address: every message is delivered there and the real recipient is named
  in the subject; `APP_URL` optional address used in links (default: the address the request came through);
  `RESEND_API_URL` is for tests only.
- **What is sent.** When an action creates a task for another user, that user is e-mailed. The browser of
  whoever acted computes the other users' task lists before and after the action with the same rules as
  «مهام بانتظارك» (`allTasks`, run as each user) and reports the new entries to `POST /api/notify`.
  The server sends: only to active users of this system, at the address stored in their account
  (`team.email`), never to the sender, once per task (internal collection `_mail`, 10 minutes), at most 40
  messages an hour per mailbox. Text is escaped; links only open pages of this application.
  The client's answer on an approval link (`POST /c/<id>`) is e-mailed by the server to whoever sent the link.
- **Limits to know.** The message text comes from the signed-in user's browser, so a signed-in user could
  word a notification to a colleague; recipients and addresses cannot be chosen. A message is lost if the
  browser is closed within about a second of the action. Reminders for tasks that become late with time
  (no action by anyone) are not sent.
- **Administration → Users** shows whether e-mail is on, the sender, users without an address, the last
  error returned by Resend, and a «رسالة تجريبية إلى بريدي» button (`POST /api/mail/test`, admin only).
- `GET /api/mail/status` returns `{enabled}` to everyone signed in and the details to administrators.

## Archived projects (12 December 2026)

- **What it is.** A finished project of an earlier year, loaded from the company's yearly sheets. The record is
  a `projects` document with `stage:"closed"` and `arch` = `{key: "<year>|<name>", year, state, note, contract
  (before VAT), est, act, start, end, src, lines:[{name, unit, qty, cost, est, act, cat}], at, by}`. It also
  carries a one-line `quote` (contract value) and `budget.res` (the estimate lines), so contract value and
  estimated cost flow through the usual functions; `costLines`, `actualCost`, `progress` read `arch` directly.
  It has no contract, setup, plan, requests or claims and creates no tasks. Its page is the archive sheet.
- **Import.** Settings → البيانات → «أرشيف المشاريع المنتهية» loads a JSON file (`format: "npi-archive-1"`)
  written by `tools/archive-from-xlsx.py` from the yearly workbooks. Only finished projects are accepted
  (`state` = `delivered` or `finished`); projects under way are refused. The preview shows what is new, what
  will be updated (same year + name) and what carries the name of a running project (left out unless ticked).
  Codes are `ARC-<year>-<nnn>`. Clients are matched by name or created.
  **Data files are never committed**: the repository is public.
- **Who.** Create / update: `data.import` + `projects.all` + `projects.create` + `see.money` (general manager,
  administrator, projects manager, finance). Delete: `admin.org` + `projects.all`. The server refuses an archive
  record that is not closed, that carries a contract, setup or plan, and refuses turning a running project into
  an archive record or reopening an archived one.
- **Reports.** The projects report and the statistics dashboard cover the running projects by default; the
  select «المشاريع الحالية / الأرشيف / الحالية والأرشيف» (`reports.sc`) changes the scope. The projects list has
  an «الأرشيف» chip; archive contract values are shown before VAT. The home page and finance tabs leave the
  archive out.

## Deleting a project (13 December 2026)

- **Who.** `admin.org` + `projects.all` (general manager, administrator). Button «حذف المشروع» on the page of a
  project that is not archived; archived projects keep their own simple delete.
- **Screen.** Lists what is tied to the project and what happens to each. The administrator must choose to delete
  the invoices and vouchers (when there are any), choose what happens to the materials on the site (back to the
  main warehouse, or written off as really used), and type the project number. A JSON copy of the deleted data can
  be downloaded first.
- **What happens** (`POST /api/projects/purge {id, code, returnMaterials}`, one database transaction; the preview
  modes do the same in the browser):
  - deleted: client invoices with their receipts (`claims`), expense vouchers (`costs`), `mreqs`, `issues`,
    `returns`, `dlogs`, `overruns`, `approvals`, `ftasks`, purchase requests not yet ordered, the project's QR
    stamps, and the project itself;
  - kept and detached (`project: ""`, `exProject: {id, code, name}`): purchase orders, their receipts and the
    supplier payments. The company still deals with the supplier and holds the materials;
  - stock: nothing is removed from the ledger. For every item the site still holds, one closing movement is added
    from `P:<id>` to `MAIN` (`kind: "return"`) or to `ADJ` (`kind: "adj"`), `ref: "حذف المشروع <code>"`,
    `purge: <id>`. A transfer still on its way from the site to another project is issued from `MAIN` instead
    (or cancelled with a write-off);
  - `meta/deletedProjects[<id>]` keeps code, name, client, who and when, for the stock history («موقع: … (محذوف)»)
    and an audit entry is written.
- Movements at the site of a deleted project are sent to the browser as plain stock history (they no longer
  belong to a project), so main-warehouse balances stay right for everyone.

## Budgets of a multi-project contract in one screen (13 December 2026)

When one contract covers several projects, the budget preparation screen of any of them shows a tab per project of the
contract (projects still in study or in budget preparation). Each project keeps its own budget lines and work items; a
project can start from the lines of another project of the same contract or from an empty budget, and one save stores
every changed budget. A mistake in one project is reported with its name and nothing is saved. Each budget is still
sent to the general manager for approval on its own. Tests: `tests/t22.js`, `tests/t22-server.browser.js`.

## Reversals and returns for the accountant (13 December 2026)

Finance → «المردودات وعكس السندات». Nothing is deleted or edited: every operation is a mirrored entry with its own
number (`REV-year-nnn`), a date and a reason, and needs the permission `fin.reverse` (finance, general manager and
system administrator by default; it can be given to other roles in Settings → roles).

| Operation | What is stored | Effect |
|---|---|---|
| Reverse an expense voucher | a negative `costs` record on the same budget line (`rev.of`) | the amount returns to the project's budget line |
| Reverse a receipt voucher | a negative entry in the payments of the claim or the material sale | the amount is due from the customer again |
| Reverse a supplier payment | a negative paid `spay` record (or a negative entry in the invoice payments) | the amount is owed to the supplier again |
| Sales return | `sales.returns[]` + `moves` SALE→MAIN (`sale_return`) | quantities back to the main warehouse, invoice reduced; money collected above it can be handed back |
| Purchase return | `grns.returns[]` + `moves` place→SUP (`preturn`) | quantities leave the warehouse or the project site; debit note (order and invoice reduced) or replacement (order reopened) |

The server refuses reversing more than the original, a reversal without a reason or not matching its original, and any
edit or removal of a stored reversal. Tests: `tests/t23.js`, `tests/t23-server.browser.js`.

## A new project for a saved client (13 December 2026)

The projects screen has «مشروع جديد»: the client is chosen from the saved clients and the project starts at the study
stage. The clients screen has the same button on every client and inside the client's card. Prospects are still
registered from the pipeline screen. Test: `tests/t24.js`.

## One submission and one review for the budgets of a multi-project contract (13 December 2026)

- The budget tab of every project of a contract shows «موازنات العقد»: each project's stage, budget status, cost,
  contract value and margin, with the contract total. A project in a budget stage opens on that tab.
- The projects manager sends the budgets of all the projects still in preparation together, and only when every one
  is complete. The general manager gets one task and one review screen with a tab and a budget table per project, and
  decides once: approve all, return all, or approve the rest while returning chosen projects with notes.
- A returned project, or one added later, is sent and approved on its own. A new project for a client who already has
  a multi-project contract asks: join that contract (annex if it is approved) or start a new contract.
- Tests: `tests/t25.js`, `tests/t22.js`, `tests/t22-server.browser.js`.

## Every list and report as a PDF with a QR stamp (13 December 2026)

The export menu of every list has «PDF مع رمز QR»: the rows on screen (search and filters), the filters written under
the title, a totals row for amount columns, and the document's QR stamp with a serial number. The expected cash flows
and the statistics dashboard export to Excel and PDF as well. Lists above 1,200 rows are exported to Excel instead.
Test: `tests/t26.js`.

## Payments on account from clients (13 December 2026)

Finance → «دفعات على الحساب». Money a client pays before or apart from a claim is recorded for a saved client at any
stage (collection `cpay`, code `OA-year-nnn`), with a receipt voucher, and shown in the client's card and in the
payments tab of his projects.

- **Distribution**: earmarked for one or several of the client's projects, or left (in whole or part) as the client's
  balance; it can be changed later, never below what was settled.
- **Settlement**: when a claim is issued the system proposes settling it from the payments on account and the
  accountant confirms or changes the amount; finance also gets a task for every open claim that can be settled. The
  money earmarked for the project is used before the client's free balance. A settlement adds a payment marked `oa` to
  the claim and is not a second receipt.
- **Advance**: when registering the client for a contract, the advance can be settled from his payments on account.
- **Refund**: the free balance can be handed back with a reason (listed with the reversals).
- Recording, distributing, settling and refunding are for finance only (enforced by the server, with the amount
  checks). Deleting a project returns what was earmarked for it to the client's balance.
- Tests: `tests/t27.js`, `tests/t27-server.browser.js`.

## Material requests go to the projects manager (13 December 2026)

A material request of a project goes from its engineer to the projects manager, who approves it and passes it to the
warehouse. The general manager is not part of it: he decides purchase requests from suppliers. The approvals matrix
can still name other roles for the step; a matrix saved before this date falls back to the projects manager.

## Materials by warehouse item, not by work line (13 December 2026)

- The material request lists the project's warehouse items by their own names; one item can be asked for without the
  others of the same work item (cables today, inverters later).
- A work item goes on with the materials that have arrived on the site. The daily entry is refused only when not one
  of the materials tied to the work item covers the progress; otherwise it is saved with a warning naming what has not
  arrived in full. A material that has not arrived is not consumed (it is when it arrives), so no site balance goes
  below zero. Server and screen apply the same rule.
- Tests: `tests/t28.js`, `tests/t15.js`, `tests/t15-server.browser.js`.

## Payments on account in the client's balance and the cash flows (13 December 2026)

- What a client owes is shown after his payments on account: per project (the share earmarked for it), per contract
  and in the client's card (gross, on account, net, and any credit balance).
- Receivables on the dashboards are net of what clients still have on account (never below zero per client).
- Cash received counts a payment on account on its own date; its later settlement against a claim is not counted
  again; a refund is cash going back. This feeds «المحصّل», the monthly collection chart and the statistics.
- The expected cash flows show, for every upcoming payment, what is already paid on account and the net expected
  (the project's share first, then the client's free balance), on screen and in the Excel/PDF export.

## Materials issued by the warehouse and waiting for confirmation on the site (13 December 2026)

An issue note moves the materials into the project's stock only when their receipt is confirmed on the site. The
project's materials tab now shows a notice with every issue note still waiting, who must confirm it, and a column
«في الطريق» in the materials table. The receipt is confirmed by the project's engineer or by the projects manager.
Tests: `tests/t28.js`, `tests/t28-server.browser.js`.

## Warehouse issues enter the project's stock directly (13 December 2026)

When the storekeeper issues an approved material request, the materials enter the project's stock at once: the issue
note is closed as received in the same step and the request shows what was received. No confirmation from the site is
needed. A transfer between two sites, and any issue note left open from before, still waits for a confirmation by the
receiving project's engineer or the projects manager. Tests: `tests/t15.js`, `tests/t15-server.browser.js`.

A note left open from before can also be closed by the storekeeper from his tasks («إدخال للموقع»), for issues from the
main warehouse. Document numbers (IS, MR, RT, GRN, PR, …) follow the highest number in use, including numbers that
survive only on stock moves of a deleted project, so a number is never given twice. The server matches a receipt to the
open note addressed to the same site and counts only that note's own moves; earlier, moves left by a deleted project
under the same number made the server answer that the receipt was already recorded. Tests: `tests/t28.js`,
`tests/t28-server.browser.js`.

## Import of running projects with their history (17 December 2026)

Settings → Data → «استيراد مشاريع جارية» (administrators with data import, on the company server). A bundle prepared
outside the system from the company's workbook brings projects that are already in execution: budget, contract value,
expense vouchers, executed quantities and stock movements (opening balances, purchases into the main warehouse, issues
to the sites). The screen matches clients by name and items by code, numbers the projects after the highest number in
use, groups the projects of one contract, shows the totals for review and sends everything in one transaction
(`POST /api/import/bundle`), without notifications. Every record carries the tag of its import: loading the same bundle
again updates its own records, a record that was not imported is never overwritten, and an import can be withdrawn
(`POST /api/import/undo`) until something is entered on its projects. Materials that reached a site with an import
count as requested and received in the project's materials tab. The bundles hold company data and are not part of
this repository. Tests: `tests/t29-server.browser.js`.

Trial movements entered before an import (warehouse-level stock, purchases, supplier and client payments, and the
leftovers of trial projects deleted since) double the balances once the real figures arrive. `POST
/api/import/clear-older` with the import's tag removes the operational records that carry no import tag, were created
before that import and belong to no project that still exists; `dry: true` returns the counts without deleting. Nothing
on a living project and nothing entered after the import is touched.

## First-in-first-out costing and the costing method of a budget line (24 December 2026)

**Materials.** What leaves the main warehouse is priced first in, first out: an issue, a sale or a write-off takes the
cost of the oldest stock still on hand, across purchases when it spans them (`fifoLayers`, `fifoCost`). A movement
that left before its stock arrived takes the next arrival. The stock on hand is valued at its own remaining layers.
A project's material cost is what was issued to it at those costs — never the budget price. The purchase average only
stands in for an old movement that was recorded without a cost.

**Labour, equipment and indirect lines.** Finance chooses per budget line how its actual cost is worked out (cost tab
→ «طريقة الحساب»): vouchers only; a formula at the budget price (executed share × budget amount) until a voucher is
recorded on the line and takes its place; or a formula at an actual rate that finance sets (executed quantity of the
linked work × rate), where vouchers on the line stay on record and are not added twice. The cost tab shows, per line,
the vouchers, the actual cost and the method. Tests: `tests/t30.js`.

## One contract for its projects, stock value, changing the engineer, tying budget lines to items (27 December 2026)

Four requests of the client after reviewing the 2026 projects:

- **One contract, one line, one number.** In the projects list the projects of a multi-project contract sit under a
  single line for the contract (name, contract number, number of projects, total value, weighted progress, spend
  against budget); a click opens it on its projects, and a search opens it by itself. The number shown is the approved
  contract's number, or the group number (`G-YYYY-nnn`) for contracts that came with an import. From the project's
  overview «مشاريع العقد» lists the contract's projects with their total; the projects manager, the general manager and
  finance correct the contract name and — while no client approval was recorded on it — its number, once for all its
  projects (`A.contractInfo`, `cno(p)`). The projects search and the Excel export include the contract and its number.
- **Stock balances with their value.** For whoever may see money, each item shows its main-warehouse quantity, unit
  cost and value (its remaining purchase layers, first in first out), and what sits on project sites — summed in one
  column instead of a column per project — valued at the cost it was issued to each site at, counting only what
  executed work has not consumed yet. Three totals head the page; the site figure opens on its breakdown per project
  (`stockSheet`, `A.balSites`). The Excel export follows the same columns.
- **Changing the project engineer.** The projects manager and the general manager replace the engineer of a project in
  setup, planning or execution while he has not started on it: no daily report and no material request of his
  (records that came with an import are not his work). In a multi-project contract the change can be applied to the
  other projects of the same engineer that he has not started. Each change is kept in `setup.engLog` and in the
  project log. `server.js` refuses the change once he has worked (`recordRuleError`), and an engineer cannot hand his
  own project to someone else.
- **Tying a budget material line to a stock item after approval.** A material line that carries a name only (the
  budgets of imported running projects) cannot be issued from the warehouse. The projects manager and the general
  manager tie it from the project's materials tab («ربط بصنف»): all of the line, or part of its quantity — the rest
  stays a line of its own for another item — without touching quantities or estimated cost; the item can be changed
  while nothing was requested or received on the line. Settings → Data → «ربط بنود الموازنة بأصناف المستودع» ties one
  line name to one item on every running project that carries it (general manager). Open material requests on the
  line take the item, so the storekeeper can issue them.

Tests: `tests/t31.js` (local, both sizes) and `tests/t31-server.browser.js`.

## The issue waits for the engineer's receipt (28 December 2026)

The client asked that an issue from the warehouse take effect on the stock only once the project's engineer has
received the materials — the opposite of the direct entry introduced on 13 December. So again:

- the storekeeper executes an approved material request and an issue note goes out as «sent»; its quantity is **held**
  in the main warehouse («محجوز») and cannot be issued twice, but nothing leaves the warehouse and nothing enters the
  site's stock, the project's received materials or its cost;
- the project's engineer confirms the receipt (a task on his home page, or the «مواد … بانتظار تأكيد الاستلام» card in
  the project's materials tab); the stock then moves from the main warehouse to the site, priced first in first out
  at that moment, and the request is closed. The projects manager can confirm on the engineer's behalf;
- the storekeeper can no longer close a note himself: `server.js` lets him create a note as «sent» only, and refuses
  him the stock movement of an issue or a transfer (only the project's engineer, or the projects manager, records it).

Notes issued between 13 and 28 December entered the sites directly and stay as they are. What PR #21 fixed besides
(old moves of deleted projects under a reused number, numbers that never repeat) is kept.

## Movement dates, an intermediate warehouse, substitute items (2 January 2027)

Three requests of the client on the cost of what is issued:

- **A stock movement takes the date of its document.** An issue note keyed in or received late used to move the
  stock on the day of the receipt, so a purchase made in between changed what the issue was priced at. Now the
  movement of an issue (and of a transfer between sites) is dated by the date written on the note, a purchase receipt
  by its receipt date, and each is priced on the stock as it stood on that date: `docAt(date)` gives the moment,
  `fifoRun(item, warehouse, probe)` replays the movements in date order and `fifoCost(item, qty, warehouse, at)` prices
  a movement at its own date. `rec` keeps the moment of recording — stamped by the server, which also uses it to
  refuse recording the movements of a note twice. The movement log shows both dates when they differ.
- **Other warehouses.** The administration (Settings permission «بيانات المنشأة») opens warehouses besides the main
  one from the stock page («المستودعات», kept in `meta.warehouses`) — an intermediate warehouse for the opening
  balances, for instance. Each warehouse has its own balance, value and purchase layers, so what sits in one does not
  enter the pricing of issues from another. The storekeeper, finance and the general manager move stock between
  warehouses («تحويل بين المستودعات», movement kind `wh`, numbered `WT-…`) at the cost it leaves the source at, within
  what is not held for issue notes; the storekeeper chooses the warehouse a material request is issued from
  (`issue.from = 'W:<id>'`). Balances, totals and the Excel export show every warehouse. Purchases, returns, sales and
  stock counts stay on the main warehouse.
- **A substitute item, approved by the general manager.** When the item a budget line was estimated with is not on
  the market, the engineer, the storekeeper, the projects manager or the general manager asks for another item in its
  place («طلب صرف صنف بديل» in the project's materials tab: the line, the substitute, the quantity — up to what is left
  on the line — and the reason). The general manager alone decides (an overrun record of kind `alt`); on approval the
  quantity leaves the line and becomes a line of its own tied to the substitute at the same estimated unit cost, so
  the budget total and the contract do not change and no invoice goes to the client; it is then requested and issued
  like any line, and its real cost shows in the actual cost.

Tests: `tests/t32.js` (local, both sizes) and `tests/t32-server.browser.js`.

## Clearing the running work to start over (2 January 2027)

`POST /api/import/wipe-open` (administrator permissions of the import; body `{dry:true}` for the counts, or
`{confirm:"WIPE-OPEN"}` to run) deletes, in one transaction, every project that is not archived with all that hangs on
it — material requests, issue notes, returns, daily reports, overruns, invoices, expense vouchers, follow-up tasks,
client approvals — and purchases (purchase orders, receipt notes, supplier payments), material sales, client payments
on account and every stock movement except the opening balances of the main warehouse. Archived projects and what is
linked to them, clients, items, suppliers, users and settings stay. The run is written to the audit trail. There is
no button for it: it is a one-off maintenance call. Test: `tests/t33-server.browser.js`.
