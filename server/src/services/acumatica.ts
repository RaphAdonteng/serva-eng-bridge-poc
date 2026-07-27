// Read-only "what does Acumatica actually have" view (new nav page, Jul 26 stakeholder ask) plus
// the write paths this build needs: creating an Acumatica item record from the 2BB-sourced
// items_current row when the EBOM Builder finds one missing, and pushing an EBOM's structure into
// Acumatica as its M-BOM when one doesn't exist yet. Deliberately separate from Track A/B and the
// EBOM Builder services — this is Acumatica-side data only, no 2BB/EBOM concerns.
import { eq, and, inArray } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { acumaticaItems, acumaticaMboms, itemsCurrent, itemAcumaticaAttributes, bomLinesCurrent, mbomComponentAssignments } from '../db/schema.js';

function fullDescription(row: { description1: string | null; description2: string | null; description3: string | null }): string {
  return [row.description1, row.description2, row.description3].filter((s) => s && s.length > 0).join(' ');
}

export interface AcumaticaItemRow {
  itemNumber: string;
  description: string | null;
  revision: string | null;
  itemClass: string | null;
  postingClass: string | null;
  uom: string | null;
  branch: string | null;
  activeStatus: string | null;
  sourceMode: string;
  hasMbom: boolean;
}

export async function listAcumaticaItems(db: Database, search?: string): Promise<AcumaticaItemRow[]> {
  const rows = await db.select().from(acumaticaItems);
  const mbomParentRows = await db.selectDistinct({ parentItemNumber: acumaticaMboms.parentItemNumber }).from(acumaticaMboms);
  const mbomParents = new Set(mbomParentRows.map((r) => r.parentItemNumber));

  const needle = search?.trim().toUpperCase();
  const filtered = needle ? rows.filter((r) => r.itemNumber.toUpperCase().includes(needle) || (r.description ?? '').toUpperCase().includes(needle)) : rows;

  return filtered
    .map((r) => ({
      itemNumber: r.itemNumber,
      description: r.description,
      revision: r.revision,
      itemClass: r.itemClass,
      postingClass: r.postingClass,
      uom: r.uom,
      branch: r.branch,
      activeStatus: r.activeStatus,
      sourceMode: r.sourceMode,
      hasMbom: mbomParents.has(r.itemNumber),
    }))
    .sort((a, b) => a.itemNumber.localeCompare(b.itemNumber));
}

export interface AcumaticaItemDetail extends AcumaticaItemRow {
  mbomLines: { componentItemNumber: string; quantityPer: string | null; uom: string | null; mbomRevision: string | null }[];
}

export async function getAcumaticaItemDetail(db: Database, itemNumber: string): Promise<AcumaticaItemDetail | null> {
  const [item] = await db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, itemNumber));
  if (!item) return null;
  const mbomLines = await db.select().from(acumaticaMboms).where(eq(acumaticaMboms.parentItemNumber, itemNumber));
  return {
    itemNumber: item.itemNumber,
    description: item.description,
    revision: item.revision,
    itemClass: item.itemClass,
    postingClass: item.postingClass,
    uom: item.uom,
    branch: item.branch,
    activeStatus: item.activeStatus,
    sourceMode: item.sourceMode,
    hasMbom: mbomLines.length > 0,
    mbomLines: mbomLines.map((l) => ({ componentItemNumber: l.componentItemNumber, quantityPer: l.quantityPer, uom: l.uom, mbomRevision: l.mbomRevision })),
  };
}

// Creates (or brings up to date, if it already exists — "Create / update it") an Acumatica item
// record from the 2BB-sourced items_current row plus any reviewer-entered Section 3 attributes.
export async function createAcumaticaItem(db: Database, partNumber: string, branch: string, _actor: string): Promise<AcumaticaItemRow> {
  const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, partNumber));
  const [attrs] = await db.select().from(itemAcumaticaAttributes).where(eq(itemAcumaticaAttributes.partNumber, partNumber));
  const description = item ? fullDescription(item) : null;
  const revision = attrs?.revisionNumber ?? item?.itemField12Unknown ?? 'A';
  const itemClass = attrs?.itemClass ?? 'PURCHASED';
  const postingClass = attrs?.postingClass ?? 'RAW MATERIALS';
  const uom = attrs?.baseUnit ?? item?.uom ?? 'EA';

  await db
    .insert(acumaticaItems)
    .values({
      itemNumber: partNumber,
      description,
      revision,
      itemClass,
      postingClass,
      uom,
      stockFlag: true,
      branch,
      activeStatus: 'Active',
      holdStatus: false,
      sourceMode: 'MANUAL_CREATE',
      lastSyncedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: acumaticaItems.itemNumber,
      set: { description, revision, itemClass, postingClass, uom, branch, activeStatus: 'Active', lastSyncedAt: new Date() },
    });

  const [row] = await db.select().from(acumaticaItems).where(eq(acumaticaItems.itemNumber, partNumber));
  return { itemNumber: row.itemNumber, description: row.description, revision: row.revision, itemClass: row.itemClass, postingClass: row.postingClass, uom: row.uom, branch: row.branch, activeStatus: row.activeStatus, sourceMode: row.sourceMode, hasMbom: false };
}

export interface CreateAcumaticaMbomResult {
  parentPartNumber: string;
  branch: string;
  mbomRevision: string | null;
  componentCount: number;
}

