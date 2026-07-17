# Serva Engineering Bridge

A working build of the Serva Engineering Bridge: moving engineering item and BOM data from the
legacy PLM ("2BB") into ERP ("Acumatica") through a role-based, reviewer-controlled workflow, with
real multi-day delta detection against a simulated Bronze reference layer. See `prompt-new.md` for
the full build brief (supersedes `prompt.md`, the earlier POC brief).

There is **no live connection to 2BB, AWS Bronze/Athena, Azure AD, or the real Acumatica API** —
all are simulated behind swappable adapter interfaces. See `docs/open_questions.md` for exactly
what's stubbed vs. real, and `docs/data_dictionary.md` for the real file formats and schema this
build is based on.

## Stack

- **Backend**: TypeScript, Express, Drizzle ORM, PostgreSQL 16 (via Docker Compose)
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Radix UI primitives, TanStack Query, React Router, Recharts

## Requirements

- Node.js 20+
- Docker (for local Postgres)

## Run it

```bash
npm run setup   # installs deps, starts Postgres, runs migrations, seeds demo data
npm run dev     # starts the API server (:4000) and the Vite dev server (:5173) together
```

Then open **http://localhost:5173** and pick a dev role (Engineer / Manufacturer / Admin) — this
build's auth is a header/session-based dev stand-in (`DevFixedUserProvider`), not real SSO.

To replay the real week-of-data delta detection independently:

```bash
npm run replay:week
```

See `docs/replay_week_output.md` for a captured real run's output.

To reset the database and reseed from scratch:

```bash
npm run db:down && npm run db:up && npm run db:migrate && npm run db:seed
```

## Project layout

```
docker-compose.yml       # local Postgres 16 only
package.json             # root workspace orchestration (server + web)
server/                  # Express + Drizzle API
  src/db/                # schema, migrations, seed script
  src/adapters/          # DataLakeAdapter, BronzeAdapter, AcumaticaAdapter, AuthProvider (+ mocks/stubs)
  src/services/          # delta detection, Track A/B logic, validation, import sequencing/execution
  src/routes/            # Express route handlers
web/                     # React + Vite frontend
  src/design-system/     # status tokens, chart colors
  src/pages/             # dashboards, Track A/B queues + detail slide-overs, admin config
  src/lib/                # React Query hooks per API resource
data/raw/week/           # 8 real daily 2BB extracts (2026-07-05–2026-07-12)
docs/                    # data dictionary, open questions, real sample-data guides
```

## Demo walkthrough

A fresh `npm run setup` reproduces this exactly.

### Engineer — Item Review (Track A)

Log in as **Engineer (Dev)**. The dashboard shows live KPIs (pending / approved / aging / failed
imports) computed from real delta-classified items. Open **Item Review**:

- The candidate queue is OR-based inclusion logic against real Bronze delta status — not a blind
  dump of the daily extract. Filter by item number or description.
- Click **Decide** on any row to expand an inline decision form: **Approve**, **Reject**, **Defer**
  (requires a follow-up date), **Needs Clarification** (requires an owner/question), or **Promote
  Exception** (requires a reason) — server-side validation re-checks hard-required fields on
  Approve regardless of what the client already checked.
- **Manual Lookup / Exception Promotion**: look up any item not on the candidate list, see why it
  was excluded, and promote it with an override reason.

### Manufacturer — EBOM/MBOM Alignment (Track B)

Log in as **Manufacturer (Dev)**. The dashboard shows sync-status breakdown and blocker counts.
Open **EBOM/MBOM Alignment** — all six sync statuses are reachable via the filter chips:

1. **In Sync** — `B01-26-065`: matches the mock Acumatica MBOM exactly.
2. **MBOM Missing** — an item exists in Acumatica but has no MBOM yet.
3. **EBOM Revision Ahead** — the real `7000046734` (WO75742) work-order pair: a genuine quantity
   mismatch on component `7000043343` (qty 1 in the E-BOM vs. qty 4 in the M-BOM), plus 6 E-BOM
   lines the M-BOM hasn't picked up yet.
4. **Item Blocker** — `B11-61-244`: its MBOM references a component missing from Acumatica.
5. **Validation or Import Failed** — a real EBOM line with `qty_per = 0.00`, or a BOM cycle
   quarantined by import sequencing.
6. **Manually Deferred** — click **View** on any parent, enter a reason and follow-up date, click
   **Manually Defer**; **Resume Review** reverts it to the computed status.

Click **View** on any row to open the routed line-diff slide-over (bookmarkable, back-button-safe).
Note: an item only appears here once Engineering has approved it in Track A — this is a deliberate
visibility gate, not a bug (see `server/src/services/trackB.ts`).

### Admin

Log in as **Admin (Dev)**. The combined dashboard shows ingestion/import health across both
tracks, plus the **open questions checklist** rendered as real UI rows (mirrors
`docs/open_questions.md`). **Configuration** exposes the field-mapping/validation rules
(`hard_required` / `soft_required` / `optional` per target field) as an editable table — changes
take effect immediately, no redeploy.

## Known limitations

See `docs/open_questions.md` for the full list. Explicitly out of scope this pass: real Azure
AD/OIDC, a real Acumatica sandbox connection, a real Athena/Glue Bronze adapter, full dark-theme
visual QA, a formal accessibility audit, and UAT against a real Acumatica sandbox.

The Track A candidate/excluded queue endpoints classify every item server-side on each request
(no materialized queue table) — against the full ~2,900-item real dataset this takes several
seconds. Acceptable for this build's scale; would need pagination pushed into the query or a
materialized queue for a much larger corpus.
