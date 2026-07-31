import {
  pgTable,
  pgEnum,
  serial,
  bigserial,
  text,
  integer,
  bigint,
  boolean,
  numeric,
  date,
  timestamp,
  jsonb,
  uuid,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const itemDeltaStatusEnum = pgEnum('item_delta_status', [
  'NEW',
  'UNCHANGED',
  'FORMAT_ONLY',
  'CHANGED_REVIEW',
  'AMBIGUOUS_MATCH',
  'FAILED_CHECK',
  'PENDING_MAPPING',
]);

export const bomDeltaStatusEnum = pgEnum('bom_delta_status', [
  'NEW',
  'UNCHANGED',
  'CHANGED_REVIEW',
  'AMBIGUOUS_MATCH',
  'FAILED_CHECK',
  'PENDING_MAPPING',
]);

export const matchProvenanceEnum = pgEnum('match_provenance', ['EXACT_BI', 'STRUCTURAL', 'NONE']);
export const matchConfidenceEnum = pgEnum('match_confidence', ['HIGH', 'MEDIUM', 'LOW']);

export const attributionStatusEnum = pgEnum('attribution_status', [
  'SERVA',
  'MANUFACTURER',
  'UNKNOWN',
  'CONFLICTING',
]);

export const syncStatusEnum = pgEnum('sync_status', [
  'In Sync',
  'MBOM Missing',
  'EBOM Revision Ahead',
  'Item Blocker',
  'Validation or Import Failed',
  'Manually Deferred',
]);

export const reviewStatusEnum = pgEnum('review_status', [
  'pending',
  'approved',
  'rejected',
  'deferred',
  'needs_clarification',
  'promoted_exception',
]);

export const roleNameEnum = pgEnum('role_name', ['engineer', 'manufacturer', 'admin', 'sales']);

// Disposition of a detected revision change (item-bridge Jul 27 Serva call) — distinct from the
// review_queue Decision above: that's "is this item record itself ready to proceed," this is "what
// should manufacturing/inventory actually do about the revision that changed." Only meaningful when
// an item has an Acumatica revision mismatch (classifyItem's acumatica_mismatch rule) or
// deltaStatus === 'CHANGED_REVIEW'.
export const revisionDispositionEnum = pgEnum('revision_disposition', ['no_impact', 'use_up_stock', 'scrap', 'send_for_rework']);

// ---------------------------------------------------------------------------
// Ingestion / lineage
// ---------------------------------------------------------------------------

// One row per calendar daily delivery — a single batchId covers BOTH the Item and BOM file pair
// (plus their IControl/BControl counts), matching how the real 2BB feed groups them.
export const importBatches = pgTable('import_batches', {
  batchId: text('batch_id').primaryKey(), // e.g. '20260712-1', matches source batch_id field
  sourceExtractId: text('source_extract_id').notNull(),
  sourceDate: date('source_date').notNull(),
  declaredItemCount: integer('declared_item_count'),
  actualItemCount: integer('actual_item_count'),
  declaredBomCount: integer('declared_bom_count'),
  actualBomCount: integer('actual_bom_count'),
  itemControlMismatch: boolean('item_control_mismatch').notNull().default(false),
  bomControlMismatch: boolean('bom_control_mismatch').notNull().default(false),
  ingestedAt: timestamp('ingested_at', { withTimezone: true }).notNull().defaultNow(),
  ingestedBy: text('ingested_by'), // 'system' for scheduled, user id for manual replay
  status: text('status').notNull().default('COMPLETE'), // RUNNING | COMPLETE | FAILED
});

// Full raw mirror of every daily Item_*.txt row, forever — the delta-detection substrate.
export const rawItemBatchRows = pgTable(
  'raw_item_batch_rows',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    batchId: text('batch_id').notNull().references(() => importBatches.batchId),
    sourceRowNumber: integer('source_row_number').notNull(),
    partNumber: text('part_number').notNull(),
    itemField6Unknown: text('item_field_6_unknown'), // observed A/C, business meaning NOT confirmed
    description1: text('description_1'),
    description2: text('description_2'),
    description3: text('description_3'),
    uom: text('uom'),
    itemField12Unknown: text('item_field_12_unknown'), // revision-shaped but NOT business-confirmed
    rawLine: text('raw_line').notNull(),
  },
  (table) => ({
    batchRowUnique: uniqueIndex('uq_raw_item_batch_rows_batch_row').on(table.batchId, table.sourceRowNumber),
    partNumberIdx: index('idx_raw_item_batch_rows_pn').on(table.partNumber, table.batchId),
  }),
);

