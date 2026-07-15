// Builds the mock "current Acumatica state" (prompt.md Section 7) from a curated subset of the real
// 2BB sample data, plus the real 7000046734 E/M BOM work-order pair for Track B.
//
// Deliberately covers, per Section 7:
//   - items that already exist and match cleanly                -> In Sync            (B01-26-065)
//   - items that exist but with a stale revision / description   -> conflict           (X04-49-809, B11-61-242)
//   - parent items with no MBOM at all                            -> MBOM Missing       (B11-61-242)
//   - EBOM lines referencing a component absent from mock Acumatica -> Item Blocker     (B01-26-069 -> B01-26-071)
//   - a naturally-occurring qty_per = 0.00 line simulating an import validation failure -> Validation or Import Failed (B11-61-246)
//   - the real 7000046734 E-BOM vs M-BOM sample                   -> EBOM Revision Ahead
//
// "Manually Deferred" is not seeded here — it only ever results from a reviewer action recorded in
// audit_log (see trackB.js), so any parent can become "Manually Deferred" through the UI.
//
// Every item_number/description pulled from data/raw/ is real; placeholder descriptions are used only
// where a component appears on a BOM line but has no corresponding row in the ~473-row Item extract
// sample (documented in docs/data_dictionary.md).
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_BRANCH = '1550';
const MOCK_DIR = path.join(__dirname, '..', 'data', 'mock_acumatica');

function placeholderDesc(itemNumber) {
  return `Component ${itemNumber} (no 2BB item-master record in sample)`;
}

