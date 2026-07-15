# Build Prompt: Serva Engineering Bridge — POC

---

## 1. Context (read first, don't skip)

You are building a **proof of concept** of the "Serva Engineering Bridge" — an interim data-integration
tool that will eventually move engineering item and BOM data from a legacy PLM system called **2BB**
into an ERP system called **Acumatica**, ahead of Serva's production ERP go-live.

This is a POC, not the production system. The goal is to demonstrate the *workflow and logic*, not to
build a real integration. There is **no live 2BB connection and no live Acumatica connection** — both
are simulated using flat-file exports that mimic the real ones (sample data is provided, see Section 3).

Read `docs/mvp_source.md` (you will create this from the pasted spec in Section 8) before writing any
code — it is the authoritative source for business rules. If code and this brief ever seem to disagree,
this brief and the source doc win.

## 2. What "done" looks like

Build a single runnable local app (a lightweight web app is preferred; a CLI + static report is an
acceptable fallback if time-boxed) that lets a reviewer:

1. **Ingest** a 2BB item/BOM extract (flat files, format described in Section 4) into a local staging
   store (SQLite is fine).
2. **See a candidate review queue** (Track A) — new/changed 2BB items flagged using the OR-based
   inclusion rules in Section 5.1, NOT a blind dump of every record.
3. **Approve / Reject / Defer / Needs Clarification / Promote Exception** each candidate, with reasons
   captured where required (Section 5.3).
4. **See an EBOM-to-MBOM alignment view** (Track B) — compare a 2BB EBOM against a mock "current
   Acumatica MBOM" data set and classify each parent item into one of the sync statuses in Section 6.2
   (In Sync / MBOM Missing / EBOM Revision Ahead / Item Blocker / Validation or Import Failed /
   Manually Deferred).
5. **Generate a mock Acumatica import file** (CSV is fine) containing only Approved-and-validated
   records, in a clear tabular format — this does NOT need to match a real Acumatica import template
   exactly; a clean, well-labeled CSV with an obvious schema is enough for the POC.
6. **See an audit log** — every review decision (who/when/what/why) should be visible somewhere in the
   UI or as an exportable log.

A reviewer should be able to run one command, open a browser (or terminal), and walk through: extract
loaded → candidates classified → review a handful of records → generate output file → see audit trail.

## 3. Sample data you'll use

Sample 2BB extract files are provided (place them in `data/raw/` in the project):

- `BOM_20260706-1.txt` — 2BB EBOM lines extract (~1,500 rows). Pipe-delimited, **no header row**.
  Column order, left to right:
  `source_system | batch_id | line_seq | export_date (MM/DD/YYYY) | export_time (HHMM) | parent_item | child_item | bom_line_no | qty_per (decimal) | uom | line_ref`
  Example row: `BB20260706|20260706-1|1|07/06/2026|1523|B11-61-242|B11-61-243|0005|1.00|EA|0005`
  Treat `(parent_item, bom_line_no)` as roughly the natural key for a BOM line; `qty_per` of `0.00`
  appears for some rows and should be treated as a valid-but-suspicious value worth flagging, not an error.
- `Item_20260706-1.txt` — 2BB item master extract (companion file to the BOM extract). Inspect it
  yourself at ingestion time and infer/document its column layout in `docs/data_dictionary.md` before
  writing the parser — do not assume it matches the BOM file's layout.
- `Control_20260706-1.txt` (x2, near-empty) — batch control markers. Treat these as a record-count or
  completion flag for their paired file; if you can't determine the exact meaning, log a clear
  assumption in `docs/data_dictionary.md` rather than guessing silently.
- `7000046734 E BOM WO75742.xlsx`, `7000046734 M BOM WO75742.xlsx`,
  `7000046734 MULTI LEVEL BOM WO75742.xlsx` — sample Engineering BOM / Manufacturing BOM /
  exploded multi-level BOM for one work order. Use the E and M files as your Track B sample pair
  (2BB EBOM side vs. mock-Acumatica MBOM side). Inspect the actual columns before coding against them.
- `Servа 2BB Database - Copy.xlsx` — a fuller reference extract; use it opportunistically for extra
  item attributes if useful, but do not treat it as required input for the POC to function.

**Do not assume file layouts from this brief are complete or perfectly accurate** — the sample files
are real exports, but you (the coding agent) should open and inspect each one at the start of the
build and adjust your parser to what's actually there, documenting any deviation from this brief in
`docs/data_dictionary.md`.

## 4. What the POC will NOT do (explicit non-goals)

- No live connection to 2BB or Acumatica. No Acumatica API calls of any kind.
- No authentication/login system — assume a single trusted local reviewer.
- No auto-authoring of MBOMs from EBOMs, no routing/work-center logic.
- No exact replication of Acumatica's real import file schema — a clearly-labeled mock CSV is fine.
- No multi-user concurrency handling, no production deployment concerns.
- Don't over-build. If in doubt, prefer a smaller working slice over a bigger half-working one.

## 5. Track A — Engineering Item Review and Import

