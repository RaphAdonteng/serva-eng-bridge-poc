# Serva 2BB Bronze Delta Analysis — Workbook Guide

## Purpose

This guide explains the workbook `Serva_2BB_Bronze_Delta_Analysis.xlsx`.

The workbook is a **read-only analysis aid**. It compares the supplied daily 2BizBox item and BOM files with engineering data already present in the AWS Bronze layer. Its purpose is to help the team see what is new, what already exists, what changed, what is ambiguous, and what requires a human decision.

The workbook does **not** update Bronze, Acumatica, or 2BizBox. An approval recorded in the workbook is only an analysis decision; it is not an import transaction.

## Analysis Scope

| Area | Scope in this workbook |
|---|---|
| Daily Item history | 2,984 rows from eight daily batches |
| Distinct inbound items compared | 2,849 part numbers |
| Daily BOM history | 8,225 rows from eight daily batches |
| Latest inbound BOM lines compared | 7,784 provisional line keys |
| Affected BOM roots | 453 parent parts |
| Multi-level hierarchy | 26,664 unique root/parent/component edges, reaching a maximum observed depth of 11 |
| Bronze snapshot | Athena/Glue database `serva_bronze_2bizbox_analysis`, partition `2026-07-15` |
| AWS access mode | Read-only analysis through workgroup `serva-2bizbox-bronze-analysis` |

## Recommended Reading Order

1. Start with `Control_Panel` for scope, totals, and warnings.
2. Read `Mapping_Assumptions` before treating any delta as a production rule.
3. Check `Batch_Quality` to confirm that the daily files were parsed correctly.
4. Use `Item_Delta` for the item comparison.
5. Use `BOM_Line_Delta` for the authoritative line-level BOM comparison in this version.
6. Use `BOM_Parent_Summary` and `BOM_Hierarchy` to understand multi-level impact.
7. Use `Review_Queue` as a starting work list, subject to the reconciliation limitation documented below.

## Important Interpretation Rules

- A record missing from a daily file is **not** a deletion.
- A `NEW` result means that the comparison logic did not find an acceptable Bronze match. It does not automatically authorize creation in Acumatica.
- SGS-created parts must remain visible. They are not excluded merely because SGS created them.
- The daily files do not contain a confirmed creator-company field. The tested Bronze metadata also contains no explicit `SERVA` or `SGS` token for the compared items. Company attribution is therefore `UNKNOWN` throughout this version.
- Item descriptions are compared using the daily description lines joined together and mapped provisionally to `ps.ed`.
- Daily BOM sequence is mapped provisionally to `bn.bi`. `bn.asm_seq` is shown as a diagnostic field, not as a confirmed replacement.
- BOM structural fallback uses parent plus component when an exact parent/component/sequence match is not available.
- Multi-level output is analysis guidance. It does not itself define the final Acumatica import sequence or manufacturing rules.

## Status Definitions

### Item statuses

| Status | Meaning |
|---|---|
| `NEW` | No Bronze `ps` row matched the inbound part number. |
| `UNCHANGED` | The matched Bronze record has the same description and UOM under the comparison rules. |
| `FORMAT_ONLY` | Normalized description and UOM match, but the raw formatting differs. |
| `CHANGED_REVIEW` | A Bronze item exists, but description or UOM differs. Human review is required. |
| `AMBIGUOUS_MATCH` | More than one Bronze row matched the part number. The correct record cannot be selected automatically. |
| `FAILED_CHECK` | Reserved for a record that fails a required validation. |
| `PENDING_MAPPING` | Reserved for a record whose result depends on an unconfirmed field mapping. |

### BOM statuses

| Status | Meaning |
|---|---|
| `NEW` | No exact or structural Bronze BOM-line candidate was found. |
| `UNCHANGED` | The workbook found a single exact line match and the compared quantity agrees. |
| `CHANGED_REVIEW` | A candidate exists, but quantity or sequence interpretation differs, or the match relies on structural fallback. |
| `AMBIGUOUS_MATCH` | Multiple Bronze lines are possible matches. |
| `FAILED_CHECK` | Reserved for a line that fails a required validation. |
| `PENDING_MAPPING` | Reserved for a result blocked by an unconfirmed mapping. |

