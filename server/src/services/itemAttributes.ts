// Acumatica-side item attributes (item-bridge-poc-revision-plan.md §3) — layered on top of the
// pristine 2BB-sourced items_current record, same pattern as item_overrides.
import { eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { itemAcumaticaAttributes } from '../db/schema.js';

export const VALUATION_METHODS = ['Average', 'Specific'] as const;
export type ValuationMethod = (typeof VALUATION_METHODS)[number];

export interface DerivedDefaults {
  itemClass: string;
  lotSerialClass: string;
}

// Placeholder derivation rule (revision plan §6, open question — real rule TBD from Jeffrey/God
// Save). Always user-overridable; never locks the dropdown.
export function deriveDefaults(valuationMethod: string | null | undefined): DerivedDefaults {
  if (valuationMethod === 'Specific') {
    return { itemClass: 'Serialized Stock Item', lotSerialClass: 'Serial Numbered' };
  }
  return { itemClass: 'Standard Stock Item', lotSerialClass: 'Not Tracked' };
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

export async function getItemAttributes(db: Database, partNumber: string) {
  const [row] = await db.select().from(itemAcumaticaAttributes).where(eq(itemAcumaticaAttributes.partNumber, partNumber));
  return row ?? null;
}

export async function upsertItemAttributes(db: Database, partNumber: string, input: ItemAttributesInput, actor: string) {
  const [existing] = await db.select().from(itemAcumaticaAttributes).where(eq(itemAcumaticaAttributes.partNumber, partNumber));

  // UOM defaulting rule (§3): Sales/Purchase Unit default to Base Unit unless explicitly different.
  const baseUnit = input.baseUnit ?? existing?.baseUnit ?? null;
  const salesUnit = input.salesUnit ?? existing?.salesUnit ?? baseUnit;
  const purchaseUnit = input.purchaseUnit ?? existing?.purchaseUnit ?? baseUnit;

  const values = {
    itemClass: input.itemClass ?? existing?.itemClass ?? null,
    postingClass: input.postingClass ?? existing?.postingClass ?? null,
    type: input.type ?? existing?.type ?? null,
    isKit: input.isKit ?? existing?.isKit ?? false,
    valuationMethod: input.valuationMethod ?? existing?.valuationMethod ?? null,
    taxCategory: input.taxCategory ?? existing?.taxCategory ?? null,
    lotSerialClass: input.lotSerialClass ?? existing?.lotSerialClass ?? null,
    baseUnit,
    salesUnit,
    purchaseUnit,
    revisionNumber: input.revisionNumber ?? existing?.revisionNumber ?? null,
    updatedBy: actor,
    updatedAt: new Date(),
  };

  if (existing) {
    await db.update(itemAcumaticaAttributes).set(values).where(eq(itemAcumaticaAttributes.id, existing.id));
  } else {
    await db.insert(itemAcumaticaAttributes).values({ partNumber, ...values });
  }

  return getItemAttributes(db, partNumber);
}
