# MBOM View Workflow — Work Centers, Sub-Sequences & Parts Assignment

This is a focused companion to `docs/ebom_mbom_builder_workflow.md` (which covers the whole EBOM →
MBOM Builder). This doc zooms into just the MBOM tab: how work centers, sub-sequences, and
component/part assignment actually work — layout, data model, drag-and-drop mechanics, and every
CRUD action available today.

## 1. Terminology

**"Cost Center" and "Work Center" are the same thing.** Everywhere in this codebase — schema
(`work_centers` table), services (`ebomBuilder.ts`), API routes (`/ebom-builder/work-centers`), and
UI copy ("Work Centers" column header) — this concept is called a **work center**, matching
Acumatica's own naming. If a colleague's spec or conversation refers to "cost centers," that maps
1:1 onto the same entity described here; there is no separate "cost center" concept in this build.

## 2. Data model (three tables, all additive)

```
work_centers               -- branch-global: one row per real production work center
  id, branch, code, name, sort_order, review_status ('active' | 'pending_review'), created_by, created_at

mbom_sub_sequences          -- operations within a work center
  id, work_center_id (FK -> work_centers), sequence_number, description, created_at

mbom_component_assignments  -- one row per EBOM component under a (parent, branch) MBOM-in-progress
  id, parent_part_number, branch, component_part_number,
  work_center_id (FK, nullable), sub_sequence_id (FK, nullable),
  is_outside_process, updated_by, updated_at
```

