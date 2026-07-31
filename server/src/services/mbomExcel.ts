// MBOM Excel export/import — bulk offline editing for large nested BOMs (up to ~1000 items across
// many sub-assembly levels), where clicking through the drag-and-drop UI one sub-assembly at a time
// is impractical. Export flattens the whole tree under a root (every level, one row per
// (parent, component) edge) into one spreadsheet; import re-applies work-center/sub-sequence
// assignments in bulk. Quantity/UoM/description/parent-child structure are read-only on import,
// exactly like the live drag-and-drop UI already enforces — only Work Center Code/Name,
// Sub-Sequence #/Description, and Outside Process are ever written back.
import ExcelJS from 'exceljs';
import { eq, and, inArray } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { bomLinesCurrent, itemsCurrent, mbomComponentAssignments, mbomSubSequences } from '../db/schema.js';
import {
  getEbomTree,
  listWorkCenters,
  listSubSequences,
  createWorkCenter,
  getOrCreateSubSequenceByNumber,
  assignComponent,
  fullDescription,
  type EbomTreeNode,
} from './ebomBuilder.js';
import { notifyRole } from './notifications.js';

const SHEET_NAME = 'MBOM';
const REFERENCE_SHEET_NAME = 'Reference';

const COLUMNS: { header: string; key: string; width: number }[] = [
  { header: 'Level', key: 'depth', width: 8 },
  { header: 'Parent', key: 'parentPartNumber', width: 18 },
  { header: 'Parent Description', key: 'parentDescription', width: 32 },
  { header: 'Component', key: 'componentPartNumber', width: 18 },
  { header: 'Component Description', key: 'componentDescription', width: 32 },
  { header: 'Qty', key: 'quantityPer', width: 10 },
  { header: 'UoM', key: 'uom', width: 8 },
  { header: 'Work Center Code', key: 'workCenterCode', width: 22 },
  { header: 'Work Center Name', key: 'workCenterName', width: 30 },
  { header: 'Sub-Sequence #', key: 'sequenceNumber', width: 14 },
  { header: 'Sub-Sequence Description', key: 'subSequenceDescription', width: 28 },
  { header: 'Outside Process (Y/N)', key: 'isOutsideProcess', width: 18 },
];
const READ_ONLY_COLUMNS = ['depth', 'parentPartNumber', 'parentDescription', 'componentPartNumber', 'componentDescription', 'quantityPer', 'uom'];
const EDITABLE_COLUMNS = ['workCenterCode', 'workCenterName', 'sequenceNumber', 'subSequenceDescription', 'isOutsideProcess'];

export interface MbomExportRow {
  depth: number;
  parentPartNumber: string;
  parentDescription: string | null;
  componentPartNumber: string;
  componentDescription: string | null;
  quantityPer: number;
  uom: string | null;
  workCenterCode: string | null;
  workCenterName: string | null;
  sequenceNumber: number | null;
  subSequenceDescription: string | null;
  isOutsideProcess: boolean;
}

