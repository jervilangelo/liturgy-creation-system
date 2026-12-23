# ECCM Workspace

**ECCM Workspace — A centralized ministry planning and coordination platform for ECC Manila.**

ECCM Workspace brings the church's ministry workflows into one shared workspace. Instead of keeping track of several separate spreadsheets, documents and manual steps, the people who serve in each ministry plan, prepare and coordinate in one place, working from the same records. It supports the people serving; it doesn't replace them or the way they serve.

The workspace holds these modules:
- **Liturgy Planning**
- **Worship Planning**
- **Bulletin**
- **Service Review**
- **Study Area**
- **Kids Ministry**, still in progress
- **Resources**
- **Miscellaneous**, for bulletin publishing

Each module keeps its own name inside the workspace.

## Private software

ECCM Workspace is **proprietary software, not an open-source project**. It is for authorized internal ministry use by ECC Manila. See [LICENSE](LICENSE).

- Copying, redistributing or republishing the application or its source code is prohibited without written permission. So is any commercial use.
- Automated scraping, crawling and extraction of application data are prohibited.
- Being able to open the application, or to see this source code, doesn't grant permission to reuse the code.
- Third-party dependencies, fonts and other assets keep their own licenses. LICENSE lists them.
- Search engines are asked not to index the site, through 
obots.txt, a robots meta tag and an X-Robots-Tag header. These requests only discourage well-behaved crawlers. The real protection is sign-in: every module and every /api/* endpoint requires the planning account.

- **Production:** https://eccm-workspace.vercel.app. Sign in with the shared planning account. The previous address, https://eccm-liturgy.vercel.app, serves the same deployment.
- **Prototype (no sign-in; can't reach any saved records or write to the sheet):** https://jervilangelo.github.io/liturgy-creation-system/

## Branding

- **Name and description:** `src/config/brand.ts` holds the app name ("ECCM Workspace"), the organization, the description and the production URL. `index.html` and `public/site.webmanifest` repeat them, because browsers and link crawlers read those files before any script runs. Change all three together.
- **Logo artwork:** the official brand package (`ECCM-Workspace-Brand/`) is kept on the maintainer's machine and isn't committed. The app uses only these copies from it:

| Place | File |
| --- | --- |
| Sidebar, drawer and tablet header (32 px tall) | `public/brand/sidebar-header_on-light@2x/@3x.png` and `…_on-dark@2x/@3x.png` |
| Sign-in and startup screens | `public/brand/login-logo_on-light@2x.png` and `…_on-dark@2x.png` |
| Browser tab | `public/favicon.ico` (16, 32 and 48 px) and `public/brand/favicon-32.png` |
| iOS home screen | `public/brand/apple-touch-icon.png` |
| Installed app | `public/site.webmanifest` with `public/brand/pwa-icon-*` and `pwa-maskable-*` |

- **Light and dark:** `BrandLogo` (`src/components/BrandLogo.tsx`) renders both variants and the appearance shows one. On dark surfaces the logo always sits on its warm-white plate, as the brand guidelines require.
- **Animated logo:** `AnimatedLogo` (`src/components/AnimatedLogo.tsx`) plays the finished reveal from `assets/logo-animation/`, which is kept locally and not committed. It uses that animation's own engine, ported to `src/brand/logoReveal.ts`, drawing transparent SVG that lands exactly on the official lockup.
  - **Sign-in screen:** the stacked logo plays, holds the finished logo for 5 seconds, then plays again. The hold starts at the moment the timeline reports the logo complete.
  - **Sidebar:** the horizontal logo plays once per sign-in, then shows the still lockup. Module changes, theme changes, reloads and new tabs don't replay it; signing out and in again does. In the phone or tablet drawer it waits until the drawer is first opened.
  - **When it shows the still logo instead:** dark appearances (the brand guide keeps the bare logo off dark surfaces, so the plated still logo appears), reduced motion, and a failed load. The animation also pauses while hidden.
  - **Assets:** `public/brand/animated/` holds the timeline data per variant and the shared emblem layers, about 280 KB in all. `public/brand/horizontal-on-{light,dark}@{2x,3x}.png` are the still sidebar lockups. Rebuild them with `node scripts/build-logo-animation.mjs`, which needs `ffmpeg`.- **The church logo in documents:** posters and the bulletin still draw the official ECC Manila logo from `public/img/logo.png` and `src/bulletin/assets/`. They are church documents, not app branding.
## Appearance

Light Mode is the default. Open Appearance on the sign-in screen or in any workspace header to switch to Dark Mode or choose System Default to follow the device. Preferences are local to this browser, shared between tabs and retained across sign-out. When storage is blocked, changes last for the current page.

In Study Area, open Reading settings and choose Paper Mode for a light reading surface with dark ink. This setting is independent of the app theme. Existing annotations keep their original colors, so black ink is easiest to see on paper. Poster downloads and study PDFs keep their document colors in either theme.

## Liturgy Planning

Prepares the Sunday worship liturgy. You pick the date, choose songs from the church's live SongList, fill in the passages and people, and copy the finished liturgy straight into the group chat. Saving a finalized liturgy also updates each song's **Last Sung** date in the Google Sheet.

- **Picks the template from the date**, using the Asia/Manila calendar:
  - first Sunday → **Communion**
  - second Sunday → **Congregational Prayer and Praise**
  - last Sunday → **Creed Reading**
  - every other Sunday → **Regular**

  You can override the template by hand. A note shows which template the date would normally use.
- **Keeps the liturgy fixed.** Labels, order, capitalization and spacing come from [`src/config/templates.ts`](src/config/templates.ts). Only songs, passages and assignments can be edited. The assignment lists are in [`src/config/assignments.ts`](src/config/assignments.ts).
- **Takes songs from the live SongList.** Every song field is a searchable dropdown: seven per service, plus two CPP songs on second Sundays.
  - Search titles and combine **Last Sung** with one or more themes. Songs matching any selected theme appear. **Uncategorized** finds blank theme cells. **Clear filters** resets the picker. Filters stay on this device and reset when you close it.
  - Sort by title in either direction, alphabetized themes, oldest or most recent date, or **Never Sung** to put blank dates first. The **No Recorded Usage** filter shows only those blanks.
  - The **Usage key** explains the dots. Red includes the two-month boundary, soft red includes four months, yellow includes five months, and green covers older dates. Gray indicates no date. The app uses calendar months and Manila midnight. Future and invalid dates display warnings.
  - **Listen**, **Lyrics**, **Chords** and other title references open existing links in a new tab. Only recognized YouTube video URLs get a Listen action. The picker never generates video URLs. Links, dates and themes stay out of copied text and posters.
  - Use the arrow keys to move from search through the results, Enter to select and Escape to close. Tab reaches the filters and links.
  - Titles are displayed in title case ("Before the Throne of God Above"). The sheet's original titles are kept internally for matching.
- **Makes the Order of Worship poster.** The preview panel has two tabs, **Text Preview** and **Poster Preview**. The poster follows the church's Canva design: background, gold Lora heading, divider, right-aligned date, songs as bullets, assignments, and the logo at the bottom right. It updates as you type, and **Download Poster** saves a 3000 × 3000 PNG named `ECCM-Order-of-Worship-YYYY-MM-DD.png`. See [Poster](#poster).
- **Archives the weekly service review** (Service Review module): the reviewed Sunday's finalized liturgy next to plain-text meeting minutes, with History, Copy MOM and Print. See [Service Review](#service-review).
- **Lets several people plan the same Sunday at once.** Everyone who opens the same service date edits one shared draft, live, like a shared document. See [Live collaboration](#live-collaboration).
- **Opens Scripture passages.** A small **View passage** button appears beside Call to Worship, Scripture Reading, Congregational Reading of Scripture and Sermon once a reference is typed. It opens the ESV text in a reading modal (see [Bible passages](#bible-passages-esv)). Passages are only read, never put into the copied liturgy, the poster or the database.
- **Shows a live preview,** copies plain text for Messenger, clears single fields or everything (Clear All), keeps the unsaved draft on the device, and counts completed fields.
- **Saves the finalized liturgy** to Supabase, one per service date. Every field must be filled, and saving asks for confirmation. Saving a date that already has a liturgy asks before replacing it. If another device changed it in the meantime, you choose between loading their version and replacing it with yours.
- **Updates Last Sung** in the sheet after a confirmed save, then shows one of these:
  - **"Liturgy saved successfully. Google Sheets Last Sung dates have been synchronized."** This appears only when Google confirms the change.
  - **"Liturgy saved. Google Sheets synchronization pending."** This comes with a **Retry Sync** button. The saved liturgy is never lost.

### Creed rotation, Communion Sunday and song roles
- **Creed rotation (Last Sunday):** the form suggests the other creed after the most recent finalized Creed Reading service before the selected date (finalized liturgies only, manual choices included). The suggestion fills the field only when it is empty and only once per date, so a planner's choice, a saved draft or another planner's edit is never overwritten. Underneath, a note reads "Last month we did … — date", "Previously used: … — date" for an older service, or "No previous creed reading recorded."
- **Communion Sunday:** follows the church's Order of Worship: Preparatory Song, Welcome and Announcement, Call to Worship and Prayer of Adoration with two songs, **Scripture Reading**, Prayer of Confession and the Confession Song, Congregational Reading of Scripture, Prayer of Thanksgiving and its song, Pastoral Prayer and its song, Sermon Passage, Response Song, Communion Proper with the Communion Song, Benediction, Moment of Silence and Reflection, Doxology; then Preacher, Service Leader, Music Leader, Scripture Reader (and Pastoral Prayer and Communion Fencing). Scripture Reading and Congregational Reading of Scripture are separate fields and sheet rows (38 and 10).
- **Song roles:** Songs 4, 5 and 6 show "(Confession Song)", "(Thanksgiving Song)" and "(Anticipatory Song)" muted beside their labels. These are form hints only, never part of titles, searches or any generated liturgy.
- **Scripture references** that are clearly wrong (an unknown book, a chapter the book doesn't have, a range running backwards) show a warning under the field; saving isn't blocked and nothing is corrected automatically.
- "Prayer of Confession" has no colon in Text Preview and Copy Liturgy; headings followed by a value keep theirs.

## Poster
- **Where the code is:** everything lives in [`src/poster/`](src/poster).
  - `config.ts` holds every size, colour and position, measured from the Canva export.
  - `content.ts` maps the form to the poster's order of worship.
  - `layout.ts` wraps and fits the text.
  - `render.ts` draws the poster on a canvas.
- **Preview and download match:** both draw the same layout with the same function. The preview simply scales it down.
- **Order of worship:** the poster adds the printed-only elements (Welcome and Announcement, Benediction, Moment of Silence and Reflection, Doxology) and shows each song as a bullet. It follows the template:
  - The Communion poster adds Communion Proper and *Communion Song: Behold The Lamb*. Pastoral Prayer and Communion Fencing remain in the written liturgy only.
  - The Second Sunday poster includes *Congregational Prayer and Praise* with both songs. Exhortation remains in the written liturgy only.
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

## Worship Planning

Open **Worship Planning** from the signed-in module switcher or sidebar at `/worship-planning`.

- **Weekly Worship** reads the saved liturgy for the selected Sunday. It retains repeated songs, CPP selections and the fixed Communion song. Changes arrive through Supabase Realtime. SongList listening and chord links open separately.
- **Chord sheets** live only in the [shared Google Drive chord folder](https://drive.google.com/drive/folders/124i25uF3bwmAB_6yBJ_Z_ayBfzhoy4-t), subfolders included. Each song is matched to a file by name. Exact names win, ignoring case, punctuation, hyphens, underscores, spacing and the extension. If there is no exact name, the app accepts a close one, such as a name with "(Key of C)" or "Chords" added, a near spelling, or a shortened title. Close matches carry an **Approximate match** label. `Title.pdf`, `Title(1).pdf`… uploaded together open as one multi-page sheet. **Change** lists every candidate, including each of those files alone, and searches the whole library. A choice is remembered for every service with that song, and a chosen file that is later deleted falls back to name matching.
- **Add Chord** uploads a PDF of up to 15 MB to the folder under the song's SongList title, in title case, and shows it at once. An existing PDF with that title is shown instead of being uploaded twice. **Replace** asks first. It updates a PDF that matches by name in place, so its link, sharing and Drive version history stay. Otherwise it adds a new PDF and leaves the old file untouched.
- **Sync** re-reads the folder. The library is also read when the page opens and when you return to the tab, so files added directly in Drive appear. The status line shows the last successful sync and how many sheets were detected, matched and unmatched. If Drive cannot be reached, the last good listing stays and remembered sheets still open. Missing chord sheets are not reported until Drive can be read.
- **Music Team Schedule** saves one versioned record per calendar month. Copy the text or export a 2160 × 2700 PNG from the current editor. Clear resets the editor after confirmation. Save persists those changes.
- Saving a nonblank leader updates the corresponding working draft and any saved liturgy in one transaction. The app lists conflicting leaders before applying changes. Blank leaders leave existing liturgy assignments intact. Changes to a liturgy alone do not rewrite the monthly schedule. The existing Last Sung and workbook exports remain tied to the planner’s finalized save action.

Apply `20261217090000_worship_planning.sql`, then `20261217120000_drive_chord_library.sql`. The second migration stores Drive links in `chord_sheets` (file ID, name, URL, type, modified time). It stops new uploads to Supabase Storage. PDFs uploaded there before stay readable and offer **Move to Drive**.

### Chord library setup (Google Drive)

`/api/chords` lists the folder through Drive API v3, following every result page and subfolder. It streams files to the viewer and relays uploads in 4 MB chunks to a Drive resumable upload. Only the signed-in planning account can call it. It serves only files inside the folder. Google credentials and tokens never reach the browser.

1. In Google Cloud project `eccm-liturgy-planning`, **enable the Google Drive API** (APIs & Services → Library → Google Drive API).
2. **Reading and replacing.** Share the chord folder with `liturgy-sheets@eccm-liturgy-planning.iam.gserviceaccount.com` as **Editor**, leaving the existing sharing as it is. With only this step, detection, viewing and Replace work.
3. **Adding new files.** Google gives service accounts no storage quota in a personal My Drive, so new uploads need the folder owner's authorization:
   1. Go to **Google Auth Platform → Branding**, set an app name and support email, and choose **External**. Under **Audience**, set the publishing status to **In production**. In Testing, refresh tokens expire after 7 days. Unverified is fine for the church's own account: you'll see a warning once while authorizing.
   2. Under **Clients**, create an OAuth client of type **Web application** with the redirect URI `https://developers.google.com/oauthplayground`.
   3. Open the [OAuth 2.0 Playground](https://developers.google.com/oauthplayground). Under the gear, tick **Use your own OAuth credentials** and enter the client ID and secret. Authorize the scope `https://www.googleapis.com/auth/drive` while signed in as the **folder owner**, then choose **Exchange authorization code for tokens** and copy the **refresh token**.
   4. In Vercel, add the server-only variables `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET` and `GOOGLE_DRIVE_REFRESH_TOKEN` (`vercel env add`, Production and Preview), then redeploy. When they're set, the app uses them for all Drive access. Access tokens are refreshed automatically.
   5. If the refresh token is revoked, for example after a password change, the app reports “Google Drive authorization expired”. Repeat step 3.3.
   If the folder is moved to a **shared drive** instead, steps 3.1–3.4 aren't needed: add the service account as a **Content manager**.
4. `CHORDS_DRIVE_FOLDER_ID` overrides the folder, for example with a test copy in Preview. It defaults to the shared chord folder.

## Bulletin

Open **Bulletin** from the sidebar, or go to `/bulletin`. It replaces the weekly Canva preparation. The templates were reproduced from `src/Bulletin_OrdinarySunday.pdf` and `src/CPP_TEMPLATE.pdf`, two reference files that are never modified.

- **Templates.**
  - *Ordinary Sunday* is a folded booklet: a front and a back cover with ten numbered pages, on A2 landscape sheets of two A3 panels (1683.75 × 1190.25 pt).
  - *CPP Sunday* is the song insert, printed twice per A2 sheet and cut in half.
  - *Communion Sunday* is shown but disabled until its template exists.
  - The suggested template follows Liturgy Planning's own template for the date.
- **One document, three views.**
  - *Edit* shows pages in reading order.
  - *Preview* shows reading spreads.
  - *Print layout* shows the imposed sheets. For the Ordinary booklet these are back|front, 1|10, 9|2, 3|8, 7|4 and 5|6, exactly as in the Canva PDF.
  - Added pages are imposed automatically. A folded booklet needs a multiple of four pages, and the Pages panel offers to add the missing blank pages. Nothing is reordered silently.
- **Filled from Liturgy Planning, one way.**
  - The finalized liturgy for the date fills the cover, the song titles, the attributions (from the SongList's *WORDS AND MUSIC BY*), the reading and the assignments.
  - Editing the bulletin never changes the liturgy, Last Sung or the schedule workbook.
  - Each linked field remembers what it was filled with. *Refresh* lists liturgy changes, updates unedited fields and leaves fields edited in the bulletin alone unless you choose them. Any field can be restored.
  - Cover page numbers follow their content.
- **Editing.**
  - Click to select. Drag to move, with guides and snapping. Use the handles to resize.
  - Double-click text to type with bold, italic, underline and superscript.
  - Arrow keys nudge an element; hold Shift for larger steps.
  - Ctrl/Cmd + Z, Ctrl/Cmd + Shift + Z, C, V and D work as expected, and Delete removes the selection.
  - Text boxes have Manual, Auto Fit (never below a minimum size) and Expand fitting, plus columns. Overflow is flagged in the editor, never in the PDF.
  - Recurring elements start locked.
- **Lyrics.**
  - Paste, type or import lyrics. Lines such as *Verse 1*, *Chorus* or *Repeat Refrain* become headings.
  - *Save to library* keeps them for future Sundays, per song and arrangement. Editing a bulletin never changes the library.
  - Lyrics are never fetched from websites or generated.
- **Scripture.**
  - The congregational reading is loaded from the ESV API, in two columns with alternate verses in bold.
  - Each export checks that the verses match the printed reference. The Canva sample printed Matthew 7:1-11 under *Matthew 7:12-20*; this check would have caught that.
- **Export.**
  - *Download PDF* produces either the print-ready booklet (`ECCM-Bulletin-YYYY-MM-DD.pdf`) or reading order (`…-Reading.pdf`).
  - Both are vector PDFs with Charis SIL and Arimo embedded, so text stays selectable.
  - *Print* opens the system dialog on the imposed document, with notes on scaling and duplex.
  - Before either, a check lists overflow, elements past the page edge, Scripture mismatches, missing lyrics or attributions and an incomplete booklet.
- **Assets.**
  - The logo and the Chinabank InstaPay QR are copied from the reference PDF. The InstaPay QR is cropped losslessly from the original card.
  - The newcomer QR, drawn as vectors in the original, was rebuilt module for module.
  - Both QR codes were verified to decode to the original payloads.
- **Fonts.** Charis SIL (SIL OFL 1.1) and Arimo (SIL OFL 1.1) are in `src/bulletin/fonts`, with their licences. They are loaded only by this module.

Apply `20261217140000_bulletins.sql`. It adds the `bulletins`, `bulletin_defaults` and `song_lyrics` tables, all restricted to the planning account. Until it is applied, bulletins, defaults and lyrics are kept on the device that made them, and the module says so.

## Miscellaneous: Bulletin Publishing

`/miscellaneous` publishes the weekly bulletin to its two permanent Google Drive files, whose links never change:

- **ECCM Website Bulletin** (`GOOGLE_DRIVE_WEBSITE_BULLETIN_FILE_ID`, PNG): the front page shown on ecc-manila.org. Generated from the nearest upcoming *locked* liturgy with the Bulletin module's own template and export (2480 px wide), or uploaded manually.
- **Digital QR Bulletin** (`GOOGLE_DRIVE_DIGITAL_BULLETIN_FILE_ID`, PDF): the complete bulletin behind the printed QR code, uploaded manually and published byte for byte.

Publishing replaces each file's content with a resumable Drive `files.update` (like *Manage versions → Upload new version*), through `api/publish.ts`, after an explicit confirmation. The file ID, name, folder and sharing never change, and no file is created. The server checks the liturgy version and lock again, refuses an older Sunday than the one already published, allows one publication per destination at a time, checks the file signature, and records success in `bulletin_publications` only after Drive returns the same SHA-256. The existing Drive identity (service account) is reused; both files must be shared with it as Editor.

## Kids Ministry

`/kids-ministry` is the Sunday School workspace: **Schedule**, **Resources**, **Poster** and **Budget Tracker**. The live “- NCC Schedule -” Google Spreadsheet (`KIDS_MINISTRY_SPREADSHEET_ID`) stays the record of the schedule, curriculum, preparation tracker and food menu; Supabase holds only what the sheet has no place for.

### Spreadsheet mapping (verified against the live sheet, December 2026)

| Worksheet | Read | Written by the app |
|---|---|---|
| New City Catechism Curriculum | A Date, B Q# (lesson number, or text such as `NO CLASS (Conference)`), C Title, D Teacher, E Assistant/s, F Lesson Plan Link, G Teacher’s Guide, H (unlabelled) curriculum-wide resources | A, B–C (titles, new entries), D–E, F–G (only when edited) |
| Tracker | B Lesson No. (one merged block per lesson), C Activity, D Person, E Status | D and E of one task row |
| Fund | A Sunday (1st–4th), B Food, C Drinks, D Estimated Budget | never |
| NCC Volunteers, Minutes, Kids Outreach-Pasay Bible Study | linked from Resources | never |

- Volume title rows (“Volume 1: …”, “Part 3: …”) and their `Date | Q# | …` header rows are kept where they are.
- Dates are explicit dates or chains such as `=A42+7`. Text such as `December-January 3, 2027` stays text and blocks the Sundays between its neighbours. A lesson with no date is unscheduled.
- Entries without a lesson number are classified from their text: `NO CLASS …`/`No Classes` (no class), `… Break …` (break), anything else (special activity). Some entries, such as “Orientation”, are written in the Title column.
- Links are read from smart chips, rich-text links, cell links, `HYPERLINK` formulas and plain URLs, with their visible labels. Column H is shown as **shared resources** per volume, never as a lesson’s own.
- The Tracker’s Person column has a strict dropdown in the sheet. The app accepts free text but explains when Google Sheets would refuse a name that is not on that list; the list itself is not changed.

### Rescheduling

Cancelling an upcoming lesson inserts a `NO CLASS (reason)` row on its Sunday (merged B–F, like the existing ones) and, by default, moves the lesson and every later scheduled lesson in curriculum order: each takes the next Sunday a lesson already held, so gaps the ministry left stay gaps. Only the last one reaches a new Sunday, skipping Sundays that already have an entry. Lesson rows never move between volumes, so their links, chips, notes and Tracker association stay with them. Only their dates change. Rows that block a Sunday keep their dates and move up only when the date order needs it. Date formulas from the first changed row are rewritten in the sheet’s own `=A{previous}+7` style; explicit dates stay explicit, and a formula cell that must hold a fixed date gets the date format. Unscheduled lessons are never given dates automatically.

- **Teachers and assistants:** *Keep them with their original Sundays* (default) or *Move them with their lessons*. New Sundays start unassigned; the cancelled Sunday’s people are kept in the change history.
- **Cancel without rescheduling** leaves the lesson in place with no date, listed as waiting to be rescheduled.
- **Never moved:** past classes and classes recorded as completed. A class counts as completed only when someone marks it; a past date alone does not.
- **Needs review:** a reschedule that would pass through a date two rows claim (the live sheet has *Break/Team Meeting* and Lesson 36 both on March 7, 2027), or land in a text holiday range, is shown and cannot be saved until the sheet is fixed.

### Saving and synchronization

`api/kids.ts` reads the workbook on every open and refresh. Each change is previewed first (`action: preview`, never writes). Applying it:

1. checks the deployment may write (below);
2. records the operation in `kids_ministry_schedule_history` as `applying` (a unique index allows one at a time, so writers never interleave);
3. reads the sheet again and rebuilds the plan, which must match the preview’s hash, otherwise the person sees the updated preview;
4. sends one atomic `batchUpdate` with targeted requests only (insert, move, update and merge rows; never whole-sheet writes). Text goes in as string values, so `=…` is never run as a formula;
5. reads the sheet back and compares every row with the expected result before reporting success, then stores the before and after state for undo.

An edit also sends the values the person started from. If the sheet changed meanwhile, both versions are shown, and the person keeps theirs or takes the sheet’s. A write that never reported back is checked against the sheet, never repeated. **Undo Rescheduling** restores a cancellation only if every affected row is still exactly as the cancellation left it and no affected class has passed or been completed.

**Write safety:** only Production writes to the live spreadsheet. A Preview or local build pointed at the live sheet is read-only and says so, which is the same rule as the liturgy schedule sync.

### Food, poster and budget

- **Food is per Sunday.** The Fund menu is applied by the date’s Sunday of the month (1st–4th). Cancelled classes don’t shift it, a fifth Sunday needs a choice, and a date’s own choice (menu, custom with cost, or none) lives in `kids_ministry_food`.
- **Poster** “Kids Ministry Schedule”: 3000 × 3000 PNG in Lora on cream with the ECC Manila logo, independent of the app theme. A cancelled class gets a NO CLASS poster. Poster edits never change the schedule. File name `ECCM-Kids-Ministry-Schedule-YYYY-MM-DD.png`.
- **Budget Tracker:** requested, approved and received funds per month, and expenses by category, all stored and summed in whole centavos.
  - *Remaining available* is received minus expenses, and shows as unavailable until funds are received. Nothing carries over between months on its own.
  - The estimated food budget covers active classes only and is kept separate from actual expenses. *Record expense* prefills an estimate for the person to confirm.
  - Copy Summary, Download PDF (Arimo, with the ₱ sign) and Print are available.

Tables (migration `20261222090000_kids_ministry.sql`, planning account only through RLS): `kids_ministry_schedule_history`, `kids_ministry_class_metadata`, `kids_ministry_food`, `kids_ministry_monthly_budgets`, `kids_ministry_expenses`. Expenses are not written to Google Sheets.

**Access:** the existing service account (`liturgy-sheets@…`, keyless Workload Identity Federation) reads the workbook, as checked with a read-only token. It needs **Editor** on the spreadsheet for writes. No new Google project or credential is used.

**Later:** the Pasay outreach schedule is linked, not merged. It can become its own section using the same reader.

## Resources

A read-only directory of the ministry's shared links, at /resources. It covers service planning sheets, the meeting room, worship references, Kids Ministry folders, the Canva bulletin template, sermon recordings and the church website. It is grouped by category, and you can search it by name, description, category or type.
- **Opening a resource:** the whole row opens the resource in a new tab, and the link button beside it copies the URL. The app doesn't embed or read the documents. Each one keeps its own Google or Canva sharing, so some need an account that has been given access.
- **Where the links live:** the links are internal ministry information, and this repository is public. They are therefore kept in the server-only environment variable RESOURCES_DIRECTORY, not in the code or the browser bundle.
- **Who can read them:** GET /api/resources returns them only to the signed-in planning account. It is rate-limited and its responses are never cached. The Kids Ministry notice takes its spreadsheet link from the same endpoint.
- **Format:** the variable holds a JSON list of { "id", "title", "description", "category", "kind", "url" }.
  - kind is one of sheets, docs, drive, meet, canva or website.
  - category is one of the categories in shared/resources.ts, which sets their order on the page.
  - Links must use https and match their kind's host.
  - Tracking parameters such as bclid and utm_* are removed, but sheet tabs (gid) and anchors are kept.
  - The Kids Ministry notice looks for the id kids-schedule.
- **Changing the directory:** run ercel env rm RESOURCES_DIRECTORY production, then ercel env add RESOURCES_DIRECTORY production and paste the updated JSON. Do the same for preview, then redeploy. An invalid list makes the page say the directory is unavailable, and the server logs the reason.

## Study Area

Open **Study Area** from the module menu, a planning reference or the passage viewer. It is a Scripture-first reader: one toolbar and the passage. **Hebrews 7 ⌄** opens the book and chapter navigator (Old Testament, New Testament and chapter columns on wide screens; a sheet with Testament tabs, book search and a chapter grid on phones). The translation chip switches between ESV, NASB 2020, NIV 2011 and KJV (American Edition) on the same passage; the search field takes references such as "Heb 7" or "1 Cor 13:4-7"; previous and next cross book boundaries. **Aa** sets text size, line spacing, width, verse numbers, headings and paper page (remembered on the device). **Focus** hides the workspace chrome (Esc leaves). **Commentary** (Matthew Henry, Spurgeon) and **Previous Service Review** are optional panels, one at a time, loaded only when opened; a passage opened from a Liturgy Planning field (for example the Sermon) opens that element's feedback first. **Study Tools** holds annotation, notes and the PDF download. The address carries the passage and translation (`/study-area?passage=Hebrews+7&version=NIV`), Back and Forward move between passages, and the last passage reopens on return. Chapter titles are not shown: none of the configured providers supplies licensed chapter titles.

**Annotations are temporary.** Drawings, highlights, notes and the session's studies live only in this browser tab's memory: they are never written to localStorage, sessionStorage, IndexedDB, Supabase or any cloud storage, so a reload, a new tab or another device starts clean, even on the shared account. **Export PDF** (the browser's print-to-PDF) is how a study is kept; the toolbar says so. Before signing out with work that hasn't been exported, the page offers **Download Study**, **Discard and Continue** or **Cancel**, and reloading or closing the tab triggers the browser's own warning. Signing out clears the session's studies. Earlier versions kept studies in an IndexedDB database named `eccm-personal-studies` on each browser; it is left in place and never written. When it holds notes, **Study Tools → Export older saved notes** downloads them as a text file. Only Bible references and edition choices go through the authenticated Scripture endpoint. Panel widths and commentary choices are remembered as preferences.

Choose **Annotate passage** for pen (P), highlight (H), underline (U), text (T), eraser (E) or read (R). Use Ctrl/Cmd+Z to undo and Ctrl/Cmd+Shift+Z to redo while annotating. Marked pages scale as a unit. Switch to Reader for reflow on small screens. If the source changes, the app withholds marks to prevent misplaced annotations.

Desktop Study Area keeps the reader and its side panel independently scrollable. On smaller screens, switch panels with the tabs. Select the type icon beside the passage search to adjust reading size, line width and desktop panel width. The export preview keeps the reader mounted so returning preserves in-progress tool history.

**Bible navigation** opens from the current reference. Choose a testament, search by book or abbreviation, then pick a chapter. Enter a direct reference such as Heb 1:1–4 to look up a range. The planning viewer stays on ESV.

**Translations** default to ESV. Study Area remembers the local choice. Add server-only REST_API_BIBLE to Vercel Preview and Production alongside ESV_API_KEY. Never use a VITE_ prefix for these secrets. Run `node scripts/check-editions.mjs` in a trusted environment with the key configured to inspect catalog metadata. The protected Scripture endpoint only accepts registered editions and canonical book IDs for API.Bible.

| Edition | Verified API.Bible ID | Source |
| --- | --- | --- |
| NASB20 | a761ca71e0b3ddcf-01 | Lockman, 2020 |
| NIV | 78a9f6124f344018-01 | Biblica, NIV11 |
| KJV | a6aee10bb058511c-02 | American Bible Society, Western Protestant Bible |

All three catalogs contained the 66 canonical books. The REST reader uses plain text with headings and verse markers. It accepts one chapter or a continuous verse range within one book. Footnotes are disabled. The app uses the edition's notice, filters excluded KJV territories using Vercel geolocation, and reports a [FUMS view](https://docs.api.bible/guides/fair-use/) with the provider token and pseudonymous device and session IDs. Personal notes and drawings stay on this browser. Existing marks stay in the legacy ESV fields. Other editions use separate local layers in the same study, sharing the personal notes. The text fingerprint guards against changed wording.

**Commentary** starts closed. Link to Scripture follows the current reader. Turn it off to browse independently. The source and font size are remembered. Closing the panel restores linked mode. A source section may cover several verses. Only provider-supplied headings are identified as exact matches.

- [Matthew Henry Bible Commentary](https://bible.helloao.org/api/c/matthew-henry/books.json) uses the [HelloAO catalog](https://bible.helloao.org/api/available_commentaries.json) public-domain entry. It lists 1,167 chapters across 65 books and omits Song of Solomon. The catalog does not certify an unabridged edition. The browser requests book and chapter only when needed.
- Charles H. Spurgeon, [The Treasury of David, Volume 1](https://www.gutenberg.org/ebooks/79723), public-domain original expositions on Psalms 1–26. Local files in public/commentary/spurgeon contain only the Exposition portion of each psalm, excluding editorial matter and the collected notes of other writers. The source supplies chapter-level text.

**Export PDF** previews an A4 portrait document by default. Choose content, paper and orientation, then Download PDF and Save as PDF in the browser. Disable browser headers and footers. ESV exports use ECC Manila's reported noncommercial ministry permission for complete selections within the existing API limits. Other editions allow notes, references and optional public-domain commentary. The app keeps their text and associated marks out of PDF files pending explicit permission under the [provider terms](https://api.bible/terms-and-conditions) and applicable publisher licenses. Page numbering depends on browser support.

## Shared reminders

Open the bell in Liturgy Planning. Pending reminders carry over between dates. Due and overdue indicators follow Manila time. The active count changes only after a successful write or shared update. Approval is a named acknowledgment under the shared account. Reopening returns the item to Active and clears the current approval fields. This is not a permanent action log.

Apply the reminders migrations in chronological order. `20261216100000_reminders.sql` depends on public.is_planning_account(). The follow-up `20261216110000_reminder_insert_id.sql` allows authenticated planning inserts to specify a UUID. Each creation form retains that ID across retries so a lost response cannot cause a second insert. The initial migration adds authenticated row policies, protected timestamps, version checks and a publication entry if supabase_realtime exists. Without this migration the bell reports a refresh error and the rest of planning remains usable. Clients subscribe to Postgres Changes and reload on panel open, reconnection, focus or return to planning. No personal studies or service review content enter the reminder table.

## Service Review

The second module, at **/service-review**, is the archive of the weekly planning meeting (Monday 8:00 PM, Manila time) that reviews the previous Sunday. Switch modules from the title in the header. Liturgy Planning stays open in the background, so its draft and any typing in progress are kept.

