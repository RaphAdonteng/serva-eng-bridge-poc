// One-shot dev bootstrap: ingests the full real 8-day sample (data/raw/week/), injects the real
// 7000046734 E/M BOM work-order pair (the only genuinely real "EBOM Revision Ahead" sample available —
// see docs/data_dictionary.md), seeds roles/permissions/dev users, field-mapping config defaults
// (ported from the original POC's known-guess values, now flagged soft_required rather than silently
// hardcoded), and the mock Acumatica item/MBOM fixtures needed to reach all six Track B sync statuses.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { sql, eq } from 'drizzle-orm';
import { db, pool } from './client.js';
import {
  roles,
  permissions,
  users,
  userRoles,
  userPermissions,
  fieldMappingConfig,
  acumaticaItems,
  acumaticaMboms,
  itemsCurrent,
  bomLinesCurrent,
  importBatches,
  workCenters,
} from './schema.js';
import { FlatFileAdapter } from '../adapters/dataLake/FlatFileAdapter.js';
import { MockBronzeAdapter } from '../adapters/bronze/MockBronzeAdapter.js';
import { runIngestion } from '../services/ingestion.js';
import { computeItemDelta, computeBomDelta } from '../services/deltaDetection.js';
import { deriveWorkCenterSortOrder } from '../services/ebomBuilder.js';
import { seedBranch455Sample } from './seedBranch455Sample.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', '..', '..', 'data', 'raw', 'week');
const DEFAULT_BRANCH = '1550';

async function seedRolesAndUsers() {
  console.log('[seed] Roles, permissions, dev users...');
  await db.insert(roles).values([{ name: 'engineer' }, { name: 'manufacturer' }, { name: 'admin' }, { name: 'sales' }]).onConflictDoNothing();
  await db.insert(permissions).values([{ name: 'erp_import_execute' }]).onConflictDoNothing();

  const seedUsers = [
    { email: 'engineer@servagroup.com', displayName: 'James Mitchell', role: 'engineer' as const, grantImportPermission: true },
    { email: 'manufacturer@servagroup.com', displayName: 'Sarah Chen', role: 'manufacturer' as const, grantImportPermission: false },
    { email: 'admin@servagroup.com', displayName: 'Michael Torres', role: 'admin' as const, grantImportPermission: true },
    // Notification-target stub only (Jul 27 call: "notify manufacturing and/or sales" on a revision
    // disposition) — Sales has no dedicated pages/permissions in this app yet, see open_questions.md.
    { email: 'sales@servagroup.com', displayName: 'Dana Whitfield', role: 'sales' as const, grantImportPermission: false },
  ];

  for (const u of seedUsers) {
    const [user] = await db
      .insert(users)
      .values({ email: u.email, displayName: u.displayName, authProvider: 'dev-fixed' })
      .onConflictDoUpdate({ target: users.email, set: { displayName: u.displayName } })
      .returning();

    const [role] = await db.select().from(roles).where(sql`${roles.name} = ${u.role}`);
    await db.insert(userRoles).values({ userId: user.id, roleId: role.id }).onConflictDoNothing();

    if (u.grantImportPermission) {
      const [perm] = await db.select().from(permissions).where(sql`${permissions.name} = 'erp_import_execute'`);
      await db.insert(userPermissions).values({ userId: user.id, permissionId: perm.id }).onConflictDoNothing();
    }
  }
}

