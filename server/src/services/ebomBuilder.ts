// EBOM -> MBOM builder (item-bridge-poc-revision-plan.md §4) — new, additive workflow: load an EBOM
// as a tree, check existence/sync against Acumatica per node, then organize components into
// branch-scoped work centers with sub-sequences via drag-and-drop. Does not modify Track A/B.
import { eq, and, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { itemsCurrent, bomLinesCurrent, acumaticaItems, acumaticaMboms, workCenters, mbomSubSequences, mbomComponentAssignments, auditLog } from '../db/schema.js';
import { notifyRole } from './notifications.js';

// Real branch/warehouse codes confirmed via serva_project_brief.md (SharePoint, Section 3 — Branch
// / Location Structure) and the live "Work Centers 20260726.xlsx" Acumatica Generic-Inquiry export
// (43 real work centers across these same 4 branches). The code is the storage key used throughout
// acumatica_items/acumatica_mboms/work_centers; the name is what the UI shows. Wichita Falls (450)
// isn't represented in the work-center export, so it's left out until real data surfaces for it.
export const DEFAULT_BRANCH = '1550';
export interface BranchOption {
  code: string;
  name: string;
}
export const BRANCHES: BranchOption[] = [
  { code: '1550', name: 'Calgary' },
  { code: '455', name: 'Tulsa' },
  { code: '465', name: 'Midland' },
  { code: '467', name: 'Greensburg' },
];

export function fullDescription(row: { description1: string | null; description2: string | null; description3: string | null }): string {
  return [row.description1, row.description2, row.description3].filter((s) => s && s.length > 0).join(' ');
}

export type MbomSyncStatus = 'missing' | 'in_sync' | 'out_of_sync' | null;

export interface EbomTreeNode {
  partNumber: string;
  description: string | null;
  quantityPer: number;
  existsInAcumatica: boolean;
  isSubAssembly: boolean;
  mbomSyncStatus: MbomSyncStatus;
  children: EbomTreeNode[];
}

// Depth-capped iterative-recursive walk over bom_lines_current (a generic parent/component edge
// list already capable of representing an N-level tree). Existence check reuses acumatica_items;
// sync check is a lightweight, self-contained revision comparison against acumatica_mboms (soft
// warning only, per docs §5 — not the full trackB.classifyParent precedence, which also folds in
// cycle-detection/zero-qty checks out of scope for a tree-annotation utility).
export async function getEbomTree(db: Database, rootPartNumber: string, branch: string = DEFAULT_BRANCH, maxDepth = 12): Promise<EbomTreeNode | null> {
  const visited = new Set<string>();

  async function buildNode(partNumber: string, quantityPer: number, depth: number): Promise<EbomTreeNode> {
    const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, partNumber));
    const [acumaticaItem] = await db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, partNumber));

    const lines = depth < maxDepth && !visited.has(partNumber) ? await db.select().from(bomLinesCurrent).where(eq(bomLinesCurrent.parentPartNumber, partNumber)) : [];
    visited.add(partNumber);

    let mbomSyncStatus: MbomSyncStatus = null;
    if (lines.length > 0) {
      const mbomLines = await db.select().from(acumaticaMboms).where(and(eq(acumaticaMboms.parentItemNumber, partNumber), eq(acumaticaMboms.branch, branch)));
      if (mbomLines.length === 0) {
        mbomSyncStatus = 'missing';
      } else {
        const mbomRevisions = new Set(mbomLines.map((l) => l.mbomRevision));
        const ebomRevision = item?.itemField12Unknown ?? null;
        mbomSyncStatus = mbomRevisions.size === 1 && [...mbomRevisions][0] === ebomRevision ? 'in_sync' : 'out_of_sync';
      }
    }

    const children = await Promise.all(lines.map((l) => buildNode(l.componentPartNumber, Number(l.quantityPer), depth + 1)));

    return {
      partNumber,
      description: item ? fullDescription(item) : null,
      quantityPer,
      existsInAcumatica: Boolean(acumaticaItem),
      isSubAssembly: lines.length > 0,
      mbomSyncStatus,
      children,
    };
  }

  const [rootItem] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, rootPartNumber));
  if (!rootItem) return null;
  return buildNode(rootPartNumber, 1, 0);
}