`review_status` defaults to `'active'` for every normal creation path (seed script, the UI's "add
from candidates" flow). The only thing that ever creates a `'pending_review'` row is the Excel bulk
import (§9) auto-creating a work center for a code it didn't recognize — see that section for the
approve/reject flow.

Key relationships and invariants:
- **Work centers and sub-sequences are branch-global**, not tied to any one parent assembly. The
  same "Welding / Fabrication (Calgary)" work center is shared by every product organized at that
  branch — this is exactly what makes it a "cost center" in the traditional sense (a place cost
  accrues, independent of which specific assembly is passing through it).
- **`mbom_component_assignments` is the only parent-specific table.** `work_center_id: null` means
  the component is still on the "Unassigned Parts" list for that particular (parent, branch)
  MBOM-in-progress. A unique index on `(parent_part_number, branch, component_part_number)` means
  each component has exactly **one** assignment row per (parent, branch) — a single component
  cannot be split across two work centers or two sub-sequences at once (see §7's known limitation).
- Real work centers are seeded from an actual Acumatica Generic-Inquiry export (`code`, `name`,
  `branch`) — `code` is nullable only for manually-created ones (the rare exception, see §5).

## 3. Layout

The MBOM tab (`web/src/pages/EbomBuilder.tsx`) renders two panels side by side once a branch is
selected and the currently-selected EBOM node has children:

```
grid-cols-1 md:grid-cols-[1.3fr_1fr]   (stacks vertically below the md breakpoint)

┌─────────────────────────────┐  ┌───────────────────────┐
│ Work Centers                │  │ Unassigned Parts       │
│ Component | Qty | UoM |     │  │ [search] [sort] [sel.] │
│ ▸ Weld/Fab (Calgary) (4)     │  │ Component | Qty | UoM  │
│   Sub-sequence 1 — 30.01     │  │ ☐ 3000630  BOLTABLE... │
│     3000630 ...              │  │ ☐ 3001627  PIN MACH    │
│   Sub-sequence 2             │  │ ...                    │
│ ▸ Post-Paint Assembly (0)    │  │ [Show all N parts]     │
│ [Show all N work centers]    │  │ ┌ N selected / Move ┐  │
└─────────────────────────────┘  └───────────────────────┘
```

This side-by-side arrangement (rather than one long stacked list) is deliberate — it's specifically
for making drag-and-drop between "here's a part" and "here's where it goes" possible without
scrolling one list out of view to reach the other. Below the `md` breakpoint both columns stack full
width instead, since two narrow columns get cramped on small screens.

Both the whole page and the "N selected" action bar (§7) use `position: sticky` so the acting
controls stay reachable while either list scrolls — see the class-level comments in `EbomBuilder.tsx`
around the sticky/`overflow-y-auto` panels if you're porting this pattern; getting the padding and
scroll-container nesting right there took a couple of iterations (a scroll container's own padding
can create a gap that scrolled content bleeds through above a sticky child — solved by moving
padding onto non-scrolling inner wrappers instead of the scroll container itself).

## 4. Work center lifecycle

**Loading**: `GET /ebom-builder/work-centers?branch=` → `listWorkCenters()` — all work centers for
the branch, ordered by `sortOrder`.

**Display order is derived from the code, not creation order.** Real work center codes embed their
manufacturing sequence right after the branch prefix — e.g. `CAL10WELDFAB` → 10,
`CAL20POSTPAINTASSEMB` → 20:

```ts
function deriveWorkCenterSortOrder(code: string | null | undefined): number | null {
  if (!code) return null;
  const match = /^[A-Za-z]+?(\d+)/.exec(code);
  return match ? Number(match[1]) : null;
}
```

Anything without a parseable numeric prefix (a manually-typed name, see below) falls back to
`1000 + existing.length`, i.e. appended after every real one.

**Creating**: the "Add" control next to the work-centers header is a dropdown of *known-but-not-yet-
present* real work centers for the branch (`GET /work-centers/candidates`) — normally empty, since
real seed data already includes almost every real work center. It exists as a safety valve for the
one deliberately-excluded case (an `ENGINEERING` / "Default for E-BOM" placeholder flagged for
likely deletion in review) rather than a general "type any name" control. `POST /work-centers`
(`createWorkCenter`) is what it calls.

**Collapsing/expanding & capping**: only the first 3 work centers (by `sortOrder`) render expanded by
default; anything beyond that is behind a "Show all N work centers" toggle, and *those* start
collapsed. Each work center's own chevron independently toggles just that one's expanded state
(`expandedWorkCenterIds: Set<number>` in `EbomBuilder.tsx`). This exists purely to solve a real
scrolling-pain complaint once a branch has 10+ work centers.

**Deleting** (`DELETE /work-centers/:id` → `deleteWorkCenter`): un-assigns every component currently
in that work center back to "Unassigned Parts" and deletes its sub-sequences — it does **not**
cascade-delete the underlying EBOM component rows; the parts still exist in the EBOM, they just
become unassigned again.

```ts
export async function deleteWorkCenter(db: Database, id: number) {
  await db.update(mbomComponentAssignments).set({ workCenterId: null, subSequenceId: null }).where(eq(mbomComponentAssignments.workCenterId, id));
  await db.delete(mbomSubSequences).where(eq(mbomSubSequences.workCenterId, id));
  await db.delete(workCenters).where(eq(workCenters.id, id));
}
```

Because that can silently un-organize a lot of already-assigned work if clicked by accident, the UI
gates it behind a confirmation modal (`web/src/components/ui/ConfirmDialog.tsx`, a small centered
Radix-Dialog-based component distinct from the app's slide-over `Sheet`) that states how many parts
will be unassigned before the delete actually fires. This was a deliberate addition after review —
a plain trash icon with no confirmation was the original (riskier) behavior.

## 5. Sub-sequence lifecycle

Sub-sequences are operations *within* a work center — the thing a component actually gets dropped
onto/grouped into.

**Numbers are plain sequential integers (1, 2, 3…), always auto-assigned, never typed in:**

```ts
export async function addSubSequence(db: Database, workCenterId: number, description: string | undefined) {
  const existing = await listSubSequences(db, workCenterId);
  const nextSeq = existing.length === 0 ? 1 : Math.max(...existing.map((s) => s.sequenceNumber)) + 1;
  const [row] = await db.insert(mbomSubSequences).values({ workCenterId, sequenceNumber: nextSeq, description: description ?? null }).returning();
  return row;
}
```

This deliberately does **not** match real Acumatica's own routing convention (Acumatica auto-numbers
by 10s: 10, 20, 30…) — that was tried first, but the Serva team found it unintuitive once deletions
opened up gaps (e.g. jumping straight from 10 to 40 after deleting the middle one). Plain 1-2-3
counting is easier to scan at a glance, and the divergence is cosmetic either way: Acumatica
renumbers sub-sequences on its own the moment this MBOM gets converted into a real production order,
regardless of what number the bridge shows beforehand. The UI carries an explicit note to this
effect right under the work-centers list.

**Creating manually**: the "+ Sub-sequence" control on a work center's header is a button that
expands into an inline text input (`AddSubSequenceControl` in `EbomBuilder.tsx`) with placeholder
"Legacy ref # — optional." Real Acumatica routing carries old reference numbers (e.g. "30.01")
forward into the operation description for continuity when a bridge-organized sub-sequence gets
converted — this input is the only point where that value can be captured, so it's surfaced rather
than silently creating a blank sub-sequence. Only the `description` is ever manually entered; the
`sequenceNumber` itself always comes from `addSubSequence`'s auto-increment above, regardless of
whether the sub-sequence was created manually or automatically (next point).

**Creating automatically, on drop**: dropping a part directly onto a work center's *general* drop
area (as opposed to one of its existing sub-sequence rows) auto-creates a brand-new sub-sequence for
it, rather than leaving the part in some ungrouped "loose" state:

```ts
// Used by both the multi-select bulk move and a plain single-part drop onto a work center's
// general area (not onto one of its existing sub-sequences).
export async function assignComponentsToWorkCenter(db, { parentPartNumber, branch, componentPartNumbers, workCenterId }, actor) {
  const subSequence = await addSubSequence(db, workCenterId, undefined);
  for (const componentPartNumber of componentPartNumbers) {
    await assignComponent(db, { parentPartNumber, branch, componentPartNumber, workCenterId, subSequenceId: subSequence.id }, actor);
  }
  return subSequence;
}
```

Dropping several parts at once (via multi-select, see §7) creates **one** shared new sub-sequence
for the whole group, not one each — the model is "these parts are one operation," not "N unrelated
operations that happen to land together."

**Deleting** (`DELETE /sub-sequences/:id` → `removeSubSequence`): un-assigns its components back to
an "Unsequenced" bucket *within that same work center* (they stay assigned to the work center, they
just lose their specific sub-sequence grouping) and deletes the sub-sequence row itself:

```ts
export async function removeSubSequence(db: Database, id: number) {
  await db.update(mbomComponentAssignments).set({ subSequenceId: null }).where(eq(mbomComponentAssignments.subSequenceId, id));
  await db.delete(mbomSubSequences).where(eq(mbomSubSequences.id, id));
}
```

This is a much lower-stakes action than deleting a work center (nothing leaves the work center, it
just loses its grouping), so unlike work-center delete it's a plain one-click trash icon on the
sub-sequence row with no confirmation modal.

## 6. Parts assignment mechanics

### Unassigned Parts panel

`GET /ebom-builder/unassigned/:parentPartNumber?branch=` (`listUnassignedComponents`) returns every
direct child of the currently-selected EBOM node that has no `work_center_id` set yet for this
(parent, branch) pair. On top of the raw list, the UI layers:

- **Search/filter** — case-insensitive substring match against part number *or* description,
  client-side, applied before the "show first 10 / show all" cap (so the "show all N" count reflects
  the filtered count, not the total).
- **Sort** — Part # or Description, client-side.
- **"Select all shown"** — one click adds every part currently visible (post-filter, post-cap) to
  the selection set, for fast bulk moves on a filtered subset.
- **Checkbox per row** feeding a `selectedUnassigned: Set<string>` of component part numbers.

None of this filtering/sorting affects the *real* unassigned count used to gate "Create M-BOM in
Acumatica" (that gate uses the full, unfiltered list — assigning "all parts" means all of them, not
just the ones currently visible in a search).

### Drag-and-drop (`@dnd-kit/core`)

- Each unassigned row (`DraggablePart`) is a `useDraggable` with `id = componentPartNumber`.
- Each drop target (`WorkCenterDropZone`) is a `useDroppable`, and its `id` is prefixed to
  disambiguate *what* was dropped on:
  - `wc-{workCenterId}` — the work center's general area → auto-creates a new sub-sequence (§5).
  - `seq-{subSequenceId}` — one specific existing sub-sequence → assigns directly into it, no new
    sub-sequence created.
- `handleDragEnd` branches on that prefix:

```ts
function handleDragEnd(event) {
  const { active, over } = event;
  if (!over || !selectedNode) return;
  const overId = String(over.id);
  const draggedId = String(active.id);
  // Dragging one of several checked parts moves the whole selection together, not just the one
  // row the pointer happened to grab.
  const fromSelection = selectedUnassigned.has(draggedId) && selectedUnassigned.size > 0;
  const movingIds = fromSelection ? [...selectedUnassigned] : [draggedId];

  if (overId.startsWith('seq-')) {
    const seq = /* look up by id from mbomView.data */;
    movingIds.forEach((componentPartNumber) =>
      assignComponent.mutate({ parentPartNumber: selectedNode.partNumber, branch, componentPartNumber, workCenterId: seq.workCenterId, subSequenceId: seq.id }),
    );
  } else if (overId.startsWith('wc-')) {
    const workCenterId = Number(overId.slice(3));
    assignComponentsBulk.mutate({ parentPartNumber: selectedNode.partNumber, branch, componentPartNumbers: movingIds, workCenterId });
  }
}
```

**Multi-select group drag**: if the part you start dragging is one of the currently-checked rows,
the *entire checked selection* moves together — not just the single row the pointer happened to
grab. This mirrors the explicit "Move to work center" button (below) so the two interaction styles
(drag vs. button) behave identically for a multi-selection. While dragging a multi-selected row, a
small "+N more" badge renders on it so it's visually obvious the whole group is moving, not just the
one visible card.

**Drag affordance**: the grip icon is the dedicated drag handle (not the whole row, to avoid any risk
of the drag sensor swallowing clicks meant for the row's checkbox or flag button) — it has an
enlarged invisible hit area (negative margin + padding trick) and a hover highlight, and the row
itself gets a hover background, so it reads clearly as "this is draggable" even though only the
handle itself initiates the drag.

### Bulk "Move to work center" button

An alternative to dragging: check one or more parts, pick a target work center from a `<select>` in
the sticky "N selected" action bar, click "Move." Calls the exact same
`assignComponentsBulk`/`assignComponentsToWorkCenter` path as a drop onto a work center's general
area — one new shared sub-sequence for the whole batch. This exists because drag-and-drop alone is
awkward for moving many parts at once (dragging one row at a time, or fighting with pointer precision
on a long list) — review feedback specifically asked for a non-drag path for bulk moves.

### Outside-process / non-stock flag

Each unassigned row has a flag icon (`onFlagOutsideProcess`) that calls
`assignComponent.mutate({ ..., isOutsideProcess: true })` directly — sets the flag without requiring
a work-center assignment first. This is currently a flag-only affordance (§12 of the original revision
plan): it's stored and displayed (a small flag icon renders next to any assigned component that has
it set), but there's no actual outside-process handling/routing logic built on top of it yet.

## 7. API reference (this slice only)

| Method & path | Purpose |
|---|---|
| `GET /work-centers?branch=` | List work centers for a branch |
| `GET /work-centers/candidates?branch=` | Known-but-not-yet-present work centers (add-work-center safety valve) |
| `POST /work-centers` | Create a work center `{branch, name, code?}` |
| `DELETE /work-centers/:id` | Delete — unassigns its components/sub-sequences first |
| `POST /work-centers/reorder` | Bulk `sortOrder` update `{orderedIds}` |
| `POST /work-centers/:id/sub-sequences` | Add a sub-sequence `{description?}` — number always auto-assigned |
| `DELETE /sub-sequences/:id` | Delete — unassigns its components back to "Unsequenced" within the same work center |
| `GET /unassigned/:parentPartNumber?branch=` | This node's not-yet-assigned direct children |
| `GET /mbom-view/:parentPartNumber?branch=` | Work centers + their sub-sequences + assigned components, for this node |
| `POST /assignments` | Assign **one** component `{parentPartNumber, branch, componentPartNumber, workCenterId?, subSequenceId?, isOutsideProcess?}` |
| `POST /assignments/bulk` | Auto-sequence + assign **many** components at once `{parentPartNumber, branch, componentPartNumbers[], workCenterId}` |
| `GET /work-centers/pending?branch=` | Work centers awaiting review (§9) |
| `POST /work-centers/:id/approve` | Mark a pending work center `'active'` |
| `POST /work-centers/:id/reject` | Reuses `deleteWorkCenter` — removes it, unassigns its components |
| `GET /mbom-export/:rootPartNumber?branch=` | Download the whole nested MBOM as `.xlsx` (§9) |
| `POST /mbom-import/:rootPartNumber/preview?branch=` | Upload (multipart `file`) → validation/diff, no writes (§9) |
| `POST /mbom-import/:rootPartNumber?branch=` | Upload (multipart `file`) → re-validates and applies in a transaction (§9) |

All mounted under `/api/ebom-builder`. Read routes: engineer/manufacturer/admin. Write routes:
manufacturer/admin only.

## 8. Known limitation

**A single component's quantity cannot be split across multiple sub-sequences.**
`mbom_component_assignments` has one row per (parent, branch, component) — a component is either
fully in one work center/sub-sequence or unassigned, never partially in two places. This matches a
real limitation of Acumatica's own routing model (confirmed on the Jul 27 call), and was specifically
flagged as a possible real need for Calgary Electrical — worth revisiting if/when that team actually
hits it, but not built in this version.

## 9. Excel export/import (whole nested tree, per branch)

Large MBOMs (up to ~1000 items across many sub-assembly levels) are impractical to reorganize by
clicking through the drag-and-drop UI one sub-assembly at a time — the live MBOM view only ever shows
one parent's direct children. `server/src/services/mbomExcel.ts` exports/imports the **entire**
nested tree under a loaded root, for one branch, as a single spreadsheet.

**Export** (`buildMbomWorkbook`): walks the whole tree via the existing `getEbomTree` (already
cycle-guarded/depth-capped — reused as-is, not reimplemented), and for every distinct parent
encountered at every level, gathers its full child list plus each child's current work
center/sub-sequence/outside-process state into one flat row. One row per (parent, component) edge —
the same identity key `mbom_component_assignments` itself uses, so a component reused under two
different parents (this really happens — the branch-455 sample shares sub-assemblies with the
WO75742 demo) gets two independent rows.

Columns: `Level | Parent | Parent Description | Component | Component Description | Qty | UoM |
Work Center Code | Work Center Name | Sub-Sequence # | Sub-Sequence Description | Outside Process`.
Only the last four are ever read back on import — everything else is locked (soft cell protection,
no password) and always re-derived fresh from the database, exactly like the live drag-and-drop UI
never lets you edit quantity/UoM/structure. Rows carry an Excel outline level equal to their tree
depth, and every level below the root's direct children starts collapsed — opening a 1000-row sheet
shows a manageable top level first, with Excel's native +/- gutter to expand deeper branches on
demand. The Work Center Code column has a dropdown (backed by a hidden reference sheet, not an
inline list — branch work-center counts can exceed Excel's ~255-character inline-list limit) listing
the branch's existing codes; typing a code that isn't on the list is still allowed on purpose (see
below).

**Reimport is a two-step, re-validated commit** (`parseMbomWorkbook` → `previewMbomImport` →
`applyMbomImport`, `server/src/routes/ebomBuilder.ts`'s `/mbom-import/:rootPartNumber/preview` and
`/mbom-import/:rootPartNumber`):
- **Preview never writes anything** — it re-derives the tree's current state the same way export
  does, diffs every row against it, and returns counts (changed/unchanged), which work
  centers/sub-sequences would be newly created, and a row-level error list. The frontend
  (`ImportPreviewSheet` in `EbomBuilder.tsx`) blocks the "Apply" button while any errors exist.
- **Apply re-parses and re-validates the same uploaded file itself** rather than trusting whatever
  the client held onto from the preview call, then applies every changed row inside one
  `db.transaction(...)` — same "never trust client state for a commit" precedent as
  `trackA.recordDecision`'s Approve path re-validating regardless of what the UI already checked.
- **A row missing entirely from the sheet is a no-op, not an implicit unassign.** Deliberately
  unassigning a component means uploading it with a blank Work Center Code cell, not deleting its
  row — a trimmed/filtered/resorted 1000-row sheet silently mass-unassigning half a product was
  judged too easy a mistake to make the alternative (missing row = "please unassign this") safe by
  default.
- **Sub-sequence numbers are fully author-defined on import** (`getOrCreateSubSequenceByNumber`,
  distinct from the live UI's always-auto-increment `addSubSequence`) — typing sub-sequence `7`
  under a work center that doesn't have one yet creates it with exactly that number. This is most of
  the actual value of offline bulk editing: reordering/regrouping a huge tree without clicking
  through the UI's one-sub-sequence-at-a-time flow.
- **An unrecognized Work Center Code auto-creates a work center, but flagged `pending_review`**
  rather than either silently trusting a typo as permanent or hard-rejecting the whole import over
  one bad cell. `notifyRole` fires to `manufacturer` and `admin` when this happens (same two-line
  pattern used everywhere else notifications are sent in this app). A pending work center still
  shows normally in the live Work Centers list (with its assigned parts, exactly like any other) —
  it just carries a "Pending Review" badge and inline Approve/Reject actions
  (`approveWorkCenter`/`rejectWorkCenter` in `ebomBuilder.ts`). Reject reuses the existing
  `deleteWorkCenter` — same unassign-first behavior as manually deleting any work center — behind
  the same `ConfirmDialog` confirmation used for manual delete, since it's the identical underlying
  operation.

Real bugs worth knowing about if extending this: the per-parent assignment lookup must filter by
`branch` as well as `parentPartNumber` — the same (parent, component) pair can have a completely
different assignment row per branch, and omitting the branch filter silently pulled in another
branch's work center/sub-sequence data during early testing. And a freshly-`workbook.xlsx.load()`ed
worksheet has no memory of the `key`-based column layout used at export time (`sheet.columns = [...]`
with `key`s is an authoring-time convenience, not something the `.xlsx` file format itself stores) —
`parseMbomWorkbook` has to re-declare the same column/key layout on the loaded sheet before
`row.getCell('someKey')` lookups work at all.