### What it shows

- **Default date:** it opens on the most recent completed Sunday in Manila time. On a Sunday it switches to that day's service from 1:00 PM.
- **Navigation:** previous/next week arrows, a date picker, and **History**.
- **Left column:** that Sunday's **finalized liturgy**, read-only and rendered exactly as it was copied. If the date has no finalized liturgy, it says so; another Sunday's liturgy is never substituted.
- **Right column:** the **minutes of the meeting**: service date, meeting date and time, attendees, then the minutes as written, plus the last-updated time and who saved it. **Previous review** opens the review before it for reference, without leaving the current one.
- **Phones:** the two columns become **Meeting Minutes** and **Liturgy** tabs.

### Sections in pasted minutes
- **Headings:** a line that is exactly a liturgy element (from Liturgy Planning and the Bulletin) or a ministry category (Service Leading, Music Ministry, Foundations Class, Other Matters, Action Items, …) always starts its own section, even with no blank line before it, in any pasted form ("III. PRAYER OF THANKSGIVING:", "**Sermon**", "- Foundations Class", "## Other Matters"). It's shown by its clean name. A small list of aliases maps common variants ("Thanksgiving Prayer", "Sermon Review", "Foundation Class", "Other Concerns"); a sentence that only mentions a heading stays a point. Other headings are recognised from reliable formatting (markdown, bold, or a short title line after a blank line). The list is in `src/utils/momHeadings.ts`.
- **Pasting:** rich text from Google Docs, Word or Notion keeps its headings and nested lists; if converting would drop any word, the plain text is used instead. A full paste switches to the formatted view to review before saving. Sections keep the order they were written in.
- **Corrections:** **Edit Sections** in the formatted view renames or merges sections, adds one, and makes a point a heading, moves it or removes it. Each is a small edit to the saved text, with Undo.
- **Storage:** the minutes are still saved as the text itself and the sections are read from it, so earlier reviews show the improved sections without being rewritten.

