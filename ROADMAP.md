# Roadmap

## Phase 0 — Project foundation ✅

- React, TypeScript, Vite, Tailwind CSS and Lucide set up
- The three liturgy templates and the assignment lists defined in `src/config/`
- README and roadmap
- GitHub Pages deployment through GitHub Actions

## Phase 1 — Core functionality ✅

- Date selection, defaulting to the upcoming Sunday (Asia/Manila)
- Template chosen from the date (first Sunday → Communion, last Sunday → Creed, others → Regular), with a manual override
- Editable text fields and dropdowns
- Live preview built from the same function as the copied text
- Copy to clipboard as plain text
- Clear a single field, or Clear All with a confirmation
- Draft saved in LocalStorage

## Phase 2 — UI/UX refinement ✅

- Two columns on desktop with a sticky preview; one column on phones with an Edit / Preview switch and a Copy button in a fixed bar
- Completion indicator, with a note when copying an incomplete liturgy
- Warning for dates that aren't Sundays
- Keyboard focus styles, labelled controls, 44px touch targets, reduced-motion support

## Phase 3 — Testing and deployment ✅

- Unit tests: the exact output of each template, four- and five-Sunday months, Manila dates, completion counts, list spelling and order
- Browser checks: copy, clear one field, Clear All, template switching, reload persistence, the non-Sunday warning, the mobile layout, no console errors
- Deployed to https://jervilangelo.github.io/liturgy-creation-system/

## Phase 3.5 — Songs and saving ✅

- Searchable song dropdowns filled from the live Google Sheets SongList, read on open, when a dropdown opens, every 5 minutes, and on demand, with a cached fallback
- Last Sung date and Lyrics / Chords links shown for the chosen song
- Save Liturgy: required-field check, confirmation, one record per service date (stored in LocalStorage), created and updated timestamps
- Last Sung updates: the protected `/api/last-sung` endpoint is written and tested against a mocked Google API; the app shows pending and Retry Sync until it's live
- Reconciliation notice when a song is removed from an already-synced liturgy

## Phase 3.6 — Congregational Prayer and Praise ✅

- New Second Sunday template: Regular plus a final paragraph with Exhortation and two CPP songs
- Second Sunday detected automatically (first → Communion, second → CPP, last → Creed, others → Regular), with the manual override kept
- Exhortation list in `src/config/assignments.ts`; CPP songs use the live SongList dropdowns
- CPP fields are part of the preview, copy, validation, completion count, draft, Clear All, saved record and Last Sung sync

## Phase 4 — Production integration (not started)

Starts after the prototype has been reviewed and approved.

- [ ] Move hosting to Vercel (build with `VITE_BASE=/`); deploys `api/songs.ts` and `api/last-sung.ts`
- [ ] Create the Google Cloud service account, enable the Sheets API, share the SongList sheet with it as Editor, and set its environment variables in Vercel
- [ ] Turn on live Last Sung writes: set `VITE_SYNC_API_URL` and `VITE_SONGS_API_URL`, and connect `getAccessToken()` to Supabase Auth
- [ ] Do one end-to-end write test against a **copy** of the spreadsheet before pointing at the real one
- [ ] Add Supabase authentication, so only authorized members can open the app
- [ ] Store finalized liturgies and their sync status in Supabase PostgreSQL, through a Supabase `LiturgyRepository` (`src/services/liturgyRepository.ts`); retry pending syncs from the server
- [ ] Google Sheets stays the song library; Supabase keeps only liturgies and the songs chosen for them
- [ ] Keep a history of past liturgies (browse a previous Sunday, copy it, start from it)
- [ ] Consider shared planning: several people editing one Sunday's liturgy
- [ ] Move the assignment lists from `src/config/assignments.ts` into the database, so they can be edited without a deploy
- [ ] Production deployment checklist: environment variables, Supabase row-level security, custom domain

### Notes for Phase 4

- The UI reads and writes only through `useLiturgyDraft`. The hook uses the `DraftStore` interface (`load` / `save`), so moving to Supabase means writing a new store, not changing components.
- The templates are plain data (`TemplateBlock[]`), so they can be stored as rows or JSON later if needed.