// Every (parent, component) edge under one assembly, merging its current work-center/sub-sequence
// assignment (if any) — deliberately not reusing getMbomView/listUnassignedComponents as-is, since
// neither alone returns the full assigned-and-unassigned set with isOutsideProcess in one shape; this
// covers exactly what the export/import round-trip needs with a fixed, small number of queries.
async function getAllEdgesForParent(
  db: Database,
  parentPartNumber: string,
  branch: string,
  workCenterByCode: Map<number, { code: string | null; name: string }>,
): Promise<Omit<MbomExportRow, 'depth' | 'parentPartNumber' | 'parentDescription'>[]> {
  const lines = await db.select().from(bomLinesCurrent).where(eq(bomLinesCurrent.parentPartNumber, parentPartNumber));
  if (lines.length === 0) return [];

  const componentPartNumbers = lines.map((l) => l.componentPartNumber);
  const items = await db.select().from(itemsCurrent).where(inArray(itemsCurrent.partNumber, componentPartNumbers));
  const itemByPart = new Map(items.map((i) => [i.partNumber, i]));

  // Same (parent, component) pair can have a different assignment row per branch — must scope by
  // branch here, or a component that's organized differently in another branch's MBOM leaks in.
  const assignments = await db
    .select()
    .from(mbomComponentAssignments)
    .where(and(eq(mbomComponentAssignments.parentPartNumber, parentPartNumber), eq(mbomComponentAssignments.branch, branch)));
  const assignmentByComponent = new Map(assignments.map((a) => [a.componentPartNumber, a]));
  const subSeqIds = [...new Set(assignments.map((a) => a.subSequenceId).filter((id): id is number => id != null))];
  const subSeqs = subSeqIds.length ? await db.select().from(mbomSubSequences).where(inArray(mbomSubSequences.id, subSeqIds)) : [];
  const subSeqById = new Map(subSeqs.map((s) => [s.id, s]));

  return lines.map((line) => {
    const item = itemByPart.get(line.componentPartNumber);
    const a = assignmentByComponent.get(line.componentPartNumber);
    const wc = a?.workCenterId != null ? workCenterByCode.get(a.workCenterId) : undefined;
    const subSeq = a?.subSequenceId != null ? subSeqById.get(a.subSequenceId) : undefined;
    return {
      componentPartNumber: line.componentPartNumber,
      componentDescription: item ? fullDescription(item) : null,
      quantityPer: Number(line.quantityPer),
      uom: line.uom,
      workCenterCode: wc?.code ?? null,
      workCenterName: wc?.name ?? null,
      sequenceNumber: subSeq?.sequenceNumber ?? null,
      subSequenceDescription: subSeq?.description ?? null,
      isOutsideProcess: a?.isOutsideProcess ?? false,
    };
  });
}

// Flattens the whole tree under a root — reuses getEbomTree's existing recursive walk (already
// cycle-guarded and depth-capped) rather than re-implementing traversal. Depth starts at 1 for the
// root's direct children, matching how a person would read a "Level" column.
export async function getMbomExportRows(db: Database, rootPartNumber: string, branch: string): Promise<MbomExportRow[]> {
  const tree = await getEbomTree(db, rootPartNumber, branch);
  if (!tree) throw new Error(`Root "${rootPartNumber}" was not found.`);

  const workCenterRows = await listWorkCenters(db, branch);
  const workCenterByCode = new Map(workCenterRows.map((wc) => [wc.id, { code: wc.code, name: wc.name }]));

  const rows: MbomExportRow[] = [];
  async function walk(node: EbomTreeNode, depth: number) {
    if (node.children.length === 0) return;
    const edges = await getAllEdgesForParent(db, node.partNumber, branch, workCenterByCode);
    for (const edge of edges) {
      rows.push({ depth, parentPartNumber: node.partNumber, parentDescription: node.description, ...edge });
    }
    for (const child of node.children) await walk(child, depth + 1);
  }
  await walk(tree, 1);
  return rows;
}

export async function buildMbomWorkbook(db: Database, rootPartNumber: string, branch: string): Promise<ExcelJS.Buffer> {
  const rows = await getMbomExportRows(db, rootPartNumber, branch);
  const workCenterCodes = (await listWorkCenters(db, branch)).map((wc) => wc.code).filter((c): c is string => Boolean(c));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Serva Engineering Bridge';

  const sheet = workbook.addWorksheet(SHEET_NAME, { views: [{ state: 'frozen', ySplit: 1 }] });
  // Excel shows the outline +/- gutter automatically once any row has outlineLevel set below;
  // this just controls whether the "summary" row sits above or below its collapsed detail rows.
  sheet.properties.outlineProperties = { summaryBelow: true, summaryRight: false };
  sheet.columns = COLUMNS;
  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
  });

  if (workCenterCodes.length > 0) {
    const refSheet = workbook.addWorksheet(REFERENCE_SHEET_NAME, { state: 'veryHidden' });
    workCenterCodes.forEach((code, i) => refSheet.getCell(i + 1, 1).value = code);
  }

  for (const r of rows) {
    const row = sheet.addRow({ ...r, isOutsideProcess: r.isOutsideProcess ? 'Y' : '' });
    // Every row stays visible on first open — deeper levels are still grouped via outlineLevel so
    // Excel's native +/- controls can collapse them, but nothing is hidden by default (a collapsed-
    // by-default sheet reads as "the deeper levels are missing," which defeats the point of exporting
    // a multi-level tree in the first place).
    row.outlineLevel = Math.max(0, r.depth - 1);

    for (const key of READ_ONLY_COLUMNS) {
      row.getCell(key).protection = { locked: true };
      row.getCell(key).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF9FAFB' } };
    }
    for (const key of EDITABLE_COLUMNS) row.getCell(key).protection = { locked: false };

    if (workCenterCodes.length > 0) {
      row.getCell('workCenterCode').dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [`${REFERENCE_SHEET_NAME}!$A$1:$A$${workCenterCodes.length}`],
        showErrorMessage: false, // typing a code not in the list is allowed — it's the "create pending review" path
      };
    }
  }

  // No password — a soft guard against fat-fingering read-only columns, not a security boundary
  // (the server never trusts these values regardless; identity/qty/uom are always re-derived fresh).
  await sheet.protect('', { selectLockedCells: true, selectUnlockedCells: true });

  return workbook.xlsx.writeBuffer();
}