### Writing the minutes
- **Create Service Review** opens a blank document. Meeting details default to Monday at 8 PM. Select attendees or type custom names.
- Type or paste the minutes, or use **Upload Text File** to import a UTF-8 `.txt` file locally. Confirm before replacing existing text. The original file stays on your device.
- **Save Minutes** saves a draft or updates an existing finalized review. **Finalize Review** requires a meeting date, time, attendee and nonblank minutes.
- **Edit Minutes** asks for confirmation on a finalized review. **Cancel Editing** asks before discarding changes.
- **Raw Text** preserves the source. **Formatted Preview** derives metadata and sections locally from recognizable headings. A conflicting service date must be corrected before saving. Parsed attendees take precedence on save. Historical content is parsed on display without rewriting records.
- **Copy MOM** offers the original document or a formatted copy. Use section controls to search, jump, expand or copy individual sections.
- **Print / PDF** opens the browser print dialog with the meeting details and minutes.



- **One review per service date,** enforced by the database.
- **Conflicts:** saves include the version they started from. If another device saved first, or created the same date first, you choose between keeping theirs and replacing it with yours. Nothing is overwritten silently.
- **Unsaved edits** are kept on the device until saved or discarded. They survive a failed save or a reload and are offered again on the next **Edit**. Leaving the page or module with unsaved changes asks first.
- **Service Review never touches Google Sheets or Last Sung.**

