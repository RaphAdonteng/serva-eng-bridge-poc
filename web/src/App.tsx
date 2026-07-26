import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/useAuth.js';
import { AppShell } from './components/AppShell.js';
import { LoginPage } from './pages/LoginPage.js';
import { EngineeringDashboard } from './pages/EngineeringDashboard.js';
import { EngineeringQueue } from './pages/EngineeringQueue.js';
import { ManufacturingDashboard } from './pages/ManufacturingDashboard.js';
import { ManufacturingQueue } from './pages/ManufacturingQueue.js';
import { AdminDashboard } from './pages/AdminDashboard.js';
import { AdminConfig } from './pages/AdminConfig.js';
import { AuditLog } from './pages/AuditLog.js';
import { ImportExecution } from './pages/ImportExecution.js';
import { EbomBuilder } from './pages/EbomBuilder.js';
import { AcumaticaExplorer } from './pages/AcumaticaExplorer.js';

function HomeRedirect() {
  const { user } = useAuth();
  if (!user) return null;
  if (user.roles.includes('admin')) return <Navigate to="/admin" replace />;
  if (user.roles.includes('engineer')) return <Navigate to="/engineering" replace />;
  return <Navigate to="/manufacturing" replace />;
}

export default function App() {
  const { user, isLoading } = useAuth();

  if (isLoading) return null;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      {!user ? (
        <Route path="*" element={<Navigate to="/login" replace />} />
      ) : (
        <Route element={<AppShell />}>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/engineering" element={<EngineeringDashboard />} />
          <Route path="/engineering/queue/:partNumber?" element={<EngineeringQueue />} />
          <Route path="/manufacturing" element={<ManufacturingDashboard />} />
          <Route path="/manufacturing/queue/:parentPartNumber?" element={<ManufacturingQueue />} />
          <Route path="/manufacturing/ebom-builder" element={<EbomBuilder />} />
          <Route path="/acumatica" element={<AcumaticaExplorer />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/admin/config" element={<AdminConfig />} />
          <Route path="/admin/import" element={<ImportExecution />} />
          <Route path="/audit-log" element={<AuditLog />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      )}
    </Routes>
  );
}