## Worksheet Guide

### 1. `Control_Panel`

**Purpose:** Entry point for the workbook. It records the run context, interpretation warnings, formula-driven totals, and navigation guidance.

| Field or section | Meaning |
|---|---|
| Generated | Date and time when the comparison dataset was prepared. |
| Bronze Partition | Bronze snapshot date used for the analysis. |
| AWS Profile | Local AWS CLI profile used for the read-only queries. This is run metadata, not an access requirement for workbook readers. |
| Athena Workgroup | Athena workgroup used for the queries. |
| Glue/Athena Database | Catalog database containing the Bronze engineering tables. |
| Hierarchy Depth Cap | Maximum recursion safety limit. The observed hierarchy ended at level 11, below the cap of 25. |
| Mode | Confirms that the workbook is analysis-only. |
| Item Delta KPIs | Formula counts from `Item_Delta`. |
| BOM Delta KPIs | Formula counts from `BOM_Line_Delta`, `BOM_Parent_Summary`, and `BOM_Hierarchy`. |
| Interpretation Guardrails | Rules that prevent the workbook from being mistaken for an import process. |

Current item totals are 1,296 `NEW`, 1,118 `UNCHANGED`, 87 `FORMAT_ONLY`, 328 `CHANGED_REVIEW`, and 20 `AMBIGUOUS_MATCH`.

Current formula-driven BOM totals are 6,591 `NEW`, 975 `UNCHANGED`, 218 `CHANGED_REVIEW`, and 0 `AMBIGUOUS_MATCH`.

### 2. `Mapping_Assumptions`

**Grain:** One row per proposed daily-to-Bronze field mapping.

| Column | Meaning |
|---|---|
| Domain | `ITEM` or `BOM`. |
| Daily 2BB Field | Field from the daily text feed. |
| Bronze Field | Candidate comparison field in `ps`, `bn`, or `bm`. |
| Comparison Rule | How the workbook uses the mapping. |
| Confidence | `HIGH`, `PROVISIONAL`, `LOW`, or `UNKNOWN`. |
| Open Question / Status | What must still be confirmed before production use. |

This is the most important sheet for separating observed facts from assumptions. A provisional mapping can support exploration but must not silently become a production contract.

### 3. `Batch_Quality`

**Grain:** One row per feed type and batch. There are eight Item checks and eight BOM checks.

| Column | Meaning |
|---|---|
| Feed | `ITEM` or `BOM`. |
| Batch ID | Daily batch identifier, such as `20260705-1`. |
| Source Date | Business date recorded in the source rows. |
| Control Count | Expected row count in the accompanying control file. |
| Declared Count | Count repeated inside the data rows. |
| Actual Count | Physical parsed row count. |
| Expected Fields | Required pipe-delimited field count: 12 for Item and 11 for BOM. |
| Field Count Errors | Rows with an unexpected number of fields. |
| Sequence Continuous | Whether source row numbers run continuously from 1 to the batch total. |
| Repeated Business-Key Rows | Repeated part or provisional BOM-line occurrences across the complete eight-day sample. This is diagnostic, not a per-batch rejection count. |
| Quality Status | `PASS` when the control, declared, actual, field-count, and sequence checks agree. |

All 16 batch checks pass. This confirms the files are structurally consistent; it does not prove that the business meaning of every field is known.

### 4. `Item_Inbound_History`

**Grain:** One row per physical row in every daily Item file. All 2,984 rows are preserved.

