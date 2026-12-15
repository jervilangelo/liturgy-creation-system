# Liturgy Planning

A web app for preparing the Sunday worship liturgy at ECC Manila. You pick the date, choose songs from the church's live SongList, fill in the passages and people, and copy the finished liturgy straight into the group chat. Saving a finalized liturgy also updates each song's **Last Sung** date in the Google Sheet.

- **Production:** https://eccm-liturgy.vercel.app. Sign in with the shared planning account.
- **Prototype (no sign-in; can't reach any saved records or write to the sheet):** https://jervilangelo.github.io/liturgy-creation-system/

## What it does

- **Picks the template from the date**, using the Asia/Manila calendar:
  - first Sunday → **Communion**
  - second Sunday → **Congregational Prayer and Praise**
  - last Sunday → **Creed Reading**
  - every other Sunday → **Regular**

  You can override the template by hand. A note shows which template the date would normally use.
- **Keeps the liturgy fixed.** Labels, order, capitalization and spacing come from [`src/config/templates.ts`](src/config/templates.ts). Only songs, passages and assignments can be edited. The assignment lists are in [`src/config/assignments.ts`](src/config/assignments.ts).
- **Takes songs from the live SongList.** Every song field is a searchable dropdown: seven per service, plus two CPP songs on second Sundays.
  - Each song shows its Last Sung date. Once chosen, it shows its Lyrics and Chords links.
  - Titles are displayed in title case ("Before the Throne of God Above"). The sheet's original titles are kept internally for matching.
- **Makes the Order of Worship poster.** The preview panel has two tabs, **Text Preview** and **Poster Preview**. The poster follows the church's Canva design: background, gold Lora heading, divider, right-aligned date, songs as bullets, assignments, and the logo at the bottom right. It updates as you type, and **Download Poster** saves a 3000 × 3000 PNG named `ECCM-Order-of-Worship-YYYY-MM-DD.png`. See [Poster](#poster).
- **Opens Scripture passages.** A small **View passage** button appears beside Call to Worship, Scripture Reading, Congregational Reading of Scripture and Sermon once a reference is typed. It opens the ESV text in a reading modal (see [Bible passages](#bible-passages-esv)). Passages are only read, never put into the copied liturgy, the poster or the database.
- **Shows a live preview,** copies plain text for Messenger, clears single fields or everything (Clear All), keeps the unsaved draft on the device, and counts completed fields.
- **Saves the finalized liturgy** to Supabase, one per service date. Every field must be filled, and saving asks for confirmation. Saving a date that already has a liturgy asks before replacing it. If another device changed it in the meantime, you choose between loading their version and replacing it with yours.
- **Updates Last Sung** in the sheet after a confirmed save, then shows one of these:
  - **"Liturgy saved successfully. Google Sheets Last Sung dates have been synchronized."** This appears only when Google confirms the change.
  - **"Liturgy saved. Google Sheets synchronization pending."** This comes with a **Retry Sync** button. The saved liturgy is never lost.

## Poster

- **Where the code is:** everything lives in [`src/poster/`](src/poster).
  - `config.ts` holds every size, colour and position, measured from the Canva export.
  - `content.ts` maps the form to the poster's order of worship.
  - `layout.ts` wraps and fits the text.
  - `render.ts` draws the poster on a canvas.
- **Preview and download match:** both draw the same layout with the same function. The preview simply scales it down.
- **Order of worship:** the poster adds the printed-only elements (Welcome and Announcement, Benediction, Moment of Silence and Reflection, Doxology) and shows each song as a bullet. It follows the template:
  - Communion adds Communion Proper, *Communion Song: Behold The Lamb*, Pastoral Prayer and Communion Fencing.
  - Second Sunday adds *Congregational Prayer and Praise* with both songs, plus Exhortation.
  - Creed Reading shows *Congregational Reading of Creed*.
  - The copied text liturgy is unchanged.
- **Preacher** is a required assignment, listed first under Service assignments: Pastor Kim Castardo, Pastor Mark Casas, Pastor Roseman Natunay, or **Guest Preacher (Custom)**.
  - Choosing the guest option shows a required field for the guest's full name and title.
  - That name, never the option label, appears in the text preview, the copied liturgy, the poster and the saved record.
- **Fitting text:**
  - Long entries wrap and are never cut.
  - When a liturgy is long, the body text shrinks step by step so it stays inside the margins and clear of the logo.
  - Below 58 px the app warns that the text may be hard to read.
- **Assets:** the assets are `public/img/background.png` (already darkened, so no overlay is drawn) and `public/img/logo.png`. Lora is self-hosted in `src/poster/fonts/` under the SIL Open Font License.
- **Loading:** the poster code, font and background load only when the Poster tab is opened. The PNG is made only after the font and images have loaded.
- **Side effects:** downloading never saves a liturgy or touches Google Sheets.

## Bible passages (ESV)

- **Where the code is:** [`src/components/scripture/`](src/components/scripture), a reusable `ScriptureViewer` (button plus lazy-loaded modal) that works with any reference, ready for the future Service Review.
- **How it fetches:** the browser asks the protected `/api/scripture` endpoint ([`api/scripture.ts`](api/scripture.ts)). The endpoint calls the official ESV API (`v3/passage/text`) with `ESV_API_KEY`, which stays on the server.
- **Protection:** the endpoint needs the signed-in planning account. It validates the reference and rate-limits requests (30 a minute per device, within Crossway's 60 a minute).
- **What the modal shows:**
  - the ESV's own canonical reference, with the typed reference left unchanged;
  - the "English Standard Version (ESV)" label;
  - verse numbers and headings, with paragraphs and poetry laid out as the ESV prints them;
  - the "(ESV)" mark sent with the text, Crossway's full copyright notice, and a link to www.esv.org;
  - Copy Passage and Close buttons.
- **Crossway's limits:**
  - Requests return at most 500 verses or half a book; when the ESV shortens a request, the modal says so.
  - Both caches (server and browser) hold at most 500 verses and are never saved to disk or the database.
  - Requests are made only when **View passage** is pressed, never while typing.
- **Errors:** an unknown book or reference, a missing or refused key, rate limits and network failures each show a plain message with a **Try again** button.

### Getting the ESV API key

1. Sign in or create an account at https://api.esv.org/ (Crossway).
2. Choose **Create an API Application**. Name it "ECCM Liturgy Planning", describe it as a non-commercial church planning tool, and use the website https://eccm-liturgy.vercel.app.
3. Copy the API key that's issued.
4. In this repository run `vercel env add ESV_API_KEY production` and paste the key at the prompt. Repeat for `preview` if you want previews to work.
5. Redeploy: push to `main` or run `vercel deploy --prod`.

Until the key is set, the modal shows "The Bible passage viewer is not set up yet (the ESV API key is missing)." The GitHub Pages prototype has no server, so it doesn't show the button.

## Production architecture

```
Browser (React + Vite)
  ├─ Supabase Auth ── one shared account, username sign-in, sessions kept per device
  ├─ Supabase Postgres ── table `liturgies`, row-level security: planning account only
  └─ /api/* on Vercel (Singapore, sin1)
        ├─ checks the Supabase session + allowlisted account, then applies a rate limit
        └─ Google Sheets API, keyless:
             Vercel OIDC token → Google Workload Identity Federation → service account
             liturgy-sheets@eccm-liturgy-planning.iam.gserviceaccount.com
```

| Piece | Where |
| --- | --- |
| Hosting | Vercel project `eccm-liturgy` (Hobby). Deploys from `main` automatically. Preview deployments use the **test copy** of the sheet. |
| Database and sign-in | Supabase project `eccm-liturgy` (`hbngctdiofzqcrniumdr`), Singapore, Free plan. Public sign-up is turned off. |
| Song library | Google Sheet "ECCM SONG LISTS", table **SongList** on the tab **Song List**. It stays the only song library; Supabase stores only liturgies and the song titles chosen for them. |
| Google access | Google Cloud project `eccm-liturgy-planning`. Only the Sheets, IAM, STS and IAM Credentials APIs are enabled, and billing is off. The service account has **no project roles and no key**. Only the Vercel project `eccm-liturgy` can act as it, and it can only open sheets shared with it. |

### Code map

```
api/songs.ts, api/last-sung.ts   protected endpoints (+ tests with mocked Google and Supabase)
server/                          auth.ts (session check), googleSheets.ts (keyless Sheets client), rateLimit.ts
shared/songs.ts                  title matching, display title case, date serials, Last Sung planning
supabase/migrations/             database schema and security policies
scripts/provision-account.mjs    creates the shared account or changes its password
src/                             the React app: Root.tsx (sign-in gate), services/ (auth, liturgyRepository, songSource, lastSungSync)
```

## Database

[`supabase/migrations/20261215050000_liturgies.sql`](supabase/migrations/20261215050000_liturgies.sql) creates `public.liturgies`. Each row holds:

- the service date, **unique** so there can be only one liturgy per date;
- the template;
- the songs, as field → original sheet title;
- the sheet titles used for Last Sung;
- the passages and assignments;
- the CPP columns `exhortation`, `cpp_song_1` and `cpp_song_2`, and `preacher` (the name as printed, including a guest's typed name; added by the second migration);
- the formatted liturgy text;
- `version`, for conflict detection;
- the sync status, last sync time, sync error, and the songs that were confirmed, not found or ambiguous;
- reconciliation notes;
- `created_at` and `updated_at`, both set by the server.

Row-level security lets only the shared planning account read, add and update rows. Anonymous visitors get nothing, and the app never deletes rows.

```bash
npx supabase link --project-ref hbngctdiofzqcrniumdr
npm run db:push      # apply new migrations (the signed-in CLI uses a temporary login role)
npm run db:types     # regenerate src/types/database.ts
```

Add schema changes as new files in `supabase/migrations/`. Never edit an applied migration.

## Shared account

People sign in with the username **`eccmplanning`** and the shared password. Internally the username maps to `eccmplanning@eccm-liturgy.invalid`, a reserved domain where no email is ever sent. Sign-up, password reset and email verification don't exist in the app.

**Set or change the password** from this repository, on a computer with the Supabase CLI signed in:

```bash
npx supabase link --project-ref hbngctdiofzqcrniumdr   # once
npm run account:provision
```

- The script reads the project keys through the CLI in memory and asks for the new password twice at a hidden prompt. It then creates the account, or updates it.
- When the password **changes**, it signs out **every device**, so the old password stops working everywhere.
- The password is never stored in the repository, in Vercel or in the browser bundle. Share it with the planning team privately.
- Change it whenever someone leaves the team.

## Google Sheets requirements

- The sheet must keep a table (or tab) named **SongList** with these headers: `TITLE OF SONGS`, `Last Sung`, `Lyrics Link` and `Chords Link`. Columns are found by header name. The whole tab is read every time, so new rows appear without any code change or redeploy.
- **The service account must stay shared as Editor:** `liturgy-sheets@eccm-liturgy-planning.iam.gserviceaccount.com`. It was added without changing any other sharing.
- **How Last Sung is written:**
  - It's written only after a confirmed, successful save, never on selecting songs, editing, copying, clearing or cancelling.
  - It includes the seven songs, both CPP songs on second Sundays, and "BEHOLD THE LAMB (COMMUNION HYMN)" on first Sundays. Repeated songs count once.
  - Each song is matched **by title on every request,** never by a stored row number. Titles that appear twice in the sheet are skipped and reported.
  - Only the Last Sung cell is written, as a date value, so the sheet's own format ("December 20") stays.
  - A newer date is never replaced by an older one, so retries change nothing.
  - The sheet is read back to verify before success is reported.
  - If a song is removed from a liturgy that already updated Last Sung, its date is **not** reset. The app lists it under "Check Last Sung" so someone can fix it by hand.
- **When the server re-reads the SongList:** when the app opens, when a dropdown opens (at most every 10 seconds), every 5 minutes, and from the refresh button. If the sheet can't be reached, the last good copy is used and labelled as such.

## Environment variables

They're set in Vercel with `vercel env add`; see [`.env.example`](.env.example) for the full list (placeholders only).

- **Browser:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SONGS_API_URL`, `VITE_SYNC_API_URL` and `VITE_BASE`.
- **Server:** `ESV_API_KEY` (Bible passages), `AUTH_ALLOWED_EMAILS`, `SONGLIST_SPREADSHEET_ID` (the real sheet in Production; the test copy in Preview and Development), `SONGLIST_SHEET_NAME`, and `GCP_PROJECT_NUMBER` / `GCP_WORKLOAD_IDENTITY_POOL_ID` / `GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID` / `GCP_SERVICE_ACCOUNT_EMAIL`.

No secret is needed at runtime: the publishable key is public by design, and Google access is keyless.

## Development

```bash
npm install
npm run dev          # the open prototype mode unless VITE_SUPABASE_* are set
npm test             # unit tests (templates, dates, songs, saving, endpoints with mocked Google + Supabase)
npm run lint && npm run typecheck && npm run build
```

> On Windows, run `npm test` from an upper-case drive path (`F:\…`). Otherwise Vitest loads twice.

GitHub Pages still builds the open prototype from `main` ([`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)). That build has no Supabase settings, so it can't sign in, see saved liturgies or write to the sheet.

See [ROADMAP.md](ROADMAP.md).
