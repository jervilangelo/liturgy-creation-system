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
- Searchable multi-theme picker shared across all four templates, with title, theme and usage sorting
- Manila calendar-month usage indicators, date warnings, relative dates and a collapsible legend
- Existing YouTube, Lyrics and Chords links available before and after selection
- Local filters, responsive phone layout and SongList refresh after verified Last Sung updates
- Save Liturgy: required-field check, confirmation, one record per service date (stored in LocalStorage), created and updated timestamps
- Last Sung updates: the protected `/api/last-sung` endpoint is written and tested against a mocked Google API; the app shows pending and Retry Sync until it's live
- Reconciliation notice when a song is removed from an already-synced liturgy

## Phase 3.6 — Congregational Prayer and Praise ✅

- New Second Sunday template: Regular plus a final paragraph with Exhortation and two CPP songs
- Second Sunday detected automatically (first → Communion, second → CPP, last → Creed, others → Regular), with the manual override kept
- Exhortation list in `src/config/assignments.ts`; CPP songs use the live SongList dropdowns
- CPP fields are part of the preview, copy, validation, completion count, draft, Clear All, saved record and Last Sung sync

## Phase 4 — Production integration ✅

- [x] Vercel hosting at https://eccm-workspace.vercel.app, previously https://eccm-liturgy.vercel.app (Hobby plan, Singapore functions), deploying automatically from `main`
- [x] Supabase project in Singapore (free plan): `liturgies` table migration, one liturgy per date, version-based conflict detection, row-level security for the planning account only
- [x] One shared account (`eccmplanning`) signing in with a username; public sign-up off; no reset or registration screens; logout; persistent sessions on several devices at once
- [x] Provisioning and password-rotation script that signs out every device on change
- [x] Keyless Google Sheets access: Vercel OIDC → Workload Identity Federation → a service account with no key and no project roles, shared as Editor on the SongList sheet only
- [x] Protected `/api/songs` (direct Lyrics/Chords links) and `/api/last-sung` with session checks, an account allowlist, input validation and rate limiting
- [x] Preview deployments write only to a private test copy of the sheet

## Phase 5 — Order of Worship poster ✅

- Poster Preview tab next to the text preview, updating live from the form
- A native canvas renderer that matches the Canva design (measured from the Canva export); self-hosted Lora; 3000 × 3000 PNG download
- All four templates; automatic wrapping and text fitting; readability warning
- Preacher assignment added (poster and saved liturgies; not in the copied text)

## Phase 5.1 — Preacher and polish ✅

- Preacher list (with a Guest Preacher option and required name) in every template, the copied text, the poster and the saved record; additive `preacher` column
- One control height across inputs and buttons (40 px; 44 px touch targets on phones); aligned guest field, poster and save actions

## Phase 6 — ESV passage viewer ✅

- Reusable `ScriptureViewer` (View passage button and reading modal) on the four Scripture fields
- Protected `/api/scripture` proxy to the official ESV API, with validation, rate limiting, caches of at most 500 verses, Crossway attribution and a link to esv.org
- Needs `ESV_API_KEY` from api.esv.org (see README)

## Phase 7 — Live collaboration ✅

- One shared draft per service date in Supabase; edits saved per field and broadcast live to everyone on that date
- Revision-checked writes (stale writes become conflicts with Keep mine / Use theirs); resync after reconnecting; offline edits kept until confirmed
- Presence: self-chosen editor names, "Live · N editors online", per-field "is editing" notes
- Save Liturgy finalizes the shared draft once (locks it for everyone; Reopen to Revise); only finalizing updates Last Sung

## Phase 8 — Service Review ✅

- `/service-review` module with a header switcher, sharing sign-in, branding and the existing liturgy rendering
- Reviewed Sunday's finalized liturgy (read-only) next to plain-text minutes, meeting info and attendees
- Drafts, finalize, edit-after-finalize with confirmation; version conflicts; local backup of unsaved edits; leave warnings
- History with keyword, attendee and month search; previous-review reference; Copy MOM; A4 print
- `service_reviews` table (additive migration, planning-account security rules)

