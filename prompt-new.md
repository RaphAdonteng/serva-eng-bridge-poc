# Build Brief: Serva Engineering Bridge (Production Build)

Paste this whole document into Claude Code / Codex as the task brief. This supersedes the earlier POC
prompt — this is for the real system, not a demo.

**Updated following two internal AmaliTech/Serva working sessions**: the July 14 daily sync (raw
transcript, converted to `Engineering_Bridge_Daily_Notes_2026-07-14.docx`) and the July 16 daily sync
(Granola summary, "data lineage, user roles, and POC deployment"). Both are the source for the changes
in Sections 3, 4, 8, and the new Section 14 below — read those meeting notes for full context/quotes.

---

## 1. What this is

The Engineering Bridge is an interim system that moves engineering item and BOM data from **2BB**
(via an **AWS data lake** that already mirrors 2BB as a backup) into **Acumatica** (the target ERP),
ahead of Serva's October go-live. It is interim because CADTalk (long-term middleware) won't be ready
in time — do not build toward CADTalk, and do not let scope creep toward a full PLM-middleware
replacement.

Two workflows, kept deliberately separate:
- **Track A — Engineering Item Review and Import**: identify new/changed 2BB items, route them
  through human review, and import approved items into Acumatica.
- **Track B — EBOM-to-MBOM Alignment**: compare released 2BB EBOMs against current Acumatica MBOMs
  and flag where Manufacturing hasn't caught up with Engineering changes.

Nothing writes to Acumatica without passing through human review first — this is a hard constraint,
not a v1 shortcut to remove later.

The full business-rules source document is the "Serva Interim Engineering Bridge MVP" draft — paste
its complete content into `docs/mvp_source.md` before starting (attached separately / already in your
context). If anything in this brief and that doc conflict, that doc wins on business rules; this brief
wins on technical architecture.

## 2. Confirmed architecture decisions for this build

- **Review interface: web app**, with **direct API-based import into Acumatica** (not the Excel/manual
  import-scenario fallback). Build for this path; do not build the workbook fallback unless asked later.
- **Data source: the AWS data lake** that already serves as a backup/mirror of 2BB. This is the system
  of record for ingestion — do not build a direct 2BB connector.
- **Scope: both tracks**, built together rather than sequentially, since they share ingestion,
  staging, item-matching, and review-UI infrastructure. Track A can go live independently of Track B
  if timeline pressure hits, but design both into the data model from day one so Track B isn't bolted on.
- **Two distinct user groups**, each scoped to their own track: **Engineering** reviews items/BOMs/
  revisions that have landed in the Bridge from 2BB, completes any missing required fields, and
  generates the approved item import batch (Track A). **Manufacturing/PM** compares released 2BB
  EBOMs and revisions against current Acumatica MBOMs and works the resulting review tasks where
  Manufacturing hasn't yet reflected an Engineering change (Track B). One shared web app, one login,
  role-based routing to the right queue — not two separate applications.

## 3. What is NOT yet confirmed — flag these, don't silently assume

These need real answers from the data/IT team and the CLA/Acumatica team before certain modules can
be finished. Build against a clearly documented, swappable assumption for each, and put every one of
these in a `docs/open_questions.md` file so nothing gets silently baked in as fact:

- **Data lake access method and shape**: is it queried via S3 flat-file exports (like the sample
  `BOM_*.txt`/`Item_*.txt` files), Athena/Redshift tables, an RDS mirror, or an API layer in front of
  it? Assume S3-delivered flat files in the same format as the sample data until told otherwise, and
  isolate this behind an ingestion adapter interface so swapping it later doesn't touch business logic.
  **Confirmed (Jul 14/16 meetings)**: current daily 2BB extracts are a *filtered* export missing key
  traceability columns (see attribution bullet below); the team's target state is a **direct 2BB-to-
  Bridge flow** that would preserve all source columns. Build the adapter so this improved feed can
  replace the current filtered export without touching downstream logic.
- **Refresh cadence**: is the data lake updated continuously (CDC/change feed) or as periodic
  snapshots? This affects whether Track A/B need delta-detection logic (comparing consecutive
  snapshots) or can trust an incoming change feed directly. Build the delta-detection path (diff
  against last-seen state) since it works either way, and treat a true change feed as an optimization.
  **Confirmed context**: today the data team only receives a *monthly* backup dump of 2BB into the
  lake's bronze layer; increasing that frequency is an active, unresolved conversation on the data
  side. Do not assume near-real-time data is available yet.
