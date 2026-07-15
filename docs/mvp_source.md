# Serva Interim Engineering Bridge MVP | Draft for discussion

## Serva Engineering Data Bridge MVP

### 1. Why the Engineering Bridge Is Needed

Serva needs a controlled interim path for moving engineering items, EBOM changes, and approved manufacturing structures into Acumatica before the October go-live. CADTalk remains directionally aligned as a longer-term middleware option, but the current timeline makes it unsuitable as the dependency for go-live.

The proposed interim solution is an Engineering Bridge MVP. It uses 2BB as the engineering source, the AWS data lake as the transformation and validation layer, and a narrow review interface to control what is approved for Acumatica.

### 2. What the Bridge Will and Will Not Do

**What the bridge will do**
- Identify new or changed 2BB engineering items that may need to exist in Acumatica.
- Apply inclusion and exclusion logic to create a clean review queue instead of a blind import file.
- Allow reviewers to approve, reject, defer, complete missing fields, and promote exception items where needed.
- Compare released 2BB EBOM revisions against Acumatica MBOMs by parent item, branch, and MBOM variant.
- Generate Acumatica-ready item and BOM import files after review and validation.
- Capture validation errors, import errors, and approval history for audit and follow-up.

**What the bridge will not do in the MVP**
- It will not automatically author every MBOM from an EBOM.
- It will not create routings, work centers, or branch-specific manufacturing logic without review.
- It will not write directly into Acumatica without review.

### 3. Target Architecture

The MVP should keep the number of visible business systems low. AWS remains the backend data processing layer, while the review interface is the business-facing layer. The preferred review interface is a lightweight web bridge. If timeline or access constraints make that difficult, a controlled workbook fallback can use the same rules and approval logic.

| Layer | Role in MVP | Visible to business users? |
|---|---|---|
| 2BB | Engineering source for items, EBOMs, revisions, change data, drawing references, and creator/modifier details. | Yes, already used by Engineering |
| AWS data lake | Backend extraction, staging, validation, transformation, comparison, exception logging, and import-file generation. | No, except for technical team |
| Review bridge | User-facing approval layer for candidate items, exceptions, missing fields, EBOM/MBOM mismatches, and import outputs. | Yes |
| Acumatica | ERP | Yes |

### 4. User Journey Summary

1. Engineering creates or updates an item, EBOM, or revision in 2BB.
2. Data Lake receives the new or changed 2BB data through a database extract, change feed, or derived delta process.
3. The bridge applies rules to classify records as candidate items, excluded items, conflicts, missing-field records, or BOM review tasks.
4. The reviewer opens a review queue, and approves, rejects, defers, completes missing Acumatica fields, or promotes an exception item with a reason.
5. Once submitted, the bridge validates the approved records again against 2BB and current Acumatica reference data.
6. The bridge generates a pre-formatted Acumatica import file and audit log.
7. Depending on integration feasibility, the Acumatica template could be imported with a click of a button from the bridge interface.
8. Alternatively, an authorized Acumatica user loads the file through a preconfigured Acumatica import scenario.
9. Import results are captured back into the bridge so unresolved errors remain visible until corrected, or in the alternative case, are resolved in Acumatica.

### 5. Workflow Tracks

The interim bridge has two related but separate workflows. Keeping them separate makes ownership clearer and avoids mixing item creation logic with MBOM review logic.

| Track | Purpose | Primary owner | Main output |
|---|---|---|---|
| Track A: Engineering Item Review and Import | Identify 2BB engineering items that should exist in Acumatica, complete missing Acumatica fields, and generate an approved item import file. | Engineering with ERP/data support | Acumatica item import and item approval audit log |
| Track B: EBOM-to-MBOM Alignment and Review | Compare released 2BB EBOMs and revisions against Acumatica MBOMs, then create review tasks where Manufacturing/PM has not yet reflected Engineering changes. | Manufacturing/PM with Engineering support | MBOM review queue, BOM import draft, and alignment status report |

### 6. Track A: Engineering Item Review and Import

#### 6.1 Required 2BB item data

The 2BB extract or change feed should include more than the basic item number and description. The MVP should request the following fields where available.

| Data group | Required fields |
|---|---|
| Items | Item number, item description, item type or category, revision, release status, UoM, created by, created date, modified by, modified date, drawing or document reference, source engineering group where available. |
| EBOM headers | Parent item number, EBOM revision, release status, effective date, created/modified metadata, related project or product family where available. |
| EBOM lines | Parent item number, child item number, quantity per, UoM, line number, reference designator or notes where available, required/optional indicator where available, revision/effective information where available. |

#### 6.2 Candidate selection logic

Candidate selection should use OR-based inclusion logic. An item should be flagged for review if any one of the following conditions is true.