## Phase 9 — Study Area and minutes formatting (preview)

- Deterministic metadata and section parsing, searchable formatted minutes and original-text preservation
- Authenticated Bible reader, browser-local studies, finalized review lookup and SVG annotations
- Client-side A4 preview and export with ESV quotation checks

## Phase 10 — Bible study and planning reminders

- Searchable OT and NT picker, canonical chapter grids and translation-specific annotation layers
- ESV, NASB20, NIV 2011 and American KJV, with separate provider and export permissions
- Optional Matthew Henry and Spurgeon commentary, independent browsing and client-side PDF layers
- Persistent shared reminders, Manila due indicators, named approvals, conflict detection and Realtime
- Reminder storage deployed with retry-safe creation, explicit load states and differentiated error feedback

## Study Area interface refinement (preview)

- Aligned reader and panel controls, responsive book picker, quieter notes editor and compact drawing tools
- Split export preview, reduced-motion support and existing annotation compatibility

## Appearance (preview)

- Resolve System Default, Light Mode or Dark Mode before first paint using a browser-local preference.
- Share surface, typography color, focus, status and reading tokens across sign-in, planning, reminders, Service Review and Study Area.
- Keep Paper Mode optional and preserve annotation geometry, poster colors and study PDF output.

## One-way schedule synchronization (preview)

- On finalized saves, update only active liturgy fields in Revised using the server-only MINISTRY_SCHEDULE_SPREADSHEET_ID.
- Match service dates, create missing columns in order, verify writes and retry independently of Last Sung.
- Use an isolated Preview workbook. See README for mappings, the confirmed January exception and limits on concurrent edits.

## Later (not started)

- [ ] Optional portable study backup and restore without Scripture text

- [ ] Live co-editing of service reviews (the drafts architecture can be reused)

- [ ] History view: browse past Sundays, copy one, or start a new liturgy from it
- [ ] Retry pending Last Sung syncs automatically from the server (now they're retried from the app)
- [ ] Move the assignment lists from `src/config/assignments.ts` into the database, so they can be edited without a deploy
- [ ] Optional custom domain
- [ ] Retire the GitHub Pages prototype once the team uses production

## Bulletin module ✅

- Ordinary Sunday booklet and CPP Sunday insert reproduced from the Canva references, with the same fonts, positions and imposition
- Editor with direct text editing, guides, layers, pages, undo and redo; Edit, Preview and Print layout views
- Filled one way from Liturgy Planning, with refresh, override tracking and restore
- Reusable lyrics library, ESV Scripture with reference checking, vector PDF export and printing
- Next: the Communion Sunday template, once its reference is available; kerning in PDF text

## Admin Console ✅

- [x] Private `/admin` console with separate administrator accounts, server-enforced sign-in cooldowns and per-tab sessions
- [x] Service Leader and Scripture/Creed Reader lists in the database, managed without a redeploy, with aliases and an audit log
- [x] Read-only assignment analytics from the Service Planning spreadsheet: distribution, monthly trends, fair share, upcoming warnings, profiles, history and reports
- [x] Workspace Overview landing page with periods, summary cards, Upcoming Sunday Readiness, items requiring attention and recent activity
- [x] LOV Management for every Liturgy Planning person list, on one volunteer identity, with per-list order, labels, history and a last-valid cache
- [x] Song Library Analytics from the SongList, finalized liturgies, the Service Planning song rows and the chords folder (read only)
- [x] System Health with connection tests, availability history and synchronization activity
- [x] Security Logs with aggregated events, incidents in observation mode, administrator-applied temporary restrictions and retention
- [x] Song Preview: Sunday setlist, embedded YouTube player, search and links, preferred recordings
- [x] Account Management (login accounts, passwords, activation, sign out everywhere) and Planner Profiles with circular pictures
- [x] Collaboration indicator rebuilt (no overlap, accurate +N, full list) and planner arrival notifications
- [x] Philippine Time clock with a holiday calendar from verified proclamations
- [x] Study Area annotations kept in memory only, with download prompts