// Pushes the current EBOM structure (bom_lines_current) for a parent into Acumatica as its M-BOM —
// the action behind "Create M-BOM in Acumatica" for items that exist in Acumatica but have no M-BOM
// there yet. Mirrors the EBOM's revision so the sync check reports "in sync" immediately after.
export async function createAcumaticaMbom(db: Database, parentPartNumber: string, branch: string, _actor: string): Promise<CreateAcumaticaMbomResult> {
  const [parentItem] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, parentPartNumber));
  const mbomRevision = parentItem?.itemField12Unknown ?? 'A';
  const lines = await db.select().from(bomLinesCurrent).where(eq(bomLinesCurrent.parentPartNumber, parentPartNumber));
  const mbomId = `MBOM-${parentPartNumber}`;

  const pushedAt = new Date();
  for (const line of lines) {
    await db
      .insert(acumaticaMboms)
      .values({
        parentItemNumber: parentPartNumber,
        mbomId,
        branch,
        mbomRevision,
        componentItemNumber: line.componentPartNumber,
        quantityPer: line.quantityPer,
        uom: line.uom,
        lastSyncedAt: pushedAt,
      })
      .onConflictDoUpdate({
        target: [acumaticaMboms.parentItemNumber, acumaticaMboms.branch, acumaticaMboms.mbomId, acumaticaMboms.componentItemNumber],
        set: { mbomRevision, quantityPer: line.quantityPer, uom: line.uom, lastSyncedAt: pushedAt },
      });
  }

  return { parentPartNumber, branch, mbomRevision, componentCount: lines.length };
}

export interface MbomPushStatus {
  lastPushedAt: string | null;
  hasLocalChangesSincePush: boolean;
}

// Distinguishes "Create in Acumatica" (never pushed) from "Update in Acumatica" (pushed before, but
// work-center/sub-sequence assignments have changed locally since) from a quiet already-in-sync
// state (pushed before, nothing changed locally since) — Jul 27 review ask.
export async function getMbomPushStatus(db: Database, parentPartNumber: string, branch: string): Promise<MbomPushStatus> {
  const mbomRows = await db.select().from(acumaticaMboms).where(and(eq(acumaticaMboms.parentItemNumber, parentPartNumber), eq(acumaticaMboms.branch, branch)));
  if (mbomRows.length === 0) return { lastPushedAt: null, hasLocalChangesSincePush: false };

  const lastPushedAt = mbomRows.reduce<Date | null>((max, r) => (r.lastSyncedAt && (!max || r.lastSyncedAt > max) ? r.lastSyncedAt : max), null);

  const assignments = await db
    .select()
    .from(mbomComponentAssignments)
    .where(and(eq(mbomComponentAssignments.parentPartNumber, parentPartNumber), eq(mbomComponentAssignments.branch, branch)));
  const lastLocalChangeAt = assignments.reduce<Date | null>((max, a) => (!max || a.updatedAt > max ? a.updatedAt : max), null);

  // An M-BOM can exist in Acumatica without ever having been pushed through this app (seeded/migrated
  // data has no lastSyncedAt on any row) — treat that as "never confirmed" rather than "nothing
  // changed," so existing work-center organization still surfaces as pending review instead of
  // permanently hiding the Update banner.
  const hasLocalChangesSincePush = lastPushedAt ? Boolean(lastLocalChangeAt && lastLocalChangeAt > lastPushedAt) : Boolean(lastLocalChangeAt);

  return {
    lastPushedAt: lastPushedAt ? lastPushedAt.toISOString() : null,
    hasLocalChangesSincePush,
  };
}

export interface AcumaticaMbomSummary {
  parentItemNumber: string;
  description: string | null;
  branch: string | null;
  mbomId: string;
  mbomRevision: string | null;
  componentCount: number;
}

export async function listAcumaticaMboms(db: Database, search?: string): Promise<AcumaticaMbomSummary[]> {
  const rows = await db.select().from(acumaticaMboms);
  const grouped = new Map<string, { parentItemNumber: string; branch: string; mbomId: string; mbomRevision: string | null; count: number }>();
  for (const r of rows) {
    const key = `${r.parentItemNumber}::${r.branch}::${r.mbomId}`;
    const existing = grouped.get(key);
    if (existing) existing.count += 1;
    else grouped.set(key, { parentItemNumber: r.parentItemNumber, branch: r.branch, mbomId: r.mbomId, mbomRevision: r.mbomRevision, count: 1 });
  }

  const parentNumbers = [...new Set([...grouped.values()].map((g) => g.parentItemNumber))];
  const items = parentNumbers.length ? await db.select().from(acumaticaItems).where(inArray(acumaticaItems.itemNumber, parentNumbers)) : [];
  const descByItem = new Map(items.map((i) => [i.itemNumber, i.description]));

  const needle = search?.trim().toUpperCase();
  return [...grouped.values()]
    .map((g) => ({
      parentItemNumber: g.parentItemNumber,
      description: descByItem.get(g.parentItemNumber) ?? null,
      branch: g.branch,
      mbomId: g.mbomId,
      mbomRevision: g.mbomRevision,
      componentCount: g.count,
    }))
    .filter((r) => !needle || r.parentItemNumber.toUpperCase().includes(needle) || (r.description ?? '').toUpperCase().includes(needle))
    .sort((a, b) => a.parentItemNumber.localeCompare(b.parentItemNumber));
}
