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

## Phase 4 — Production integration (not started)

Starts after the prototype has been reviewed and approved.

- [ ] Move hosting to Vercel (build with `VITE_BASE=/`)
- [ ] Add Supabase authentication, so only authorized members can open the app
- [ ] Store liturgies in Supabase PostgreSQL, behind a new `DraftStore` implementation in `src/lib/draftStore.ts`
- [ ] Keep a history of past liturgies (browse a previous Sunday, copy it, start from it)
- [ ] Consider shared planning: several people editing one Sunday's liturgy
- [ ] Move the assignment lists from `src/config/assignments.ts` into the database, so they can be edited without a deploy
- [ ] Production deployment checklist: environment variables, Supabase row-level security, custom domain

### Notes for Phase 4

- The UI reads and writes only through `useLiturgyDraft`. The hook uses the `DraftStore` interface (`load` / `save`), so moving to Supabase means writing a new store, not changing components.
- The templates are plain data (`TemplateBlock[]`), so they can be stored as rows or JSON later if needed.