export interface MbomImportRow {
  rowNumber: number;
  parentPartNumber: string;
  componentPartNumber: string;
  workCenterCode: string | null;
  workCenterName: string | null;
  sequenceNumber: number | null;
  subSequenceDescription: string | null;
  isOutsideProcess: boolean;
  // Read for the "you edited a read-only column" nudge only (planMbomImport) — never applied. Qty/
  // UoM always come fresh from the EBOM, exactly like the live drag-and-drop UI enforces (a Jul 27
  // call constraint: "changes to material or quantity must happen at the production order stage").
  quantityPer: number | null;
  uom: string | null;
}

export async function parseMbomWorkbook(buffer: Buffer): Promise<MbomImportRow[]> {
  const workbook = new ExcelJS.Workbook();
  // exceljs's own type declarations shadow the global `Buffer` with an incompatible shape
  // (a long-standing exceljs/@types-node typing friction, not a real runtime issue) — cast through.
  await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = workbook.getWorksheet(SHEET_NAME);
  if (!sheet) throw new Error(`This file has no "${SHEET_NAME}" sheet — was it exported from this tool?`);
  // `columns` (with `key`s) is an authoring-time convenience that isn't persisted in the .xlsx
  // format itself — a freshly-loaded worksheet has no idea 'parentPartNumber' means column D, so
  // re-declare the same column/key layout used at export time to make key-based cell lookups work.
  sheet.columns = COLUMNS;

  const rows: MbomImportRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return; // header
    const cell = (key: string) => row.getCell(key).value;
    const str = (v: ExcelJS.CellValue) => (v == null ? '' : String(v)).trim();

    const parentPartNumber = str(cell('parentPartNumber'));
    const componentPartNumber = str(cell('componentPartNumber'));
    if (!parentPartNumber || !componentPartNumber) return; // fully blank row

    const workCenterCode = str(cell('workCenterCode')) || null;
    const workCenterName = str(cell('workCenterName')) || null;
    const seqRaw = cell('sequenceNumber');
    const sequenceNumber = seqRaw === null || seqRaw === undefined || seqRaw === '' ? null : Number(seqRaw);
    const subSequenceDescription = str(cell('subSequenceDescription')) || null;
    const isOutsideProcess = str(cell('isOutsideProcess')).toUpperCase() === 'Y';
    const qtyRaw = cell('quantityPer');
    const quantityPer = qtyRaw === null || qtyRaw === undefined || qtyRaw === '' ? null : Number(qtyRaw);
    const uom = str(cell('uom')) || null;

    rows.push({ rowNumber, parentPartNumber, componentPartNumber, workCenterCode, workCenterName, sequenceNumber, subSequenceDescription, isOutsideProcess, quantityPer, uom });
  });
  return rows;
}

export interface MbomImportError {
  row: number;
  parentPartNumber: string;
  componentPartNumber: string;
  message: string;
}

interface MbomImportPlanRow extends MbomImportRow {
  changed: boolean;
  before: string;
  after: string;
}

interface MbomImportPlan {
  errors: MbomImportError[];
  planRows: MbomImportPlanRow[]; // valid rows only, in file order
  newWorkCenters: { code: string; name: string }[];
  newSubSequences: { workCenterCode: string; sequenceNumber: number }[];
  readOnlyEdits: MbomImportError[]; // informational only — never blocks, never applied
}