### 5.1 Candidate selection logic (OR-based — a record qualifies if ANY are true)
- Item was created/changed by an approved Serva engineering user in 2BB **and** is released/approved
  in 2BB (even if not yet on a released EBOM). *(For the POC, treat every row in the sample extract as
  "Serva-created/approved" unless you add a mock "source_group" flag — document whichever choice you make.)*
- Item is referenced as a `child_item` or `parent_item` on a released EBOM line.
- Item is manually requested via a lookup field (Section 5.2 — build this as a simple search box).
- Item already exists in the mock Acumatica item list (see Section 7) but has a description, revision,
  or classification mismatch vs. 2BB.

### 5.2 Manual include / exception lookup
Provide a simple "look up a 2BB item number" search box that lets a reviewer pull in any item not
already in the candidate or excluded list, see why it wasn't originally selected, and promote it with
a required override reason.

### 5.3 Review decisions
Each candidate record needs one of: **Approve**, **Reject** (reason required), **Defer** (reason +
follow-up date required), **Needs Clarification** (assignable owner/question), **Promote Exception**
(override reason required). Store the decision, reason, reviewer, and timestamp.

### 5.4 Output
Approved + validated records generate rows in the mock Acumatica import CSV. Include at minimum:
item number, description, item type, revision, UoM, and a few of the "required Acumatica fields" from
the source spec (item class, posting class, stock/non-stock, active status) — populate these with
sensible mock defaults where the source data doesn't supply them, and flag any records missing a
required field instead of silently defaulting critical ones.

## 6. Track B — EBOM-to-MBOM Alignment and Review

### 6.1 Comparison grain
Compare at the level of **(parent item, MBOM variant/branch)**. For the POC, you can simplify branch
to a single default value if the sample data doesn't include branch info — document that assumption.

### 6.2 Sync statuses to classify each parent item into
`In Sync`, `MBOM Missing`, `EBOM Revision Ahead`, `Item Blocker`, `Validation or Import Failed`,
`Manually Deferred`. Build a mock "current Acumatica MBOM" data set (Section 7) to compare against —
it should include some parents that are in sync, some missing, some with an older revision, and some
with a component that doesn't exist yet, so all six statuses are reachable in a demo walkthrough.

### 6.3 What the bridge can prefill
When a comparison flags `MBOM Missing` or `EBOM Revision Ahead`, show a draft MBOM pre-filled with
parent item, component item, qty, UoM, and EBOM revision pulled directly from 2BB data — clearly
labeled as reviewer-editable, not final.

## 7. Mock "current Acumatica state"

Since there's no real Acumatica to compare against, generate a small mock dataset yourself
(`data/mock_acumatica/items.csv` and `data/mock_acumatica/mboms.csv`) derived from a subset of the
sample 2BB data, deliberately introducing:
- a few items that already exist and match cleanly (→ In Sync candidates)
- a few items that exist but with a stale revision or mismatched description (→ conflicts)
- a few parent items with no MBOM at all (→ MBOM Missing)
- a few EBOM lines referencing a component item absent from the mock Acumatica item list (→ Item Blocker)

Document exactly how you constructed this mock data in `docs/data_dictionary.md` so it's clear it's
synthetic and how it maps back to the sample 2BB rows.

## 8. Source of truth doc

Before coding, save the following into `docs/mvp_source.md` verbatim as your business-rules reference
(the coding agent should paste in the full MVP source document content here — the human running this
prompt has it available and will supply it if not already in your context).

## 9. Suggested build order (do this incrementally, don't big-bang it)

1. Scaffold project, inspect all sample files, write `docs/data_dictionary.md` with actual observed schemas.
2. Build ingestion: parse the 2BB extract files into SQLite staging tables.
3. Build the mock Acumatica dataset (Section 7).
4. Implement Track A candidate classification logic + review queue UI/CLI + decision storage.
5. Implement manual lookup/exception promotion.
6. Implement Track A output: generate mock Acumatica import CSV from Approved records.
7. Implement Track B comparison logic across all six sync statuses + review UI/CLI.
8. Implement audit log view/export.
9. Write a short `README.md`: how to run it, and a suggested demo walkthrough script (which records to
   click through to see each sync status and each review decision in action).
10. Self-test: actually run through the full workflow once end-to-end before declaring done, and fix
    anything that breaks.

## 10. Tech stack

Your choice, optimized for "runs locally in one command, easy to demo." A Python (FastAPI/Flask +
SQLite + a minimal HTML/JS frontend) or a Node/Express + SQLite + simple frontend stack are both
reasonable. Avoid heavy frameworks or cloud dependencies — this is a local POC.

## 11. Acceptance checklist (verify before calling it done)

- [ ] Can ingest the real sample extract files without errors, using schemas you actually observed (not assumed)
- [ ] Track A queue shows candidates via OR-logic, not a blind dump
- [ ] All 5 review decisions are exercised at least once in the demo walkthrough
- [ ] Manual lookup/promote-exception path works on at least one non-candidate item
- [ ] Track B shows all six sync statuses reachable with the provided/mock data
- [ ] Mock Acumatica import CSV is generated from Approved+validated records only
- [ ] Audit log captures reviewer/timestamp/reason for every decision
- [ ] README includes a runnable demo script
- [ ] No real network calls to any external ERP/PLM system anywhere in the code