export const rawBomBatchRows = pgTable(
  'raw_bom_batch_rows',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    batchId: text('batch_id').notNull().references(() => importBatches.batchId),
    sourceRowNumber: integer('source_row_number').notNull(),
    parentPartNumber: text('parent_part_number').notNull(),
    componentPartNumber: text('component_part_number').notNull(),
    bomSequence: text('bom_sequence').notNull(), // zero-padded string, NOT numeric
    quantityPer: numeric('quantity_per', { precision: 18, scale: 6 }).notNull(),
    uom: text('uom'),
    bomReferenceUnknown: text('bom_reference_unknown'),
    isZeroQty: boolean('is_zero_qty').notNull().default(false), // flag, never a rejection
    rawLine: text('raw_line').notNull(),
  },
  (table) => ({
    batchRowUnique: uniqueIndex('uq_raw_bom_batch_rows_batch_row').on(table.batchId, table.sourceRowNumber),
    parentIdx: index('idx_raw_bom_batch_rows_parent').on(table.parentPartNumber, table.batchId),
  }),
);

// ---------------------------------------------------------------------------
// Materialized "current state" (refreshed after each batch ingestion)
// ---------------------------------------------------------------------------

export const itemsCurrent = pgTable(
  'items_current',
  {
    itemId: uuid('item_id').primaryKey().default(sql`gen_random_uuid()`),
    partNumber: text('part_number').notNull(),
    // true if part_number resolves to >1 Bronze row — do NOT rely on part_number uniqueness then
    isAmbiguousKey: boolean('is_ambiguous_key').notNull().default(false),
    latestBatchId: text('latest_batch_id').notNull().references(() => importBatches.batchId),
    description1: text('description_1'),
    description2: text('description_2'),
    description3: text('description_3'),
    uom: text('uom'),
    itemField6Unknown: text('item_field_6_unknown'),
    itemField12Unknown: text('item_field_12_unknown'),
    normalizedKeyHash: text('normalized_key_hash').notNull(),
    attributionStatus: attributionStatusEnum('attribution_status').notNull().default('UNKNOWN'),
    attributionSourceField: text('attribution_source_field'),
    firstSeenBatchId: text('first_seen_batch_id').references(() => importBatches.batchId),
    lastSeenBatchId: text('last_seen_batch_id').references(() => importBatches.batchId),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    // Deliberately NOT a plain unique constraint on part_number (see is_ambiguous_key above).
    unambiguousPartNumberIdx: uniqueIndex('uq_items_current_pn_unambiguous')
      .on(table.partNumber)
      .where(sql`${table.isAmbiguousKey} = false`),
  }),
);

export const bomLinesCurrent = pgTable(
  'bom_lines_current',
  {
    bomLineId: uuid('bom_line_id').primaryKey().default(sql`gen_random_uuid()`),
    parentPartNumber: text('parent_part_number').notNull(),
    componentPartNumber: text('component_part_number').notNull(),
    bomSequence: text('bom_sequence').notNull(),
    quantityPer: numeric('quantity_per', { precision: 18, scale: 6 }).notNull(),
    isZeroQty: boolean('is_zero_qty').notNull().default(false),
    uom: text('uom'),
    latestBatchId: text('latest_batch_id').notNull().references(() => importBatches.batchId),
    firstSeenBatchId: text('first_seen_batch_id').references(() => importBatches.batchId),
    lastSeenBatchId: text('last_seen_batch_id').references(() => importBatches.batchId),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    parentSeqUnique: uniqueIndex('uq_bom_lines_current_parent_seq').on(table.parentPartNumber, table.bomSequence),
    parentIdx: index('idx_bom_lines_current_parent').on(table.parentPartNumber),
    componentIdx: index('idx_bom_lines_current_component').on(table.componentPartNumber),
  }),
);

// ---------------------------------------------------------------------------
// Bronze comparison cache + delta results
// ---------------------------------------------------------------------------