async function seedFieldMappingConfig() {
  console.log('[seed] Field-mapping config defaults (flagged soft_required, not hardcoded)...');
  const rows = [
    { entityType: 'ITEM', sourceField: 'part_number', targetField: 'item_number', requirementLevel: 'hard_required', defaultValue: null, transform: null },
    { entityType: 'ITEM', sourceField: 'full_description', targetField: 'description', requirementLevel: 'hard_required', defaultValue: null, transform: 'concat_descriptions' },
    { entityType: 'ITEM', sourceField: 'uom', targetField: 'uom', requirementLevel: 'hard_required', defaultValue: null, transform: null },
    { entityType: 'ITEM', sourceField: null as unknown as string, targetField: 'item_class', requirementLevel: 'soft_required', defaultValue: 'PURCHASED', transform: null },
    { entityType: 'ITEM', sourceField: null as unknown as string, targetField: 'posting_class', requirementLevel: 'soft_required', defaultValue: 'RAW MATERIALS', transform: null },
    { entityType: 'ITEM', sourceField: null as unknown as string, targetField: 'stock_non_stock', requirementLevel: 'soft_required', defaultValue: 'Stock', transform: null },
    { entityType: 'ITEM', sourceField: null as unknown as string, targetField: 'active_status', requirementLevel: 'soft_required', defaultValue: 'Active', transform: null },
    { entityType: 'MBOM', sourceField: 'parent_part_number', targetField: 'parent_item_number', requirementLevel: 'hard_required', defaultValue: null, transform: null },
    { entityType: 'MBOM', sourceField: 'component_part_number', targetField: 'component_item_number', requirementLevel: 'hard_required', defaultValue: null, transform: null },
    { entityType: 'MBOM', sourceField: 'quantity_per', targetField: 'quantity_per', requirementLevel: 'hard_required', defaultValue: null, transform: null },
    { entityType: 'MBOM', sourceField: null as unknown as string, targetField: 'branch', requirementLevel: 'soft_required', defaultValue: DEFAULT_BRANCH, transform: null },
  ];
  await db.insert(fieldMappingConfig).values(rows).onConflictDoNothing();
}

