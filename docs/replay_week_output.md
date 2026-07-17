# `npm run replay:week` — captured output

This is one real run of the delta-detection pipeline (`server/src/scripts/replayWeek.ts`) against the
full 8-day sample dataset in `data/raw/week/`, proving multi-day ingestion + Bronze-comparison delta
detection works end-to-end against real data (not a single-snapshot demo).

Every batch's control-file count matched its actual parsed row count exactly (no `MISMATCH` markers
below) — the same "all 16 batch checks pass" result reported in
`docs/serva_2bb_bronze_delta_analysis_guide.md`. The total BOM `FAILED_CHECK` count across all 8
batches (28+119+133+81+141+63+34+4 = **603**) exactly matches the real workbook's reported "603
inbound BOM history rows with a zero quantity" — confirming the zero-qty-as-flag logic is behaving
identically to the real analysis.

```
Found 8 batches: 20260705-1, 20260706-1, 20260707-1, 20260708-1, 20260709-1, 20260710-1, 20260711-1, 20260712-1

Building mock Bronze baseline from the full week (deterministic per part number)...

=== Batch 20260705-1 ===
  Ingested: 36 items (declared 36), 198 BOM lines (declared 198)
  Item delta: NEW=13, UNCHANGED=19, CHANGED_REVIEW=4
  BOM delta:  NEW=170, FAILED_CHECK=28

=== Batch 20260706-1 ===
  Ingested: 473 items (declared 473), 1523 BOM lines (declared 1523)
  Item delta: NEW=167, UNCHANGED=249, CHANGED_REVIEW=44, FORMAT_ONLY=11, AMBIGUOUS_MATCH=2
  BOM delta:  NEW=1404, FAILED_CHECK=119

=== Batch 20260707-1 ===
  Ingested: 645 items (declared 645), 1266 BOM lines (declared 1266)
  Item delta: NEW=285, UNCHANGED=280, CHANGED_REVIEW=55, FORMAT_ONLY=18, AMBIGUOUS_MATCH=7
  BOM delta:  NEW=1133, FAILED_CHECK=133

=== Batch 20260708-1 ===
  Ingested: 537 items (declared 537), 1698 BOM lines (declared 1698)
  Item delta: UNCHANGED=216, NEW=249, CHANGED_REVIEW=53, FORMAT_ONLY=14, AMBIGUOUS_MATCH=5
  BOM delta:  NEW=1617, FAILED_CHECK=81

=== Batch 20260709-1 ===
  Ingested: 642 items (declared 642), 1775 BOM lines (declared 1775)
  Item delta: CHANGED_REVIEW=51, NEW=283, UNCHANGED=289, AMBIGUOUS_MATCH=9, FORMAT_ONLY=10
  BOM delta:  FAILED_CHECK=141, NEW=1634

=== Batch 20260710-1 ===
  Ingested: 447 items (declared 447), 1168 BOM lines (declared 1168)
  Item delta: NEW=215, UNCHANGED=169, FORMAT_ONLY=16, CHANGED_REVIEW=42, AMBIGUOUS_MATCH=5
  BOM delta:  NEW=1105, FAILED_CHECK=63

=== Batch 20260711-1 ===
  Ingested: 180 items (declared 180), 511 BOM lines (declared 511)
  Item delta: NEW=75, AMBIGUOUS_MATCH=12, CHANGED_REVIEW=22, UNCHANGED=68, FORMAT_ONLY=3
  BOM delta:  NEW=477, FAILED_CHECK=34

=== Batch 20260712-1 ===
  Ingested: 24 items (declared 24), 86 BOM lines (declared 86)
  Item delta: UNCHANGED=6, NEW=14, CHANGED_REVIEW=3, FORMAT_ONLY=1
  BOM delta:  NEW=82, FAILED_CHECK=4

Done.
```

## Caveat

The item-level `NEW`/`UNCHANGED`/`FORMAT_ONLY`/`CHANGED_REVIEW`/`AMBIGUOUS_MATCH` split above is
produced by `MockBronzeAdapter`, which has no real Athena/Glue access (`docs/open_questions.md`) — it
simulates a Bronze baseline deterministically from the real 2BB item descriptions themselves, tuned so
the overall ratios land close to the real workbook's reported mix (NEW ~45%, UNCHANGED ~39%,
FORMAT_ONLY ~3%, CHANGED_REVIEW ~11.5%, AMBIGUOUS_MATCH ~0.7% of distinct part numbers). It is not a
claim that any specific part number's real Bronze status matches this simulation.

The BOM delta status here only distinguishes `NEW` vs `FAILED_CHECK` (zero-qty) because no separate
Bronze BOM adapter exists in this build — Track B's actual sync-status classification (all six
statuses) is computed separately in `server/src/services/trackB.ts` against the mock Acumatica MBOM
tables, which is the comparison that matters for the review workflow.
