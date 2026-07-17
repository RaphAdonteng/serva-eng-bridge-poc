# Data Dictionary — Serva Engineering Bridge

This documents the real file formats and database schema this build is based on, and every
assumption made where the source data was ambiguous or incomplete. Where this document and
`prompt-new.md` disagree, this document reflects reality. See `docs/open_questions.md` for the
list of everything still unconfirmed.

Sample data lives under `data/raw/week/` — eight real daily 2BB extracts, 2026-07-05 through
2026-07-12 (2,984 item rows / 8,225 BOM rows total), plus `docs/2bizbox_daily_import_sample_files_readme.md`
and `docs/serva_2bb_bronze_delta_analysis_guide.md`, the two authoritative guides this schema was
built against.

## 1. Daily 2BB extract files

Each calendar batch delivers four pipe-delimited, header-less files sharing a `batch_id` (e.g.
`20260712-1`): `Item_<batch_id>.txt`, `BOM_<batch_id>.txt`, `IControl_<batch_id>.txt`,
`BControl_<batch_id>.txt`. The Control files are single-value record-count markers; ingestion
validates the parsed row count against them and records any mismatch on `import_batches`
(`item_control_mismatch` / `bom_control_mismatch`) rather than hard-failing.

### `Item_<batch_id>.txt` — 12 columns

| # | Field | Notes |
|---|---|---|
| 1 | `source_system` | Constant per file |
| 2 | `batch_id` | Constant per file |
| 3 | `line_seq` | Sequential row number |
| 4 | `export_date` | MM/DD/YYYY |
| 5 | `batch_record_count` | Constant per file, equals total row count and the paired Control file value |
| 6 | *(unconfirmed)* | Observed values `A`/`C`. Stored as `item_field_6_unknown` — **business meaning not confirmed**, not assumed to be a release/status flag |
| 7 | `item_number` (part number) | Natural key, but see §4 — not always unique |
| 8 | `description_1` | |
| 9 | `description_2` | Often blank |
| 10 | `description_3` | Almost always blank in the sample |
| 11 | `uom` | |
| 12 | *(unconfirmed)* | Revision-shaped (`A`, `B`, `1.0.0`, etc.) but stored as `item_field_12_unknown` — not assumed to be a confirmed revision field |

### `BOM_<batch_id>.txt` — 11 columns

| # | Field | Notes |
|---|---|---|
| 1–5 | `source_system` / `batch_id` / `line_seq` / `export_date` / `batch_record_count` | Same pattern as the Item file |
| 6 | `parent_item` (part number) | |
| 7 | `child_item` / component part number | |
| 8 | `bom_sequence` | Zero-padded string — treated as text, never coerced to numeric |
| 9 | `quantity_per` | Decimal. **A value of `0.00` is valid-but-suspicious**, stored as `is_zero_qty = true`, never rejected or treated as a deletion signal |
| 10 | `uom` | |
| 11 | *(unconfirmed)* | Stored as `bom_reference_unknown` |

Natural key: `(parent_part_number, bom_sequence)`.

## 2. Bronze layer (AWS Athena/Glue, `ps`/`bn`/`bm`/`ba` tables)

Bronze is the confirmed-monthly-refresh reference layer the daily feed is diffed against, per
`docs/serva_2bb_bronze_delta_analysis_guide.md`. This build has no live AWS/Athena access
(`docs/open_questions.md` — data lake access) — `MockBronzeAdapter` deterministically buckets real
part numbers from the daily extracts into the real observed status ratios so the delta pipeline
runs against realistic, not fabricated, distributions.

### Item delta status vocabulary (`item_delta_status` enum)

`NEW` · `UNCHANGED` · `FORMAT_ONLY` · `CHANGED_REVIEW` · `AMBIGUOUS_MATCH` · `FAILED_CHECK` ·
`PENDING_MAPPING`

### BOM delta status vocabulary (`bom_delta_status` enum)