// [item_number, description, revision, item_class, posting_class, uom, stock_flag, active_status]
const ACUMATICA_ITEMS: [string, string, string, string, string, string, boolean, string][] = [
  ['B01-26-065', 'PLATFORM ASSEMBLY', 'A', 'FINISHED GOOD', 'FINISHED GOODS', 'EA', true, 'Active'],
  ['B01-26-066', 'PLATFORM ASSEMBLY I', 'A', 'SUBASSEMBLY', 'WIP', 'EA', true, 'Active'],
  ['B01-26-069', 'PLATFORM ASSEMBLY II', 'A', 'SUBASSEMBLY', 'WIP', 'EA', true, 'Active'],
  // B01-26-071 intentionally OMITTED -> drives Item Blocker for B01-26-069's own MBOM
  ['B11-61-242', 'REFORM,B01-00-300(W2307276.001)', 'A', 'ASSEMBLY', 'WIP', 'EA', true, 'Active'],
  ['B11-61-243', 'Component B11-61-243 (no 2BB item-master record in sample)', 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  ['B11-61-247', 'Component B11-61-247 (no 2BB item-master record in sample)', 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  ['X04-49-809', 'SKID,PCSE-622B DOUBLE PUMP CEMENTING SKID -- STALE ACUMATICA DESCRIPTION', 'PRIOR', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  ['B11-61-246', 'Component B11-61-246 (also its own parent below)', 'A', 'ASSEMBLY', 'WIP', 'EA', true, 'Active'],
  ['B11-61-244', 'Component B11-61-244 (no 2BB item-master record in sample)', 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  ['B01-17-659', 'Component B01-17-659 (no 2BB item-master record in sample)', 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  ['B11-61-245', 'Component B11-61-245 (no 2BB item-master record in sample)', 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  ['X04-49-810', 'Component X04-49-810 (no 2BB item-master record in sample)', 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  // Real cross-batch BOM revision: batch 20260708 introduced this as a new B11-61-242 component
  // (sequence 0008) that the 20260706 batch didn't have — added here so B11-61-242 stays a clean
  // "MBOM Missing" demo rather than incidentally tripping "Item Blocker".
  ['B11-61-254', 'Component B11-61-254 (introduced in batch 20260708, no item-master record in sample)', 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  ['X04-09-195', 'Component X04-09-195 (no 2BB item-master record in sample)', 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', true, 'Active'],
  ['B11-61-253', 'LIST,SURGE TANK,2CM,ASSY,MODEL:ST-70A', 'A', 'ASSEMBLY', 'WIP', 'EA', true, 'Active'],
];

// [parent, mbom_id, mbom_revision, component, qty]
const ACUMATICA_MBOMS: [string, string, string, string, number][] = [
  ['B01-26-065', 'MBOM-B01-26-065', 'A', 'B01-26-066', 1],
  ['B01-26-065', 'MBOM-B01-26-065', 'A', 'B01-26-069', 1],
  ['B01-26-069', 'MBOM-B01-26-069', 'A', 'B01-26-071', 1], // references a component NOT in acumatica_items -> Item Blocker
  ['B11-61-246', 'MBOM-B11-61-246', 'A', 'X04-09-195', 1],
  ['B11-61-246', 'MBOM-B11-61-246', 'A', 'B11-61-253', 0], // matches the real qty_per=0.00 EBOM line -> Validation or Import Failed
  // B11-61-242 (MBOM Missing) intentionally has NO rows here.
];

const WO75742_PARENT = '7000046734';
const WO75742_PARENT_DESC = 'REEL, STORAGE ASSEMBLY (SAMPLE WORK ORDER WO75742)';
const WO75742_EBOM_REVISION = 'R2';
const WO75742_MBOM_REVISION = 'R1';
const WO75742_M_BOM_COMPONENT_COUNT = 56; // M-BOM stops here; 6 more E-BOM-only lines follow
const WO75742_QTY_MISMATCH_ITEM = '7000043343';
const WO75742_QTY_MISMATCH_M_BOM_QTY = 4; // E-BOM has qty 1 for this item

const WO75742_E_BOM_COMPONENTS: [string, string, number][] = [
  ['3000256', 'STRAP WINCH 4IN J-HOOK 15FT', 2], ['3000409', 'MANIFOLD HYD ROTARY DSTI', 1],
  ['3000574', 'PIN HYD CYL LVL WIND ASM', 2], ['3000629', 'BOLTABLE PIN WLDMT LONG', 4],
  ['3000824', 'PIN RETAINER 1"', 4], ['7000002970', 'RING, RETAINER SHAFT SPHERICAL', 2],
  ['7000011618', 'COUNTER HEAD POST WLDMT', 1], ['7000014122', 'SHIM KIT PLANETARY REEL', 1],
  ['7000018112', 'CYL HYD 3.25" BORE 1.75" ROD', 2], ['7000018113', 'END, CYL LEVELWIND MACH', 2],
  ['7000018540', 'SENSOR, RND POSITION PV ASSY', 1], ['7000021613', 'SPROCKET, DRIVE 16T H100-3', 1],
  ['7000027622', 'PIN, 1" X 2-5/8 SNAP RING', 2], ['7000027623', 'PIN, 1" X 5-1/2 SNAP RING', 2],
  ['7000027637', 'CYL, HYD 2.5B X 4" ST TRUNNION', 2], ['7000027638', 'LUG, CYL 7/8-14 X 1" PIN', 2],
  ['7000030119', 'RING, COLLAR COUNTER HEAD POST', 1], ['7000030223', 'SHAFT ENCODER MNT', 1],
  ['7000031052', 'PLATE, BULKHEAD SS STORAGE', 1], ['7000034711', 'BASE TUBE MOUNT WLDMT', 1],
  ['7000034715', 'GUIDE TUBE WLDMT', 1], ['7000034759', 'BEARING, ROLLER 125K ASSY', 2],
  ['7000036000', 'COUNTER HEAD HD, IMPERIAL ASSY', 1], ['7000043308', 'MOUNT BEARING IRON SIDE', 1],
  ['7000043318', 'MOUNT BEARING DRIVE SIDE WLDMT', 1], ['7000043343', 'FLANGE, TRUNNION PIN 1 3/8', 1],
  ['7000043352', 'FORMING, ENCODER DRIVE', 1], ['7000043356', 'GEARBOX PLANETARY 30.53:1', 1],
  ['7000043367', 'TENSIONER, TORQUE ARM MACH', 1], ['7000043387', 'TENSIONER, CHAIN ARM ASSEMBLY', 1],
  ['7000043523', 'RETAINING RING, INTERNAL 3/4', 1], ['7000044176', 'CHAIN, DRIVE STORAGE REEL', 1],
  ['7000044319', 'ROD, TENSION REEL CHAIN', 1], ['7000044354', 'PIN, 3/4" X 1-5/8" LG', 1],
  ['7000044360', 'GUARD, TENSIONER WINDOW', 1], ['7000044366', 'CYLINDER, HYD REEL LIFT', 8],
  ['7000044373', 'PIN, LIFT CYLINDER', 8], ['7000044504', 'SPROCKET, DRIVEN 100T 100-3', 1],
  ['7000044548', 'IRON ASSY REEL OUTSIDE SPOKES', 1], ['7000044560', 'COVER LEADIN WLDMT 88"', 1],
  ['7000046735', 'REEL, STORAGE 182.5" OD X 149W', 1], ['7000046736', 'STAND, TRANSPORT REEL 182.5OD', 1],
  ['7000046739', 'CARTRIDGE, STORAGE REEL W/LIFT', 1], ['7000047278', 'BRACKET CHAIN GUARD', 1],
  ['7000047481', 'BRAKE, REEL SHOE WLDMT', 2], ['7000047989', 'GUARD CHAIN REEL DRIVE', 1],
  ['7000048006', 'MNT, SPROCKET TIMING MACH', 1], ['7000048011', 'SPROCKET, MACH TIMING FIRST', 1],
  ['7000048012', 'MNT, ROTATING MANIFOLD WLDMT', 1], ['7000048016', 'CHAIN, TIMING LEVELWIND FIRST', 1],
  ['7000048018', 'TENSIONER, FIRST CHAIN WLDMT', 1], ['7000048022', 'SPROCKET, IDLER ASSY 16T', 1],
  ['7000048030', 'LEVEL WIND, 14.5FT MECH ASSY', 1], ['7000048057', 'NUT CASTLE 5/8-9 GR 5', 1],
  ['7000048109', 'GUARD CHAIN FORMING 01', 1], ['7000048110', 'GUARD, FIRST CHAIN WLDMT', 1],
  ['7000048114', 'NUT, JAM 1-8UNC GR8', 2],
  ['7000048935', 'KIT, PLANETARY SITE GAUGE', 1], ['7000049117', 'SHAFT, STUB DRIVE SIDE', 1],
  ['7000049118', 'SHAFT, STUB IRON SIDE', 1], ['7000049123', 'MNT, SPROCKET MACH', 1],
  ['7000049138', 'STUD, 1-8 UNC 16" LG B7', 10], ['7000049139', 'STUD, 1-8 UNC 14" LG B7', 30],
];

async function seedAcumaticaFixtures() {
  console.log('[seed] Mock Acumatica item/MBOM fixtures (all six Track B statuses)...');
  for (const [itemNumber, description, revision, itemClass, postingClass, uom, stockFlag, activeStatus] of ACUMATICA_ITEMS) {
    await db
      .insert(acumaticaItems)
      .values({ itemNumber, description, revision, itemClass, postingClass, uom, stockFlag, branch: DEFAULT_BRANCH, activeStatus, holdStatus: false, sourceMode: 'MOCK' })
      .onConflictDoUpdate({ target: acumaticaItems.itemNumber, set: { description, revision, itemClass, postingClass, uom, stockFlag, activeStatus } });
  }
  for (const [parentItemNumber, mbomId, mbomRevision, componentItemNumber, quantityPer] of ACUMATICA_MBOMS) {
    await db
      .insert(acumaticaMboms)
      .values({ parentItemNumber, mbomId, branch: DEFAULT_BRANCH, mbomRevision, componentItemNumber, quantityPer: String(quantityPer), uom: 'EA' })
      .onConflictDoUpdate({
        target: [acumaticaMboms.parentItemNumber, acumaticaMboms.branch, acumaticaMboms.mbomId, acumaticaMboms.componentItemNumber],
        set: { mbomRevision, quantityPer: String(quantityPer) },
      });
  }
}

// Injects the real 7000046734 E-BOM (2BB side) into items_current/bom_lines_current, and the real
// M-BOM (Acumatica side) into acumatica_items/acumatica_mboms — this is genuinely real data
// transcribed from the work-order sample files, not synthesized. See docs/data_dictionary.md.
async function seedWo75742() {
  console.log('[seed] Real 7000046734 E/M BOM work-order pair (EBOM Revision Ahead demo)...');
  const wo75742BatchId = 'SAMPLE-WO75742';
  await db
    .insert(importBatches)
    .values({ batchId: wo75742BatchId, sourceExtractId: 'SAMPLE_WO75742', sourceDate: '2026-07-06', status: 'COMPLETE' })
    .onConflictDoNothing();

  await db
    .insert(itemsCurrent)
    .values({
      partNumber: WO75742_PARENT,
      latestBatchId: wo75742BatchId,
      description1: WO75742_PARENT_DESC,
      uom: 'EA',
      itemField12Unknown: WO75742_EBOM_REVISION,
      normalizedKeyHash: 'wo75742-parent',
      firstSeenBatchId: wo75742BatchId,
      lastSeenBatchId: wo75742BatchId,
    })
    .onConflictDoNothing();

  await db
    .insert(acumaticaItems)
    .values({ itemNumber: WO75742_PARENT, description: WO75742_PARENT_DESC, revision: WO75742_MBOM_REVISION, itemClass: 'ASSEMBLY', postingClass: 'WIP', uom: 'EA', stockFlag: true, branch: DEFAULT_BRANCH, activeStatus: 'Active', sourceMode: 'MOCK' })
    .onConflictDoUpdate({ target: acumaticaItems.itemNumber, set: { revision: WO75742_MBOM_REVISION } });

  for (const [itemNumber, description, qty] of WO75742_E_BOM_COMPONENTS) {
    await db
      .insert(itemsCurrent)
      .values({
        partNumber: itemNumber,
        latestBatchId: wo75742BatchId,
        description1: description,
        uom: 'EA',
        normalizedKeyHash: `wo75742-${itemNumber}`,
        firstSeenBatchId: wo75742BatchId,
        lastSeenBatchId: wo75742BatchId,
      })
      .onConflictDoNothing();

    await db
      .insert(bomLinesCurrent)
      .values({
        parentPartNumber: WO75742_PARENT,
        componentPartNumber: itemNumber,
        bomSequence: `WO75742-${itemNumber}`,
        quantityPer: String(qty),
        uom: 'EA',
        latestBatchId: wo75742BatchId,
        firstSeenBatchId: wo75742BatchId,
        lastSeenBatchId: wo75742BatchId,
      })
      .onConflictDoNothing();

    // Every component (including the 6 E-BOM-only lines) is added to acumatica_items, so this parent
    // isolates "EBOM Revision Ahead" cleanly rather than also tripping "Item Blocker".
    await db
      .insert(acumaticaItems)
      .values({ itemNumber, description, revision: 'A', itemClass: 'PURCHASED', postingClass: 'RAW MATERIALS', uom: 'EA', stockFlag: true, branch: DEFAULT_BRANCH, activeStatus: 'Active', sourceMode: 'MOCK' })
      .onConflictDoNothing();
  }

  WO75742_E_BOM_COMPONENTS.forEach(async ([itemNumber, , qty], idx) => {
    if (idx < WO75742_M_BOM_COMPONENT_COUNT) {
      const mQty = itemNumber === WO75742_QTY_MISMATCH_ITEM ? WO75742_QTY_MISMATCH_M_BOM_QTY : qty;
      await db
        .insert(acumaticaMboms)
        .values({ parentItemNumber: WO75742_PARENT, mbomId: `MBOM-${WO75742_PARENT}`, branch: DEFAULT_BRANCH, mbomRevision: WO75742_MBOM_REVISION, componentItemNumber: itemNumber, quantityPer: String(mQty), uom: 'EA' })
        .onConflictDoNothing();
    }
  });
}

// Real depth-2..4 sub-assembly breakdown for the same WO75742 parent, transcribed from
// "7000046734 MULTI LEVEL BOM WO75742.xlsx" (SharePoint, Engineering Bridge folder). The flat
// WO75742_E_BOM_COMPONENTS list above already owns every depth-1 (root-level) line — including its
// own qty-mismatch demo item — so this only adds what that flat export never captured: the real
// sub-assembly structure underneath. Three deliberately-curated gaps for demo purposes: two
// sub-assemblies exist in Acumatica but have no M-BOM there yet, and three leaf parts don't exist in
// Acumatica at all (targets for the "create in Acumatica" flow).
const MULTI_LEVEL_MISSING_MBOM_PARENTS = new Set(['7000011618', '7000043387']);
const MULTI_LEVEL_NOT_IN_ACUMATICA = new Set(['7000012087', '285705', '7000018541']);

async function seedWo75742MultiLevelBom() {
  console.log('[seed] Real 7000046734 multi-level sub-assembly BOM (EBOM Builder tree demo)...');
  const dataPath = path.join(__dirname, 'data', 'wo75742-multilevel-bom.json');
  const { lines } = JSON.parse(readFileSync(dataPath, 'utf8')) as {
    lines: { parentPartNumber: string; componentPartNumber: string; description: string; quantityPer: number; uom: string; depth: number }[];
  };
  const subAssemblyLines = lines.filter((l) => l.depth >= 2);
  const parentsWithChildren = new Set(subAssemblyLines.map((l) => l.parentPartNumber));
  const batchId = 'SAMPLE-WO75742-MULTILEVEL';

  await db
    .insert(importBatches)
    .values({ batchId, sourceExtractId: 'SAMPLE_WO75742_MULTILEVEL', sourceDate: '2026-07-16', status: 'COMPLETE' })
    .onConflictDoNothing();

  for (const line of subAssemblyLines) {
    await db
      .insert(itemsCurrent)
      .values({
        partNumber: line.componentPartNumber,
        latestBatchId: batchId,
        description1: line.description,
        uom: line.uom,
        normalizedKeyHash: `wo75742-ml-${line.componentPartNumber}`,
        firstSeenBatchId: batchId,
        lastSeenBatchId: batchId,
      })
      .onConflictDoNothing();

    await db
      .insert(bomLinesCurrent)
      .values({
        parentPartNumber: line.parentPartNumber,
        componentPartNumber: line.componentPartNumber,
        bomSequence: `WO75742-ML-${line.parentPartNumber}-${line.componentPartNumber}`,
        quantityPer: String(line.quantityPer),
        uom: line.uom,
        latestBatchId: batchId,
        firstSeenBatchId: batchId,
        lastSeenBatchId: batchId,
      })
      .onConflictDoNothing();

    if (!MULTI_LEVEL_NOT_IN_ACUMATICA.has(line.componentPartNumber)) {
      const itemClass = parentsWithChildren.has(line.componentPartNumber) ? 'ASSEMBLY' : 'PURCHASED';
      await db
        .insert(acumaticaItems)
        .values({
          itemNumber: line.componentPartNumber,
          description: line.description,
          revision: 'A',
          itemClass,
          postingClass: itemClass === 'ASSEMBLY' ? 'WIP' : 'RAW MATERIALS',
          uom: line.uom,
          stockFlag: true,
          branch: DEFAULT_BRANCH,
          activeStatus: 'Active',
          holdStatus: false,
          sourceMode: 'MOCK',
        })
        .onConflictDoNothing();
    }

    if (!MULTI_LEVEL_MISSING_MBOM_PARENTS.has(line.parentPartNumber)) {
      await db
        .insert(acumaticaMboms)
        .values({
          parentItemNumber: line.parentPartNumber,
          mbomId: `MBOM-${line.parentPartNumber}`,
          branch: DEFAULT_BRANCH,
          mbomRevision: 'A',
          componentItemNumber: line.componentPartNumber,
          quantityPer: String(line.quantityPer),
          uom: line.uom,
        })
        .onConflictDoNothing();
    }
  }

  // Every sub-assembly parent here (whether it's a depth-1 item already inserted by the flat
  // WO75742_E_BOM_COMPONENTS loop above, or a deeper one this function just inserted) needs its own
  // EBOM revision set to 'A' to match the 'A' M-BOM revision just written — otherwise the sync check
  // compares a null EBOM revision against 'A' and reports every real sub-assembly as a false
  // "Mismatch". Harmless for the two deliberately-missing-M-BOM parents: that branch is decided by
  // "no M-BOM rows at all", never reached the revision comparison.
  const subAssemblyParents = [...new Set(subAssemblyLines.map((l) => l.parentPartNumber))];
  for (const parentPartNumber of subAssemblyParents) {
    await db.update(itemsCurrent).set({ itemField12Unknown: 'A' }).where(eq(itemsCurrent.partNumber, parentPartNumber));
  }
}

// Real Acumatica work centers — live Generic-Inquiry export ("Work Centers 20260726.xlsx", SharePoint)
// covering all 4 real branches (Calgary/1550, Tulsa/455, Midland/465, Greensburg/467). The source
// had 42 rows; the ENGINEERING placeholder (branch 1550, "Default for E-BOM") is deliberately
// excluded here per Chris's Jul 26 review comment flagging it for likely deletion — so this seeds
// the 41 real ones. Standard Cost / capacity / backflush columns from the export are ignored; only
// code, description (-> name), and branch are real fields this build uses.
async function seedWorkCenters() {
  console.log('[seed] Real Acumatica work centers (41 rows, Jul 26 export, 4 branches)...');
  const dataPath = path.join(__dirname, 'data', 'work-centers-20260726.json');
  const rows = JSON.parse(readFileSync(dataPath, 'utf8')) as { code: string; name: string; branch: string }[];

  for (const [index, row] of rows.entries()) {
    // The code's embedded sequence (e.g. CAL10WELDFAB -> 10) is the real display order; index is
    // only a fallback for the rare code without one.
    const sortOrder = deriveWorkCenterSortOrder(row.code) ?? index;
    await db
      .insert(workCenters)
      .values({ branch: row.branch, code: row.code, name: row.name, sortOrder, createdBy: 'seed-script' })
      .onConflictDoUpdate({
        target: [workCenters.branch, workCenters.name],
        set: { code: row.code, sortOrder },
      });
  }
}

async function main() {
  const adapter = new FlatFileAdapter(DATA_DIR);
  const batches = await adapter.listAvailableBatches();
  console.log(`[seed] Ingesting ${batches.length} real daily batches...`);
  for (const { batchId } of batches) {
    const report = await runIngestion(db, adapter, batchId);
    console.log(`[seed]   ${batchId}: ${report.itemCount} items, ${report.bomCount} BOM lines`);
  }

  console.log('[seed] Computing Bronze-comparison item/BOM delta status for every batch (drives Track A candidacy)...');
  const bronze = await MockBronzeAdapter.buildFromDataLake(adapter);
  for (const { batchId } of batches) {
    await computeItemDelta(db, batchId, bronze);
    await computeBomDelta(db, batchId);
  }

  await seedWo75742();
  await seedWo75742MultiLevelBom();
  await seedWorkCenters();
  await seedBranch455Sample();
  await seedRolesAndUsers();
  await seedFieldMappingConfig();
  await seedAcumaticaFixtures();

  console.log('[seed] Done.');
  await pool.end();
}

main().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