export interface EbomRootOption {
  partNumber: string;
  description: string | null;
  componentCount: number;
}

// Hand-picked demo roots (WO75742, and the branch-455/Tulsa work-center-organized sample) — always
// shown first regardless of direct-child count, since that ranking alone can bury a deliberately
// curated sample under real production assemblies that happen to have more top-level lines (the
// branch-455 sample's root has only 5 direct children despite a real 300+-line multi-level BOM
// underneath it).
const FEATURED_ROOTS = ['7000046734', '7000048831']; // WO75742 (1550), branch-455/Tulsa sample

// Suggestions for the "root part number" combobox — featured samples first, then any other part
// number with EBOM children, biggest assemblies first, so real daily-batch data surfaces too without
// the user needing to already know a part number to type.
export async function listEbomRoots(db: Database, limit = 50): Promise<EbomRootOption[]> {
  const rows = await db
    .select({ partNumber: bomLinesCurrent.parentPartNumber, componentCount: sql<number>`count(*)::int` })
    .from(bomLinesCurrent)
    .groupBy(bomLinesCurrent.parentPartNumber)
    .orderBy(sql`count(*) desc`)
    .limit(limit);

  const rankedPartNumbers = new Set(rows.map((r) => r.partNumber));
  const missingFeatured = FEATURED_ROOTS.filter((p) => !rankedPartNumbers.has(p));
  const featuredCounts = missingFeatured.length
    ? await db
        .select({ partNumber: bomLinesCurrent.parentPartNumber, componentCount: sql<number>`count(*)::int` })
        .from(bomLinesCurrent)
        .where(inArray(bomLinesCurrent.parentPartNumber, missingFeatured))
        .groupBy(bomLinesCurrent.parentPartNumber)
    : [];

  const byPart = new Map(rows.map((r) => [r.partNumber, r]));
  for (const r of featuredCounts) byPart.set(r.partNumber, r);

  const ordered = [
    ...FEATURED_ROOTS.map((p) => byPart.get(p)).filter((r): r is { partNumber: string; componentCount: number } => Boolean(r)),
    ...rows.filter((r) => !FEATURED_ROOTS.includes(r.partNumber)),
  ].slice(0, limit);

  const partNumbers = ordered.map((r) => r.partNumber);
  // Only trust the description for unambiguous keys (see is_ambiguous_key on items_current) — a
  // part number shared by multiple real Bronze rows has no single correct description to show.
  const items = partNumbers.length
    ? await db
        .select()
        .from(itemsCurrent)
        .where(and(inArray(itemsCurrent.partNumber, partNumbers), eq(itemsCurrent.isAmbiguousKey, false)))
    : [];
  const descByPart = new Map(items.map((i) => [i.partNumber, fullDescription(i)]));

  return ordered.map((r) => ({ partNumber: r.partNumber, description: descByPart.get(r.partNumber) ?? null, componentCount: r.componentCount }));
}

export interface UnassignedComponent {
  componentPartNumber: string;
  description: string | null;
  quantityPer: number;
  uom: string | null;
}

// Step 8 — parts directly under the currently-selected assembly not yet dragged into a work center.
export async function listUnassignedComponents(db: Database, parentPartNumber: string, branch: string = DEFAULT_BRANCH): Promise<UnassignedComponent[]> {
  const lines = await db.select().from(bomLinesCurrent).where(eq(bomLinesCurrent.parentPartNumber, parentPartNumber));
  const assignments = await db
    .select()
    .from(mbomComponentAssignments)
    .where(and(eq(mbomComponentAssignments.parentPartNumber, parentPartNumber), eq(mbomComponentAssignments.branch, branch)));
  const assignedSet = new Set(assignments.filter((a) => a.workCenterId != null).map((a) => a.componentPartNumber));

  const unassignedLines = lines.filter((l) => !assignedSet.has(l.componentPartNumber));
  return Promise.all(
    unassignedLines.map(async (l) => {
      const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, l.componentPartNumber));
      return { componentPartNumber: l.componentPartNumber, description: item ? fullDescription(item) : null, quantityPer: Number(l.quantityPer), uom: l.uom };
    }),
  );
}

