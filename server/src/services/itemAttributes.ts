// Section 3 field set (item-bridge-poc-revision-plan.md) — Acumatica-side item attributes layered
// on top of the pristine 2BB-sourced items_current record, same pattern as item_overrides.
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { itemAcumaticaAttributes } from '../db/schema.js';

export const VALUATION_METHODS = ['Average', 'Specific'] as const;

export interface DerivedDefaults {
  itemClass: string;
  lotSerialClass: string;
}

// Placeholder rule (item-bridge-poc-revision-plan.md §6 open question) — always user-overridable.
export function deriveDefaults(valuationMethod: string | undefined): DerivedDefaults {
  if (valuationMethod === 'Specific') return { itemClass: 'Serialized Stock Item', lotSerialClass: 'Serial Numbered' };
  return { itemClass: 'Standard Stock Item', lotSerialClass: 'Not Tracked' };
}

export async function getItemAttributes(db: Database, partNumber: string) {
  const [row] = await db.select().from(itemAcumaticaAttributes).where(eq(itemAcumaticaAttributes.partNumber, partNumber));
  return row ?? null;
}

export interface ItemAttributesInput {
  itemClass?: string;
  postingClass?: string;
  type?: string;
  isKit?: boolean;
  valuationMethod?: string;
  taxCategory?: string;
  lotSerialClass?: string;
  baseUnit?: string;
  salesUnit?: string;
  purchaseUnit?: string;
  revisionNumber?: string;
}

// UOM 3-way default: Sales/Purchase Unit default to Base Unit unless explicitly set different.
export async function upsertItemAttributes(db: Database, partNumber: string, input: ItemAttributesInput, actor: string) {
  const salesUnit = input.salesUnit ?? input.baseUnit;
  const purchaseUnit = input.purchaseUnit ?? input.baseUnit;

  await db
    .insert(itemAcumaticaAttributes)
    .values({ partNumber, ...input, salesUnit, purchaseUnit, updatedBy: actor })
    .onConflictDoUpdate({
      target: itemAcumaticaAttributes.partNumber,
      set: { ...input, salesUnit, purchaseUnit, updatedBy: actor, updatedAt: new Date() },
    });

  return getItemAttributes(db, partNumber);
}
