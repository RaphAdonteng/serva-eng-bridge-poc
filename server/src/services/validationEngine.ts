// Config-driven field-mapping/validation layer (prompt-new.md §7). Rules live in the
// field_mapping_config table (admin-editable at runtime, no deploy needed — see db/schema.ts comment)
// rather than hardcoded, so the team can correct field mappings/required-field rules as CLA/Acumatica
// specifics are confirmed (docs/open_questions.md).
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { fieldMappingConfig, itemsCurrent, itemOverrides } from '../db/schema.js';

export interface ValidationResult {
  targetField: string;
  sourceField: string | null;
  status: 'pass' | 'fail' | 'missing';
  value: unknown;
  requirementLevel: 'hard_required' | 'soft_required' | 'optional';
}

export interface ValidationOutcome {
  results: ValidationResult[];
  canApprove: boolean;
  canDeferOrClarify: boolean; // always true — Approve is the only decision a missing hard-required field blocks
  row: Record<string, unknown>;
}

function fullDescription(row: { description1: string | null; description2: string | null; description3: string | null }): string {
  return [row.description1, row.description2, row.description3].filter((s) => s && s.length > 0).join(' ');
}

// Only what deriveCandidateFields() below actually populates for ITEM candidates.
function readSourceValue(candidate: Record<string, unknown>, sourceField: string): unknown {
  return candidate[sourceField];
}

export async function validateRecord(
  db: Database,
  entityType: 'ITEM' | 'MBOM',
  candidate: Record<string, unknown>,
): Promise<ValidationOutcome> {
  const configRows = await db.select().from(fieldMappingConfig).where(eq(fieldMappingConfig.entityType, entityType));
  const results: ValidationResult[] = [];
  const row: Record<string, unknown> = {};

  for (const config of configRows) {
    if (!config.active) continue;
    const requirementLevel = config.requirementLevel as ValidationResult['requirementLevel'];
    const rawValue = config.sourceField ? readSourceValue(candidate, config.sourceField) : undefined;
    const hasSourceValue = rawValue !== undefined && rawValue !== null && String(rawValue).trim() !== '';

    let status: ValidationResult['status'];
    let value: unknown;

    if (hasSourceValue) {
      status = 'pass';
      value = rawValue;
    } else if (config.defaultValue !== null) {
      status = 'pass'; // defaulted — a low-risk field the source doesn't supply
      value = config.defaultValue;
    } else {
      status = requirementLevel === 'hard_required' ? 'missing' : 'missing';
      value = null;
    }

    results.push({ targetField: config.targetField, sourceField: config.sourceField, status, value, requirementLevel });
    row[config.targetField] = value;
  }

  const canApprove = !results.some((r) => r.requirementLevel === 'hard_required' && r.status !== 'pass');

  return { results, canApprove, canDeferOrClarify: true, row };
}

// Builds the candidate field set for an ITEM record from items_current, matching the source-field
// names referenced by the seeded field_mapping_config rows (part_number, full_description, uom).
// Engineer-entered item_overrides win when present, so Approve/export/the edit form all validate
// against the same effective record.
export async function buildItemCandidate(db: Database, partNumber: string): Promise<Record<string, unknown> | null> {
  const [item] = await db.select().from(itemsCurrent).where(eq(itemsCurrent.partNumber, partNumber));
  if (!item) return null;
  const [override] = await db.select().from(itemOverrides).where(eq(itemOverrides.partNumber, partNumber));
  return {
    part_number: item.partNumber,
    full_description: override?.description ?? fullDescription(item),
    uom: override?.uom ?? item.uom,
  };
}