// --- Work centers (Step 7) ---

// Real work center codes embed their manufacturing sequence right after the branch prefix (e.g.
// CAL10WELDFAB=10, CAL20POSTPAINTASSEMB=20 — "Work Centers 20260726.xlsx" column A). Deriving
// sortOrder from this means work centers always display in the same order Acumatica/Manufacturing
// actually uses, instead of whatever order they happened to be created/seeded in.
export function deriveWorkCenterSortOrder(code: string | null | undefined): number | null {
  if (!code) return null;
  const match = /^[A-Za-z]+?(\d+)/.exec(code);
  return match ? Number(match[1]) : null;
}

export async function listWorkCenters(db: Database, branch: string = DEFAULT_BRANCH) {
  return db.select().from(workCenters).where(eq(workCenters.branch, branch)).orderBy(workCenters.sortOrder);
}

export async function createWorkCenter(
  db: Database,
  branch: string,
  name: string,
  actor: string,
  code?: string,
  reviewStatus: 'active' | 'pending_review' = 'active',
) {
  const existing = await listWorkCenters(db, branch);
  // Codes without a recognizable numeric sequence (e.g. a name typed by hand with no real code)
  // fall back to appending after the real ones, well clear of any 05-70 range seen in the export.
  const sortOrder = deriveWorkCenterSortOrder(code) ?? 1000 + existing.length;
  const [row] = await db
    .insert(workCenters)
    .values({ branch, name, code: code ?? null, sortOrder, createdBy: actor, reviewStatus })
    .returning();
  return row;
}

// Known-but-deliberately-excluded work centers from the Jul 26 real Acumatica export — a manual
// safety valve if a reviewer needs to add one back later (e.g. Chris reverses the ENGINEERING
// deletion call). Everything else from that export is already seeded, so this list is normally
// what a Manufacturer sees here, not a general "invent a work center" control.
const EXCLUDED_KNOWN_WORK_CENTERS: { code: string; name: string; branch: string }[] = [
  { code: 'ENGINEERING', name: 'Default for E-BOM', branch: '1550' },
];

export interface WorkCenterCandidate {
  code: string;
  name: string;
}

export async function listWorkCenterCandidates(db: Database, branch: string): Promise<WorkCenterCandidate[]> {
  const existing = await listWorkCenters(db, branch);
  const existingNames = new Set(existing.map((wc) => wc.name));
  return EXCLUDED_KNOWN_WORK_CENTERS.filter((c) => c.branch === branch && !existingNames.has(c.name)).map((c) => ({ code: c.code, name: c.name }));
}

// Deleting a work center un-assigns its components/sub-sequences rather than cascade-deleting the
// underlying EBOM component rows — the part still exists in the EBOM, it just becomes unassigned.
export async function deleteWorkCenter(db: Database, id: number) {
  await db.update(mbomComponentAssignments).set({ workCenterId: null, subSequenceId: null }).where(eq(mbomComponentAssignments.workCenterId, id));
  await db.delete(mbomSubSequences).where(eq(mbomSubSequences.workCenterId, id));
  await db.delete(workCenters).where(eq(workCenters.id, id));
}

export async function reorderWorkCenters(db: Database, orderedIds: number[]) {
  await Promise.all(orderedIds.map((id, index) => db.update(workCenters).set({ sortOrder: index }).where(eq(workCenters.id, id))));
}

// --- Work-center review queue (Excel bulk import can auto-create a work center for an unrecognized
// code — held as 'pending_review' rather than trusted outright, see mbomExcel.ts) ---

export async function listPendingWorkCenters(db: Database, branch: string) {
  return db.select().from(workCenters).where(and(eq(workCenters.branch, branch), eq(workCenters.reviewStatus, 'pending_review'))).orderBy(workCenters.sortOrder);
}

export async function approveWorkCenter(db: Database, id: number, actor: string) {
  const [row] = await db.update(workCenters).set({ reviewStatus: 'active' }).where(eq(workCenters.id, id)).returning();
  if (!row) throw new Error(`Work center ${id} was not found.`);
  await db.insert(auditLog).values({ track: 'A', entityType: 'work_center', entityKey: row.code ?? String(id), action: 'Approve Work Center', actor, afterState: { name: row.name, code: row.code, branch: row.branch } });
  return row;
}