// [item_number, description, revision, item_class, posting_class, uom, stock_type, active_status]
const ACUMATICA_ITEMS = [
  // --- In Sync demo: B01-26-065 platform assembly + its 2 children, all matching 2BB exactly ---
  ['B01-26-065', 'PLATFORM ASSEMBLY', 'A', 'FINISHED GOOD', 'FINISHED GOODS', 'EA', 'Stock', 'Active'],
  ['B01-26-066', 'PLATFORM ASSEMBLY I', 'A', 'SUBASSEMBLY', 'WIP', 'EA', 'Stock', 'Active'],
  ['B01-26-069', 'PLATFORM ASSEMBLY II', 'A', 'SUBASSEMBLY', 'WIP', 'EA', 'Stock', 'Active'],
  // B01-26-071 intentionally OMITTED -> drives "Item Blocker" for parent B01-26-069's own MBOM below

  // --- MBOM Missing demo: B11-61-242 and all 8 children present in Acumatica, but no MBOM at all ---
  ['B11-61-242', 'REFORM,B01-00-300(W2307276.001)', 'A', 'ASSEMBLY', 'WIP', 'EA', 'Stock', 'Active'],
  ['B11-61-243', placeholderDesc('B11-61-243'), 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active'],
  ['B11-61-247', placeholderDesc('B11-61-247'), 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active'],
  ['X04-49-809', 'SKID,PCSE-622B DOUBLE PUMP CEMENTING SKID(B01-00-496) -- STALE ACUMATICA DESCRIPTION', 'PRIOR', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active'],
  ['B11-61-246', 'Component B11-61-246 (also used as its own parent below)', 'A', 'ASSEMBLY', 'WIP', 'EA', 'Stock', 'Active'],
  ['B11-61-244', placeholderDesc('B11-61-244'), 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active'],
  ['B01-17-659', placeholderDesc('B01-17-659'), 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active'],
  ['B11-61-245', placeholderDesc('B11-61-245'), 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active'],
  ['X04-49-810', placeholderDesc('X04-49-810'), 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active'],

  // --- Validation or Import Failed demo: B11-61-246 (parent) -> X04-09-195, B11-61-253 ---
  // B11-61-246 also appears above as a component of B11-61-242; reused here as its own parent, matching
  // the real 2BB data where the same item can be both a subassembly and a top-level parent.
  ['X04-09-195', placeholderDesc('X04-09-195'), 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active'],
  ['B11-61-253', 'LIST,SURGE TANK,2CM,ASSY,MODEL:ST-70A', 'A', 'ASSEMBLY', 'WIP', 'EA', 'Stock', 'Active'],
];

// [parent_item, branch, mbom_id, mbom_revision, component_item, qty_per, uom, line_ref]
const ACUMATICA_MBOMS = [
  // In Sync: revisions and quantities match the 2BB EBOM lines exactly
  ['B01-26-065', DEFAULT_BRANCH, 'MBOM-B01-26-065', 'A', 'B01-26-066', 1.0, 'EA', '0001'],
  ['B01-26-065', DEFAULT_BRANCH, 'MBOM-B01-26-065', 'A', 'B01-26-069', 1.0, 'EA', '0002'],

  // Item Blocker: B01-26-069's own MBOM references B01-26-071, which was never added to acumatica_item
  ['B01-26-069', DEFAULT_BRANCH, 'MBOM-B01-26-069', 'A', 'B01-26-071', 1.0, 'EA', '0001'],

  // Validation or Import Failed: matches 2BB on paper, but the 2BB EBOM line to B11-61-253 carries a
  // suspicious qty_per = 0.00 (a real value from the sample data) — treated as a simulated Acumatica
  // import validation failure since there is no real Acumatica import engine to fail against.
  ['B11-61-246', DEFAULT_BRANCH, 'MBOM-B11-61-246', 'A', 'X04-09-195', 1.0, 'EA', '0002'],
  ['B11-61-246', DEFAULT_BRANCH, 'MBOM-B11-61-246', 'A', 'B11-61-253', 0.0, 'EA', '0001'],

  // B11-61-242 (MBOM Missing) intentionally has NO rows here.
];

// The 7000046734 E-BOM (2BB side) vs M-BOM (mock Acumatica side) sample, transcribed from
// data/raw/7000046734_E_BOM_WO75742_raw_extract.txt / _M_BOM_..._raw_extract.txt.
// [item_number, description, qty_per] — component list, in file order.
const WO75742_E_BOM_COMPONENTS = [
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
  // EBOM-only additions the M-BOM has not yet picked up (drives "EBOM Revision Ahead"):
  ['7000048935', 'KIT, PLANETARY SITE GAUGE', 1], ['7000049117', 'SHAFT, STUB DRIVE SIDE', 1],
  ['7000049118', 'SHAFT, STUB IRON SIDE', 1], ['7000049123', 'MNT, SPROCKET MACH', 1],
  ['7000049138', 'STUD, 1-8 UNC 16" LG B7', 10], ['7000049139', 'STUD, 1-8 UNC 14" LG B7', 30],
];

const WO75742_PARENT = '7000046734';
const WO75742_PARENT_DESC = 'REEL, STORAGE ASSEMBLY (SAMPLE WORK ORDER WO75742)';
const WO75742_EBOM_REVISION = 'R2'; // 2BB side — newer
const WO75742_MBOM_REVISION = 'R1'; // mock Acumatica side — stale
// M-BOM only goes through 7000048114; the remaining 6 lines (7000048935 onward) are EBOM-only.
// Derived from the component list itself rather than a hand-counted literal, to avoid drift.
const WO75742_M_BOM_COMPONENT_COUNT = WO75742_E_BOM_COMPONENTS.findIndex(([itemNumber]) => itemNumber === '7000048935');
const WO75742_QTY_MISMATCH_ITEM = '7000043343';
const WO75742_QTY_MISMATCH_M_BOM_QTY = 4; // E BOM has qty 1 for this item; M BOM has 4

function buildMockAcumatica(db) {
  const upsertItem = db.prepare(`
    INSERT INTO acumatica_item (item_number, description, revision, item_class, posting_class, uom, stock_type, active_status, branch)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(item_number) DO UPDATE SET
      description = excluded.description, revision = excluded.revision, item_class = excluded.item_class,
      posting_class = excluded.posting_class, uom = excluded.uom, stock_type = excluded.stock_type,
      active_status = excluded.active_status, branch = excluded.branch
  `);
  const upsertMbom = db.prepare(`
    INSERT INTO acumatica_mbom (parent_item, branch, mbom_id, mbom_revision, component_item, qty_per, uom, line_ref)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(parent_item, branch, mbom_id, component_item) DO UPDATE SET
      mbom_revision = excluded.mbom_revision, qty_per = excluded.qty_per, uom = excluded.uom, line_ref = excluded.line_ref
  `);
  const upsertStagingItem = db.prepare(`
    INSERT INTO staging_item (item_number, description, status_code, uom, revision, source_system, batch_id, line_seq, export_date, raw_line)
    VALUES (?, ?, 'C', 'EA', ?, 'SAMPLE_WO75742', 'WO75742', 0, '07/06/2026', '(from xlsx work-order sample, not the flat 2BB extract)')
    ON CONFLICT(item_number) DO NOTHING
  `);
  const upsertBomLine = db.prepare(`
    INSERT INTO staging_bom_line (parent_item, child_item, bom_line_no, qty_per, uom, line_ref, source_system, batch_id, line_seq, export_date, suspicious_qty, raw_line)
    VALUES (?, ?, ?, ?, 'EA', ?, 'SAMPLE_WO75742', 'WO75742', ?, '07/06/2026', 0, '(from xlsx work-order sample, not the flat 2BB extract)')
    ON CONFLICT(parent_item, bom_line_no) DO UPDATE SET
      child_item = excluded.child_item, qty_per = excluded.qty_per, line_ref = excluded.line_ref
  `);

  db.exec('BEGIN');
  try {
    for (const [itemNumber, description, revision, itemClass, postingClass, uom, stockType, activeStatus] of ACUMATICA_ITEMS) {
      upsertItem.run(itemNumber, description, revision, itemClass, postingClass, uom, stockType, activeStatus, DEFAULT_BRANCH);
    }
    for (const [parentItem, branch, mbomId, mbomRevision, componentItem, qtyPer, uom, lineRef] of ACUMATICA_MBOMS) {
      upsertMbom.run(parentItem, branch, mbomId, mbomRevision, componentItem, qtyPer, uom, lineRef);
    }

    // --- 7000046734 (work order WO75742) sample: EBOM side goes into staging_bom_line/staging_item,
    // MBOM side goes into acumatica_item/acumatica_mbom, exactly as they would from real extracts ---
    upsertStagingItem.run(WO75742_PARENT, WO75742_PARENT_DESC, WO75742_EBOM_REVISION);
    upsertItem.run(WO75742_PARENT, WO75742_PARENT_DESC, WO75742_MBOM_REVISION, 'ASSEMBLY', 'WIP', 'EA', 'Stock', 'Active', DEFAULT_BRANCH);

    WO75742_E_BOM_COMPONENTS.forEach(([itemNumber, description, qty], idx) => {
      upsertStagingItem.run(itemNumber, description, 'A');
      upsertBomLine.run(WO75742_PARENT, itemNumber, `WO75742-${idx + 1}`, qty, `WO75742-${idx + 1}`, idx + 1);

      // Every component (including the 6 EBOM-only lines beyond WO75742_M_BOM_COMPONENT_COUNT) is
      // added to acumatica_item, so this parent isolates "EBOM Revision Ahead" cleanly rather than
      // also tripping "Item Blocker" just because the M-BOM hasn't picked up the newest lines yet.
      upsertItem.run(itemNumber, description, 'A', 'PURCHASED', 'RAW MATERIALS', 'EA', 'Stock', 'Active', DEFAULT_BRANCH);

      if (idx < WO75742_M_BOM_COMPONENT_COUNT) {
        const mBomQty = itemNumber === WO75742_QTY_MISMATCH_ITEM ? WO75742_QTY_MISMATCH_M_BOM_QTY : qty;
        upsertMbom.run(WO75742_PARENT, DEFAULT_BRANCH, `MBOM-${WO75742_PARENT}`, WO75742_MBOM_REVISION, itemNumber, mBomQty, 'EA', `WO75742-${idx + 1}`);
      }
    });

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  writeMockCsvFiles(db);
}

function csvEscape(value) {
  const s = String(value ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function writeMockCsvFiles(db) {
  fs.mkdirSync(MOCK_DIR, { recursive: true });

  const items = db.prepare('SELECT * FROM acumatica_item ORDER BY item_number').all();
  const itemHeader = ['item_number', 'description', 'revision', 'item_class', 'posting_class', 'uom', 'stock_type', 'active_status', 'branch'];
  const itemRows = [itemHeader.join(',')];
  for (const row of items) {
    itemRows.push(itemHeader.map((h) => csvEscape(row[h])).join(','));
  }
  fs.writeFileSync(path.join(MOCK_DIR, 'items.csv'), itemRows.join('\n') + '\n');

  const mboms = db.prepare('SELECT * FROM acumatica_mbom ORDER BY parent_item, mbom_id, component_item').all();
  const mbomHeader = ['parent_item', 'branch', 'mbom_id', 'mbom_revision', 'component_item', 'qty_per', 'uom', 'line_ref'];
  const mbomRows = [mbomHeader.join(',')];
  for (const row of mboms) {
    mbomRows.push(mbomHeader.map((h) => csvEscape(row[h])).join(','));
  }
  fs.writeFileSync(path.join(MOCK_DIR, 'mboms.csv'), mbomRows.join('\n') + '\n');
}

module.exports = {
  buildMockAcumatica,
  DEFAULT_BRANCH,
  WO75742_PARENT,
};