// Thin cache of the last Bronze lookup per part number — NOT a full mirror. Bronze is Athena/Glue
// backed and only refreshed monthly in reality; mirroring it locally would add a second staleness
// clock nobody asked for.
export const bronzeReferenceSnapshot = pgTable(
  'bronze_reference_snapshot',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    partNumber: text('part_number').notNull(),
    bronzePn: text('bronze_pn'),
    bronzePa: text('bronze_pa'),
    revision: text('revision'),
    revisionDate: date('revision_date'),
    ed: text('ed'),
    engDescription: text('eng_description'),
    status: text('status'),
    approvedBy: text('approved_by'),
    approvedDate: date('approved_date'),
    // Backend-only attribution fields (docs Section 3a) — never surfaced as default UI columns.
    luser: text('luser'),
    ownerRaw: text('owner_raw'),
    originRaw: text('origin_raw'),
    sourceCompany: text('source_company'),
    companyEvidence: text('company_evidence'),
    engineeringGroup: text('engineering_group'),
    matchCount: integer('match_count').notNull().default(1), // >1 => AMBIGUOUS_MATCH
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    partNumberIdx: index('idx_bronze_ref_snapshot_pn').on(table.partNumber),
  }),
);

export const itemDeltaResults = pgTable(
  'item_delta_results',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    batchId: text('batch_id').notNull().references(() => importBatches.batchId),
    partNumber: text('part_number').notNull(),
    comparedAgainstBatchId: text('compared_against_batch_id').references(() => importBatches.batchId),
    status: itemDeltaStatusEnum('status').notNull(),
    fieldDiffs: jsonb('field_diffs'), // [{ field, previous, current }]
    bronzeSnapshotId: bigint('bronze_snapshot_id', { mode: 'number' }).references(() => bronzeReferenceSnapshot.id),
    detectedAt: timestamp('detected_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    batchPartUnique: uniqueIndex('uq_item_delta_results_batch_part').on(table.batchId, table.partNumber),
  }),
);

export const bomDeltaResults = pgTable(
  'bom_delta_results',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    batchId: text('batch_id').notNull().references(() => importBatches.batchId),
    parentPartNumber: text('parent_part_number').notNull(),
    componentPartNumber: text('component_part_number').notNull(),
    bomSequence: text('bom_sequence').notNull(),
    status: bomDeltaStatusEnum('status').notNull(),
    matchProvenance: matchProvenanceEnum('match_provenance').notNull().default('NONE'),
    matchConfidence: matchConfidenceEnum('match_confidence'),
    fieldDiffs: jsonb('field_diffs'),
    detectedAt: timestamp('detected_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    batchLineUnique: uniqueIndex('uq_bom_delta_results_batch_line').on(
      table.batchId,
      table.parentPartNumber,
      table.bomSequence,
    ),
  }),
);

// ---------------------------------------------------------------------------
// BOM cycle detection (real data: 120 cycle occurrences across 8 affected roots)
// ---------------------------------------------------------------------------

export const bomCycleDetections = pgTable('bom_cycle_detections', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  batchId: text('batch_id').notNull().references(() => importBatches.batchId),
  rootPartNumber: text('root_part_number').notNull(),
  cyclePath: text('cycle_path').array().notNull(),
  detectedAt: timestamp('detected_at', { withTimezone: true }).notNull().defaultNow(),
  resolved: boolean('resolved').notNull().default(false),
  resolvedBy: text('resolved_by'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolutionNote: text('resolution_note'),
});

// ---------------------------------------------------------------------------
// Track A / Track B business tables
// ---------------------------------------------------------------------------

export const reviewQueue = pgTable('review_queue', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  itemId: uuid('item_id').notNull().references(() => itemsCurrent.itemId),
  batchId: text('batch_id').notNull().references(() => importBatches.batchId),
  deltaStatus: itemDeltaStatusEnum('delta_status').notNull(),
  inclusionReasons: text('inclusion_reasons').array().notNull(), // e.g. {released_serva, on_released_ebom, ...}
  status: reviewStatusEnum('status').notNull().default('pending'),
  assignedReviewer: text('assigned_reviewer'),
  decisionReason: text('decision_reason'),
  ownerOrQuestion: text('owner_or_question'), // Needs Clarification
  followUpDate: date('follow_up_date'), // Defer
  // Gates Manufacturer visibility of related Track B rows until Engineering approves (docs §4.1).
  engineeringApprovedAt: timestamp('engineering_approved_at', { withTimezone: true }),
  // Distinct, explicit handoff step — set only once status is already 'approved'. This (not
  // engineeringApprovedAt/status alone) is what actually gates Manufacturer visibility now.
  readyForManufacturingAt: timestamp('ready_for_manufacturing_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  decidedAt: timestamp('decided_at', { withTimezone: true }),
});