// Rejecting reuses deleteWorkCenter's existing, already-safe unassign behavior — a rejected work
// center is removed exactly the same way a manually-deleted one is, its components fall back to
// Unassigned Parts rather than being silently lost.
export async function rejectWorkCenter(db: Database, id: number, actor: string) {
  const [row] = await db.select().from(workCenters).where(eq(workCenters.id, id));
  if (!row) throw new Error(`Work center ${id} was not found.`);
  await deleteWorkCenter(db, id);
  await db.insert(auditLog).values({ track: 'A', entityType: 'work_center', entityKey: row.code ?? String(id), action: 'Reject Work Center', actor, beforeState: { name: row.name, code: row.code, branch: row.branch } });
}

// --- Sub-sequences (Step 10) ---

export async function listSubSequences(db: Database, workCenterId: number) {
  return db.select().from(mbomSubSequences).where(eq(mbomSubSequences.workCenterId, workCenterId)).orderBy(mbomSubSequences.sequenceNumber);
}

// Plain sequential numbers (1, 2, 3...) under one work center. Acumatica itself auto-numbers by
// 10s (10, 20, 30...) on its own routing, but the Serva team found that convention unintuitive here
// once gaps opened up from deletions — simple 1-2-3 counting is easier to scan at a glance, and
// Acumatica has no native subsequence field anyway, auto-renumbering on production-order conversion
// regardless of what we show here (surfaced as a UI note).
export async function addSubSequence(db: Database, workCenterId: number, description: string | undefined) {
  const existing = await listSubSequences(db, workCenterId);
  const nextSeq = existing.length === 0 ? 1 : Math.max(...existing.map((s) => s.sequenceNumber)) + 1;
  const [row] = await db.insert(mbomSubSequences).values({ workCenterId, sequenceNumber: nextSeq, description: description ?? null }).returning();
  return row;
}

export async function removeSubSequence(db: Database, id: number) {
  await db.update(mbomComponentAssignments).set({ subSequenceId: null }).where(eq(mbomComponentAssignments.subSequenceId, id));
  await db.delete(mbomSubSequences).where(eq(mbomSubSequences.id, id));
}

// Used only by the Excel bulk-import path (mbomExcel.ts) — unlike addSubSequence's always-auto-
// increment, a spreadsheet is allowed to say exactly which sequence number a sub-sequence should
// have (that's most of the point of offline bulk reordering), creating it if it doesn't exist yet
// under that work center and reusing it if it does.
export async function getOrCreateSubSequenceByNumber(db: Database, workCenterId: number, sequenceNumber: number, description: string | undefined) {
  const [existing] = await db
    .select()
    .from(mbomSubSequences)
    .where(and(eq(mbomSubSequences.workCenterId, workCenterId), eq(mbomSubSequences.sequenceNumber, sequenceNumber)));
  if (existing) return existing;
  const [row] = await db.insert(mbomSubSequences).values({ workCenterId, sequenceNumber, description: description ?? null }).returning();
  return row;
}

// --- Component assignment (Step 9) ---

export interface AssignComponentInput {
  parentPartNumber: string;
  branch?: string;
  componentPartNumber: string;
  workCenterId?: number | null;
  subSequenceId?: number | null;
  isOutsideProcess?: boolean;
}

export async function assignComponent(db: Database, input: AssignComponentInput, actor: string) {
  const branch = input.branch ?? DEFAULT_BRANCH;
  const [existing] = await db
    .select()
    .from(mbomComponentAssignments)
    .where(
      and(
        eq(mbomComponentAssignments.parentPartNumber, input.parentPartNumber),
        eq(mbomComponentAssignments.branch, branch),
        eq(mbomComponentAssignments.componentPartNumber, input.componentPartNumber),
      ),
    );

  if (existing) {
    await db
      .update(mbomComponentAssignments)
      .set({
        workCenterId: input.workCenterId ?? null,
        subSequenceId: input.subSequenceId ?? null,
        isOutsideProcess: input.isOutsideProcess ?? existing.isOutsideProcess,
        updatedBy: actor,
        updatedAt: new Date(),
      })
      .where(eq(mbomComponentAssignments.id, existing.id));
  } else {
    await db.insert(mbomComponentAssignments).values({
      parentPartNumber: input.parentPartNumber,
      branch,
      componentPartNumber: input.componentPartNumber,
      workCenterId: input.workCenterId ?? null,
      subSequenceId: input.subSequenceId ?? null,
      isOutsideProcess: input.isOutsideProcess ?? false,
      updatedBy: actor,
    });
  }
}

