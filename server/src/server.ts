import express from 'express';
import cors from 'cors';
import cookieSession from 'cookie-session';
import { createRequire } from 'node:module';
import { db } from './db/client.js';
import { createAcumaticaAdapter, createAuthProvider } from './bootstrap.js';
import { attachUser } from './middleware/auth.js';
import { buildAuthRouter } from './routes/auth.js';
import { buildTrackARouter } from './routes/trackA.js';
import { buildTrackBRouter } from './routes/trackB.js';
import { buildDashboardsRouter } from './routes/dashboards.js';
import { buildAdminRouter } from './routes/admin.js';
import { buildImportExecutionRouter } from './routes/importExecution.js';
import { buildAuditRouter } from './routes/audit.js';
import { buildNotificationsRouter } from './routes/notifications.js';
import { buildEbomBuilderRouter } from './routes/ebomBuilder.js';
import { buildAcumaticaRouter } from './routes/acumatica.js';

// pino-http ships CJS-style `export =` typings that don't interop cleanly under NodeNext ESM;
// loading it via createRequire sidesteps that friction without pulling in a second HTTP logger.
const require = createRequire(import.meta.url);
const pinoHttp = require('pino-http');

const PORT = Number(process.env.PORT) || 4000;
const authProvider = createAuthProvider();
const acumatica = createAcumaticaAdapter();

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(cookieSession({ name: 'bridge-session', secret: process.env.SESSION_SECRET || 'dev-only-change-me', maxAge: 24 * 60 * 60 * 1000 }));
app.use(pinoHttp({ redact: ['req.headers.cookie'] }));
app.use(attachUser(authProvider));

app.use('/api/auth', buildAuthRouter(authProvider));
app.use('/api/track-a', buildTrackARouter(db));
app.use('/api/track-b', buildTrackBRouter(db));
app.use('/api/dashboards', buildDashboardsRouter(db));
app.use('/api/admin', buildAdminRouter(db));
app.use('/api/import', buildImportExecutionRouter(db, acumatica));
app.use('/api/audit', buildAuditRouter(db));
app.use('/api/notifications', buildNotificationsRouter(db));
app.use('/api/ebom-builder', buildEbomBuilderRouter(db));
app.use('/api/acumatica', buildAcumaticaRouter(db));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`\nServa Engineering Bridge API running at http://localhost:${PORT}\n`);
});
