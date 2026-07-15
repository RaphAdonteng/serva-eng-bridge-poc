# Data Dictionary — Serva Engineering Bridge POC

This documents the schemas actually observed in the sample files under `data/raw/`, and every
assumption made where the source data was ambiguous or incomplete. Where this document and
`prompt.md` disagree, this document reflects reality (per `prompt.md` Section 3/9's instruction to
inspect and document actual layouts).

## 1. `BOM_20260706-1.txt` — 2BB EBOM lines extract

Pipe-delimited, no header row, 1,523 rows. Column order:

| # | Field | Example | Notes |
|---|---|---|---|
| 1 | `source_system` | `BB20260706` | Constant across the file |
| 2 | `batch_id` | `20260706-1` | Constant across the file |
| 3 | `line_seq` | `1`..`1523` | Sequential row number within the batch |
| 4 | `export_date` | `07/06/2026` | MM/DD/YYYY, constant across the file |
| 5 | `batch_record_count` | `1523` | **Deviation from `prompt.md`**: the brief assumed this field was `export_time (HHMM)`. The observed value is constant across every row and exactly equals the file's total row count (1523), and equals the value found in the paired Control file. Documented here as a batch-level total-record-count field, not a time. |
| 6 | `parent_item` | `B11-61-242` | |
| 7 | `child_item` | `B11-61-243` | |
| 8 | `bom_line_no` | `0005` | Zero-padded string; treat as text, not numeric |
| 9 | `qty_per` | `1.00` | Decimal. **A value of `0.00` is valid-but-suspicious** — the ingestion pipeline flags these rows rather than rejecting them |
| 10 | `uom` | `EA` | |
| 11 | `line_ref` | `0005` | Matches `bom_line_no` in every sampled row; kept as a separate column since the brief treats it as distinct |

Natural key: `(parent_item, bom_line_no)`.

The BOM extract carries no release-status or branch column — for the POC, every BOM line is treated
as belonging to a released EBOM (see Section 5 assumption) and to a single default branch
(see Section 6).

## 2. `Item_20260706-1.txt` — 2BB item master extract

Pipe-delimited, no header row, 473 rows. **This file's layout does NOT match the BOM file's layout** —
it has 12 columns, not 11, and no parent/child/qty structure. Column order:

| # | Field | Example | Notes |
|---|---|---|---|
| 1 | `source_system` | `BB20260706` | Constant |
| 2 | `batch_id` | `20260706-1` | Constant |
| 3 | `line_seq` | `1`..`473` | Sequential row number |
| 4 | `export_date` | `07/06/2026` | Constant |
| 5 | `batch_record_count` | `473` | Same pattern as the BOM file: constant, equals total row count and the paired Control file value. Not a time field. |
| 6 | `status_code` | `C` or `A` | Only two distinct values observed across all 473 rows: `C` (413 rows) and `A` (60 rows). No documentation exists for what these codes mean. **Assumption**: treated as a release/approval indicator for Track A candidate logic — `C` = released/approved, `A` = not yet released. This is a guess; flagged here explicitly rather than silently treated as fact. |
| 7 | `item_number` | `X04-49-809` | |
| 8 | `description_line_1` | `SKID,PCSE-622B DOUBLE PUMP` | |
| 9 | `description_line_2` | `CEMENTING SKID(B01-00-496)` | Continuation of the description; often blank |
| 10 | `description_line_3` | (blank in nearly every row) | Third description continuation slot; observed empty in the sample |
| 11 | `uom` | `EA` (or `GA` for one row) | |
| 12 | `revision` | `A`, `B`, `Z`, `A1`, `A2`, `1.0.0`, `1.0.1`, `G`, `P`, `I`, `E`, `D` | Free-form revision/version code — far more distinct values than `status_code`, consistent with this being a true revision identifier (including firmware-style versions like `1.0.0` for PLC/HMI program items) |

Natural key: `item_number`.