export interface AssignComponentsBulkInput {
  parentPartNumber: string;
  branch: string;
  componentPartNumbers: string[];
  workCenterId: number;
  subSequenceDescription?: string;
}

export interface AssignComponentsBulkResult {
  subSequenceId: number;
  sequenceNumber: number;
  assignedCount: number;
}

// Auto-assigns a batch of components to a work center in one action ("sequences and subsequences
// should be auto assigned" — Jul 27 review): creates one new sub-sequence in that work center and
// assigns every given component to it, rather than requiring a manual "+Sub-sequence" click first or
// leaving parts bucketed as "Unsequenced". Used by both the multi-select bulk move and a plain
// single-part drop directly on a work center's general drop area (not onto one of its existing
// sub-sequences) — grouping simultaneous assignments under one operation instead of one each.
export async function assignComponentsToWorkCenter(db: Database, input: AssignComponentsBulkInput, actor: string): Promise<AssignComponentsBulkResult> {
  const subSequence = await addSubSequence(db, input.workCenterId, input.subSequenceDescription);
  for (const componentPartNumber of input.componentPartNumbers) {
    await assignComponent(
      db,
      { parentPartNumber: input.parentPartNumber, branch: input.branch, componentPartNumber, workCenterId: input.workCenterId, subSequenceId: subSequence.id },
      actor,
    );
  }
  return { subSequenceId: subSequence.id, sequenceNumber: subSequence.sequenceNumber, assignedCount: input.componentPartNumbers.length };
}

export interface ComponentAssignmentDetail {
  id: number;
  parentPartNumber: string;
  branch: string;
  componentPartNumber: string;
  workCenterId: number | null;
  subSequenceId: number | null;
  isOutsideProcess: boolean;
  description: string | null;
  quantityPer: number;
  uom: string | null;
}

export interface WorkCenterWithAssignments {
  id: number;
  branch: string;
  name: string;
  sortOrder: number;
  subSequences: (typeof mbomSubSequences.$inferSelect)[];
  components: ComponentAssignmentDetail[];
}

// The MBOM view (Step 6/7/8) — work centers for the branch, each with its sub-sequences and the
// components currently assigned to it under this parent. Assignments are enriched with
// description/qty/uom (same lookup shape as listUnassignedComponents) so the table-like MBOM view
// can render full rows without a second round trip per component.
export async function getMbomView(db: Database, parentPartNumber: string, branch: string = DEFAULT_BRANCH): Promise<WorkCenterWithAssignments[]> {
  const centers = await listWorkCenters(db, branch);
  const assignments = await db
    .select()
    .from(mbomComponentAssignments)
    .where(and(eq(mbomComponentAssignments.parentPartNumber, parentPartNumber), eq(mbomComponentAssignments.branch, branch)));

  const lines = await db.select().from(bomLinesCurrent).where(eq(bomLinesCurrent.parentPartNumber, parentPartNumber));
  const lineByComponent = new Map(lines.map((l) => [l.componentPartNumber, l]));

  const detailed: ComponentAssignmentDetail[] = await Promise.all(
    assignments.map(async (a) => {
      const line = lineByComponent.get(a.componentPartNumber);
      const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, a.componentPartNumber));
      return {
        ...a,
        description: item ? fullDescription(item) : null,
        quantityPer: line ? Number(line.quantityPer) : 0,
        uom: line?.uom ?? null,
      };
    }),
  );

  return Promise.all(
    centers.map(async (wc) => ({
      ...wc,
      subSequences: await listSubSequences(db, wc.id),
      components: detailed.filter((a) => a.workCenterId === wc.id),
    })),
  );
}
