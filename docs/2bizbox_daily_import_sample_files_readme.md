# 2BizBox Daily Import Sample Files

## Purpose

This directory contains eight daily 2BizBox outbound import packages, dated 5-12 July 2026. The files are the current working sample.

They are not a full 2BizBox database backup or a complete 2BizBox data model. They are headerless, pipe-delimited daily import feeds. Treat the field meanings marked **Unknown** or **Provisional** below as hypotheses until the data owner confirms them.

## Package Layout

Each daily batch contains four files with the same batch suffix, for example `20260705-1`.

| File pattern | Purpose | Format |
| --- | --- | --- |
| `Item_YYYYMMDD-1.txt` | Daily item feed | Pipe-delimited, 12 fields, no header |
| `IControl_YYYYMMDD-1.txt` | Declared count for the matching Item file | One integer |
| `BOM_YYYYMMDD-1.txt` | Daily BOM-line feed | Pipe-delimited, 11 fields, no header |
| `BControl_YYYYMMDD-1.txt` | Declared count for the matching BOM file | One integer |

The control-file count matches the actual number of records in every supplied package. This should be the first ingestion check: a batch is incomplete or invalid when the file count does not match its control file.

## Observed Batch Inventory

| Batch | Item rows | Item control | BOM rows | BOM control | Control checks |
| --- | ---: | ---: | ---: | ---: | --- |
| 20260705-1 | 36 | 36 | 198 | 198 | Pass |
| 20260706-1 | 473 | 473 | 1,523 | 1,523 | Pass |
| 20260707-1 | 645 | 645 | 1,266 | 1,266 | Pass |
| 20260708-1 | 537 | 537 | 1,698 | 1,698 | Pass |
| 20260709-1 | 642 | 642 | 1,775 | 1,775 | Pass |
| 20260710-1 | 447 | 447 | 1,168 | 1,168 | Pass |
| 20260711-1 | 180 | 180 | 511 | 511 | Pass |
| 20260712-1 | 24 | 24 | 86 | 86 | Pass |
| **Total** | **2,984** | **2,984** | **8,225** | **8,225** | **Pass** |

The item feed contains 2,849 distinct part numbers. 131 part numbers occur in more than one daily batch, so an item appearing again is not by itself an error or proof of a change. The comparison with Bronze must determine whether a meaningful difference exists.

## Item File Schema

Example:

```text
BB20260705|20260705-1|1|07/05/2026|36|C|B02-19-618|CONSOLE ELECTROL ASSY.|||EA|E
```

| Position | Provisional name | Observed meaning | Confidence | Notes |
| ---: | --- | --- | --- | --- |
| 1 | `source_extract_id` | Extract identifier, for example `BB20260705` | High | Preserve as source lineage. |
| 2 | `batch_id` | Daily batch identifier, for example `20260705-1` | High | Must match the file suffix. |
| 3 | `source_row_number` | Sequential row number within the file | High | Starts at 1 and increments by 1 in the sample. |
| 4 | `source_date` | Date represented by the batch | High | Format: `MM/DD/YYYY`. |
| 5 | `declared_item_count` | Expected number of Item records in the batch | High | Matches `IControl`. Repeated on every row. |
| 6 | `item_field_6_unknown` | Values observed: `A`, `C` | Unknown | Do not assume this is an action, status, or item type until confirmed. |
| 7 | `part_number` | 2BizBox item/part number | High | Primary comparison key for item-level analysis, subject to Bronze schema confirmation. |
| 8 | `description_line_1` | First description segment | High | May be blank. |
| 9 | `description_line_2` | Second description segment | High | May be blank. |
| 10 | `description_line_3` | Third description segment | High | May be blank. |
| 11 | `uom` | Unit of measure | High | Observed values include `EA`, `FT`, `ST`, and `GA`. |
| 12 | `item_field_12_unknown` | Coded field with multiple values | Unknown | Values include `A`, `B`, `C`, `A1`, `Z`, `1`, and others. Confirm the business meaning. |

For presentation, descriptions can be combined into `full_description` by joining non-empty description lines with a space. Keep the original three fields as well; they are source evidence.

## BOM File Schema

Example:

```text
BB20260705|20260705-1|1|07/05/2026|198|B10-67-114|B10-66-107|0001|2.00|EA|0001
```

| Position | Provisional name | Observed meaning | Confidence | Notes |
| ---: | --- | --- | --- | --- |
| 1 | `source_extract_id` | Extract identifier | High | Preserve as source lineage. |
| 2 | `batch_id` | Daily batch identifier | High | Must match the file suffix. |
| 3 | `source_row_number` | Sequential row number within the file | High | Starts at 1 and increments by 1 in the sample. |
| 4 | `source_date` | Date represented by the batch | High | Format: `MM/DD/YYYY`. |
| 5 | `declared_bom_count` | Expected number of BOM records in the batch | High | Matches `BControl`. Repeated on every row. |
| 6 | `parent_part_number` | BOM parent/assembly | High | Candidate part of the natural BOM comparison key. |
| 7 | `component_part_number` | BOM component/child | High | Candidate part of the natural BOM comparison key. |
| 8 | `bom_sequence` | BOM line/sequence | High | Preserves leading zeros. |
| 9 | `quantity_per` | Quantity of the component per parent | High | Numeric value represented as text in the file. |
| 10 | `uom` | Component unit of measure | High | Observed values include `EA`, `FT`, and `ST`. |
| 11 | `bom_reference_unknown` | Often equals the sequence value in the sample | Provisional | Confirm whether this is a reference designator, alternate line reference, or duplicated sequence. |