| Column | Meaning |
|---|---|
| Extract ID | Daily extract identifier, such as `BB20260705`. |
| Batch ID | Daily delivery/batch identifier. |
| Row # | Source sequence number inside the file. |
| Source Date | Date supplied by 2BizBox. |
| Declared Count | Batch count repeated on the source row. |
| Field 6 (Unknown) | Observed values include `A` and `C`; business meaning is not confirmed. |
| Part Number | 2BizBox item/part identifier. Treated as text. |
| Description 1–3 | Original description segments. They are preserved separately as source evidence. |
| UOM | Daily unit of measure. |
| Field 12 (Unknown) | Final Item-feed field. Its business meaning is not confirmed. |
| Full Description | Non-empty description segments joined for comparison and display. |
| Normalized Part | Trimmed and case-normalized part number. |
| Normalized Description | Trimmed, upper-case description used for comparison. |
| Normalized UOM | Trimmed, upper-case UOM used for comparison. |
| Repeat Count | Number of times the part appears in the eight-day sample. |
| Latest for Part | `Y` for the latest occurrence selected for `Item_Delta`; older history remains visible. |
| Source File | Original text filename. |
| Physical Line | Physical line number in that file. |

### 5. `Item_Bronze_Current`

**Grain:** One Bronze `ps_parquet` row for each matching inbound part record. A part may have zero, one, or multiple rows.

| Column group | Columns and meaning |
|---|---|
| Identity | `Part Number (pn)` is the primary comparison key; `Part Alt (pa)` is a source alternative/category field whose semantics still require confirmation. |
| Audit metadata | `Last User`, `Last Date`, `Last Change`, `Created`, and `Owner` describe source audit information. Their exact timestamp/change coverage has not been proven. |
| Origin/classification | `Origin`, `Manufacturer`, `Levels`, `Commodity`, `Product Code`, `Buyer`, and `Make/Buy` are Bronze item attributes. |
| Flags | `Saleable`, `Traceable`, `New Part`, `Hold`, `BOM Flag`, `Active Part`, and `Deleted` are source status/behavior flags. Their code values need business validation before automation. |
| Description | `Engineering Description (ed)` is the current provisional comparison field. `Long Description (eng_description)` is additional Bronze text. |
| Revision | `Revision` and `Revision Date` provide Bronze revision context. |
| Units/material | `Unit`, `PO Unit`, and `Material` provide item-master context. |
| Engineering approval | `Engineering Group`, `Status`, `Approved By`, and `Approved Date` provide workflow/release context. |
| Company attribution | `Source Company` and `Company Evidence` show the conservative SERVA/SGS classification result. All compared records are currently `UNKNOWN`. |
| Lineage | `Source File`, `Ingested UTC`, and `Ingest Date` identify the Bronze source and ingestion snapshot. |

Only matched Bronze rows appear here. Inbound items with no Bronze match are visible in `Item_Delta` with blank Bronze fields.

### 6. `Item_Delta`

**Grain:** One latest inbound row per distinct part number.

| Column | Meaning |
|---|---|
| Part Number | Comparison key from the daily Item feed. |
| Inbound Batch / Inbound Date | Latest daily occurrence selected for the part. |
| Inbound Description / Bronze Description | Side-by-side description values. |
| Description Match | `Y` when normalized descriptions agree. |
| Inbound UOM / Bronze UOM | Side-by-side UOM values. |
| UOM Match | `Y` when normalized UOM values agree. |
| Bronze Match Count | Number of Bronze `ps` rows found for the part number. |
| Source Company | `SERVA`, `SGS`, or `UNKNOWN`. It is `UNKNOWN` unless explicit evidence exists. |
| Company Evidence | Field/value evidence supporting the classification, or an explanation of why it is unknown. |
| Bronze Status / Bronze Revision | Additional context from the matched Bronze row. |
| Delta Status | Prepared item classification using match count, description, and UOM. |
| Requires Review | Formula-driven `Y/N` flag. New, changed, ambiguous, and SGS rows require review under the present rule. |

The 20 ambiguous items must be resolved before any unique item update can be inferred. Multiple Bronze rows may represent alternatives, duplicates, revisions, or another source concept; the workbook does not guess.

### 7. `BOM_Inbound_History`

**Grain:** One row per physical row in every daily BOM file. All 8,225 rows are retained.

