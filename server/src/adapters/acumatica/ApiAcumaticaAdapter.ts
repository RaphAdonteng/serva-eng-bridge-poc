// Stub — real Acumatica API base URL, auth mechanism, and Stock-Item/BOM endpoint contracts are
// unconfirmed (docs/open_questions.md, prompt-new.md §3). Do not guess a schema; wire this up once
// the CLA/Acumatica team confirms specifics. Implements the same AcumaticaAdapter interface so
// swapping from MockAcumaticaAdapter is a one-line change in bootstrap.ts.
import type {
  AcumaticaAdapter,
  AcumaticaItemRecord,
  AcumaticaMbomRecord,
  AcumaticaItemPayload,
  AcumaticaMbomPayload,
  AcumaticaImportResult,
  AcumaticaMode,
} from './AcumaticaAdapter.js';

export class NotImplementedError extends Error {
  constructor(feature: string) {
    super(`${feature} requires real Acumatica API credentials/contract — see docs/open_questions.md.`);
    this.name = 'NotImplementedError';
  }
}

export class ApiAcumaticaAdapter implements AcumaticaAdapter {
  getMode(): AcumaticaMode {
    return 'API';
  }
  async fetchCurrentItems(): Promise<AcumaticaItemRecord[]> {
    throw new NotImplementedError('ApiAcumaticaAdapter.fetchCurrentItems');
  }
  async fetchCurrentMboms(): Promise<AcumaticaMbomRecord[]> {
    throw new NotImplementedError('ApiAcumaticaAdapter.fetchCurrentMboms');
  }
  async importItems(_payloads: AcumaticaItemPayload[]): Promise<AcumaticaImportResult[]> {
    throw new NotImplementedError('ApiAcumaticaAdapter.importItems');
  }
  async importMboms(_payloads: AcumaticaMbomPayload[]): Promise<AcumaticaImportResult[]> {
    throw new NotImplementedError('ApiAcumaticaAdapter.importMboms');
  }
}