No "created by" / "modified by" / "source engineering group" fields are present anywhere in this
extract, even though `docs/mvp_source.md` Section 6.1 lists them as desired. For the POC:

- Every item is treated as created by an approved Serva engineering user (per `prompt.md`
  Section 5.1's stated fallback — no mock `source_group` flag was added).
- `status_code` doubles as the "released/approved in 2BB" signal described in candidate rule 1
  (see the assumption above).

## 3. `Control_20260706-1_BOM.txt` / `Control_20260706-1_Item.txt` — batch control markers

Both source files on disk are literally named `Control_20260706-1.txt` (identical names, in the same
folder) — one 4 bytes, one 3 bytes. They were renamed on ingestion into this repo to disambiguate:

- `Control_20260706-1_BOM.txt` — content `1523`, matches `BOM_20260706-1.txt`'s row count exactly.
- `Control_20260706-1_Item.txt` — content `473`, matches `Item_20260706-1.txt`'s row count exactly.

**Assumption**: each Control file is a simple record-count/completion marker for its paired extract
file. The ingestion pipeline validates the parsed row count against the corresponding Control file
value and raises a warning (not a hard failure) if they disagree.

## 4. Track B sample pair — 7000046734 E BOM / M BOM (work order WO75742)

Source files are `.xlsx`; retrieved via a document-conversion API that returned column values as
contiguous blocks per column-group rather than as literal rows (see the `_raw_extract.txt` files in
`data/raw/` for the full caveat and raw values). Reconstructed schema, per row:

| Column | Example | Notes |
|---|---|---|
| `Oper Seq#` | E: `10`, M: `46.01` | Operation/step sequence — differs between the E and M side for the same parent |
| `Item Number` | `7000043343` | Component item number |
| `Description` | `FLANGE, TRUNNION PIN 1 3/8` | |
| `Quantity` | `1` (E) vs `4` (M) | **Live quantity mismatch** for item `7000043343` on parent `7000046734` — used as a Track B demo case |
| `UM` | `EA` | |
| `Effective From` / `Effective Thru` | E: `01/01/2025`–`01/01/2065`; M: `11/21/2024`–`12/31/2040` | Independently maintained per side |
| `Cmp Rev` | `A`, `B`, `C`, ... | Component-level engineering revision |
| `Component Branch` | `1550` (constant in this sample) | Used as the single default branch/site value for the POC (see Section 6) |

**Key deviation used as a Track B demo scenario**: the M BOM sample stops at component
`7000048114` (56 lines); the E BOM sample has 6 additional lines beyond that
(`7000048935`, `7000049117`, `7000049118`, `7000049123`, `7000049138`, `7000049139`) that the M BOM
does not yet reflect — a real-world instance of "EBOM Revision Ahead."

The `7000046734 MULTI LEVEL BOM WO75742.xlsx` file could not be converted by the fetch tool
(consistently returned an internal error) and was not used. This does not block the POC — the brief
only requires the E/M pair as the Track B sample (`prompt.md` Section 3).

## 5. Mock "current Acumatica state" (`data/mock_acumatica/`)

Built from a curated subset of the real 2BB sample data — see Section 7 of `prompt.md`. Construction
is documented in-line at the top of `src/mockAcumatica.js` and regenerated deterministically from
`data/raw/` on first run; exact rows and the rationale for each (in-sync / stale-revision /
missing-MBOM / item-blocker) are listed there rather than duplicated here, so the two never drift
out of sync with each other.

## 6. Branch / MBOM variant simplification

Neither the BOM extract nor the Item extract carries a branch/site column. The E/M BOM sample pair
does carry a `Component Branch` value, constantly `1550` in the sample. For the POC, all comparisons
use a single default branch (`1550`) and the "branch or site" dimension of Track B's comparison grain
is treated as a constant rather than a variable — this satisfies `prompt.md` Section 6.1's explicit
fallback ("you can simplify branch to a single default value if the sample data doesn't include
branch info").