- **Acumatica API details**: base URL/environment, auth mechanism (Acumatica typically uses OAuth2
  client credentials or a REST API user), the exact contract/endpoint names for Stock Items and BOMs,
  and which fields are actually required by Serva's configured import scenario. Do not hardcode a
  guessed schema as final — build a field-mapping configuration layer (see Section 7) so this can be
  corrected without code changes once CLA/Acumatica team confirms specifics.
- **Branch/site list**: real values for Calgary, Tulsa, etc., and which branches apply to which items.
- **User/role list and auth provider**: how reviewers will log in (SSO? Azure AD, since this is a
  Microsoft/SharePoint shop?). Roles themselves are now confirmed — see Section 8.
- **Attribution/traceability fields on the 2BB extract**: the current daily export has **no
  `modified_by` or standard audit-trail field at all**. What exists: an `origin` field (considered the
  most reliable signal for attribution), an `owner` field (contains a mix of Chinese and English
  names — usable but noisier than `origin`), and a `last_user` field whose exact semantics are
  **unconfirmed** — it may update whenever someone merely *views* a record, not only when they create
  or edit it. Do not treat `last_user` as a creation/edit signal until this is verified with the data
  team (explicit action item from the Jul 16 meeting). Interim attribution fallback order, per the
  team: `origin` → `owner` → `S-path` (a path/location field whose exact meaning also needs
  confirming). This directly answers the earlier "Serva vs. SJS/Chinese-manufacturer" filtering
  question raised in the Jul 14 meeting — `origin` is the intended filter field, not a separate
  reference list.
- **`Action` field**: appears to be assumed as "title" when missing in the current export — flag this
  as-is in `docs/open_questions.md` rather than encoding it as a firm rule; it reads like a stopgap,
  not a confirmed business rule.

## 3a. Design principle: source-data audit fields stay backend-only

This is a specific correction from the Jul 16 meeting, worth calling out on its own: the 2BB-side
attribution/traceability fields above (`origin`, `owner`, `last_user`, and anything else in this
family) should be used internally for filtering, matching, and logic — but **not surfaced as visible
columns in the review queue or detail UI**. The team's stated rationale: showing these fields
prominently implies active human review has already happened on a record, which isn't necessarily
true and would be misleading. Keep them in the back end (queryable, usable in logic) and out of the
default UI.

**This is a different thing from the Bridge's own `audit_log`** (Section 4) — the log of *this
system's* review decisions (who approved/rejected what, when) is explicitly meant to be visible and
is a hard requirement elsewhere in this brief. Don't conflate the two: 2BB-sourced attribution data is
backend-only context; the Bridge's own decision audit trail is a user-facing feature.

## 4. Data model (build this regardless of open questions above)

Design a relational schema (Postgres recommended) with at minimum:

- `items` (2BB-side): Real fields confirmed present in the current daily extract: `id`,
  `source_date`, `count`, `description_1`, `description_2`, `uom`, a revision field (name/reliability
  still being pinned down — treat cautiously, see Section 3), `full_description`,
  `normalized_part_number`. Attribution fields present but with caveats: `origin` (most reliable),
  `owner` (mixed Chinese/English names, noisier), `last_user` (reliability unconfirmed — see Section
  3). No `modified_by` or standard audit field exists in the current export at all — do not assume
  one. Add your own ingestion metadata on top: item_type/category, release_status,
  drawing_ref, ingestion_batch_id, ingested_at. Treat this list as what's *known so far*, not final —
  confirm the exact column set against the real `Item_*.txt` extract at ingestion-adapter build time.
- `ebom_headers`: parent_item_number, ebom_revision, release_status, effective_date, created/modified
  metadata, related_project_family, ingestion_batch_id.
- `ebom_lines`: parent_item_number, child_item_number, qty_per, uom, line_number, reference_designator,
  required_optional_flag, revision/effective info, ingestion_batch_id.
- `acumatica_items` (mirrored/cached from Acumatica, refreshed periodically via API): item_number,
  description, revision, item_class, posting_class, uom, stock_flag, branch, active/hold/deferred
  status, last_synced_at.
