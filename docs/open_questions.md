# Open Questions — Serva Engineering Bridge

This is a markdown mirror of `server/src/data/openQuestions.ts`, which is the single source of
truth (it's also rendered as a live checklist on the Admin dashboard, per the brief's "a visible
checklist rather than a buried doc"). If this file and the TypeScript source ever disagree, the
TypeScript source wins — update both together.

Every unconfirmed integration detail from `prompt-new.md` §3, plus every assumption made during
this build, is tracked here rather than silently treated as fact.

| Area | Question | Current assumption | Status |
|---|---|---|---|
| Data lake access | Is the AWS data lake queried via S3 flat-file exports, Athena/Glue tables, an RDS mirror, or an API layer? | Assumed S3-delivered flat files matching the real sample format (`data/raw/week/`), isolated behind `DataLakeAdapter` so swapping to an Athena/Glue-backed adapter later touches nothing but `bootstrap.ts`. | assumption-documented |
| Data lake access | When will the direct 2BB-to-Bridge flow (preserving all source columns) replace the current filtered daily export? | Unconfirmed — building against the current filtered export; the adapter interface is designed so a richer feed slots in without touching Track A/B logic. | unresolved |
| Refresh cadence | Is the data lake updated via CDC/change feed or periodic snapshots, and will the confirmed monthly Bronze refresh cadence increase? | Built the delta-detection path (diff each batch against last-seen state) since it works either way; a true change feed would be a pure optimization on top. | unresolved |
| Acumatica API | Base URL/environment, auth mechanism, and exact Stock Item/BOM endpoint contracts for the real Acumatica API. | `ApiAcumaticaAdapter` is a stub (throws `NotImplementedError`). `MockAcumaticaAdapter` is this build's real, working implementation. A real Stock_Item import template was found in SharePoint (`10 Functions/Engineering/valid imports/Stock_Item.xlsx`) with partial fields visible (Item Status, Item Class Type, Is a Kit, Valuation Method, Tax Category, Posting Class, Lot/Serial Class, Country Of Origin) — not yet fully incorporated into `field_mapping_config`. | unresolved |
| Branches | Real branch/site list (Calgary, Tulsa, etc.) and which branches apply to which items. | Branch defaults to `"1550"` everywhere (the one real value observed in the WO75742 BOM sample) — stored as free text, not a foreign-keyed branches table. | assumption-documented |
| Auth | User/role list and auth provider — will SSO be Azure AD/Entra ID (likely, given this is a Microsoft/SharePoint shop)? | `AzureAdProvider` is a stub. `DevFixedUserProvider` (header/session-based, no password) is this build's working implementation, behind the same `AuthProvider` interface. | unresolved |
| Attribution / traceability | Which field reliably identifies Serva- vs. SGS-created parts? What do Item fields 6 and 12 and the final BOM field actually mean? | No daily field or Bronze field contains an explicit SERVA/SGS token — attribution defaults to `UNKNOWN` everywhere (a real, confirmed finding, not a gap in this build). Fields 6/12 are preserved and displayed as "unknown" rather than assigned a guessed business meaning. | assumption-documented |
| Attribution / traceability | Does the 2BB `last_user`/`luser` field reflect creation/edit, or does it also update on mere view? (explicit Jul 16 meeting action item, still open) | Not relied upon for any automated logic in this build — attribution stays `UNKNOWN` rather than guessing from this field. | unresolved |
| Data quality | "Action" field appears to default to "title" when missing in the current export — is this a real business rule or a stopgap? | Not encoded as a rule anywhere in this build. | unresolved |
| Data model | What is the real item business key when `ps.pn` (part number) is not unique? (20 real cases found in the analyzed sample) | `items_current.part_number` has no plain unique constraint — only a partial unique index for the non-ambiguous case — so the schema doesn't silently assume uniqueness. `AMBIGUOUS_MATCH` is a first-class delta status. | assumption-documented |
| BOM structure | Real Bronze hierarchy data contains actual cycles (120 occurrences across 8 roots) — how should these be resolved? | Import sequencing (`services/importSequencing.ts`) detects cycles via topological sort and quarantines only the affected root(s) into `bom_cycle_detections`, surfaced as "Validation or Import Failed" in Track B, rather than blocking the whole import or looping. | assumption-documented |
| BOM structure | What does a zero BOM quantity mean in both the daily feed and Bronze — placeholder, inactive/cancelled line, or a data-quality problem? | Treated as a flag (`is_zero_qty`), never a rejection or an implied deletion — surfaced as "Validation or Import Failed" in Track B. | assumption-documented |
| Delivery plan | UAT against a real Acumatica sandbox (`prompt-new.md` §12 step 7). | Not attempted in this build — cannot run against a real Acumatica sandbox without credentials, and the brief explicitly says not to skip ahead to this step with §3 items still unresolved. | unresolved |

## Status legend

- **assumption-documented** — a concrete, defensible choice was made and is unlikely to change the
  architecture if the real answer differs; documented so nobody mistakes it for a confirmed fact.
- **unresolved** — genuinely blocked on information only Serva/Acumatica/IT can provide; the code
  is structured (via adapter interfaces) so answering it later doesn't require a rewrite.
