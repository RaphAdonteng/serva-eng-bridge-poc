// Pluggable auth (prompt-new.md §8): dev-mode fixed-user login now, structured so Azure AD/Entra ID
// (the likely SSO provider for this Microsoft/SharePoint shop) can be swapped in later behind the
// same interface — a one-line change in bootstrap.ts, not a rewrite of every route.
import type { Request } from 'express';

export type RoleName = 'engineer' | 'manufacturer' | 'admin' | 'sales';

export interface AuthenticatedUser {
  id: number;
  email: string;
  displayName: string;
  roles: RoleName[];
  permissions: string[];
}

export interface AuthProvider {
  // Returns null on "not authenticated" — never throws for that case, only for genuine errors.
  authenticate(req: Request): Promise<AuthenticatedUser | null>;
}