### Data

- [`supabase/migrations/20261215080000_service_reviews.sql`](supabase/migrations/20261215080000_service_reviews.sql) creates `service_reviews` with these columns:
  - `service_date`, which is unique;
  - `meeting_date` and `meeting_time`;
  - `attendees` and ordered `sections`, both JSONB, with stable ids for sections and points;
  - `status`, `version`, and server timestamps;
  - generated search columns for attendees and legacy records.
- [The document migration](supabase/migrations/20261216090000_review_content.sql) adds `content` for minutes and keyword search. Original sections remain available for verification.
- Security rules are the same as for liturgies: the planning account only, and no deletes.
- **History** lists reviews newest first, 20 at a time. It searches all the minutes by keyword and by attendee, filters by month or year, and shows each Sunday's preacher from its liturgy.
- **Code:** `src/pages/ServiceReviewPage.tsx`, `src/components/service-review/`, `src/hooks/useServiceReview.ts`, `src/services/serviceReviewRepository.ts` and `src/utils/serviceReview.ts` (formatting, dates and editing helpers, unit-tested). The module is lazy-loaded.

## Live collaboration

### What people see

- **A name on each device:** the first time the app opens on a device, it asks "Who is planning?", with each planner's picture (or initials) and **Other** for typing a name. The list comes from **Planner Profiles** in the Admin Console. The name is remembered on that device and can be changed from the presence list; if an administrator deactivates it, the planner is asked to choose again. Everyone shares one login, so names are self-reported collaboration identities, not accounts: choosing one grants nothing.
- **Who's online:** **● Live · N editors online** counts planners, not tabs (several tabs of one planner count once). In the sidebar (1200px and wider) the status and the circular avatars sit in separate rows, up to three avatars plus an accurate **+N**, fitted to the space available; hover or focus an avatar for the name. On narrower screens the header shows the status and count. Click either for everyone online, with pictures. The state reads Connecting, Reconnecting or Offline when not live.
- **Arrivals:** when another planner joins the date you're planning, a small notice says "Jervil has joined us." for about four seconds. It never takes focus or blocks the form, is silent, and is never shown for yourself, for people already online when you join, for a refresh or reconnect within a minute, for extra tabs, or for someone switching names.
- **Who's editing what:** a small note such as "Joshua is editing…" or "Jervil is selecting a song…" appears beside a field someone else is in. It disappears when they leave the field or disconnect, and stale notes expire after two minutes.
- **Saving:** the Service card shows *Saving…*, *All changes saved* (only after the database has confirmed), *Offline · changes not synced yet*, or *Synchronization failed · Retry*.
- **Conflicts:** if two people change the same field at the same moment, one change is saved. The other person sees "X changed this to … while you were editing", with **Keep mine** or **Use theirs**. Nothing is overwritten silently, and finalizing is blocked until every conflict is resolved.
- **Template changes** apply to everyone. If filled fields would drop out of the liturgy, the app asks first.
- **Clear All** clears the draft for everyone, after the confirmation "Are you sure you want to clear this shared liturgy? …".
- **Changing the date** only affects your own screen; you join that date's draft.

