# EBOM → MBOM Builder — End-to-End Workflow

This document describes how the EBOM → MBOM Builder works in this codebase, in enough detail to
re-implement the same workflow elsewhere. It covers the data model, the user-facing flow, the
business rules that drive existence/sync status, and the full API surface.

## 1. What this solves

Serva's engineering BOM ("EBOM," the 2BB/legacy-sourced parts structure) is a single tree per
product. The manufacturing BOM ("MBOM") that actually drives production is **branch/location
specific** — the same product can be built differently in Calgary vs. Tulsa, organized into
different work centers with different routing. This tool lets a Manufacturer:

1. Load a product's EBOM as a tree.
2. Pick a branch.
3. See, per node, whether that item and its M-BOM already exist in Acumatica, and whether they're
   in sync.
4. Organize that node's direct children into **work centers** (physical/logical production areas)
   and **sub-sequences** (operations within a work center) — via drag-and-drop or multi-select.
5. Push the result to Acumatica as that branch's M-BOM, once organized.

It is deliberately **additive**: it does not touch the existing Track A (item review) or Track B
(EBOM/MBOM alignment queue) tables or logic. It reads the same EBOM source data
(`items_current` / `bom_lines_current`) and the same Acumatica mirror tables
(`acumatica_items` / `acumatica_mboms`), but all new organizational state (work centers,
sub-sequences, assignments) lives in its own tables.

## 2. Data model

```
items_current            -- 2BB-sourced item master (existing, read-only from this feature's POV)
bom_lines_current         -- generic parent/component edge list; walked recursively to build the EBOM tree
acumatica_items            -- mirror of what exists in Acumatica (existing)
acumatica_mboms            -- mirror of Acumatica M-BOM lines, keyed by (parent, branch, mbomId) (existing)

work_centers               -- NEW: one row per real production work center
  id, branch, code, name, sort_order, created_by, created_at
  unique(branch, name)

mbom_sub_sequences         -- NEW: operations within a work center
  id, work_center_id (FK -> work_centers), sequence_number, description, created_at
  unique(work_center_id, sequence_number)

mbom_component_assignments -- NEW: one row per EBOM component under a (parent, branch) MBOM-in-progress
  id, parent_part_number, branch, component_part_number,
  work_center_id (FK, nullable), sub_sequence_id (FK, nullable),
  is_outside_process, updated_by, updated_at
  unique(parent_part_number, branch, component_part_number)
```

Key relationships:
- `work_centers` and `mbom_sub_sequences` are **branch-global**, not parent-specific — the same
  "Welding / Fabrication (Calgary)" work center is shared by every product built at that branch.
- `mbom_component_assignments` is the only parent-specific table: `work_center_id: null` means the
  component is still "unassigned" for that particular (parent, branch) MBOM-in-progress.
- Nothing here is pushed to Acumatica automatically. Pushing is an explicit user action (§7) that
  writes into the *existing* `acumatica_mboms` table.

### Branch model

Branches are a small fixed list of `{ code, name }` pairs — the **code** is the real Acumatica
warehouse ID and is what's actually stored in every `branch` column; the **name** is what the UI
shows:

```ts
export const BRANCHES = [
  { code: '1550', name: 'Calgary' },
  { code: '455', name: 'Tulsa' },
  { code: '465', name: 'Midland' },
  { code: '467', name: 'Greensburg' },
];
```

Don't add a bare code (e.g. `'1550'`) as its own separate "branch" — that was a real bug earlier:
`1550` *is* Calgary's code, not a fifth location.

## 3. The end-to-end user flow

1. **Load an EBOM.** Type or pick a root part number (an autocomplete lists the biggest known
   assemblies) and click "Load EBOM". The tree renders on the left; the root node auto-selects.
2. **Pick a branch.** Required before the MBOM tab does anything — the tab is disabled until a
   branch is chosen, and switching away from a branch bounces you back to the EBOM view rather than
   silently leaving stale branch-scoped state on screen.
3. **Browse the tree.** Every node shows two independent signals (see §4): a green/red icon for
   "does this item exist in Acumatica", and a colored badge for "does its M-BOM exist and match".
   Click any node to inspect it on the right.
4. **EBOM view** (default tab): a flat table of the selected node's direct children — component,
   description, qty. Read-only.