// Engineer-entered corrections layered on top of the 2BB-sourced item record. Kept separate from
// items_current (rather than overwritten in place) so the original 2BB value stays visible for
// comparison — buildItemCandidate() merges this on top before validation/export.
export const itemOverrides = pgTable('item_overrides', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  partNumber: text('part_number').notNull().unique(),
  description: text('description'),
  uom: text('uom'),
  updatedBy: text('updated_by').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// What to do about a detected revision change (Jul 27 Serva call: No Impact / Use Up Stock / Scrap /
// Send for Rework, each with its own required follow-up data). Kept as its own append-only table
// rather than folded into review_queue (which holds only one current row per item) — a part can go
// through this more than once across its life, and each decision is its own event worth keeping,
// same spirit as audit_log but with the type-specific fields a free-text log can't hold.
export const revisionDispositions = pgTable('revision_dispositions', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  partNumber: text('part_number').notNull(),
  disposition: revisionDispositionEnum('disposition').notNull(),
  reason: text('reason'), // ECR reason — required for Scrap
  ncrLocation: text('ncr_location'), // required for Scrap
  reworkReferenceType: text('rework_reference_type'), // 'work_order' | 'outside_process_po' — required for Send for Rework
  reworkReferenceNumber: text('rework_reference_number'), // required for Send for Rework
  notifyRoles: text('notify_roles').array().notNull().default([]), // roles to notify, chosen per decision
  decidedBy: text('decided_by').notNull(),
  decidedAt: timestamp('decided_at', { withTimezone: true }).notNull().defaultNow(),
});

// Acumatica-side / user-entered item attributes (item-bridge-poc-revision-plan.md §3) — layered on
// top of items_current exactly like item_overrides, since these fields are never 2BB-sourced (Item
// Class/Posting Class/Type/Is a Kit/Valuation Method/Tax Category/Lot-Serial Class/UOM sub-fields/
// Revision Number). Item Class and Lot/Serial Class have a derived-default rule keyed off Valuation
// Method (services/itemAttributes.ts deriveDefaults()) but always stay user-overridable.
export const itemAcumaticaAttributes = pgTable('item_acumatica_attributes', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  partNumber: text('part_number').notNull().unique(),
  itemClass: text('item_class'),
  postingClass: text('posting_class'),
  type: text('type'), // Component part | Subassembly | Finished good
  isKit: boolean('is_kit').notNull().default(false),
  valuationMethod: text('valuation_method'), // Average | Specific
  taxCategory: text('tax_category'),
  lotSerialClass: text('lot_serial_class'),
  baseUnit: text('base_unit'),
  salesUnit: text('sales_unit'), // defaults to baseUnit unless explicitly different
  purchaseUnit: text('purchase_unit'), // defaults to baseUnit unless explicitly different
  revisionNumber: text('revision_number'), // custom attribute — no native Acumatica field
  updatedBy: text('updated_by').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bomAlignmentQueue = pgTable(
  'bom_alignment_queue',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    parentPartNumber: text('parent_part_number').notNull(),
    branch: text('branch').notNull().default('1550'), // real branch list unconfirmed (docs §3)
    ebomRevision: text('ebom_revision'),
    ebomReleaseStatus: text('ebom_release_status'),
    effectiveDate: date('effective_date'), // future-effective engineering changes (Jul 14 meeting)
    mbomId: text('mbom_id'),
    mbomRevision: text('mbom_revision'),
    syncStatus: syncStatusEnum('sync_status').notNull(),
    blockingItemIds: uuid('blocking_item_ids').array(),
    actionOwner: text('action_owner'),
    notes: text('notes'),
    lastModifiedEbom: timestamp('last_modified_ebom', { withTimezone: true }),
    lastModifiedMbom: timestamp('last_modified_mbom', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (table) => ({
    parentBranchMbomUnique: uniqueIndex('uq_bom_alignment_parent_branch_mbom').on(
      table.parentPartNumber,
      table.branch,
      table.mbomId,
    ),
    syncStatusIdx: index('idx_bom_alignment_sync_status').on(table.syncStatus),
  }),
);

// Manufacturer-entered steps for converting an EBOM into an MBOM. The bridge never auto-authors
// routing/work-center data (docs/mvp_source.md §2/§12) — these rows only exist when a human enters
// them, attached to the draft MBOM for a given (parent, branch).
export const mbomManufacturingSteps = pgTable(
  'mbom_manufacturing_steps',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    parentPartNumber: text('parent_part_number').notNull(),
    branch: text('branch').notNull().default('1550'),
    operationSequence: text('operation_sequence').notNull(),
    workCenter: text('work_center').notNull(),
    description: text('description'),
    setupRunMinutes: numeric('setup_run_minutes', { precision: 10, scale: 2 }),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    stepUnique: uniqueIndex('uq_mbom_mfg_steps_parent_branch_seq').on(table.parentPartNumber, table.branch, table.operationSequence),
  }),
);

