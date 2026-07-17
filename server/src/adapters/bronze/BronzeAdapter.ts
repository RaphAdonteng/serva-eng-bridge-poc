// Adapter interface for the AWS Bronze layer (Athena/Glue, per docs/serva_2bb_bronze_delta_analysis_guide.md).
// Bronze is queried live, never mirrored locally (see server/src/db/schema.ts bronzeReferenceSnapshot
// comment) — it's Athena-backed and, per the Jul 16 meeting, only refreshed monthly today.
export interface BronzeItemRecord {
  bronzePn: string;
  bronzePa: string | null;
  revision: string | null;
  revisionDate: string | null;
  ed: string | null; // engineering description — provisional canonical description field
  engDescription: string | null;
  status: string | null;
  approvedBy: string | null;
  approvedDate: string | null;
  luser: string | null;
  ownerRaw: string | null;
  originRaw: string | null;
  sourceCompany: string | null; // SERVA | SGS | UNKNOWN — UNKNOWN unless explicit evidence exists
  companyEvidence: string | null;
  engineeringGroup: string | null;
  uom: string | null;
}

export interface BronzeAdapter {
  // Returns every Bronze ps row matching this part number — zero, one, or (rarely) multiple, since
  // ps.pn is not always unique (20 real cases found in the analyzed sample).
  fetchItemByPartNumber(partNumber: string): Promise<BronzeItemRecord[]>;
}