| Column | Meaning |
|---|---|
| Extract ID / Batch ID / Row # / Source Date | Original daily-feed lineage. |
| Declared Count | Batch count repeated on the source row. |
| Parent Part | Assembly/parent identifier. |
| Component Part | Component/child identifier. |
| Sequence | Daily BOM line sequence. Its mapping to `bn.bi` is provisional. |
| Quantity Per | Required component quantity per parent. |
| UOM | Daily BOM UOM. Bronze `bn` has no direct UOM field, so component `ps.unit` is shown only as reference. |
| Reference (Unknown) | Final BOM-feed field. It resembles a reference/sequence value, but its meaning is not confirmed. |
| Normalized Parent / Component / Sequence / Quantity | Comparison-ready forms. |
| Provisional Line Key | Parent, component, and normalized sequence joined into a temporary comparison key. It is not yet a confirmed permanent key. |
| Repeat Count | Number of times the provisional key occurs across the eight-day sample. |
| Latest for Line | Latest occurrence used for `BOM_Line_Delta`. |
| Source File / Physical Line | Original file and line location. |

### 8. `BOM_Bronze_Current`

**Grain:** One relevant Bronze `bn_parquet` BOM-line row in an affected multi-level branch, enriched with `bm_parquet` header context.

| Column | Meaning |
|---|---|
| Bill / Parent (`bn`) | Bronze bill/parent identifier. |
| Bill Alt (`ba`) | BOM alternative/variant value. Its business use in the bridge must be confirmed. |
| Bill Item (`bi`) | Candidate Bronze line sequence used for exact matching. |
| Assembly Sequence (`asm_seq`) | Alternate sequence-related field shown for diagnosis. |
| BOM Code (`bc`) | Bronze BOM code/classification field. |
| Quantity (`bq`) | Bronze component quantity. |
| Component Part (`pn`) | Bronze child/component identifier. |
| Part Alt (`pa`) | Component alternative/category context. |
| Spare Part | Bronze spare-part flag. |
| Comments | Bronze line comments. |
| Scrap Rate | Bronze line scrap-rate value. |
| Header Status / Header Approved By | BOM header context from `bm_parquet`. |
| Source File / Ingested UTC / Ingest Date | Bronze lineage and snapshot metadata. |

This sheet contains the affected branches required for the comparison, not the entire Bronze BOM table.

### 9. `BOM_Line_Delta`

**Grain:** One latest inbound provisional BOM line.

| Column | Meaning |
|---|---|
| Parent Part / Component Part | Inbound structural identifiers. |
| Inbound Sequence | Daily line sequence. |
| Bronze bi | Candidate Bronze line sequence. |
| Bronze asm_seq | Diagnostic alternate sequence. |
| Inbound Quantity / Bronze Quantity | Side-by-side quantities. |
| Quantity Match | Formula-driven normalized quantity result. |
| Inbound UOM | UOM from the daily BOM line. |
| Component Bronze UOM | Component item-master unit from `ps`; reference only. |
| Match Type | `EXACT_BI`, `STRUCTURAL`, or blank when no candidate exists. |
| Match Confidence | `HIGH` for a single exact candidate, `MEDIUM` for a structural candidate or no-match interpretation, and `LOW` for ambiguity. |
| Bronze Match Count | Number of Bronze candidates retained by the matching step. |
| Delta Status | Formula-driven, conservative line result. This is the authoritative BOM line status in this workbook version. |
| Inbound Batch / Inbound Date | Latest source occurrence selected for the line. |

A structural fallback is intentionally routed to `CHANGED_REVIEW` rather than silently treated as unchanged. This protects against an incorrect sequence mapping.

### 10. `BOM_Hierarchy`

**Grain:** One unique root/parent/component edge within an affected multi-level hierarchy. Repeated paths through shared subassemblies are compacted.