// ---------------------------------------------------------------------------
// EBOM -> MBOM builder (item-bridge-poc-revision-plan.md §4) — new, additive UI surface, not a
// modification of mbom_manufacturing_steps/bom_alignment_queue above. Work centers organize MBOM
// parts per branch; sub-sequences are operations under a work center (Acumatica has no native
// subsequence field and auto-renumbers on production-order conversion — sequenceNumber here is this
// build's own bridge-side numbering, surfaced with a UI note per the revision plan).
// 'pending_review' is only ever set by the Excel bulk-import path when a row references a work
// center code that doesn't exist yet for the branch — auto-created so the import isn't blocked, but
// held for a manufacturer/admin to explicitly approve or reject rather than trusting an unrecognized
// code as a permanent new work center. Every other creation path (seed script, the UI's "add from
// candidates" flow) uses the 'active' default.
export const workCenterReviewStatusEnum = pgEnum('work_center_review_status', ['active', 'pending_review']);

export const workCenters = pgTable(
  'work_centers',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    branch: text('branch').notNull().default('1550'),
    code: text('code'), // real Acumatica work center ID (e.g. CAL10WELDFAB), nullable for manually-created ones
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    reviewStatus: workCenterReviewStatusEnum('review_status').notNull().default('active'),
    createdBy: text('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    branchNameUnique: uniqueIndex('uq_work_centers_branch_name').on(table.branch, table.name),
  }),
);

export const mbomSubSequences = pgTable(
  'mbom_sub_sequences',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    workCenterId: bigint('work_center_id', { mode: 'number' })
      .notNull()
      .references(() => workCenters.id),
    sequenceNumber: integer('sequence_number').notNull(), // 10, 11, 12... within the work center
    description: text('description'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    workCenterSeqUnique: uniqueIndex('uq_mbom_sub_sequences_wc_seq').on(table.workCenterId, table.sequenceNumber),
  }),
);

// One row per EBOM component under a given (parent, branch) MBOM-in-progress. workCenterId null =
// still on the Step 8 "unassigned parts" list.
export const mbomComponentAssignments = pgTable(
  'mbom_component_assignments',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    parentPartNumber: text('parent_part_number').notNull(),
    branch: text('branch').notNull().default('1550'),
    componentPartNumber: text('component_part_number').notNull(),
    workCenterId: bigint('work_center_id', { mode: 'number' }).references(() => workCenters.id),
    subSequenceId: bigint('sub_sequence_id', { mode: 'number' }).references(() => mbomSubSequences.id),
    isOutsideProcess: boolean('is_outside_process').notNull().default(false), // flag stub, §12 — no handling logic yet
    updatedBy: text('updated_by').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    componentUnique: uniqueIndex('uq_mbom_component_assignments').on(table.parentPartNumber, table.branch, table.componentPartNumber),
  }),
);

export const exceptionLookupHistory = pgTable('exception_lookup_history', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  partNumber: text('part_number').notNull(),
  lookedUpBy: text('looked_up_by').notNull(),
  lookedUpAt: timestamp('looked_up_at', { withTimezone: true }).notNull().defaultNow(),
  originalExclusionReason: text('original_exclusion_reason'),
  promoted: boolean('promoted').notNull().default(false),
  overrideReason: text('override_reason'),
});

