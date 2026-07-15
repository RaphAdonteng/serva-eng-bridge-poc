# Serva Engineering Bridge — POC

A local proof-of-concept demonstrating the workflow and logic of the Serva Engineering Bridge: moving
engineering item and BOM data from 2BB into a mock Acumatica, through a reviewer-controlled queue.
See `prompt.md` for the full build brief and `docs/mvp_source.md` for the underlying business rules.
There is **no live connection to 2BB or Acumatica anywhere in this code** — both are simulated from
flat-file extracts (see `docs/data_dictionary.md` for exactly what was observed vs. assumed).

## Requirements

- Node.js 22.5+ (uses the built-in `node:sqlite` module — no native dependencies to compile).

## Run it

```bash
npm install
npm start
```

Then open **http://localhost:3000**. The first run parses `data/raw/*.txt` into a local SQLite
database (`data/bridge.db`) and builds the mock Acumatica dataset (`data/mock_acumatica/*.csv`).
Subsequent runs reuse the same database (decisions persist across restarts).

To wipe the database and start the demo over from scratch:

```bash
npm run reset
npm start
```

## Project layout

- `data/raw/` — the real 2BB sample extracts (flat files) and the 7000046734 E/M BOM work-order pair.
- `data/mock_acumatica/` — generated mock "current Acumatica" item and MBOM CSVs (regenerated on every start).
- `data/bridge.db` — local SQLite staging + audit database (gitignored; delete or `npm run reset` to rebuild).
- `docs/mvp_source.md` — the full MVP business-rules document, saved verbatim.
- `docs/data_dictionary.md` — actual observed file schemas and every assumption made where the source data was ambiguous.
- `src/` — ingestion, mock data generation, Track A/B logic, audit log, Express server.
- `public/` — the review UI (static HTML/CSS/vanilla JS, no build step).

## Demo walkthrough

This walks through every review decision and every Track B sync status using real data from the
sample extracts. A fresh database (`npm run reset && npm start`) will reproduce these exact results.

### Track A — Item Review

Open the **Track A — Item Review** tab. The candidate queue shows 513 of the 473 sample items as
candidates (OR-based logic — most pass because the POC treats every item as Serva-created/released;
see `docs/data_dictionary.md` Section 2 for why). Use the filter box to jump to a specific item number
rather than scrolling.

1. **Approve** — filter for `B01-26-065`, click Decide, choose Approve, submit. No reason required.
2. **Reject** — filter for `B01-26-066`, choose Reject, reason: `Not needed for this program`.
3. **Defer** — filter for `B01-26-069`, choose Defer, reason: `Waiting on drawing update`, follow-up date: any future date.
4. **Needs Clarification** — filter for `B11-61-242`, choose Needs Clarification, owner/question: `Confirm UoM with Engineering`.
5. **Promote Exception (manual lookup)** — in the "Manual Lookup / Exception Promotion" box, look up
   `278464` (a real item excluded because its `status_code` marks it not-yet-released and it's not
   referenced on any released EBOM line — see the "Recently Excluded" list below it). The lookup shows
   why it wasn't originally selected; choose Promote Exception, reason: `Used on active Serva EBOM`.
   Then approve it too (so it shows up in the export below).

### Export

Open the **Export** tab and click **Preview**. Only `B01-26-065` and `278464` (the two Approved
records above) appear — every other decision type is correctly excluded, and any Approved record
missing a required field (`item_number`/`description`/`uom`) would be listed separately as skipped
rather than silently included. Click **Download CSV** to get the file.

### Track B — EBOM-to-MBOM Alignment

Open the **Track B — EBOM/MBOM Alignment** tab. All six sync statuses are reachable:

1. **In Sync** — `B01-26-065`: matches the mock Acumatica MBOM exactly (same revision, same 2 components).
2. **MBOM Missing** — `B11-61-242`: exists in Acumatica as an item, but no MBOM has been created yet.
3. **EBOM Revision Ahead** — `7000046734` (the real work-order sample): 2BB EBOM revision `R2` vs.
   Acumatica MBOM revision `R1`. Click **View** to see the full line diff — it surfaces a real quantity
   mismatch (component `7000043343`: qty 1 in the EBOM vs. qty 4 in the MBOM) and 6 EBOM lines the MBOM
   hasn't picked up yet, plus a reviewer-editable draft MBOM prefilled from the 2BB side.
4. **Item Blocker** — `B01-26-069`: its MBOM references component `B01-26-071`, which doesn't exist in
   the mock Acumatica item list yet.
5. **Validation or Import Failed** — `B11-61-246`: one of its real EBOM lines has `qty_per = 0.00` — a
   genuinely suspicious-but-valid value in the sample data, treated here as a simulated Acumatica
   import validation failure (there is no real Acumatica import engine to fail against).
6. **Manually Deferred** — open any parent (e.g. `B11-61-242`, currently MBOM Missing), enter a reason
   and follow-up date, and click **Manually Defer**. The status becomes "Manually Deferred" and sticks
   until you click **Resume Review (un-defer)**, which reverts it to the computed status.

### Audit Log

Open the **Audit Log** tab — every decision from both tracks is listed with reviewer, timestamp,
action, and reason/follow-up/owner where applicable. Click **Export CSV** to download it.

## Known limitations (see `docs/data_dictionary.md` for full detail)

- Branch/site is simplified to a single default value (`1550`) — no branch column exists in the sample extracts.
- "2BB EBOM revision" is approximated as the parent item's revision in the item master, since the flat
  BOM extract has no EBOM-header-level revision field of its own.
- The Track B queue is scoped to parents with at least some existing footprint in the mock Acumatica
  data (see the comment at the top of `src/trackB.js`) — otherwise nearly all 1,250+ distinct BOM
  items in the full sample would trivially show as "Item Blocker" against a small, deliberately curated
  mock Acumatica dataset.
- The `7000046734 MULTI LEVEL BOM WO75742.xlsx` sample file could not be converted by the fetch tooling
  used to retrieve it and was not incorporated; the E/M BOM pair alone fully covers the required Track B demo.
