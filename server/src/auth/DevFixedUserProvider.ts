// Dev-mode stand-in: identity comes from an `X-Dev-User` header (email) or a `devUser` session
// value set by POST /api/auth/dev-login, looked up against the real users/roles/permissions tables.
// No password — this is explicitly not for production use (prompt-new.md §8, docs/open_questions.md).
import { eq } from 'drizzle-orm';
import type { Request } from 'express';
import type { Database } from '../db/client.js';
import { users, userRoles, roles, userPermissions, permissions } from '../db/schema.js';
import type { AuthProvider, AuthenticatedUser, RoleName } from './AuthProvider.js';

export class DevFixedUserProvider implements AuthProvider {
  constructor(private readonly db: Database) {}

  async authenticate(req: Request): Promise<AuthenticatedUser | null> {
    const sessionUser = (req.session as Record<string, unknown> | null)?.devUser as string | undefined;
    const email = (req.headers['x-dev-user'] as string | undefined) || sessionUser;
    if (!email) return null;

    const [user] = await this.db.select().from(users).where(eq(users.email, email));
    if (!user || !user.active) return null;

    const roleRows = await this.db.select({ name: roles.name }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, user.id));
    const permissionRows = await this.db
      .select({ name: permissions.name })
      .from(userPermissions)
      .innerJoin(permissions, eq(permissions.id, userPermissions.permissionId))
      .where(eq(userPermissions.userId, user.id));

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      roles: roleRows.map((r) => r.name as RoleName),
      permissions: permissionRows.map((p) => p.name),
    };
  }
}
