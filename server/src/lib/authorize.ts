import type { Actor } from '../plugins/actor.js';
import { ForbiddenError } from './errors.js';

/**
 * Require the actor to have one of the allowed roles.
 * If `actor.role` is undefined (auth disabled), skip the check entirely.
 */
export function requireRole(actor: Actor, ...allowedRoles: string[]): void {
  if (!actor.role) return; // Auth disabled — skip
  if (!allowedRoles.includes(actor.role)) {
    throw new ForbiddenError(`Role '${actor.role}' is not allowed to perform this action`);
  }
}

/**
 * Require the actor to be the owner of the resource OR have one of the allowed roles.
 * If `actor.role` is undefined (auth disabled), skip the check entirely.
 */
export function requireOwnerOrRole(
  actor: Actor,
  ownerId: string | null | undefined,
  ...allowedRoles: string[]
): void {
  if (!actor.role) return; // Auth disabled — skip
  if (allowedRoles.includes(actor.role)) return;
  if (ownerId && actor.id === ownerId) return;
  throw new ForbiddenError(`Role '${actor.role}' is not allowed to perform this action`);
}
