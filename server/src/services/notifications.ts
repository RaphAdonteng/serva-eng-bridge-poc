// In-app notification center. Fanned out per-recipient at creation time (join users/userRoles/roles
// for active users with the target role) rather than stored per-role, so it works the same way for
// one fixed dev user per role today and for a real multi-user deployment later.
import { and, desc, eq } from 'drizzle-orm';
import type { Database } from '../db/client.js';
import { notifications, users, userRoles, roles, type roleNameEnum } from '../db/schema.js';

type RoleName = (typeof roleNameEnum.enumValues)[number];

export interface NotifyInput {
  type: string;
  entityType: string;
  entityKey: string;
  message: string;
}

export async function notifyRole(db: Database, roleName: RoleName, input: NotifyInput) {
  const recipients = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(userRoles, eq(userRoles.userId, users.id))
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(roles.name, roleName), eq(users.active, true)));

  if (recipients.length === 0) return;
  await db.insert(notifications).values(
    recipients.map((r) => ({
      recipientUserId: r.id,
      type: input.type,
      entityType: input.entityType,
      entityKey: input.entityKey,
      message: input.message,
    })),
  );
}

export async function getNotifications(db: Database, userId: number) {
  return db.select().from(notifications).where(eq(notifications.recipientUserId, userId)).orderBy(desc(notifications.createdAt));
}

export async function markRead(db: Database, id: number, userId: number) {
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.id, id), eq(notifications.recipientUserId, userId)));
}

export async function markAllRead(db: Database, userId: number) {
  await db.update(notifications).set({ read: true }).where(eq(notifications.recipientUserId, userId));
}