Same set minus `FORMAT_ONLY`, plus match provenance (`match_provenance`: `EXACT_BI` / `STRUCTURAL`
/ `NONE`) and confidence (`match_confidence`: `HIGH` / `MEDIUM` / `LOW`) — a BOM line can match
Bronze exactly by business identifier, structurally (same parent/component/sequence shape with
drift), or not at all.

### Attribution (Serva vs. manufacturer/SGS)

`attribution_status` enum: `SERVA` / `MANUFACTURER` / `UNKNOWN` / `CONFLICTING`. **Confirmed
finding, not a gap**: no daily or Bronze field contains an explicit company token in the analyzed
sample — attribution resolves to `UNKNOWN` for every tested record. `bronze_reference_snapshot`
still carries the raw candidate fields (`luser`, `owner_raw`, `origin_raw`, `engineering_group`)
so a future confirmed rule can be layered on without a schema change.

## 3. Item-key ambiguity

20 real cases were found where a part number resolves to more than one Bronze row. `items_current`
has **no plain unique constraint on `part_number`** — only a partial unique index
`WHERE is_ambiguous_key = false`. Ambiguous items are a first-class `AMBIGUOUS_MATCH` delta status,
not an error.

## 4. BOM cycles

The real Bronze hierarchy contains 120 actual cycle occurrences across 8 distinct roots. Import
sequencing (`server/src/services/importSequencing.ts`) computes a topological order via Kahn's
algorithm and extracts cycles via DFS; only the cycle-affected root(s) are quarantined into
`bom_cycle_detections` and surfaced as Track B "Validation or Import Failed" — the rest of the
import proceeds normally rather than the whole batch blocking on 8 bad roots out of thousands of
good ones.

## 5. Branch / site

Neither the daily Item/BOM extracts nor Bronze carry a branch column in the analyzed sample; the
one real value observed (in the WO75742 E/M BOM work-order pair) is `1550`. `bom_alignment_queue.branch`
defaults to `'1550'` as free text, not a foreign-keyed branches table — see `docs/open_questions.md`.

## 6. Database schema overview

Full schema: `server/src/db/schema.ts` (Drizzle ORM, migrated via `drizzle-kit`). Groups:

- **Ingestion/lineage** — `import_batches` (one row per calendar batch, both Item+BOM control
  counts), `raw_item_batch_rows` / `raw_bom_batch_rows` (permanent raw mirror, the delta substrate).
- **Materialized current state** — `items_current` / `bom_lines_current`, refreshed after each
  batch ingestion (reads vastly outnumber ingestion runs).
- **Bronze comparison** — `bronze_reference_snapshot` (thin cache, not a full mirror),
  `item_delta_results` / `bom_delta_results`.
- **Cycle detection** — `bom_cycle_detections`.
- **Track A/B** — `review_queue` (Track A decisions; `engineering_approved_at` gates Manufacturer
  visibility of related Track B rows), `bom_alignment_queue` (Track B; six-way `sync_status`),
  `exception_lookup_history` (manual promotion audit).
- **Audit** — `audit_log`, append-only by application-layer convention (see
  `server/src/services/auditLog.ts`; a DB-level `REVOKE` is a documented follow-up, not yet done).
- **Acumatica mirror** — `acumatica_items` / `acumatica_mboms` (this build's "current ERP state",
  backing `MockAcumaticaAdapter`), `import_records` (outbound import history).
- **RBAC** — `users` / `roles` / `permissions` / `user_roles` / `user_permissions`.
- **Field mapping** — `field_mapping_config`, a DB table (not a static file) so mappings are
  admin-editable at runtime without a deploy; `requirement_level` is `hard_required` /
  `soft_required` / `optional`.

## 7. Track B sample pair — 7000046734 E-BOM / M-BOM (work order WO75742)

The real E/M BOM pair used as the canonical "EBOM Revision Ahead" demo: a genuine quantity
mismatch on component `7000043343` (qty `1` in the E-BOM vs. qty `4` in the M-BOM), plus 6 E-BOM
lines the M-BOM hasn't picked up yet. Seeded directly into `items_current` / `bom_lines_current` /
`acumatica_items` / `acumatica_mboms` alongside the curated demo fixtures covering the other five
Track B sync statuses.