- The item was created or changed by an approved Serva engineering user in 2BB, and is released or approved in 2BB, even if it is not yet referenced on a released EBOM.
- The item is referenced on a released EBOM.
- The item is manually requested by an authorized reviewer through the exception lookup process.
- The item already exists in Acumatica but has a revision, description, classification, or required-field mismatch.

Items created by non-Serva users, such as SJS users, should not be blindly excluded. They should either appear in a recent exception queue or be retrievable through manual lookup when a Serva reviewer determines that the item is needed.

#### 6.3 Review decisions

Each record should have a controlled review decision.

| Decision | Meaning | Required follow-up |
|---|---|---|
| Approve | The item should be created or updated in Acumatica. | All required Acumatica fields must be populated and validated. |
| Reject | The item should not be moved into Acumatica but should remain retrievable. | Reason required. |
| Defer | The item may be needed later but should not move now. | Reason and follow-up date required. |
| Needs clarification | The reviewer cannot decide with the available data. | Assign owner or add question. |
| Promote exception | An item outside the normal candidate list should be included. | Override reason required. |

#### 6.4 Required Acumatica fields

The review interface should include the Acumatica-required fields needed for validation, but only the approved output should be generated in the exact Acumatica import template format.

- Item class
- Posting class
- Base UoM and relevant purchase or sales UoM values
- Stock or non-stock treatment
- Branch or site applicability
- Default warehouse or item-site values where required
- Valuation or costing-related values where required by the Acumatica import scenario
- Active, hold, or deferred status

### 7. Exception Handling

The bridge should not display the entire 2BB database as an excluded list. That would create a noisy and unusable review queue. Instead, the excluded queue should show recent or relevant excluded records only, while giving reviewers a way to retrieve older or non-listed records on demand.

**Manual Include / Exception Lookup**

If a reviewer needs a 2BB item that is not shown in the candidate or excluded list, the reviewer enters the 2BB item number into a manual lookup field. The bridge retrieves the item from the data lake, validates that it exists, identifies why it was not originally selected, and allows the reviewer to approve it with an override reason.

| Scenario | How the bridge should handle it |
|---|---|
| SJS-created item was excluded yesterday but Serva needs it today. | Reviewer enters the 2BB item number, the bridge retrieves it, and the reviewer promotes it with a reason such as Used on active Serva EBOM. |
| Released engineering item is not yet on a released EBOM but may be sold or procured. | OR-based rule logic flags the released item for review even without EBOM usage. |
| Item exists in Acumatica but the revision differs from 2BB. | Bridge flags a conflict for review instead of creating a duplicate item. |

### 8. Track B: EBOM-to-MBOM Alignment and Review

The bridge should act as a revision alignment monitor between 2BB EBOMs and Acumatica MBOMs. Its job is to flag where Engineering has moved ahead and Manufacturing/PM has not yet reflected the change in Acumatica.

#### 8.1 Comparison grain

The EBOM-to-MBOM comparison should run at the level of parent item, and Acumatica MBOM variant or BOM ID. This is important because a single engineering parent item may have more than one manufacturing BOM depending on branch, routing, or manufacturing treatment.

| Comparison field | Why it is needed |
|---|---|
| 2BB parent item number | Identifies the engineering parent item. |
| 2BB EBOM revision | Shows the current released engineering revision. |
| 2BB EBOM release status | Prevents draft EBOMs from being treated as ready for manufacturing review. |
| Acumatica parent item number | Confirms whether the parent item exists in Acumatica. |
| Acumatica MBOM ID or BOM variant | Distinguishes multiple MBOMs tied to the same parent item. |
| Acumatica MBOM revision | Shows the manufacturing revision currently available in Acumatica. |
| Branch or site | Identifies whether the comparison applies to Calgary, Tulsa, or another location. |
| Last modified dates | Helps reviewers understand which side changed most recently. |
| Sync status and action owner | Turns the comparison into a practical work queue. |

#### 8.2 Sync statuses

| Status | Meaning | User action |
|---|---|---|
| In Sync | 2BB EBOM and Acumatica MBOM are aligned for the relevant branch and MBOM variant. | No action required. |
| MBOM Missing | A released 2BB EBOM exists, but no corresponding Acumatica MBOM exists for the relevant branch or variant. | Manufacturing/PM reviews the EBOM and creates the first MBOM. |
| EBOM Revision Ahead | 2BB has a newer released EBOM revision than the corresponding Acumatica MBOM. | Manufacturing/PM reviews the engineering changes and updates the MBOM if needed. |
| Item Blocker | One or more parent or component items do not exist in Acumatica. | Complete item approval/import before MBOM can be loaded. |
| Validation or Import Failed | The attempted import failed because of missing fields, invalid values, sequencing issues, or Acumatica import errors. | Correct errors and resubmit. |
| Manually Deferred | Reviewer decided not to update Acumatica yet. | Reason and follow-up date required. |