Until the Bronze schema says otherwise, use `(parent_part_number, component_part_number, bom_sequence)` as the provisional BOM-line comparison key. Do not discard a later occurrence of the same key: the same BOM line appears in more than one daily batch and may represent an update or a re-export.

## What This Feed Can and Cannot Support

### It can support now

- Batch-level integrity checks with `IControl` and `BControl`.
- Repeatable parsing and raw-line lineage.
- Item and BOM normalization into a staging/bridge-ready structure.
- Part-number and BOM-line comparison once a Bronze baseline is supplied.
- Visual identification of incoming records that are new, different, or unchanged relative to Bronze.

### It cannot prove by itself

- Whether an item is new to Acumatica/Bronze.
- Whether a repeated item is a meaningful update or a harmless re-export.
- Whether an item was created by Serva or SGS. The daily Item feed does not expose a confirmed creator-company field, so attribution must come from explicit Bronze evidence; otherwise use `UNKNOWN`. SGS items remain visible because Serva may use them.
- Item revision, release/approval status, created/modified audit metadata, or document references.
- Delete/cancel behavior.
- The business meanings of Item fields 6 and 12, or BOM field 11.

Those decisions require the Bronze schema and current Bronze data, plus field-mapping confirmation from the feed owner.

## Proposed Temporary Excel Comparison Workbook

When a Bronze schema and representative Bronze extract are available, build a temporary workbook as a visual explainer—not as the production bridge.

| Sheet | Purpose | Minimum contents |
| --- | --- | --- |
| `README` | Explain how to use the workbook | Scope, refresh steps, color legend, assumptions, and open questions |
| `Data_Dictionary` | Map source and Bronze fields | Source field, Bronze field, target/display field, rule, status, owner |
| `Batch_Quality` | Show whether each daily package is usable | Batch ID, file names, expected/actual item and BOM counts, schema check, result |
| `2BB_Items_Inbound` | Parsed Item feed | All 12 raw fields, `full_description`, source file, raw line, load timestamp |
| `2BB_BOM_Inbound` | Parsed BOM feed | All 11 raw fields, source file, raw line, load timestamp |
| `Bronze_Items_Current` | Current item baseline supplied from Bronze | Bronze keys, all fields used for comparison, Bronze update timestamp |
| `Bronze_BOM_Current` | Current BOM baseline supplied from Bronze | Bronze BOM key, all comparable fields, Bronze update timestamp |
| `Item_Delta` | Visual item comparison | Part number, inbound fields, Bronze fields, per-field differences, delta status, reason |
| `BOM_Delta` | Visual BOM comparison | Parent/component/sequence, inbound and Bronze values, delta status, reason |
| `Review_Queue` | Human-facing decision list | Record type, key, status, reason, reviewer decision, comments, approval date |
| `Outbound_To_Bronze` | Records the bridge would write to Bronze | Approved record, operation, payload fields, source batch, write status, error message |
| `Lookups` | Controlled lists and mappings | Status values, decision values, UoM normalization, confirmed meanings for currently unknown fields |

### Proposed Delta Statuses

| Status | Rule once Bronze is available | Visual treatment |
| --- | --- | --- |
| `NEW` | Inbound key does not exist in Bronze | Green |
| `CHANGED_REVIEW` | Key exists, but one or more comparable fields differ | Amber |
| `UNCHANGED` | Key exists and all comparable fields match | Gray |
| `FAILED_CHECK` | Missing key, invalid UoM/quantity, control failure, or mapping issue | Red |
| `PENDING_MAPPING` | A required source/Bronze field mapping is not confirmed | Blue |
| `APPROVED_TO_WRITE` | Reviewer approves a NEW or CHANGED record | Green with approval marker |
| `DO_NOT_WRITE` | Reviewer rejects, defers, or confirms no action | Gray with reason |

Use conditional formatting and filters, rather than manual color changes, so the workbook remains refreshable. For items, the provisional comparison key is `part_number`; for BOM lines, it is `parent_part_number + component_part_number + bom_sequence`. Confirm both keys against Bronze before relying on them.

## Ingestion and Comparison Route

```text
Daily 2BizBox package
  → validate matching control count and batch metadata
  → preserve raw files/rows and parse Items + BOM lines
  → map to the agreed Bronze-compatible contract
  → compare with Bronze current state
  → expose NEW / CHANGED_REVIEW / UNCHANGED / FAILED_CHECK
  → reviewer decision
  → approved bridge output written to Bronze
```

The temporary Excel workbook visualizes this route. It does not replace the bridge, Bronze storage, or the eventual review application.

## Questions to Resolve With Francis or the Data Owner

1. What do Item fields 6 and 12 mean?
2. What does BOM field 11 mean?
3. Is this feed insert-only, or how are updates and deletions represented?
4. Which Bronze table/view is the item comparison baseline, and what is its primary key?
5. Which Bronze table/view is the BOM comparison baseline, and what is its natural key?
6. Which fields in Bronze should win when the feed and Bronze disagree?
7. Where do creator group, revision, release status, audit metadata, and document references come from?
8. What fields must the bridge write back to Bronze after approval, and what write operation is expected?