| Column | Meaning |
|---|---|
| Root Part | Daily affected parent from which traversal started. |
| Level | Depth below the root; direct components are level 1. |
| Example Path | One observed path from root to the component. |
| Parent Part / Component Part | Edge represented by the row. |
| Quantity Per | Component quantity on that Bronze edge. |
| Cumulative Quantity | Product of quantities along the example path. |
| Subassembly | `Y` when the component also has a Bronze BOM and can be expanded. |
| Cycle Detected | `Y` when the path returns to an ancestor. The traversal stops at that edge. |
| Missing Item Master | `Y` when no relevant Bronze item-master row was found for the component. No such missing rows were found in this extraction. |
| Suggested Processing Order | Depth-derived helper. Sort ascending to place deeper child/subassembly levels before parents. It is not a final import instruction. |
| Shared Path Count | Number of full flattened path occurrences represented by the compacted edge. |

The full traversal detected 120 cycle occurrences, compacted to 48 unique root/parent/component cycle edges across 8 affected roots. These require investigation; a cyclic engineering structure must not be passed into an import process without resolution.

### 11. `BOM_Parent_Summary`

**Grain:** One row per affected daily parent/root.

| Column | Meaning |
|---|---|
| Root Part | Affected parent assembly. |
| Inbound Lines | Latest direct daily lines for that parent. |
| New / Changed / Unchanged / Ambiguous Lines | Prepared comparison-stage counts for direct inbound lines. See the reconciliation limitation below. |
| Maximum Depth | Deepest Bronze hierarchy level reached below the root. |
| Cycles | Cycle occurrences associated with the root. |
| Missing Item Masters | Hierarchy components without a relevant `ps` record. |
| Review Required | `Y` when direct deltas or hierarchy blockers require attention. |

Use this sheet to rank affected assemblies, but use `BOM_Line_Delta` for the final line-level status in this workbook version.

### 12. `Review_Queue`

**Grain:** One generated item or BOM exception requiring a human decision at workbook creation time.

| Column | Meaning |
|---|---|
| Domain | `ITEM` or `BOM`. |
| Business Key | Part number for an item, or parent/component/sequence for a BOM line. |
| Reason | Delta or validation reason that created the queue entry. |
| Source Company | Item company classification when available. |
| Evidence | Supporting match or attribution context. |
| Decision | Editable validated list: `PENDING`, `APPROVE`, `REJECT`, `DEFER`, or `NEEDS_INFO`. |
| Reviewer | Editable reviewer name or identifier. |
| Comments | Editable explanation or decision rationale. |
| Follow-up | Editable next action or follow-up date. A structured date field should be added in a production workflow. |

The queue contains 8,329 prepared exceptions. It is a starting work list, not a dynamic workflow engine and not an import command.

### 13. `Lookups`

**Purpose:** Visible lists used for data validation and status interpretation.

| Column | Meaning |
|---|---|
| Decision | Allowed review decisions. |
| Item Delta Status | Supported item status vocabulary. |
| BOM Delta Status | Supported BOM status vocabulary. |
| Company | `SERVA`, `SGS`, and `UNKNOWN`. |
| Confidence | `HIGH`, `MEDIUM`, and `LOW`. |

The Decision list drives the dropdown in `Review_Queue`.

## Issues and Findings Identified

### 1. Creator-company attribution is unresolved

The daily Item feed has no confirmed creator-company field. The workbook tested `ps.origin`, `ps.luser`, `ps.owner`, and `ps.eng_group` for explicit `SERVA` or `SGS` evidence. None of the compared items contained an explicit token that safely proves the company.

**Impact:** All 2,849 item delta rows are labeled `UNKNOWN`. No Serva-versus-SGS automation should be implemented until the authoritative field or code list is confirmed.

### 2. Three daily fields remain undefined

- Item field 6 contains observed codes such as `A` and `C`.
- Item field 12 contains values whose relationship to `ps.pa` is not confirmed.
- The final BOM field resembles a reference or sequence value but is not defined.

**Impact:** These fields are preserved but do not control the delta result.

### 3. Description mapping is provisional

The workbook joins the three daily description fields and compares the result with `ps.ed`.

**Impact:** Some of the 328 `CHANGED_REVIEW` item results may be caused by using the wrong Bronze description field or by a missing description transformation rule.

### 4. UOM comparison needs a crosswalk

Item UOM is compared directly with `ps.unit`. BOM-line UOM is shown beside the component item's `ps.unit` because `bn` has no direct line-UOM field.