// Shared by preview and apply so both enforce exactly the same rules — apply always re-derives this
// itself from the freshly re-parsed file rather than trusting anything the client held onto from an
// earlier preview call (same "never trust client state for a commit" precedent as
// trackA.recordDecision's Approve path re-validating regardless of what the UI already checked).
async function planMbomImport(db: Database, rootPartNumber: string, branch: string, rows: MbomImportRow[]): Promise<MbomImportPlan> {
  const currentRows = await getMbomExportRows(db, rootPartNumber, branch);
  const currentByKey = new Map(currentRows.map((r) => [`${r.parentPartNumber}::${r.componentPartNumber}`, r]));

  const existingWorkCenters = await listWorkCenters(db, branch);
  const existingCodeSet = new Set(existingWorkCenters.filter((wc) => wc.code).map((wc) => wc.code as string));
  const existingSubSeqPairs = new Set<string>();
  for (const wc of existingWorkCenters) {
    if (!wc.code) continue;
    for (const s of await listSubSequences(db, wc.id)) existingSubSeqPairs.add(`${wc.code}::${s.sequenceNumber}`);
  }

  const errors: MbomImportError[] = [];
  const readOnlyEdits: MbomImportError[] = [];
  const planRows: MbomImportPlanRow[] = [];
  const seenKeys = new Set<string>();
  const newWorkCenters = new Map<string, string>();
  const newSubSequences = new Set<string>();

  const label = (workCenterCode: string | null, sequenceNumber: number | null) =>
    workCenterCode ? `${workCenterCode}${sequenceNumber != null ? ` / seq ${sequenceNumber}` : ''}` : 'Unassigned';

  for (const row of rows) {
    const key = `${row.parentPartNumber}::${row.componentPartNumber}`;
    const err = (message: string) => errors.push({ row: row.rowNumber, parentPartNumber: row.parentPartNumber, componentPartNumber: row.componentPartNumber, message });

    const current = currentByKey.get(key);
    if (!current) {
      err('This component is not part of the current EBOM tree for this parent/branch.');
      continue;
    }
    if (seenKeys.has(key)) {
      err('Duplicate row for this parent/component pair.');
      continue;
    }
    if (row.sequenceNumber != null && !row.workCenterCode) {
      err('Sub-Sequence # is set but Work Center Code is blank.');
      continue;
    }
    if (row.sequenceNumber != null && (!Number.isInteger(row.sequenceNumber) || row.sequenceNumber <= 0)) {
      err('Sub-Sequence # must be a positive whole number.');
      continue;
    }
    seenKeys.add(key);

    // Qty/UoM are always re-synced fresh from the EBOM and never applied from the sheet (matches
    // the live drag-and-drop UI's own constraint) — but silently ignoring an edited cell with no
    // feedback reads as a bug ("I changed it, why did nothing happen?"), so flag it instead.
    const qtyEdited = row.quantityPer != null && Math.abs(row.quantityPer - current.quantityPer) > 1e-9;
    const uomEdited = row.uom != null && row.uom !== (current.uom ?? '');
    if (qtyEdited || uomEdited) {
      const parts = [qtyEdited ? `Qty ${row.quantityPer} → actual ${current.quantityPer}` : null, uomEdited ? `UoM "${row.uom}" → actual "${current.uom ?? ''}"` : null].filter(Boolean);
      readOnlyEdits.push({
        row: row.rowNumber,
        parentPartNumber: row.parentPartNumber,
        componentPartNumber: row.componentPartNumber,
        message: `Qty/UoM are read-only and always come from the EBOM — this edit will be ignored (${parts.join(', ')}).`,
      });
    }

    if (row.workCenterCode && !existingCodeSet.has(row.workCenterCode)) {
      newWorkCenters.set(row.workCenterCode, row.workCenterName || row.workCenterCode);
    }
    if (row.workCenterCode && row.sequenceNumber != null && !existingSubSeqPairs.has(`${row.workCenterCode}::${row.sequenceNumber}`)) {
      newSubSequences.add(`${row.workCenterCode}::${row.sequenceNumber}`);
    }

    const before = label(current.workCenterCode, current.sequenceNumber);
    const after = label(row.workCenterCode, row.sequenceNumber);
    const changed = before !== after || Boolean(current.isOutsideProcess) !== row.isOutsideProcess;
    planRows.push({ ...row, changed, before, after });
  }

  return {
    errors,
    planRows,
    newWorkCenters: [...newWorkCenters.entries()].map(([code, name]) => ({ code, name })),
    newSubSequences: [...newSubSequences].map((k) => {
      const [workCenterCode, seq] = k.split('::');
      return { workCenterCode, sequenceNumber: Number(seq) };
    }),
    readOnlyEdits,
  };
}

