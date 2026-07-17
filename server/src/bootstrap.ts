// Wires concrete adapter implementations behind their interfaces based on env vars — this is the
// ONLY place that should ever import a concrete adapter class; every service imports the interface.
// Swapping data-lake/Acumatica/auth backends later is a change here, not a rewrite of business logic.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db/client.js';
import { FlatFileAdapter } from './adapters/dataLake/FlatFileAdapter.js';
import { MockBronzeAdapter } from './adapters/bronze/MockBronzeAdapter.js';
import { MockAcumaticaAdapter } from './adapters/acumatica/MockAcumaticaAdapter.js';
import { ApiAcumaticaAdapter } from './adapters/acumatica/ApiAcumaticaAdapter.js';
import { ManualFileAcumaticaAdapter } from './adapters/acumatica/ManualFileAcumaticaAdapter.js';
import { DevFixedUserProvider } from './auth/DevFixedUserProvider.js';
import { AzureAdProvider } from './auth/AzureAdProvider.js';
import type { DataLakeAdapter } from './adapters/dataLake/DataLakeAdapter.js';
import type { BronzeAdapter } from './adapters/bronze/BronzeAdapter.js';
import type { AcumaticaAdapter } from './adapters/acumatica/AcumaticaAdapter.js';
import type { AuthProvider } from './auth/AuthProvider.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', '..', 'data', 'raw', 'week');
const OUTPUT_DIR = path.join(__dirname, '..', '..', 'data', 'output');

export function createDataLakeAdapter(): DataLakeAdapter {
  // DATA_LAKE_MODE has only one real implementation today; the env var exists so an
  // AthenaGlueAdapter can be slotted in later without touching bootstrap's call sites elsewhere.
  return new FlatFileAdapter(DATA_DIR);
}

export async function createBronzeAdapter(dataLake: DataLakeAdapter): Promise<BronzeAdapter> {
  return MockBronzeAdapter.buildFromDataLake(dataLake);
}

export function createAcumaticaAdapter(): AcumaticaAdapter {
  const mode = process.env.ACUMATICA_MODE || 'mock';
  if (mode === 'api') return new ApiAcumaticaAdapter();
  if (mode === 'manual_file') return new ManualFileAcumaticaAdapter(db, OUTPUT_DIR);
  return new MockAcumaticaAdapter(db);
}

export function createAuthProvider(): AuthProvider {
  const mode = process.env.AUTH_MODE || 'dev-fixed';
  if (mode === 'azure-ad') return new AzureAdProvider();
  return new DevFixedUserProvider(db);
}