**Impact:** Synonymous UOM codes could be reported as changes until a reviewed crosswalk is supplied.

### 5. Item keys are not unique in every Bronze case

Twenty inbound part numbers match more than one Bronze `ps` row.

**Impact:** Part number alone is insufficient for those records. The team must determine whether the discriminator is part alternative, revision, status, site, deletion flag, or another business key.

### 6. BOM sequence semantics are not confirmed

Daily sequence is compared primarily with `bn.bi`; `bn.asm_seq` is diagnostic. Structural fallback is used when exact sequence matching fails.

**Impact:** Some of the 6,591 `NEW` BOM lines or 218 `CHANGED_REVIEW` lines may be sequence-mapping problems rather than actual business changes.

### 7. BOM summary and review queue do not yet fully reconcile with the final Excel formula

The data-preparation stage classified 1,099 BOM lines as unchanged and 94 as changed. The final `BOM_Line_Delta` Excel formula is deliberately more conservative: it classifies structural/sequence-only matches for review, producing 975 unchanged and 218 changed lines.

This creates a 124-line difference. `BOM_Parent_Summary` and the generated BOM portion of `Review_Queue` use the earlier prepared status and therefore do not include every line that the final Excel formula now labels `CHANGED_REVIEW`.

**Current rule:** Treat `BOM_Line_Delta` as authoritative. Before the workbook becomes an operational review artifact, regenerate `BOM_Parent_Summary` and `Review_Queue` from the same final status rule.

### 8. Zero quantities require business review

The sample contains 603 inbound BOM history rows with a zero quantity, and the relevant Bronze extraction contains 2,097 zero-quantity rows.

**Impact:** Zero may mean a valid placeholder, an inactive/cancelled line, a data-quality problem, or a special 2BizBox convention. It must not be automatically converted into a deletion or ignored without a confirmed rule.

### 9. Cycles exist in the affected Bronze hierarchy

Traversal found cycle indicators across eight affected roots. The compact workbook shows 48 unique cycle edges; the uncompressed path traversal encountered 120 cycle occurrences.

**Impact:** The affected structures cannot be treated as simple trees. Cycle rows must be investigated before calculating final cumulative quantities or generating an import sequence.

### 10. Target-state freshness remains an architectural risk

This workbook compares the daily feed to one Bronze partition. It does not prove that the Bronze state is the latest Acumatica state, and the present environment may still contain 2BizBox/JDE-era reference data.

**Impact:** Before any future write, the production bridge needs an agreed target-state refresh rule and possibly a direct Acumatica pre-write recheck.

### 11. No deletion logic is implemented

The workbook compares records present in the daily files with Bronze. It does not classify Bronze records absent from a daily batch as deletions.

**Impact:** This is intentional. A daily file may be a change/extract package rather than a complete snapshot.

## Decisions Needed From the Team

1. Which field and code list reliably identify Serva-created versus SGS-created parts?
2. What do Item fields 6 and 12 mean?
3. What does the final BOM field mean?
4. Is `ps.ed` the correct canonical description field, and how should the three inbound description lines be combined?
5. What is the approved UOM crosswalk?
6. What is the real item business key when `ps.pn` is not unique?
7. Does daily BOM sequence map to `bn.bi`, `bn.asm_seq`, or another key?
8. What does a zero BOM quantity mean in both the daily feed and Bronze?
9. How should alternate BOMs (`ba`), statuses, inactive/deleted flags, and revisions affect candidate selection?
10. Which system and snapshot represent the authoritative Acumatica target state for final delta decisions?

## Recommended Next Workbook Revision

After the business mappings are confirmed:

1. Add the authoritative company attribution field and code lookup.
2. Replace provisional description, UOM, and sequence rules with reviewed mappings.
3. Recalculate `BOM_Parent_Summary` and `Review_Queue` from the exact same status rule as `BOM_Line_Delta`.
4. Add explicit validation results instead of relying only on delta status.
5. Add a structured decision reason, reviewer, decision timestamp, and follow-up date.
6. Separate the analysis workbook from any eventual approved import payload.
