import fp from 'fastify-plugin';
import type { FastifyInstance } from 'fastify';
import jwt from 'jsonwebtoken';
import { UnauthorizedError } from '../lib/errors.js';

export interface Actor {
  type: string;
  id: string;
  role?: string;
  email?: string;
}

export interface ActorPluginOptions {
  authEnabled?: boolean;
  jwtSecret?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    actor: Actor;
  }
}

// Paths that are accessible without authentication
const PUBLIC_PATHS = ['/api/auth/register', '/api/auth/login', '/api/health'];

export const actorPlugin = fp(
  async (fastify: FastifyInstance, options: ActorPluginOptions) => {
    const { authEnabled = false, jwtSecret } = options;

    fastify.decorateRequest('actor', null as unknown as Actor);

    fastify.addHook('preHandler', async (request) => {
      if (!authEnabled) {
        // Auth disabled — default system actor (backward compatible)
        request.actor = { type: 'user', id: 'system' };
        return;
      }

      // Skip auth for non-API paths (e.g. root redirect, static files)
      if (!request.url.startsWith('/api/')) {
        request.actor = { type: 'anonymous', id: 'anonymous' };
        return;
      }

      // Check if this is a public API path
      if (PUBLIC_PATHS.some((p) => request.url.startsWith(p))) {
        request.actor = { type: 'anonymous', id: 'anonymous' };
        return;
      }

      // Extract Bearer token
      const authHeader = request.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or invalid Authorization header');
      }

      const token = authHeader.slice(7);
      if (!jwtSecret) {
        throw new UnauthorizedError('JWT secret not configured');
      }

      try {
        const payload = jwt.verify(token, jwtSecret) as {
          sub: string;
          email: string;
          role: string;
        };
        request.actor = {
          type: 'user',
          id: payload.sub,
          role: payload.role,
          email: payload.email,
        };
      } catch {
        throw new UnauthorizedError('Invalid or expired token');
      }
    });
  },
  { name: 'actor' },
);