### Shared drafts and finalizing

- **One shared draft per service date** lives in Supabase (`liturgy_drafts`). It's created the first time someone opens that date. If a finalized liturgy already exists for the date, the draft starts from it.
- **Saving the draft is automatic:** text is saved after a 0.7-second pause in typing; dropdowns, song choices and clearing a field save immediately. The draft stays after everyone leaves and reopens on any device.
- **Save Liturgy finalizes** the shared draft:
  1. It sends any unsaved edits.
  2. It claims finalization in the database. Only one device can, and only if nobody changed the draft in the meantime.
  3. It saves the finalized liturgy and updates Last Sung.

  Everyone else sees "Finalized by …", and editing locks. **Reopen to Revise** (with confirmation) unlocks it. If the save fails, the finalization is undone.
- **Draft autosaves never update Google Sheets.** Only finalizing does.

### How it works

- **Every change goes through a database function** (`set_liturgy_field`, `set_liturgy_template`, `replace_liturgy_values`, `finalize_liturgy_draft`, `reopen_liturgy_draft`). The function locks the draft row and checks the field's revision. A write based on an old revision is rejected as a conflict.
- **The database broadcasts each change** with `realtime.send` to the private channel `liturgy-draft:YYYY-MM-DD`, carrying only that field and its new revision. Clients never broadcast values themselves, which avoids echo loops. Old or duplicate events are ignored by revision.
- **Presence** on the same channel carries each tab's name and the field it's in. It's updated only when focus changes, and at most once every 6.5 s (Supabase allows 5 presence calls per 30 s).
- **Reconnecting:** after a drop the app rejoins automatically (backing off up to 30 s), re-reads the draft, and sends what was waiting.
- **Offline edits** are kept in the browser (`liturgy:unsaved:<date>`) until the server confirms them. If someone else changed the same field meanwhile, they come back as conflicts.
- **Who can access drafts:** the table and channels are limited to the planning account. Anonymous users can't read drafts or join channels, and nobody, the planning account included, can write the table directly.
- **Code:** `src/collab/` holds the revision rules (`draftState.ts`, unit-tested), the live hook (`useSharedDraft.ts`) and editor identity (`identity.ts`).
- **Free plan:** Supabase Realtime allows 200 concurrent connections, 100 messages a second and 256 KB per broadcast. A planning session uses a few connections and a handful of small messages per minute.
- **Prototype:** the GitHub Pages prototype keeps its single-device draft.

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
| Hosting | Vercel project `eccm-liturgy` (Hobby), served at https://eccm-workspace.vercel.app and https://eccm-liturgy.vercel.app. Deploys from `main` automatically. Preview deployments use the **test copy** of the sheet. |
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

[`supabase/migrations/20261215070000_liturgy_drafts.sql`](supabase/migrations/20261215070000_liturgy_drafts.sql) adds the shared drafts:

- **`liturgy_drafts`:** one row per date, holding the template, `draft_data` (JSONB), per-field revisions and last editors, `version`, `status` and who finalized it and when.
- **The functions above,** which are the only way to change a draft.
- **Realtime authorization policies** for the `liturgy-draft:*` channels.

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

- The sheet must keep a table (or tab) named **SongList** with these headers: `TITLE OF SONGS`, `Last Sung`, `THEME`, `Lyrics Link` and `Chords Link`. Columns are found by header name. The whole tab is read every time, so new rows appear without any code change or redeploy.
- **The service account must stay shared as Editor:** `liturgy-sheets@eccm-liturgy-planning.iam.gserviceaccount.com`. It was added without changing any other sharing.
- Separate themes with commas in `THEME`. The app normalizes spacing and capitalization locally. The production API reads displayed values, hyperlinks, literal HYPERLINK formula targets and rich-text links in one grid request. The public visualization fallback can only read visible URL text.
- **How Last Sung is written:**
  - It's written only after a confirmed, successful save, never on selecting songs, editing, copying, clearing or cancelling.
  - It includes the seven songs, both CPP songs on second Sundays, and "BEHOLD THE LAMB (COMMUNION HYMN)" on first Sundays. Repeated songs count once.
  - Each song is matched **by title on every request,** never by a stored row number. Titles that appear twice in the sheet are skipped and reported.
  - Only the Last Sung cell is written, as a date value, so the sheet's own format ("December 20") stays.
  - A newer date is never replaced by an older one, so retries change nothing.
  - The sheet is read back to verify before success is reported.
  - If a song is removed from a liturgy that already updated Last Sung, its date is **not** reset. The app lists it under "Check Last Sung" so someone can fix it by hand.
- **When the server re-reads the SongList:** when the app opens, when a dropdown opens (at most every 10 seconds), every 5 minutes, and from the refresh button. After verified Last Sung updates, the app refreshes the shared song cache. If the sheet can't be reached, the last good copy is used and labelled as such.

## One-way schedule sync