5. **MBOM view** (per branch): where the actual organizing happens —
   - A **work center picker** lets you add one of the branch's known-but-not-yet-present work
     centers (see §5 — in practice this is almost always empty once real data is seeded; it's a
     safety valve, not the primary way to get work centers).
   - Each **work center** is a drop target, shown collapsed/expanded with its assigned parts grouped
     by sub-sequence.
   - **Unassigned Parts** lists this node's children that haven't been organized yet.
   - Drag a part onto a work center (§6), or select several with checkboxes and use the **"Move to
     work center"** bar to batch-assign them.
6. **Push to Acumatica** (§7) once you're satisfied — the banner and button label change depending
   on whether the M-BOM already exists there and whether you've made changes since the last push.

## 4. Existence & sync-status logic (per tree node)

For every node in the tree, computed server-side while building it:

- `existsInAcumatica: boolean` — is there a row in `acumatica_items` for this part number? Totally
  independent of whether an M-BOM exists — these are two different questions and the UI is
  deliberate about never conflating them (separate icon vs. separate badge, explained in an
  always-visible legend).
- `mbomSyncStatus: 'missing' | 'in_sync' | 'out_of_sync' | null` — `null` if the node is a leaf (no
  children, nothing to sync). Otherwise:
  - No `acumatica_mboms` rows at all for `(parent, branch)` → `'missing'`.
  - Rows exist: compare their `mbom_revision` against the EBOM's own revision field
    (`items_current.item_field_12_unknown`, the closest thing 2BB has to a revision number). All
    matching and consistent → `'in_sync'`; anything else → `'out_of_sync'`.

This check is intentionally lightweight (a straight revision comparison), not a full replica of the
existing Track B `classifyParent` logic (which also handles cycle-detection and zero-qty edge
cases out of scope for a tree-annotation utility).

## 5. Work centers & sub-sequences

**Work centers are real, not free text.** They're seeded from an actual Acumatica Generic-Inquiry
export (work center code, description, warehouse/branch). The UI's "add work center" control is a
dropdown of *not-yet-present* real work centers for the branch — once real data is fully seeded,
that dropdown is normally empty, which is expected (it's a safety valve for the rare
deliberately-excluded one, not a way to invent arbitrary names).

**Display order is derived from the code, not creation order.** Real work center codes embed their
manufacturing sequence right after the branch prefix — e.g. `CAL10WELDFAB` → 10,
`CAL20POSTPAINTASSEMB` → 20. Parse that leading number out of the code and use it as `sort_order`,
so work centers always display in the same order the branch actually uses them:

```ts
function deriveWorkCenterSortOrder(code: string | null): number | null {
  const match = /^[A-Za-z]+?(\d+)/.exec(code ?? '');
  return match ? Number(match[1]) : null;
}
```

Anything without a parseable numeric prefix (e.g. a manually-typed name) falls back to appending
after the real ones.