#### 8.3 What the bridge can prefill

The bridge can prefill the MBOM draft with fields that are directly available from 2BB, such as parent item, component item, quantity per, UoM, EBOM revision, and line reference. It should only prefill manufacturing-specific fields where agreed branch rules exist. All other manufacturing fields should remain reviewer-controlled.

### 9. Acumatica Import Approach

Data will move into Acumatica depending on the Bridge design.

1. Direct API-based for a Web App Bridge
2. For an excel workbook bridge, Acumatica item and BOM import files will be used to trigger a pre-agreed Acumatica import scenario. The file would still be uploaded manually by an authorized user.

| Step | Description | Control point |
|---|---|---|
| Generate approved output | Bridge creates the Acumatica-ready file from records marked Approved and successfully validated. | Output uses the exact field order and format of Acumatica import file. |
| Manual import | Authorized user loads the file through the configured Acumatica import scenario. | Limits risk during go-live and keeps responsibility clear. |
| Capture result | Import success or failure is captured back into the bridge. | Unresolved errors remain visible until corrected. |

### 10. Required Inputs

| Input | Source | Purpose |
|---|---|---|
| 2BB item, EBOM, revision, and change data | 2BB database, change feed, delta extract, or derived snapshot comparison | Identify new or changed engineering records and support item/BOM review. |
| Current Acumatica items | Acumatica extract or API/report | Prevent duplicate item creation and compare 2BB against current Acumatica state. |
| Current Acumatica MBOMs and revisions | Acumatica extract or report | Compare EBOM revision status against MBOM status. |
| Import scenario templates | CLA/Acumatica team | Generate import files in the required format. |

### 11. Operating Cadence and Ownership

| Area | Owner | Responsibility |
|---|---|---|
| 2BB engineering data | Engineering | Maintain item, EBOM, and revision correctness in 2BB. |
| Data extraction and staging | Data team / IT | Ingest 2BB and Acumatica extracts, run transformations, and maintain staging tables. |
| Item review | Engineering with ERP support | Approve, reject, defer, or complete required fields for candidate items. |
| MBOM review | Manufacturing/PM | Review EBOM changes and decide how they translate into MBOMs and branch-specific manufacturing structures. |
| Import execution | CLA, Acumatica super user, or designated project resource | Load approved import files through controlled Acumatica import scenarios. |
| Exception follow-up | Assigned owner by queue item | Resolve missing fields, failed imports, item blockers, and deferred decisions. |

### 12. Key Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| 2BB data cannot be accessed frequently enough | Engineering changes may not reach Acumatica in time. | Prioritize read-only production access. If blocked, request frequent change feeds or derive deltas by comparing consecutive 2BB snapshots. |
| Filtering rules exclude valid parts | Valid items may not be imported. | Maintain recent excluded queue and manual lookup/promote process with override reason. |
| Too many Acumatica fields are missing from 2BB | Item import slows down. | Use defaulting rules for low-risk fields and force review for critical fields. |
| EBOM-to-MBOM conversion remains too manual | Production coordinators remain overloaded. | Prefill what can be safely inferred and require review for manufacturing-specific fields. |
| Multi-level BOMs fail import sequence | Top-level MBOMs cannot be created. | Add dependency sequencing so items and subassembly BOMs load before parent BOMs. |
| Branch routing rules are not ready | Incorrect work centers or operation sequences may be used. | Start with minimal rules and require manual review where confidence is low. |
| Team overbuilds the solution | Timeline risk before October. | Keep the review bridge narrow. Do not expand into full CAD middleware replacement. |
| CADTalk decision becomes confused with interim bridge | Budget and scope conflict. | Treat CADTalk as a post-go-live decision after stabilization. |

### 13. Recommended Next Steps

| Step | Owner | Target outcome |
|---|---|---|
| 1. Validate concept with Russ, Rich | Project team | Agreement on bridge scope, review layer, and Acumatica import assumptions. |
| 2. Confirm 2BB data access | IT / Engineering / 2BB support | Read-only extract, change feed, or snapshot comparison approach confirmed. |
| 3. Build Track A MVP | Data and application team | Item review queue, approval logic, validation, and item import file generation. |
| 4. Build Track B MVP | Data and application team with Manufacturing/PM | EBOM/MBOM comparison queue and BOM import draft generation. |
| 5. Run UAT and mock import | Engineering, Manufacturing/PM, CLA | Sample items and BOMs reviewed, imported, and reconciled. |