- `acumatica_mboms` (mirrored similarly): parent_item_number, mbom_id/variant, branch, mbom_revision,
  last_modified, last_synced_at.
- `review_queue` (Track A): candidate item, inclusion_reason(s), status (pending/approved/rejected/
  deferred/needs_clarification/promoted_exception), assigned_reviewer, decision_reason,
  follow_up_date (for defers), created_at, decided_at.
- `bom_alignment_queue` (Track B): parent_item, branch/variant, sync_status (six statuses from the
  source doc), ebom_revision, mbom_revision, last_modified comparisons, action_owner, notes,
  decided_at.
- `import_batches` / `import_records`: what was sent to Acumatica, when, by whom, and the
  success/failure result per record, with raw API response captured for failed records.
- `audit_log`: append-only table — actor, action, entity type/id, before/after (or reason), timestamp.
  Every state change in review_queue and bom_alignment_queue writes here; never mutate history in place.
- `exception_lookup_history`: manual lookups performed, why the item wasn't originally selected, and
  the override reason given when promoted.

Use append-only audit logging as a hard constraint — decisions and imports are compliance-relevant
(the source doc explicitly calls for "audit and follow-up").

## 5. Track A — Engineering Item Review and Import

**Workflow in plain terms**: an item, BOM, or revision lands in the Bridge from 2BB. The Engineering
user opens it in their review queue, completes any missing required fields inline, and — once it's
complete and approved — the Bridge generates an approved item import batch bound for Acumatica.

### 5.1 Ingestion → classification pipeline
1. Ingest latest items/EBOM extract from the data lake adapter into staging tables.
2. Diff against last-seen state (or consume a change feed if confirmed available) to identify
   new/changed items.
3. Run OR-based candidate selection (from the source doc, restated here for convenience):
   released/approved-by-Serva-engineer, referenced on a released EBOM, manually requested via
   lookup, or has a mismatch against the cached Acumatica item.
4. Populate `review_queue`. Do not surface the full universe of excluded items — only recent/relevant
   exclusions, per the source doc, with the manual lookup path covering everything else on demand.

### 5.2 Review UI requirements
- Queue view with filter/sort (by inclusion reason, age, assigned reviewer, item type).
- Record detail view showing 2BB source data side-by-side with any existing Acumatica match and the
  specific field-level mismatches, if any.
- Any field the source data doesn't supply but Acumatica requires must be **directly editable inline**
  in this detail view — Engineering completes it there, not in a separate tool. Editable fields are
  visually distinct from 2BB-sourced (read-only-by-default) fields so a reviewer can see at a glance
  what's original data vs. what they're filling in.
- Decision actions: Approve, Reject (reason required), Defer (reason + follow-up date required),
  Needs Clarification (assign owner/add question), Promote Exception (override reason required).
- A manual lookup/search box for any 2BB item number, retrievable on demand, with promote-with-reason.
- Required-field validation must run and surface inline before a record can be marked Approved —
  don't let an incomplete record silently pass through to import.

### 5.3 Import execution
- Generate the Acumatica-bound payload from Approved + validated records only, using the field-mapping
  config (Section 7). Surface this as a named, timestamped "approved item import batch" the reviewer
  can view (and download, e.g. as CSV) before it's sent — the API call and the file artifact represent
  the same batch, so what gets submitted is never a mystery.
- Call the Acumatica API to create/update Stock Items (respect whatever contract/endpoint the
  Acumatica team confirms — build the call behind an adapter so the concrete endpoint is swappable).
- Capture success/failure per record back into `import_records`; failed imports stay visible and
  actionable in the UI (per source doc: "unresolved errors remain visible until corrected"), not just
  logged to a file.
- Import execution should be a distinct, explicitly-triggered action (not automatic on approval) —
  this preserves the "authorized user loads/triggers the import" control point from the source spec,
  even in the API-direct model. Restrict this action to the ERP/import-execution role.

## 6. Track B — EBOM-to-MBOM Alignment and Review

**Workflow in plain terms**: the Manufacturing/PM user's system compares released 2BB EBOMs and
revisions against current Acumatica MBOMs. Wherever Manufacturing hasn't yet reflected an Engineering
change, the Bridge creates a review task in the Manufacturing queue for a human to work — it does not
silently update Acumatica.

