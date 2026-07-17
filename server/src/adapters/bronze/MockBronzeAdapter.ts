// Mock Bronze adapter — no real Athena/Glue access is available in this build (docs/open_questions.md).
// Seeded from the actual daily 2BB extract content itself: for each part number, the latest observed
// description/UoM across the sample week is used as the basis for a simulated Bronze row, then
// deterministically perturbed so the mix of delta outcomes roughly matches the real ratios reported in
// docs/serva_2bb_bronze_delta_analysis_guide.md (NEW ~45%, UNCHANGED ~39%, FORMAT_ONLY ~3%,
// CHANGED_REVIEW ~11.5%, AMBIGUOUS_MATCH ~0.7%). Company attribution is always UNKNOWN, matching the
// real finding that no tested record contained explicit SERVA/SGS evidence.
import type { DataLakeAdapter, RawItemRow } from '../dataLake/DataLakeAdapter.js';
import type { BronzeAdapter, BronzeItemRecord } from './BronzeAdapter.js';

function stableHash(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function fullDescription(row: Pick<RawItemRow, 'description1' | 'description2' | 'description3'>): string {
  return [row.description1, row.description2, row.description3].filter((s) => s && s.length > 0).join(' ');
}

type Bucket = 'NEW' | 'UNCHANGED' | 'FORMAT_ONLY' | 'CHANGED_REVIEW' | 'AMBIGUOUS_MATCH';

function bucketFor(partNumber: string): Bucket {
  const n = stableHash(partNumber) % 1000;
  if (n < 450) return 'NEW';
  if (n < 840) return 'UNCHANGED';
  if (n < 870) return 'FORMAT_ONLY';
  if (n < 985) return 'CHANGED_REVIEW';
  return 'AMBIGUOUS_MATCH';
}

export class MockBronzeAdapter implements BronzeAdapter {
  private constructor(private readonly seed: Map<string, BronzeItemRecord[]>) {}

  static async buildFromDataLake(adapter: DataLakeAdapter): Promise<MockBronzeAdapter> {
    const batches = await adapter.listAvailableBatches();
    const latestByPart = new Map<string, RawItemRow>();
    for (const { batchId } of batches) {
      const rows = await adapter.fetchItemBatch(batchId);
      for (const row of rows) {
        latestByPart.set(row.partNumber, row); // later batches overwrite — "latest wins"
      }
    }

    const seed = new Map<string, BronzeItemRecord[]>();
    for (const [partNumber, row] of latestByPart) {
      const bucket = bucketFor(partNumber);
      if (bucket === 'NEW') continue; // no Bronze row at all

      const description = fullDescription(row);
      const base: BronzeItemRecord = {
        bronzePn: partNumber,
        bronzePa: null,
        revision: row.itemField12Unknown || null,
        revisionDate: null,
        ed: description,
        engDescription: description,
        status: 'ACTIVE',
        approvedBy: null,
        approvedDate: null,
        luser: null,
        ownerRaw: null,
        originRaw: null,
        sourceCompany: 'UNKNOWN',
        companyEvidence: 'No explicit SERVA/SGS token found in origin/owner/last_user (per docs/serva_2bb_bronze_delta_analysis_guide.md).',
        engineeringGroup: null,
        uom: row.uom,
      };

      if (bucket === 'UNCHANGED') {
        seed.set(partNumber, [base]);
      } else if (bucket === 'FORMAT_ONLY') {
        seed.set(partNumber, [{ ...base, ed: description.toLowerCase().replace(/\s+/g, '  '), engDescription: description.toLowerCase() }]);
      } else if (bucket === 'CHANGED_REVIEW') {
        seed.set(partNumber, [{ ...base, ed: `${description} (Bronze revision differs)`, uom: row.uom === 'EA' ? 'PC' : row.uom }]);
      } else if (bucket === 'AMBIGUOUS_MATCH') {
        seed.set(partNumber, [
          base,
          { ...base, ed: `${description} (ALT)`, bronzePa: 'ALT', status: 'PENDING' },
        ]);
      }
    }

    return new MockBronzeAdapter(seed);
  }

  async fetchItemByPartNumber(partNumber: string): Promise<BronzeItemRecord[]> {
    return this.seed.get(partNumber) ?? [];
  }
}
