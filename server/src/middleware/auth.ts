// Fail-closed RBAC middleware (prompt-new.md §8: "Every action gated by role should fail closed...
// rather than fail open if role data is ever missing or malformed"). Enforced at the API layer, not
// just hidden in the UI — a Manufacturer session cannot reach an Engineer-only route even if it
// somehow tries, and vice versa.
import type { Request, Response, NextFunction } from 'express';
import type { AuthProvider, AuthenticatedUser, RoleName } from '../auth/AuthProvider.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function attachUser(authProvider: AuthProvider) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.user = (await authProvider.authenticate(req)) ?? undefined;
    } catch {
      req.user = undefined; // fail closed on any auth error, never assume authenticated
    }
    next();
  };
}

export function requireRole(...allowed: RoleName[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    const ok = allowed.some((r) => req.user!.roles.includes(r));
    if (!ok) return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}

export function requirePermission(permission: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (!req.user.permissions.includes(permission)) return res.status(403).json({ error: 'Forbidden' });
    next();
  };
}
