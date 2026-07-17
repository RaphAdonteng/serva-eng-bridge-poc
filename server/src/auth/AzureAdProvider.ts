// Stub — real Azure AD tenant/app registration is unconfirmed (prompt-new.md §8, docs/open_questions.md:
// "SSO is the target... confirm with IT"). Implements the same AuthProvider interface so swapping from
// DevFixedUserProvider is a one-line change in bootstrap.ts once IT confirms the tenant.
import type { Request } from 'express';
import type { AuthProvider, AuthenticatedUser } from './AuthProvider.js';

export class NotImplementedError extends Error {
  constructor() {
    super('Azure AD/Entra ID integration requires a confirmed tenant/app registration from IT — see docs/open_questions.md.');
    this.name = 'NotImplementedError';
  }
}

export class AzureAdProvider implements AuthProvider {
  async authenticate(_req: Request): Promise<AuthenticatedUser | null> {
    throw new NotImplementedError();
  }
}
