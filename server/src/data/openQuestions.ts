// Single source of truth for every unconfirmed integration detail (prompt-new.md §3) plus every
// assumption made during this build. Rendered as a real UI checklist on the Admin dashboard (per
// §9's "a visible checklist rather than a buried doc") and mirrored into docs/open_questions.md for
// anyone reading the repo without running the app. Keep the two in sync when editing.
export interface OpenQuestion {
  id: string;
  area: string;
  question: string;
  currentAssumption: string;
  status: 'unresolved' | 'assumption-documented';
}

export const OPEN_QUESTIONS: OpenQuestion[] = [
  {
    id: 'data-lake-access',
    area: 'Data lake access',
    question: 'Is the AWS data lake queried via S3 flat-file exports, Athena/Glue tables, an RDS mirror, or an API layer?',
    currentAssumption: 'Assumed S3-delivered flat files matching the real sample format (data/raw/week/), isolated behind DataLakeAdapter so swapping to an Athena/Glue-backed adapter later touches nothing but bootstrap.ts.',
    status: 'assumption-documented',
  },
  {
    id: 'direct-2bb-flow',
    area: 'Data lake access',
    question: 'When will the direct 2BB-to-Bridge flow (preserving all source columns) replace the current filtered daily export?',
    currentAssumption: 'Unconfirmed — building against the current filtered export; the adapter interface is designed so a richer feed slots in without touching Track A/B logic.',
    status: 'unresolved',
  },
  {
    id: 'refresh-cadence',
    area: 'Refresh cadence',
    question: 'Is the data lake updated via CDC/change feed or periodic snapshots, and will the confirmed monthly Bronze refresh cadence increase?',
    currentAssumption: 'Built the delta-detection path (diff each batch against last-seen state) since it works either way; a true change feed would be a pure optimization on top.',
    status: 'unresolved',
  },
  {
    id: 'acumatica-api-contract',
    area: 'Acumatica API',
    question: 'Base URL/environment, auth mechanism, and exact Stock Item/BOM endpoint contracts for the real Acumatica API.',
    currentAssumption: 'ApiAcumaticaAdapter is a stub (throws NotImplementedError). MockAcumaticaAdapter is this build’s real, working implementation. A real Stock_Item import template was found in SharePoint (10 Functions/Engineering/valid imports/Stock_Item.xlsx) with partial fields visible (Item Status, Item Class Type, Is a Kit, Valuation Method, Tax Category, Posting Class, Lot/Serial Class, Country Of Origin) — not yet fully incorporated into field_mapping_config.',
    status: 'unresolved',
  },
  {
    id: 'branch-list',
    area: 'Branches',
    question: 'Real branch/site list (Calgary, Tulsa, etc.) and which branches apply to which items.',
    currentAssumption: 'Branch defaults to “1550” everywhere (the one real value observed in the WO75742 BOM sample) — stored as free text, not a foreign-keyed branches table.',
    status: 'assumption-documented',
  },
  {
    id: 'sso-provider',
    area: 'Auth',
    question: 'User/role list and auth provider — will SSO be Azure AD/Entra ID (likely, given this is a Microsoft/SharePoint shop)?',
    currentAssumption: 'AzureAdProvider is a stub. DevFixedUserProvider (header/session-based, no password) is this build’s working implementation, behind the same AuthProvider interface.',
    status: 'unresolved',
  },
  {
    id: 'attribution-fields',
    area: 'Attribution / traceability',
    question: 'Which field reliably identifies Serva- vs. SGS-created parts? What do Item fields 6 and 12 and the final BOM field actually mean?',
    currentAssumption: 'No daily field or Bronze field contains an explicit SERVA/SGS token — attribution defaults to UNKNOWN everywhere (a real, confirmed finding, not a gap in this build). Fields 6/12 are preserved and displayed as "unknown" rather than assigned a guessed business meaning.',
    status: 'assumption-documented',
  },
  {
    id: 'last-user-semantics',
    area: 'Attribution / traceability',
    question: 'Does the 2BB `last_user`/`luser` field reflect creation/edit, or does it also update on mere view? (explicit Jul 16 meeting action item, still open)',
    currentAssumption: 'Not relied upon for any automated logic in this build — attribution stays UNKNOWN rather than guessing from this field.',
    status: 'unresolved',
  },
  {
    id: 'action-field',
    area: 'Data quality',
    question: '"Action" field appears to default to "title" when missing in the current export — is this a real business rule or a stopgap?',
    currentAssumption: 'Not encoded as a rule anywhere in this build.',
    status: 'unresolved',
  },
  {
    id: 'item-key-uniqueness',
    area: 'Data model',
    question: 'What is the real item business key when `ps.pn` (part number) is not unique? (20 real cases found in the analyzed sample)',
    currentAssumption: 'items_current.part_number has no plain unique constraint — only a partial unique index for the non-ambiguous case — so the schema doesn’t silently assume uniqueness. AMBIGUOUS_MATCH is a first-class delta status.',
    status: 'assumption-documented',
  },
  {
    id: 'bom-cycles',
    area: 'BOM structure',
    question: 'Real Bronze hierarchy data contains actual cycles (120 occurrences across 8 roots) — how should these be resolved?',
    currentAssumption: 'Import sequencing (services/importSequencing.ts) detects cycles via topological sort and quarantines only the affected root(s) into bom_cycle_detections, surfaced as "Validation or Import Failed" in Track B, rather than blocking the whole import or looping.',
    status: 'assumption-documented',
  },
  {
    id: 'zero-qty-bom-lines',
    area: 'BOM structure',
    question: 'What does a zero BOM quantity mean in both the daily feed and Bronze — placeholder, inactive/cancelled line, or a data-quality problem?',
    currentAssumption: 'Treated as a flag (is_zero_qty), never a rejection or an implied deletion — surfaced as "Validation or Import Failed" in Track B.',
    status: 'assumption-documented',
  },
  {
    id: 'uat-phase',
    area: 'Delivery plan',
    question: 'UAT against a real Acumatica sandbox (prompt-new.md §12 step 7).',
    currentAssumption: 'Not attempted in this build — cannot run against a real Acumatica sandbox without credentials, and the brief explicitly says not to skip ahead to this step with Section 3 items still unresolved.',
    status: 'unresolved',
  },
  {
    id: 'sjs-server-filtering',
    area: 'Item filtering',
    question: 'Which SJS-updated parts (Jul 27 call: seat pump, power/fluid designs) must still flow through to Server, vs. being filtered out by default? Rule explicitly flagged as not yet agreed on that same call.',
    currentAssumption: 'Not built in this round — attribution (Serva vs. SJS) is never actually computed today (attribution_status stays UNKNOWN everywhere, see the attribution-fields question above), and building a filter on top of both an unresolved rule and a non-functional signal would just be guessing.',
    status: 'unresolved',
  },
  {
    id: 'revision-disposition-notify-config',
    area: 'Revision handling',
    question: 'Should "configurable notifications" on a revision disposition (No Impact / Use Up Stock / Scrap / Send for Rework) be a persistent admin-set default per disposition type, or chosen ad hoc by the reviewer each time?',
    currentAssumption: 'Built as ad hoc per-decision role selection (a notifyRoles checkbox group on the decision form itself) — there is no other persistent notification-rules config table in this build (field_mapping_config is the only config-driven table, and it is for field mapping, not notifications).',
    status: 'assumption-documented',
  },
  {
    id: 'sales-role-scope',
    area: 'Roles / permissions',
    question: 'What should the Sales role actually be able to see/do in this app, beyond being a notification target for revision dispositions (Jul 27 call: "notify manufacturing and/or sales")?',
    currentAssumption: 'Added as a notification-target-only stub — a real role/user exists and can read its own notifications, but has no dedicated pages, nav items, or other permissions.',
    status: 'unresolved',
  },
];
