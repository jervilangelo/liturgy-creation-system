# Liturgy — Sunday Worship Planning

A small web app for preparing the Sunday worship liturgy. Pick the date, fill in the songs, passages and people, and copy the finished liturgy straight into Messenger or any group chat.

**Live prototype:** https://jervilangelo.github.io/liturgy-creation-system/

## What it does

- **Picks the template from the date.** The first Sunday of the month uses the Communion template and the last Sunday uses the Creed Reading template. Every other Sunday uses the Regular template. Dates follow the Asia/Manila calendar, and the app opens on the upcoming Sunday.
- **Lets you override the template** when a week is an exception. A note shows which template the date would normally use.
- **Keeps the liturgy fixed.** Labels, order, capitalization and paragraph spacing come from the templates. Only the songs, passages and assignments are editable.
- **Shows a live preview** of exactly what will be copied.
- **Copies plain text** with line breaks intact and no formatting, so it pastes cleanly into chat.
- **Clears a single field** with the × inside it. **Clear All** asks for confirmation first, then empties every value but keeps the date and template.
- **Saves the draft automatically** in the browser (LocalStorage). It survives a refresh or reopening the browser.
- **Counts completed fields**, for example "12 of 14 fields completed". You can still copy an incomplete liturgy; a note says how many fields are empty.
- **Works on phones.** The app is one column there, with an Edit / Preview switch and a Copy button that stays in reach.

## Templates

| Template | When | Differences from Regular |
| --- | --- | --- |
| Regular Sunday | Every other Sunday | — |
| First Sunday — Communion | First Sunday of the month | No Scripture Reading line; adds Communion Proper, *Communion Song: Behold The Lamb*, and Pastoral Prayer / Communion Fencing assignments |
| Last Sunday — Creed Reading | Last Sunday of the month | *Congregational Reading of Creed* (Nicene or Apostles) replaces *Congregational Reading of Scripture* |

The date line is written as `December 20, 2026`.

## Editing names and templates

- **People and creeds:** [`src/config/assignments.ts`](src/config/assignments.ts). Each list is in the order it appears in its dropdown.
- **Templates:** [`src/config/templates.ts`](src/config/templates.ts). Each template is a list of paragraphs, and each paragraph is a list of lines (the date, a fixed text, or a labelled field).

The form, the preview, the copied text and the completion count are all built from these two files.

## Development

Requires Node 20 or newer.

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests (template output, date rules, lists)
npm run lint       # oxlint
npm run typecheck  # TypeScript
npm run build      # production build into dist/
```

> On Windows, run `npm test` from a path with an upper-case drive letter (`F:\…`, not `f:\…`). Otherwise Vitest loads twice and reports "Cannot read properties of undefined (reading 'config')".

### Project structure

```
src/
├── App.tsx                  layout, copy / clear-all actions, mobile view switch
├── components/              Header, ServiceSettings (date + template), LiturgyForm, FieldInput,
│                            LiturgyPreview, CompletionIndicator, ActionButtons, ConfirmDialog, Toast
├── config/                  templates.ts, assignments.ts  ← the single source of truth
├── hooks/useLiturgyDraft.ts the one piece of form state
├── lib/draftStore.ts        storage interface + LocalStorage implementation
├── types/liturgy.ts
└── utils/                   dateUtils.ts, formatLiturgy.ts, clipboard.ts (+ tests)
```

Values are stored by field id, not per template. Shared songs, passages and people carry over when you switch templates. Values that belong to one template (the creed, the communion assignments, the Scripture Reading) wait until you switch back to it, and they never appear in another template's output.

## Deployment

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml). It lints, tests, builds and publishes `dist/` to GitHub Pages.

The Vite `base` defaults to `/liturgy-creation-system/` for GitHub Pages. To build for a host that serves from the root (such as Vercel), set `VITE_BASE=/`.

See [ROADMAP.md](ROADMAP.md) for what comes next.
