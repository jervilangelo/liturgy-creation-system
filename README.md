# Liturgy — Sunday Worship Planning

A small web app for preparing the Sunday worship liturgy. Pick the date, fill in the songs, passages and people, and copy the finished liturgy straight into Messenger or any group chat.

**Live prototype:** https://jervilangelo.github.io/liturgy-creation-system/

## What it does

- **Picks the template from the date.** The first Sunday of the month uses the Communion template, the second Sunday uses Congregational Prayer and Praise, and the last Sunday uses Creed Reading. Every other Sunday uses the Regular template (the third Sunday, plus the fourth in five-Sunday months). Dates follow the Asia/Manila calendar, and the app opens on the upcoming Sunday.
- **Lets you override the template** when a week is an exception. A note shows which template the date would normally use.
- **Keeps the liturgy fixed.** Labels, order, capitalization and paragraph spacing come from the templates. Only the songs, passages and assignments are editable.
- **Shows a live preview** of exactly what will be copied.
- **Copies plain text** with line breaks intact and no formatting, so it pastes cleanly into chat.
- **Clears a single field** with the × inside it. **Clear All** asks for confirmation first, then empties every value but keeps the date and template.
- **Saves the draft automatically** in the browser (LocalStorage). It survives a refresh or reopening the browser.
- **Counts completed fields**, for example "12 of 14 fields completed". You can still copy an incomplete liturgy; a note says how many fields are empty.
- **Picks songs from the live SongList.** The song fields (seven, plus two CPP songs on second Sundays) are searchable dropdowns filled from the church's Google Sheet. They show each song's Last Sung date and, once a song is chosen, its Lyrics and Chords links. Only titles from the sheet can be chosen, and only the title goes into the liturgy.
- **Saves the finalized liturgy** (Save Liturgy, after the assignments). It checks that every field is filled, asks for confirmation, and keeps one record per service date. Saving the same date again updates that record after confirmation.
- **Updates Last Sung in the sheet** after a confirmed save, through a protected server endpoint. See [Google Sheets integration](#google-sheets-integration) for what works on the prototype.
- **Works on phones.** The app is one column there, with an Edit / Preview switch and a Copy button that stays in reach.

## Templates

| Template | When | Differences from Regular |
| --- | --- | --- |
| Regular Sunday | Every other Sunday | — |
| First Sunday — Communion | First Sunday of the month | No Scripture Reading line; adds Communion Proper, *Communion Song: Behold The Lamb*, and Pastoral Prayer / Communion Fencing assignments |
| Second Sunday — Congregational Prayer and Praise | Second Sunday of the month | Same as Regular, plus a final paragraph after Music Lead: *Congregational Prayer and Praise*, *Exhortation* (dropdown), and two *Congregational Singing* lines (CPP Song 1 and 2, from the SongList) |
| Last Sunday — Creed Reading | Last Sunday of the month | *Congregational Reading of Creed* (Nicene or Apostles) replaces *Congregational Reading of Scripture* |

The date line is written as `December 20, 2026`.

## Editing names and templates

- **People and creeds:** [`src/config/assignments.ts`](src/config/assignments.ts). Each list is in the order it appears in its dropdown.
- **Templates:** [`src/config/templates.ts`](src/config/templates.ts). Each template is a list of paragraphs, and each paragraph is a list of lines (the date, a fixed text, or a labelled field).

The form, the preview, the copied text and the completion count are all built from these two files.

## Google Sheets integration

The **SongList** tab of the church's song spreadsheet is the only song library. This repository contains no song titles.

### Reading songs (works now, including on GitHub Pages)

- The app reads the whole `SongList` tab from Google's visualization endpoint (`gviz/tq`). Columns are found by their header names (`TITLE OF SONGS`, `Last Sung`, `Lyrics Link`, `Chords Link`), not by position or a fixed row range. New rows appear without a code change or redeploy.
- **When it re-reads the sheet:** when the app opens, when a song dropdown opens (at most every 10 seconds), every 5 minutes while the tab is visible, and from the refresh button next to "Order of worship". The line beside that button shows the song count and the last successful sync time.
- **If the sheet can't be reached,** the last good copy is used and clearly labelled: "Live SongList unavailable. Showing saved copy from …".
- **If a chosen song is renamed or removed in the sheet,** the field keeps its value but is flagged, and saving is blocked until it's chosen again. Saved liturgies keep their titles as they were.
- **Requirement:** the spreadsheet stays viewable by link, as it is today. Nothing is ever written through this route.
- **Limitation:** the visualization endpoint returns a link cell's text ("Lyrics"), not its URL. On GitHub Pages the Lyrics and Chords links therefore open the SongList sheet. Through the server endpoint below, they open the actual lyrics and chords pages.

### Updating Last Sung (needs the server; deferred until Vercel + sign-in)

The app only writes after a **confirmed save**. It never writes on selecting a song, editing, copying, clearing or cancelling. It sends the saved liturgy's songs and the **service date** to `POST /api/last-sung` ([`api/last-sung.ts`](api/last-sung.ts)). On first Sundays this includes the sheet's "Behold The Lamb" row, if exactly one exists. On second Sundays it includes both CPP songs. The endpoint:

- requires a signed-in user: an HS256 session token checked against `AUTH_JWT_SECRET`, with an optional email allowlist. With no secret set, it refuses every request;
- validates the request: the date must be real and not far in the future, with 1–20 song titles;
- re-reads the sheet, finds each song **by title** on every request (never by a stored row number), and removes repeated songs;
- writes **only the Last Sung column**, as a date serial number, so the cell keeps its existing date format ("July 5");
- never replaces a newer date with an older one, which makes repeated saves and retries harmless;
- skips titles that appear on more than one row (reported as "more than one row has this title") and titles that are no longer in the sheet;
- reads the sheet again after writing, and reports success only if every new date is in place.

**What the app shows:**

- **Success:** "Liturgy saved successfully. All selected songs' Last Sung dates have been updated in Google Sheets."
- **Failure or not configured:** "Liturgy saved. Google Sheets synchronization pending.", with a **Retry Sync** button. The saved liturgy is never lost.
- **A saved liturgy edited to drop a song after its date was written:** that song's date is **not** reset. It is listed under "Check Last Sung for songs removed from this liturgy" so someone can fix it by hand.

On the GitHub Pages prototype, no sync server or sign-in exists, so every save honestly ends as **pending**. Nothing pretends to have updated the sheet.

### Setting up live writes (Phase 4)

1. In Google Cloud, create a project, enable the **Google Sheets API**, and create a **service account** with a JSON key.
2. Share the spreadsheet with the service account's email as **Editor**. That's the only permission it needs: the `spreadsheets` scope, limited to sheets shared with it.
3. Deploy to Vercel. Set the server variables from [`.env.example`](.env.example) (`GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `SONGLIST_SPREADSHEET_ID`, `AUTH_JWT_SECRET`, optionally `AUTH_ALLOWED_EMAILS`) and the browser variables (`VITE_SONGS_API_URL=/api/songs`, `VITE_SYNC_API_URL=/api/last-sung`, `VITE_BASE=/`).
4. Add Supabase Auth, and make `getAccessToken()` in [`src/services/auth.ts`](src/services/auth.ts) return the session's access token.

Never commit keys. `.env*` files are git-ignored, except `.env.example`, which holds placeholders only.

## Development

Requires Node 20 or newer.

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests (templates, dates, lists, SongList parsing, saving, the Last Sung endpoint with a mocked Google API)
npm run lint       # oxlint
npm run typecheck  # TypeScript
npm run build      # production build into dist/
```

> On Windows, run `npm test` from a path with an upper-case drive letter (`F:\…`, not `f:\…`). Otherwise Vitest loads twice and reports "Cannot read properties of undefined (reading 'config')".

### Project structure

```
api/                         Vercel endpoints (not used by GitHub Pages): songs.ts, last-sung.ts (+ test)
server/                      auth.ts (session check), googleSheets.ts (service-account Sheets API client)
shared/songs.ts              title matching, date serials, Last Sung planning — used by app and server
src/
├── App.tsx                  layout, copy / save / clear-all actions, mobile view switch
├── components/              Header, ServiceSettings, LiturgyForm, FieldInput, SongSelect, SongListStatus,
│                            SaveLiturgy, LiturgyPreview, CompletionIndicator, ActionButtons, ConfirmDialog, Toast
├── config/                  templates.ts, assignments.ts, songList.ts (sheet location only)
├── hooks/                   useLiturgyDraft, useSongLibrary, useSavedLiturgy
├── lib/draftStore.ts        draft storage (LocalStorage)
├── services/                songSource (sheet / API), liturgyRepository (saved liturgies), lastSungSync, auth
├── types/liturgy.ts
└── utils/                   dateUtils, formatLiturgy, saveLiturgy, clipboard (+ tests)
```

Saved liturgies (`liturgyRepository`) and drafts (`draftStore`) sit behind small async interfaces. A Supabase implementation can replace the LocalStorage one without changing components.

Values are stored by field id, not per template. Shared songs, passages and people carry over when you switch templates. Values that belong to one template (the creed, the communion assignments, the Scripture Reading) wait until you switch back to it, and they never appear in another template's output.

## Deployment

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). It lints, tests, builds and publishes `dist/` to GitHub Pages.

The Vite `base` defaults to `/liturgy-creation-system/` for GitHub Pages. To build for a host that serves from the root (such as Vercel), set `VITE_BASE=/`.

See [ROADMAP.md](ROADMAP.md) for what comes next.