**Sub-sequence numbers are always auto-assigned, never manually chosen.** A part landing on a work
center — whether by a single drag onto the work center's general area, or a multi-select bulk move —
always gets grouped into a fresh sub-sequence rather than sitting in an "Unsequenced" bucket. Numbers
increment by 1 (1, 2, 3…), not by 10s like real Acumatica routing — that convention was tried first
(matching Acumatica's own auto-numbering), but the Serva team found it unintuitive once gaps opened
up from deleting sub-sequences (e.g. jumping straight from 10 to 40); plain 1-2-3 counting is easier
to scan at a glance, and it's purely cosmetic anyway since Acumatica renumbers on its own regardless
(see the note below):

```ts
async function addSubSequence(db, workCenterId, description) {
  const existing = await listSubSequences(db, workCenterId);
  const nextSeq = existing.length === 0 ? 1 : Math.max(...existing.map((s) => s.sequenceNumber)) + 1;
  const [row] = await db.insert(mbomSubSequences).values({ workCenterId, sequenceNumber: nextSeq, description: description ?? null }).returning();
  return row;
}

async function assignComponentsToWorkCenter(db, { parentPartNumber, branch, componentPartNumbers, workCenterId }, actor) {
  const subSequence = await addSubSequence(db, workCenterId, undefined);
  for (const componentPartNumber of componentPartNumbers) {
    await assignComponent(db, { parentPartNumber, branch, componentPartNumber, workCenterId, subSequenceId: subSequence.id }, actor);
  }
  return subSequence;
}
```

The manual "+Sub-sequence" button on a work center lets the user optionally type a legacy reference
number (e.g. "30.01") into the sub-sequence's `description` field at creation time — real Acumatica
routing carries old reference numbers forward into the operation description for continuity when a
bridge-organized sub-sequence gets converted into a production order, so this is the only point
where that value can be captured. The sequence *number* itself is still always auto-assigned by
`addSubSequence`, never typed in — only the description text is ever manual.

Dragging onto one *specific existing* sub-sequence (rather than the work center's general area)
still works and assigns into that exact sub-sequence — the auto-creation path only kicks in when no
specific sub-sequence was targeted. This is why the drag-and-drop implementation needs a separate
`useDroppable` per sub-sequence *and* one for the work center as a whole, and the drop handler
branches on which one fired:

```ts
function handleDragEnd({ active, over }) {
  if (over.id.startsWith('seq-')) {
    // dropped on a specific sub-sequence — assign directly to it
  } else if (over.id.startsWith('wc-')) {
    // dropped on the work center generally — auto-create a sub-sequence for it
  }
}
```

## 6. Multi-select bulk assignment

Each unassigned part has a checkbox. Selecting one or more reveals an action bar: a work-center
`<select>` plus a "Move" button. Clicking it calls the same
`assignComponentsToWorkCenter` bulk path described above — all selected parts land together in
**one** newly-created sub-sequence, modeling "these parts are one operation," not one sub-sequence
per part.

## 7. Pushing to Acumatica

Two independent existence questions, two independent create actions, both living on the node's
detail panel:

| Condition | Action shown |
|---|---|
| Item doesn't exist in Acumatica at all | **"Create in Acumatica"** — creates the `acumatica_items` row from the 2BB item + any reviewer-entered attributes. Unrelated to M-BOM state; shown at the top of the panel regardless of tab. |
| M-BOM missing (`mbomSyncStatus === 'missing'`) | **"Create M-BOM in Acumatica"** inside the MBOM tab — **disabled until every child part has a work center assignment** (i.e. the Unassigned Parts list is empty). Since parts always get an auto-assigned sub-sequence when they get a work center (§5), "assigned" here also implies "sequenced." |
| M-BOM out of sync (`mbomSyncStatus === 'out_of_sync'`) | **"Update in Acumatica"** — same push action, different label. Always enabled (a revision mismatch needs resolving regardless of local organizing state). |
| M-BOM in sync, but local work-center/sub-sequence edits happened *after* the last push | **"Update in Acumatica"** + **"Save as draft"** — see below. |

The push action itself (`createAcumaticaMbom`) mirrors the EBOM's current component list into
`acumatica_mboms` for that `(parent, branch)`, using the EBOM's own revision value, and stamps
`lastSyncedAt` on every row it writes. It's an idempotent upsert (`onConflictDoUpdate`), so
"Create" and "Update" are the exact same call — only the label and the triggering condition differ.

**Detecting "local changes since last push"** compares two timestamps:

```ts
async function getMbomPushStatus(db, parentPartNumber, branch) {
  const lastPushedAt = max(acumatica_mboms.last_synced_at) for (parentPartNumber, branch);
  if (!lastPushedAt) return { lastPushedAt: null, hasLocalChangesSincePush: false };

  const lastLocalChangeAt = max(mbom_component_assignments.updated_at) for (parentPartNumber, branch);
  return {
    lastPushedAt,
    hasLocalChangesSincePush: lastLocalChangeAt > lastPushedAt,
  };
}
```

Important honesty note: the push only round-trips the **component list + revision** — it does not
currently encode work-center/sub-sequence structure into `acumatica_mboms` (that table has no
column for it). "Local changes since last push" is therefore a **bridge-side organizational
signal** ("you've done configuration work worth reviewing before you consider this settled"), not a
claim that the push itself will transmit routing detail to Acumatica. If your Acumatica MBOM schema
*does* have an operation/sequence reference, extend the push to write it and this distinction
becomes literal, not just a UX nudge.

**"Save as draft"** simply dismisses the banner for the current node/branch view without pushing —
the underlying work-center/assignment data is already persisted in the bridge's own database
regardless (every assignment action is its own immediate API call, there's no in-memory-only draft
state to lose). The dismissal resets whenever you navigate to a different node/branch, or after a
successful push.

## 8. UI scale patterns (long lists)

Both of the two lists that can grow large in the MBOM view are capped with a "Show all" escape
hatch, since a branch can have 15+ work centers and 60+ unassigned parts:

- **Work centers**: only the first 3 (by derived sort order) render by default; each is
  independently collapsible (chevron toggle, showing just the header + assigned count when
  collapsed); "Show all N work centers" reveals the rest, collapsed by default so revealing them
  doesn't recreate the scrolling problem.
- **Unassigned parts**: capped at 10 with the same "Show all N parts" toggle, no per-row collapse
  needed since they're a flat list.

## 9. API reference

All routes are mounted under `/api/ebom-builder` and `/api/acumatica`. Read routes: engineer,
manufacturer, or admin. Write routes: manufacturer or admin only (engineer stays read-only on the
manufacturing side, matching the existing Track A/B split).

**EBOM Builder (`/api/ebom-builder`)**
| Method & path | Purpose |
|---|---|
| `GET /branches` | The 4 `{code, name}` branch options |
| `GET /roots` | Root-part-number autocomplete candidates (biggest known assemblies first) |
| `GET /tree/:rootPartNumber?branch=` | The full recursive tree with existence/sync annotations |
| `GET /unassigned/:parentPartNumber?branch=` | This node's not-yet-assigned direct children |
| `GET /mbom-view/:parentPartNumber?branch=` | Work centers + their sub-sequences + assigned components, for this node |
| `GET /work-centers?branch=` | All work centers for a branch |
| `GET /work-centers/candidates?branch=` | Known-but-not-yet-present work centers (the "safety valve" add list) |
| `POST /work-centers` | Create a work center `{branch, name, code?}` |
| `DELETE /work-centers/:id` | Delete (un-assigns its components/sub-sequences rather than cascading) |
| `POST /work-centers/reorder` | Bulk `sortOrder` update `{orderedIds}` |
| `POST /work-centers/:id/sub-sequences` | Manually add a sub-sequence `{description?}` |
| `DELETE /sub-sequences/:id` | Delete (un-assigns its components back to "Unsequenced") |
| `POST /assignments` | Assign **one** component `{parentPartNumber, branch, componentPartNumber, workCenterId?, subSequenceId?, isOutsideProcess?}` |
| `POST /assignments/bulk` | Auto-sequence + assign **many** components at once `{parentPartNumber, branch, componentPartNumbers[], workCenterId}` |

**Acumatica (`/api/acumatica`)**
| Method & path | Purpose |
|---|---|
| `GET /items?search=` | List/search everything that exists in mock Acumatica |
| `GET /items/:itemNumber` | One item's detail + its M-BOM lines if any |
| `POST /items/:itemNumber/create` | Create/refresh the Acumatica item record `{branch}` |
| `GET /mboms?search=` | List/search M-BOMs, grouped by parent |
| `POST /items/:itemNumber/create-mbom` | Push the current EBOM structure as this item's M-BOM `{branch}` (same call for create or update) |
| `GET /items/:itemNumber/push-status?branch=` | `{lastPushedAt, hasLocalChangesSincePush}` |

## 10. Implementation pointers (this codebase)

- Backend service logic: `server/src/services/ebomBuilder.ts`, `server/src/services/acumatica.ts`
- Backend routes: `server/src/routes/ebomBuilder.ts`, `server/src/routes/acumatica.ts`
- Schema: `server/src/db/schema.ts` (`workCenters`, `mbomSubSequences`, `mbomComponentAssignments`)
- Seed data: `server/src/db/seed.ts` (`seedWorkCenters`) + `server/src/db/data/work-centers-*.json`
  (real work centers parsed from an Acumatica Generic-Inquiry export)
- Frontend page: `web/src/pages/EbomBuilder.tsx`
- Frontend data hooks: `web/src/lib/ebomBuilder.ts`, `web/src/lib/acumatica.ts`
- Tree component: `web/src/components/ui/Tree.tsx`
- Drag-and-drop: `@dnd-kit/core` (`DndContext`, `useDraggable`, `useDroppable`)

## 11. Known gaps / non-goals (carried over deliberately)

- No live Acumatica API connectivity — everything reads/writes the bridge's own Postgres mirror
  tables (`acumatica_items`, `acumatica_mboms`), not a real Acumatica instance.
- "Auto-assign work centers" (a wizard that would guess work centers from part attributes) is a
  disabled stub button — no logic behind it yet.
- Outside-process/non-stock is a flag-only affordance on each part (a flag icon toggles
  `isOutsideProcess`) — no handling logic beyond storing the flag.
- The Acumatica M-BOM push does not encode work-center/sequence structure (see §7's honesty note).