Only a successful finalized save in the authenticated planner starts a schedule update. The protected POST /api/schedule receives a service date and version, reads the latest saved liturgy through the caller’s Supabase permissions and uses the SongList service account. Grant it Editor access to the schedule. Set MINISTRY_SCHEDULE_SPREADSHEET_ID on the server separately from SONGLIST_SPREADSHEET_ID. Production accepts the [designated workbook](https://docs.google.com/spreadsheets/d/1pGMB56vRIrTdW-KWqIaPB2qwXPGACzRFkwXmgWx9Qmo/edit) only. Preview and development require an isolated copy. Never use a VITE_ variable for this setting.

Only Revised is targeted. The first three columns hold labels and links. Row 2 contains Manila calendar dates, including formula results and full-year US dates. The sheet currently uses Asia/Shanghai (also UTC+8 for these services). Date matching uses calendar days without timezone conversion. The five consecutive January 3–31, 2026 Sunday headers immediately following December 27, 2026 were confirmed to mean January 2027. The sync recognizes this exact sequence without editing the headers. Correcting the original dates in Sheets removes the need for that exception. Other invalid, duplicate or unordered headers stop the update.

| Revised rows | Active saved fields |
| --- | --- |
| 6–10 | Preacher (including guest), sermon text, service leader, Scripture/Creed reader, congregational reading or creed |
| 13–14 | CPP exhortation, music lead |
| 37–38 | Call to worship, Scripture reading |
| 40–46 | Preparatory, two congregational songs, confession, thanksgiving, before sermon, response |
| 47–48 | Two CPP songs |

Names and titles are written literally. Hidden fields, Volunteers, unrelated ministries and unsupported fields stay untouched. Explicit empty strings clear mapped values. Missing active keys, conflicting formulas, rich text, links and unexpected labels require review. A missing date uses an empty column in order or inserts one, copying schedule formatting, validation and width without prior assignments. New date headers use actual date values. Existing formulas are preserved.

A temporary named range ECCM_LITURGY_SYNC serializes application writes across instances. An interrupted lock can be reclaimed after 90 seconds. Direct spreadsheet edits cannot be made transactional with Supabase. Avoid structural edits while saving. The server rechecks the version and headers before writing and reads back the result. A failed or interrupted update leaves a browser-local retry marker. Use **Retry schedule update** on that service date to send the latest saved version without saving again or repeating Last Sung. No automatic backfill, polling or data import occurs. The marker does not follow users across browsers.

## Sign-in protection

The sign-in screen doesn't call Supabase Auth directly. It sends the username and password to `POST /api/login`, which enforces a brute-force policy on the server before checking the password with Supabase. On success it returns the session, which the browser hands to Supabase with `setSession`. Sessions, refresh and sign-out work as before.

**Policy** (all numbers are in `shared/loginPolicy.ts`):
- The first two consecutive failures from one client for one username show a message. The second warns that one attempt is left.
- The third failure starts a **30-second** cooldown.
- After a cooldown ends, each further failure doubles the wait: 1, 2, 4, 8, 16 and 32 minutes, then **1 hour**, the cap.
- A cooldown ending doesn't reset the count. A successful sign-in does. So does a day without failures.
- Requests during a cooldown are refused without checking the password, adding to the count or extending the wait. The response is `429` with `Retry-After` and the server's expiry time.
- Outages, timeouts and Supabase's own rate limits give the attempt back. They're never counted as wrong passwords.
- An unknown username gets exactly the same answer as a wrong password.

**Layers.** These protect the shared account without letting one visitor lock everyone out:
1. **Client and username:** the three-attempt ladder above.
2. **Client across all usernames:** after 10 failures the same ladder starts, against someone rotating usernames.
3. **Account-wide brake:** after 50 failures for the account within 15 minutes, a client that hasn't signed in successfully in the last 30 days can try only once a minute. Devices the team already uses are exempt.

A cooldown never signs anyone out. It only affects new sign-ins from that client.

**Where the state lives.** Counters are kept in Postgres (migration `20261223090000_login_protection.sql`), in the `auth_guard` schema, which the Data API doesn't expose.
- **Keys:** records are keyed by HMAC-SHA256 values made with `AUTH_GUARD_SECRET`, so the database holds no IP address, username or password.
- **Access:** RLS is on, anon and signed-in users get no grants, and only the service role can call the three functions.
- **Concurrency:** each attempt is counted under a row lock before the password check, so simultaneous requests can't get past the limit.
- **Timestamps:** these come from the database clock.
- **Security log:** `auth_guard.events` records failures, cooldowns, refusals, the account brake and successes. It keeps only key prefixes, never passwords or tokens, and keeps entries for 30 days. Expired rows are cleared during normal use.
- **Client address:** the address comes only from Vercel's `x-real-ip`, which the edge sets. IPv6 addresses are grouped by /64.
- **If the limiter is down:** sign-in fails closed with `503`.

**Limitation: the direct Supabase path.** The publishable key is public, so anyone can still call Supabase Auth's password endpoint directly and skip `/api/login`. That path is limited only by Supabase's native rate limit, 30 sign-in requests per 5 minutes per IP. To close it, the account's Supabase password must become a long random secret held only by the server, with `/api/login` checking the team's password against a hash. Changing the account password with `npm run account:provision` signs out every device, so this needs a planned switch. See the open items in the latest change report.

## Admin Console

A private management console at `/admin`. The workspace has no link to it: type the address.
- **What it does:**
  - show an overview of the whole workspace and the readiness of the coming Sunday;
  - manage every person dropdown in Liturgy Planning (LOV Management) and the people behind them;
  - link historical spreadsheet names to people;
  - analyse assignments and the song library;
  - monitor integrations, synchronization and security events;
  - export reports.
- **Pages, by section:**
  - Overview: Workspace Overview (the landing page), Assignment Analytics, Assignment History;
  - Management: Volunteer Management (with a profile per person), LOV Management;
  - Analytics: Song Library Analytics;
  - System: System Health, Security Logs;
  - Account: appearance, the signed-in administrator, Sign Out.
- **Notification bell:** shows the number of open security incidents and opens Security Logs.

### Administrators

Administrators are their own Supabase Auth users, listed in `public.workspace_admins`. The shared `eccmplanning` account is never an administrator, and its password can't open the console.

To add an administrator, or reset one's password, run this from the repository with the Supabase CLI signed in and linked:

```bash
npm run admin:provision
```

The script asks for the administrator's email and a password of at least 14 characters at hidden prompts. It creates or updates the account and grants access. Nothing is stored in the repository, in Vercel or in the browser, and there's no public registration.

### Sign-in and sessions
- **Sign-in:** `POST /api/admin?action=login` uses the same server-enforced cooldowns as the workspace (see [Sign-in protection](#sign-in-protection)), with separate counters. A correct password for an account that isn't an administrator counts as a failure, and the session it created is revoked.
- **Separate session:** the console's Supabase client keeps its session under its own key, in `sessionStorage`. It never touches the workspace session, and it ends when the tab is closed.
- **Time limits:** after 30 minutes without activity, or 8 hours in all, it returns to the admin sign-in. Signing out of the console doesn't sign anyone out of the workspace.
- **Nothing shows before the check:** the console renders nothing until the database confirms the account is an administrator (`admin_guard()`), so a deep link like `/admin/volunteers` shows only the sign-in.

### Security model

Migrations `20261224090000_admin_console.sql` and `20261225090000_admin_intelligence.sql` are additive; no existing ministry table changes. The second adds the monitoring tables (`workspace_health_checks`, `workspace_sync_events`, `workspace_security_events`, `workspace_security_incidents`, `workspace_security_restrictions`, `workspace_rate_limit_state`). Administrators can read them; only the server can write them, through functions granted to the service role.
- **Tables:** `workspace_volunteers`, `workspace_volunteer_roles`, `workspace_volunteer_aliases` and `workspace_admin_audit_log` all have RLS on. Only administrators can read them, and nobody can write them directly.
- **Changes:** every change goes through `admin_save_volunteer`, `admin_set_volunteer_active`, `admin_reorder_volunteers`, `admin_add_alias` or `admin_remove_alias`. Each checks administrator access and writes the audit row in the same transaction, with the administrator's email, the action, the person and the before and after values.
- **What Liturgy Planning reads:** it uses `volunteer_lov()`, which gives the planning account the active names, roles and eligibility dates only, never notes, aliases or the audit log.
- **Unavailability:** administrators may also read declared unavailability, to warn about conflicts. They can't change it.
- **API check:** `/api/admin` checks administrator access on the server for every request (`is_workspace_admin()` with the caller's own token). It never trusts the browser.
- **Keys:** no service-role key is used in the browser. Search engines are told not to index the site (see [Private software](#private-software)), but that isn't relied on for protection.

### Dynamic person lists (LOV Management)
- **Where the lists come from:** the person lists formerly in `src/config/assignments.ts` (Service Leader, Scripture/Creed Reader, Preacher, Music Leader, Pastoral Prayer, Communion Fencing and CPP Exhortation) were copied into the database by migrations `20261224090000` and `20261225090000`, in the same order and with the same names. Both can run again safely.
- **One identity per person:** a person appears once in `workspace_volunteers` and holds any number of roles. Each role has its own order, eligibility dates and an optional display label (for example "Deacon JP Tolin" in the CPP Exhortation list).
- **Managing a list:** add an existing person or a new one, edit, remove from the list (with confirmation) or add back, and reorder by dragging or with the up and down buttons. Each list shows its usage, last change and its own audit history. Reordering is audited as `lov.reorder`.
- **Not managed here:** the Creed choice is fixed, because each creed changes the liturgy text. Song themes come from the SongList and Kids Ministry food from the Kids Ministry workbook's Fund worksheet; both are shown read only and stay edited in their spreadsheets. Worship Planning's people and the Kids Ministry Teacher and Assistant stay free text.
- **Guest Preacher:** "Guest Preacher (Custom)" always stays last in the Preacher list.
- **Caching:** Liturgy Planning keeps the last lists it loaded on the device (`eccm.lists.v1`). If a refresh fails, it keeps using those and says so; with nothing cached, it uses the lists that shipped with the app.
- **How Liturgy Planning stays current:** it reads the lists when it opens, when the window regains focus and every five minutes. Changes need no redeploy.

- **Deactivating:** a person, or one role, can be deactivated. That removes them from the dropdowns and from suggestions, but keeps their history.
- **Saved liturgies:** these keep the names they were saved with. A saved name no longer listed stays selected, with a warning to review it.
- **Renaming:** a rename keeps the old name as a historical name, and moves the person's declared unavailability to the new name.
- **Eligibility dates:** the optional "eligible from" date limits suggestions and fair-share comparisons to dates on or after it.
- **The suggestion engine:** it is otherwise unchanged. It still balances on finalized liturgies.

### Assignment history (read only)
- **Source:** the Service Planning spreadsheet (`MINISTRY_SCHEDULE_SPREADSHEET_ID`), worksheet **Revised** (gid `1894640268`; a copy is found by its title). It is read with the read-only Sheets scope, never written, and cached for five minutes per server. **Refresh Data** reads it again.
- **Layout, verified December 2026:**
  - service dates are in row 2 from column D;
  - Service Leader and Scripture/Creed Reader are in the rows whose column-B labels say so (rows 8 and 9);
  - "Cancelled" in row 1 marks a cancelled service.

  The sheet covers 1 February 2026 to 31 January 2027.
- **Dates:**
  - the five January columns after 27 December 2026 hold 2026 dates meant as 2027, and are read as 2027. That is the same confirmed exception the schedule sync uses;
  - any other out-of-order or repeated date is flagged under Data quality and not counted.
- **Counting rules:**
  - Scripture and Creed reading share one field, so they are one role, "Scripture/Creed Reader";
  - cancelled services are left out;
  - blank cells and placeholders ("TBA", "-", "?") are unfilled;
  - each service, role and person counts once;
  - one person in both roles on a Sunday counts as two role assignments and one Sunday;
  - assignments on or after today (Asia/Manila) are upcoming and are never called completed.
- **Matching names to people:**
  - only an exact name match counts, ignoring case, extra spaces and full stops, or a historical name an administrator linked;
  - short names such as "Eder" or "Ptr. Mark" stay under **Unmatched Historical Names** until an administrator links them. The console may suggest a person when exactly one name fits, but never links one by itself;
  - a historical name belongs to one person only.
- **Fair share:** each filled service is shared among the people eligible that day. Without eligibility dates, everyone is treated as eligible for the whole period, and the console says so. The figures describe scheduling only.
- **Reports:** the summary, Reader, Leader and history CSVs (made safe against spreadsheet formulas), the PDF (`ECCM-Assignment-Report-<period>.pdf`) and Print all follow the filters. Administrative notes are never included.
### Workspace Overview
- **Periods:** Current Month, Previous Month, Current Year, Previous Year, Last 12 Months, All Time and Custom, in Asia/Manila dates.
- **Summary cards:** each comes from real data (`admin_workspace_summary()`, the Service Planning sheet, the SongList and the chords folder). Anything the workspace doesn't track yet, such as Kids Ministry classes, says "Unavailable" instead of showing a number. Most cards open the page behind them.
- **Upcoming Sunday Readiness:** each item is Ready, In Progress, Requires Attention, Not Applicable or Unable to Verify. Only fields in that Sunday's template count, and the percentage leaves out items that don't apply or can't be verified. Kids Ministry items are "Unable to Verify" until that module is live.
- **Recent activity:** the workspace uses one shared account, so its actions are labelled "Shared planning account". Only administrator actions name a person.

### Song Library Analytics (read only)
- **Sources and precedence:** titles, themes, links and Last Sung come from the live SongList. Song selections come from finalized liturgies saved in ECCM Workspace and, for dates without one, from the song rows (40–48, matched by their column-A labels) of the Service Planning **Revised** worksheet. A service is counted once, and a finalized liturgy always wins over the sheet. Chord coverage matches titles against the chords folder in Google Drive.
- **Rules:** titles are matched ignoring case and spacing. Services on or after today are "scheduled", never "sung". Recency uses the same Last Sung rules as the song picker. CPP songs are "new" or "reintroduced" only where the liturgy recorded it.
- **Shows:** usage frequency, recency, themes, CPP songs, songs by position, a profile per song, and data quality (missing links or themes, possible duplicate titles, scheduled titles not in the SongList). Nothing is corrected automatically.

### System Health
- **Test Connections** checks Supabase Auth and Database, the SongList, Service Planning and Kids Ministry spreadsheets, the chords and bulletin Drive folders, the ESV API, API.Bible and the app itself, plus Supabase Realtime from the browser. Checks are read only, time out after 8 seconds and are cached for a minute. A response over 3 seconds is "Degraded".
- **History:** each check is recorded. The availability timeline (24 hours, 7 days, 30 days or custom) shows the worst result per interval, the share of operational checks and the average response.
- **Synchronization activity** lists SongList reads, Last Sung updates, schedule synchronization, chord uploads and bulletin publishing, with search and filters. Only reads can be retried from the console; writes are retried from the page that made them, so nothing is written twice.
- **Quotas:** Vercel, Supabase and Google Cloud usage isn't shown, because reading it needs account-level tokens the workspace doesn't hold.

### Security monitoring
- **What is recorded:** sign-in failures and cooldowns (workspace and console), requests without a valid session, refused administrator requests, rate limiting and requests from a restricted network. Events from one network in the same minute are combined.
- **What is never recorded:** passwords, API keys, authorization headers, tokens, cookies, request bodies or ministry records. Paths keep only the `action` parameter, and long identifiers become `:id`.
- **Networks:** each network is stored as a keyed hash (`AUTH_GUARD_SECRET`) with a masked address for display (`a.b.c.x`, or an IPv6 /48). A network is never treated as a person, user agents are context only and never decide a verdict, and there is no browser fingerprinting.
- **Detection rules (observation mode):** in one minute per network, 300 or more requests, 20 or more requests without a session, or 10 or more rate-limited requests open a high-severity incident; 120 or more requests, or 8 or more without a session, open a medium one. Five or more refused administrator requests in 10 minutes open a high-severity incident. Incidents can be acknowledged, marked reviewed or reopened. Nothing is blocked automatically.
- **Temporary restrictions:** an administrator can restrict one network for 1 hour to 7 days, after confirming. Requests through the workspace API then get 403. The administrator's own network can't be restricted, and the sign-in endpoints keep their own cooldowns instead. Every restriction, lift and review is audited.
- **If monitoring is down:** recording has a 1.5-second limit and never blocks a request. If it fails, requests are allowed as before.
- **Limits:** only requests that reach the app's own functions are seen. Traffic stopped earlier by Vercel's platform protection, and static pages, aren't visible. The Vercel Web Application Firewall isn't configured for this project.

### Retention

`monitor_cleanup()` runs in small batches whenever events are recorded. It keeps health checks for 30 days, synchronization events and security events for 90 days, per-minute rate counters for one day, resolved incidents and ended restrictions for 90 days, and the administrator audit log for 365 days.
## Song Preview (YouTube)

Liturgy Planning's preview panel has a third tab, **Song Preview**, for listening to the chosen songs without leaving the workspace. **It is switched off (shown dimmed) until YouTube search is set up:** add `YOUTUBE_API_KEY`, set `VITE_SONG_PREVIEW=on` in Vercel, and redeploy.
- **Sunday Setlist:** the songs selected for the date, in service order, only for the active template, including typed CPP songs (new or reintroduced) and the Communion Song on First Sundays. It follows the live draft, so it updates with every selection, date or template change, including another planner's. Empty fields are left out, and nothing needs to be finalized.
- **Playing:** one embedded player (the official YouTube IFrame API, loaded only when the tab is first opened) with YouTube's own controls, branding and fullscreen. Nothing plays until someone presses play. Playback pauses when the player is out of sight (another tab, the edit view on phones, another module) and stops when the date changes; the player is removed on sign-out.
- **Finding a recording:** choosing a song plays its preferred recording if one is saved; otherwise it searches YouTube for the title (with the SongList's author, when known) and lists embeddable results to choose from — the first result is never assumed. The search field also accepts youtube.com/watch, youtu.be, embed, shorts and live links, which play directly without a search.
- **Preferred recordings:** **Save as Preferred Recording** stores the video ID, title and channel for that song in `song_recordings` (shared by the workspace); it can be replaced or removed. No media is stored. Titles older than 30 days are refreshed from YouTube.
- **Never changes anything else:** listening or searching doesn't select songs, update Last Sung, the SongList, the Service Planning sheet, bulletins or the completion count.
- **Server:** `GET /api/youtube?q=` searches with YouTube Data API v3 using `YOUTUBE_API_KEY` (server only; restrict it to YouTube Data API v3). Searches run only when asked (never per keystroke or per song), are cached for 10 minutes and shared when identical, and are rate limited. `GET /api/youtube?id=` checks a pasted video through YouTube's public oEmbed endpoint and needs no key. Without the key, pasted links still play; quota exhaustion, private, removed, region-blocked and non-embeddable videos each get a clear message with **Retry**, **Find another recording** or **Open on YouTube**.

## Philippine Time and holidays

The header shows **PHT** and the time in Asia/Manila (UTC+8) beside the appearance button, whatever the device's time zone; it updates on the minute and when the tab is shown again. Clicking it opens a small calendar: month navigation, **Today**, keyboard navigation (arrows, Page Up/Down, Home, Escape), today in gold, the selected date outlined, holiday dots (red regular holidays, gold special non-working days, blue special working days, with labels and a legend, never colour alone), the holiday details with their proclamation, and the next three national holidays. On narrow phones the clock is in the navigation drawer. The calendar is informational: it never changes service dates, schedules or records.

Holidays come from `src/data/holidays/philippines/`, one file per year, checked against the proclamation texts:
- **2026:** Proclamation No. 1006, s. 2025; Eid'l Fitr (Proclamation No. 1189, s. 2026); Eid'l Adha (Proclamation No. 1264, s. 2026); and the 16–18 November ASEAN Summit days, which applied to the National Capital Region only (Proclamation No. 1447, s. 2026) and are marked as local.
- **2027:** Proclamation No. 1427, s. 2026. Eid'l Fitr and Eid'l Adha 2027 are listed as pending until their own proclamations are issued.
- **Other years** show "not yet verified" rather than an empty month.

**Updating:** when a proclamation is issued or amended, edit or add that year's file from the official text (date as YYYY-MM-DD, classification as proclaimed, proclamation number, source URL and the date checked), register a new year in `index.ts`, and run `npm test` (the holiday tests check dates, weekdays and duplicates). Prefer the Official Gazette or the proclamation itself; treat third-party holiday lists as hints only.

## Login accounts and planner profiles

These are separate on purpose:
- **Login accounts** (Supabase Auth) decide who can sign in. **Account Management** in the Admin Console lists them, creates workspace accounts (username) or administrator accounts (email, with an extra confirmation), changes passwords, activates or deactivates, and signs an account out on every device. Every change runs on the server with `SUPABASE_SECRET_KEY`, needs the administrator to re-enter their password (valid 10 minutes, under the same sign-in cooldowns), and is audited without the password. The last active administrator can't be deactivated, and nobody can deactivate their own account. Deactivating bans the user in Supabase Auth, ends its sessions and removes data access at once; access tokens already issued for the workspace API's allowlisted shared account expire within the token lifetime. Passwords need 12 characters (14 for administrators) with letters and numbers; a generator is included. Temporary "change at next sign-in" passwords are not supported.
- **Planner profiles** are the names in "Who is planning?". **Planner Profiles** adds, renames, reorders, activates or deactivates them, and uploads, replaces or removes pictures. Pictures are checked by their bytes (JPG, PNG or WebP), cropped in a circular cropper, re-encoded to 512 × 512 (no metadata) and kept in the private `planner-avatars` bucket, shown through signed URLs. Every planner picture in the workspace and the console uses one circular avatar, with initials as the fallback. Changes reach open workspaces through Realtime.

Neither creates the other, and a planner profile never grants access. Migration `20261226090000_profiles_accounts_media.sql` adds `workspace_accounts`, `planner_profiles` (seeded with the names that were hardcoded), the `planner-avatars` bucket and `song_recordings`, and changes `is_planning_account()` to accept active workspace accounts. The shared account keeps working throughout. **Rollback:** restore `is_planning_account()` to its email-only body (kept in a comment in the migration) and drop the new tables, functions, policies and bucket.
## Environment variables

They're set in Vercel with `vercel env add`; see [`.env.example`](.env.example) for the full list (placeholders only).

- **Browser:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SONGS_API_URL`, `VITE_SYNC_API_URL` and `VITE_BASE`.
- **Server:** `ESV_API_KEY` (Bible passages), `AUTH_ALLOWED_EMAILS`, `SONGLIST_SPREADSHEET_ID` (the real sheet in Production; the test copy in Preview and Development), `SONGLIST_SHEET_NAME`, `KIDS_MINISTRY_SPREADSHEET_ID` (the Kids Ministry workbook; only Production may write to the live one), `RESOURCES_DIRECTORY` (the Resources links; see [Resources](#resources)), `SUPABASE_SECRET_KEY` and `AUTH_GUARD_SECRET` (sign-in protection; see [Sign-in protection](#sign-in-protection)), and `GCP_PROJECT_NUMBER` / `GCP_WORKLOAD_IDENTITY_POOL_ID` / `GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID` / `GCP_SERVICE_ACCOUNT_EMAIL`. The chord library also uses `GOOGLE_DRIVE_CLIENT_ID` / `GOOGLE_DRIVE_CLIENT_SECRET` / `GOOGLE_DRIVE_REFRESH_TOKEN` to add files, and optionally `CHORDS_DRIVE_FOLDER_ID` (see [Chord library setup](#chord-library-setup-google-drive)).

Song Preview's search uses `YOUTUBE_API_KEY` (server only, never `VITE_`); without it, pasted YouTube links still play.

The Admin Console's monitoring needs no new variables: it uses `SUPABASE_SECRET_KEY`, `AUTH_GUARD_SECRET`, the spreadsheet IDs, `ESV_API_KEY`, `REST_API_BIBLE` and the Drive settings that already exist, all on the server only.

Apart from the Drive refresh token and client secret, which are server-only, no secret is needed at runtime: the publishable key is public by design, and Sheets access is keyless.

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