### 6.1 Comparison job
Run a comparison at the grain of (2BB parent item, Acumatica MBOM ID/variant, branch). For each
released EBOM parent, determine sync status per the six-way classification in the source doc:
`In Sync`, `MBOM Missing`, `EBOM Revision Ahead`, `Item Blocker`, `Validation or Import Failed`,
`Manually Deferred`. Populate `bom_alignment_queue` with the comparison fields the source doc lists
(2BB parent/revision/release status, Acumatica parent/MBOM ID/revision, branch, last-modified dates,
sync status, action owner).

### 6.2 Review UI requirements
- Work-queue view grouped/filterable by sync status and branch.
- Detail view showing EBOM lines vs. current MBOM lines side-by-side where an MBOM exists.
- For `MBOM Missing` / `EBOM Revision Ahead`: a prefilled MBOM draft (parent, component, qty, UoM,
  EBOM revision — all 2BB-sourced fields only; manufacturing-specific fields stay reviewer-controlled
  and blank unless an agreed branch rule exists, per the source doc).
- Manually Deferred needs a reason and follow-up date, same pattern as Track A's Defer.
- `Item Blocker` records should link directly into the Track A queue for the blocking item(s) so a
  reviewer can resolve the dependency without leaving the flow.

### 6.3 Sequencing dependency
Track B's `Item Blocker` and eventual MBOM import both depend on Track A having successfully imported
the underlying items first. Build dependency sequencing into the import pipeline (per the source
doc's risk list: "multi-level BOMs fail import sequence") — components and sub-assembly BOMs must be
confirmed present in Acumatica before a parent MBOM import is attempted.

### 6.4 Effective-dated changes
Per the Jul 14 meeting: some engineering changes are tagged to take effect on a future date rather
than immediately (e.g., a change that only applies once existing stock is used up, effective a named
future month). The alignment logic and MBOM draft prefill should carry an effective-date field through
from the source EBOM revision where present, rather than assuming every flagged change is meant to be
actioned immediately — surface it in the review task so a human can judge urgency correctly.

## 7. Field-mapping and validation configuration layer

Because the exact Acumatica-required fields and API contract are unconfirmed (Section 3), build a
config-driven mapping layer rather than hardcoding transformations:

- A mapping config (JSON/YAML or an admin-editable DB table) defining: source field → target
  Acumatica field, default value rules for low-risk fields, and which fields are hard-required
  (block approval) vs. soft-required (warn but allow defer/clarification).
- A validation engine that runs this config against a candidate record and returns a structured list
  of pass/fail/missing results, surfaced directly in the review UI.
- This lets the team correct field mappings and required-field rules as CLA/Acumatica specifics are
  confirmed, without a code deploy.

## 8. Authentication and roles

**Confirmed permission model (Jul 16 meeting)** — this is now specific, not just "two groups with a
track each":

- **Engineer**:
  - View EBOMs from the data lake.
  - Validate and confirm content accuracy *before* manufacturer review (this is the Track A review
    step — Engineering is effectively a gate that must clear before an item/BOM is visible to
    Manufacturing at all).
  - Edit EBOMs on the platform, including across versions.
  - Compare multiple uploaded EBOM versions against each other.
  - Cannot modify manufacturing BOMs (MBOMs) — that stays Manufacturing's domain.
- **Manufacturer**:
  - View EBOMs (read-only) and MBOMs.
  - View different revisions of MBOMs.
  - Owns and edits MBOMs and work order routings — this is Manufacturing's domain, not Engineering's.
  - Cannot modify EBOMs.
- Add an **Admin** role (full visibility across both queues, dashboard, and configuration) and a
  separate **ERP/import-execution** permission (can trigger the actual Acumatica import call — may or
  may not be the same people as Engineering reviewers; treat it as a permission, not something implied
  by group membership).
- One login, one app — role determines which queue(s), dashboard slices, and actions a user sees, not
  which URL they go to.
- SSO is the target (this is a Microsoft/SharePoint shop, so Azure AD/Entra ID is the likely
  provider) — confirm with IT (Section 3), but build the auth layer pluggable so a stand-in
  (e.g. simple email/password or a dev-mode fixed-user login) can be swapped in without touching
  the rest of the app.
- Every action gated by role should fail closed (no access) rather than fail open if role data is
  ever missing or malformed.
- Enforce the read/write boundary between the two roles at the API layer, not just in the UI — a
  Manufacturer's session should not be able to call an EBOM-edit endpoint even if they somehow reach
  it, and vice versa for an Engineer against MBOM-edit endpoints.

## 9. UI/UX design requirements

The interface is a primary deliverable, not an afterthought — this replaces error-prone spreadsheet
review, so it needs to feel trustworthy and fast to use, not like an internal tool nobody wants to open.

- **Clean, modern, uncluttered** visual design — real typographic hierarchy and whitespace, not a
  default admin-template look. Avoid generic dashboard boilerplate (e.g. default Bootstrap/Material
  styling with no point of view); pick a deliberate visual identity (type, color, spacing system) and
  apply it consistently.
- **Two lenses on one app**: Engineering users should land on their queue/dashboard by default;
  Manufacturing/PM users land on theirs. Admins get a switcher. Don't force either group to navigate
  past the other track's content to get to their own work.
- **Queue-first navigation**: the review queue is the primary workspace for both tracks — fast
  scanning, fast filtering, minimal clicks from queue → record detail → decision → back to queue.
  A reviewer working through 30 items in a sitting should never feel like the UI is in their way.
- **Clear state visibility**: status (pending/approved/rejected/deferred/etc., or the six Track B sync
  statuses) should be scannable via color/badge at a glance in the queue list, not only on the detail
  page.
- **Inline editing, not modals-on-modals**: completing a missing field or making a review decision
  should happen in place in the detail view, not through a chain of popups.
- **Responsive enough for a laptop-first, not mobile-first, audience** — this is a desk tool used
  during a work session, so optimize for a normal laptop/desktop viewport; mobile support is not a
  requirement unless requested later.
- If frontend scaffolding tooling or a design-system skill is available in the build environment,
  use it for consistent tokens/spacing/type rather than ad hoc CSS choices.

## 10. Dashboard and analytics

Both groups (and Admin) get a dashboard as their landing page, giving a real-time read on where
things stand without opening the queue. Suggested contents — adjust as the real data shape clarifies:

**Engineering (Track A) dashboard**
- Queue counts by status (pending / needs clarification / deferred / approved / rejected) and by age
  (e.g. how many pending >5 business days — aging matters for a bridge meant to be interim and fast).
- Items approved and imported in the current period, with success vs. failed-import counts.
- Top reasons for rejection/clarification, if decision reasons are captured in a structured-enough way
  to bucket (even a simple free-text-with-common-tags approach is fine to start).
- Recent activity feed (last N decisions/imports) sourced from the audit log.

**Manufacturing/PM (Track B) dashboard**
- Breakdown of parent items by sync status (the six statuses) — this is the headline chart, since it's
  literally "how far behind is Manufacturing right now."
- Aging view for open review tasks, especially `MBOM Missing` and `EBOM Revision Ahead`.
- `Item Blocker` count with a direct link into the Track A queue for the blocking items.
- Recent activity feed, same pattern as Engineering's.

**Admin dashboard**
- Combined view across both tracks, plus system health signals: last successful data-lake ingestion
  run, last Acumatica sync, any failed imports awaiting attention, open questions/assumptions still
  unresolved (Section 3) as a visible checklist rather than a buried doc.

Build these as real charts (trend lines for throughput, bar/donut for status breakdowns) rather than
plain number tiles wherever the data supports it — the goal is "what's the state of the bridge right
now," answerable in a glance.

## 11. Non-functional requirements

- **Idempotency**: re-running ingestion or import should never create duplicate items/BOMs in
  Acumatica or duplicate rows in staging — key ingestion and import operations on natural keys +
  batch IDs.
- **Error handling**: no silent failures. Ingestion errors, validation failures, and Acumatica API
  errors must all be visible to a human, not just written to a log file no one reads.
- **Observability**: structured logging for ingestion runs, review decisions, and import attempts;
  enough to answer "what happened to item X" after the fact without a DB query.
- **Environments**: separate dev/test/prod configs, since imports will need to go against an
  Acumatica sandbox before production go-live (source doc calls for UAT + mock import as the final
  pre-launch step).
- **Security**: no credentials in code; secrets via environment/secret manager. Data-lake and
  Acumatica credentials scoped to least privilege (read-only where the design only needs reads).

## 12. Phased delivery plan

1. **Foundations**: data model, data-lake ingestion adapter (against sample-file-shaped data until
   real access confirmed), audit logging, auth scaffold with role-based routing, base design
   system/visual identity (Section 9).
2. **Track A core**: candidate classification, review queue UI, decision workflow, inline
   missing-field completion, manual lookup/exception path.
3. **Track A import**: field-mapping/validation layer, Acumatica API adapter (mockable), import
   batch generation + execution + error capture.
4. **Track B core**: comparison job, alignment queue UI, all six sync statuses reachable, MBOM
   draft prefill.
5. **Track B import + sequencing**: MBOM import via Acumatica API, dependency sequencing against
   Track A imports, Item Blocker linkage.
6. **Dashboards**: Engineering, Manufacturing/PM, and Admin dashboards (Section 10), built once
   there's enough real queue/import data to make them meaningful.
7. **UAT phase**: run against Acumatica sandbox with real sample data, reconcile results, close gaps
   identified in `docs/open_questions.md`.

Do not skip ahead to step 7 with unresolved Section 3 items still marked assumed rather than confirmed
— flag this explicitly if it happens.

## 13. Acceptance checklist

- [ ] Data model supports both tracks with append-only audit logging
- [ ] Ingestion adapter is isolated behind an interface, not hardwired to one data-lake access method
- [ ] Track A: OR-based candidate logic implemented and demonstrable, not a blind dump
- [ ] Track A: all five review decisions implemented with required-field enforcement
- [ ] Track A: import execution is a distinct, role-gated action with per-record error visibility
- [ ] Track B: all six sync statuses reachable and demonstrable
- [ ] Track B: MBOM draft prefill uses only 2BB-sourced fields automatically
- [ ] Import sequencing prevents parent MBOM import before component/sub-assembly items exist in Acumatica
- [ ] Field-mapping/validation rules are config-driven, not hardcoded
- [ ] `docs/open_questions.md` lists every unconfirmed integration detail with the assumption made
- [ ] No production credentials or endpoints hardcoded; environments are separated
- [ ] One shared app with role-based routing — Engineering and Manufacturing/PM each land on their own
      queue/dashboard by default, no separate deployments
- [ ] Missing required fields are completed inline in the Track A detail view, visually distinct from
      2BB-sourced fields
- [ ] Approved item import batch is viewable/downloadable, not just submitted silently via API
- [ ] Engineering, Manufacturing/PM, and Admin dashboards exist with real charts, not just number tiles
- [ ] Visual design is deliberate and consistent (not default framework styling) across queue,
      detail, and dashboard views
- [ ] EBOM/MBOM edit permissions are enforced at the API layer, not just hidden in the UI
- [ ] 2BB attribution fields (`origin`/`owner`/`last_user`) are used in logic but not shown as default
      UI columns

## 14. Current project status and immediate next steps (as of Jul 16 meeting)

Useful context for whoever picks this up — the project is already in motion, not starting from zero:

- **Two AI-generated dashboard prototypes already exist** as starting points/sketches. If these are
  available in the repo/environment, review them first — the goal is to evolve toward this brief's
  requirements, not necessarily discard prior work wholesale. Note what to keep, modify, or cut rather
  than assuming a clean-slate rebuild.
- **Current prototype state uses dummy data** for the item review track only (review queue → validate
  → export/import into Acumatica). Track B (alignment) prototyping status is unconfirmed as of this
  brief — check before assuming it also exists.
- Real data is intended to replace the dummy data once the prototype direction is approved; DevOps can
  redirect the actual data intake at that point — don't build a one-way dummy-data pipeline that's
  hard to swap out.
- A **data-lake schema/"server model"** for revision tracking (based on the 2BB schema plus added
  revision-tracking fields) was being prepared separately by the team for SharePoint review. If this
  becomes available, reconcile it against the data model in Section 4 rather than treating Section 4
  as final — the team's own schema draft should take precedence on data-lake-side field names/types.
- Immediate next steps called out in the Jul 16 meeting, still open: confirm `last_user` field
  behavior with the data team (Section 3); get DevOps looped in for deployment to a proper domain with
  repo access for the team lead; deploy/share prototype links for team feedback before locking in
  further design decisions.