export interface MbomImportPreview {
  totalRows: number;
  changedCount: number;
  unchangedCount: number;
  newWorkCenters: { code: string; name: string }[];
  newSubSequences: { workCenterCode: string; sequenceNumber: number }[];
  errors: MbomImportError[];
  readOnlyEdits: MbomImportError[];
  sample: { parentPartNumber: string; componentPartNumber: string; before: string; after: string }[];
}

export async function previewMbomImport(db: Database, rootPartNumber: string, branch: string, rows: MbomImportRow[]): Promise<MbomImportPreview> {
  const plan = await planMbomImport(db, rootPartNumber, branch, rows);
  const changed = plan.planRows.filter((r) => r.changed);
  return {
    totalRows: rows.length,
    changedCount: changed.length,
    unchangedCount: plan.planRows.length - changed.length,
    newWorkCenters: plan.newWorkCenters,
    newSubSequences: plan.newSubSequences,
    errors: plan.errors,
    readOnlyEdits: plan.readOnlyEdits,
    sample: changed.slice(0, 25).map((r) => ({ parentPartNumber: r.parentPartNumber, componentPartNumber: r.componentPartNumber, before: r.before, after: r.after })),
  };
}

export interface MbomImportResult {
  appliedCount: number;
  newWorkCentersCreated: number;
  newSubSequencesCreated: number;
}

export async function applyMbomImport(db: Database, rootPartNumber: string, branch: string, rows: MbomImportRow[], actor: string): Promise<MbomImportResult> {
  const plan = await planMbomImport(db, rootPartNumber, branch, rows);
  if (plan.errors.length > 0) {
    throw new Error(`Cannot apply: ${plan.errors.length} row(s) have errors. Fix and re-upload.`);
  }

  const changedRows = plan.planRows.filter((r) => r.changed);

  await db.transaction(async (tx) => {
    const workCenterByCode = new Map((await listWorkCenters(tx, branch)).filter((wc) => wc.code).map((wc) => [wc.code as string, wc]));

    for (const { code, name } of plan.newWorkCenters) {
      const created = await createWorkCenter(tx, branch, name, actor, code, 'pending_review');
      workCenterByCode.set(code, created);
    }

    for (const row of changedRows) {
      let workCenterId: number | null = null;
      let subSequenceId: number | null = null;
      if (row.workCenterCode) {
        const wc = workCenterByCode.get(row.workCenterCode);
        if (!wc) throw new Error(`Internal error: work center "${row.workCenterCode}" was not resolved.`);
        workCenterId = wc.id;
        if (row.sequenceNumber != null) {
          const subSeq = await getOrCreateSubSequenceByNumber(tx, wc.id, row.sequenceNumber, row.subSequenceDescription ?? undefined);
          subSequenceId = subSeq.id;
        }
      }
      await assignComponent(tx, { parentPartNumber: row.parentPartNumber, branch, componentPartNumber: row.componentPartNumber, workCenterId, subSequenceId, isOutsideProcess: row.isOutsideProcess }, actor);
    }
  });

  if (plan.newWorkCenters.length > 0) {
    const message = `${plan.newWorkCenters.length} new work center(s) were created from an MBOM Excel import for ${rootPartNumber} (branch ${branch}) and need review: ${plan.newWorkCenters.map((w) => w.code).join(', ')}.`;
    await notifyRole(db, 'manufacturer', { type: 'WORK_CENTER_PENDING_REVIEW', entityType: 'work_center', entityKey: rootPartNumber, message });
    await notifyRole(db, 'admin', { type: 'WORK_CENTER_PENDING_REVIEW', entityType: 'work_center', entityKey: rootPartNumber, message });
  }

  return { appliedCount: changedRows.length, newWorkCentersCreated: plan.newWorkCenters.length, newSubSequencesCreated: plan.newSubSequences.length };
}