// Append-only. No UPDATE/DELETE grants for the app role on this table in production; enforced at
// the application layer here (see services/auditLog.ts) and left as an explicit follow-up to also
// enforce via a DB-level REVOKE once a dedicated app role exists (docs/open_questions.md).
export const auditLog = pgTable('audit_log', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  track: text('track').notNull(), // 'A' | 'B' | 'IMPORT' | 'SYSTEM'
  entityType: text('entity_type').notNull(),
  entityKey: text('entity_key').notNull(),
  action: text('action').notNull(),
  actor: text('actor').notNull(),
  reason: text('reason'),
  followUpDate: date('follow_up_date'),
  ownerOrQuestion: text('owner_or_question'),
  beforeState: jsonb('before_state'),
  afterState: jsonb('after_state'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------
// Acumatica mirror + import execution
// ---------------------------------------------------------------------------

export const acumaticaItems = pgTable('acumatica_items', {
  itemNumber: text('item_number').primaryKey(),
  description: text('description'),
  revision: text('revision'),
  itemClass: text('item_class'),
  postingClass: text('posting_class'),
  uom: text('uom'),
  stockFlag: boolean('stock_flag'),
  branch: text('branch'),
  activeStatus: text('active_status'),
  holdStatus: boolean('hold_status'),
  lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  sourceMode: text('source_mode').notNull().default('MOCK'), // MOCK | API | MANUAL_FILE | MANUAL_CREATE
});

export const acumaticaMboms = pgTable(
  'acumatica_mboms',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    parentItemNumber: text('parent_item_number').notNull(),
    mbomId: text('mbom_id').notNull(),
    branch: text('branch').notNull(),
    mbomRevision: text('mbom_revision'),
    componentItemNumber: text('component_item_number').notNull(),
    quantityPer: numeric('quantity_per', { precision: 18, scale: 6 }),
    uom: text('uom'),
    lineRef: text('line_ref'),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
  },
  (table) => ({
    lineUnique: uniqueIndex('uq_acumatica_mboms_line').on(
      table.parentItemNumber,
      table.branch,
      table.mbomId,
      table.componentItemNumber,
    ),
  }),
);

export const importRecords = pgTable(
  'import_records',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    importBatchRef: text('import_batch_ref').notNull(), // distinct from ingestion import_batches — this is the OUTBOUND batch
    entityType: text('entity_type').notNull(), // ITEM | MBOM
    entityKey: text('entity_key').notNull(),
    payload: jsonb('payload').notNull(), // what was submitted, mapped via field_mapping_config
    status: text('status').notNull(), // PENDING | SUCCESS | FAILED
    rawResponse: jsonb('raw_response'),
    submittedBy: text('submitted_by').notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => ({
    statusIdx: index('idx_import_records_status').on(table.status),
  }),
);

// ---------------------------------------------------------------------------
// Users / roles / permissions
// ---------------------------------------------------------------------------

export const users = pgTable('users', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  authProvider: text('auth_provider').notNull().default('dev-fixed'), // dev-fixed | azure-ad
  providerSubject: text('provider_subject'), // OIDC 'sub' claim once Azure AD is wired in
  active: boolean('active').notNull().default(true),
});

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  name: roleNameEnum('name').notNull().unique(),
});

export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(), // e.g. 'erp_import_execute'
});

export const userRoles = pgTable(
  'user_roles',
  {
    userId: bigint('user_id', { mode: 'number' }).notNull().references(() => users.id),
    roleId: integer('role_id').notNull().references(() => roles.id),
  },
  (table) => ({
    pk: uniqueIndex('pk_user_roles').on(table.userId, table.roleId),
  }),
);

export const userPermissions = pgTable(
  'user_permissions',
  {
    userId: bigint('user_id', { mode: 'number' }).notNull().references(() => users.id),
    permissionId: integer('permission_id').notNull().references(() => permissions.id),
  },
  (table) => ({
    pk: uniqueIndex('pk_user_permissions').on(table.userId, table.permissionId),
  }),
);

// In-app notification center — fanned out per-recipient (not per-role) at creation time so a real
// multi-user-per-role deployment works the same way as this build's single fixed dev user per role.
export const notifications = pgTable(
  'notifications',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    recipientUserId: bigint('recipient_user_id', { mode: 'number' }).notNull().references(() => users.id),
    type: text('type').notNull(), // e.g. 'EBOM_READY_FOR_MFG'
    entityType: text('entity_type').notNull(),
    entityKey: text('entity_key').notNull(),
    message: text('message').notNull(),
    read: boolean('read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    recipientIdx: index('idx_notifications_recipient').on(table.recipientUserId, table.read),
  }),
);

// ---------------------------------------------------------------------------
// Config-driven field mapping / validation (docs §7)
// ---------------------------------------------------------------------------

// DB table, not a static file — must be admin-editable at runtime without a deploy, and Admin
// already has a config UI slice; a file would need a redeploy per edit.
export const fieldMappingConfig = pgTable('field_mapping_config', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  entityType: text('entity_type').notNull(), // ITEM | MBOM
  sourceField: text('source_field'), // null when this target field has no direct 2BB source (pure default)
  targetField: text('target_field').notNull(),
  defaultValue: text('default_value'),
  requirementLevel: text('requirement_level').notNull(), // hard_required | soft_required | optional
  transform: text('transform'), // name of a registered transform fn, e.g. 'concat_descriptions'
  active: boolean('active').notNull().default(true),
  version: integer('version').notNull().default(1),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
