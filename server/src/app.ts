import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import multipart from '@fastify/multipart';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { createDb, getDefaultDbPath, type AppDb, type AppSqlite } from './db/index.js';
import { actorPlugin } from './plugins/actor.js';
import { AppError } from './lib/errors.js';
import { ConnectorRegistry } from './connectors/registry.js';
import { healthRoutes } from './routes/health.js';
import { postRoutes } from './routes/posts.js';
import { workflowRoutes } from './routes/workflow.js';
import { connectorRoutes } from './routes/connectors.js';
import { auditLogRoutes } from './routes/audit-logs.js';
import { authRoutes } from './routes/auth.js';
import { uploadRoutes } from './routes/uploads.js';
import { generationRoutes } from './routes/generation.js';
import { connectionRoutes } from './routes/connections.js';
import type { FetchFn } from './connectors/types.js';
import { SchedulerService } from './services/scheduler.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Fastify 型拡張
declare module 'fastify' {
  interface FastifyInstance {
    db: AppDb;
    sqlite: AppSqlite;
    connectorRegistry: ConnectorRegistry;
    jwtSecret: string;
  }
}

export interface BuildAppOptions {
  dbPath?: string;
  logger?: boolean | object;
  fetchFn?: FetchFn;
  schedulerEnabled?: boolean;
  authEnabled?: boolean;
  jwtSecret?: string;
  anthropicApiKey?: string;
}

export function buildApp(options: BuildAppOptions = {}) {
  const {
    dbPath = getDefaultDbPath(),
    logger = true,
    fetchFn,
    schedulerEnabled = false,
    authEnabled = false,
    jwtSecret = process.env.JWT_SECRET || 'dev-secret-change-in-production',
  } = options;

  const app = Fastify({
    logger:
      logger === true
        ? { transport: { target: 'pino-pretty', options: { colorize: true } } }
        : logger,
  });

  // DB
  const { sqlite, db } = createDb(dbPath);
  // Auto-apply migrations so schema is always up to date
  if (dbPath !== ':memory:') {
    migrate(db, { migrationsFolder: path.join(__dirname, '../drizzle') });
  }
  app.decorate('db', db);
  app.decorate('sqlite', sqlite);
  app.addHook('onClose', () => sqlite.close());

  // Connector Registry
  const connectorRegistry = new ConnectorRegistry(fetchFn);
  app.decorate('connectorRegistry', connectorRegistry);

  // JWT Secret
  app.decorate('jwtSecret', jwtSecret);

  // Plugins
  app.register(multipart, { limits: { fileSize: 50 * 1024 * 1024 } });
  app.register(actorPlugin, { authEnabled, jwtSecret });

  // Error handler
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send({
        error: { code: error.code, message: error.message },
      });
    }
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Validation failed',
          details: error.flatten(),
        },
      });
    }
    request.log.error(error);
    return reply.code(500).send({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });

  // Routes
  app.register(healthRoutes, { prefix: '/api' });
  app.register(postRoutes, { prefix: '/api' });
  app.register(workflowRoutes, { prefix: '/api' });
  app.register(connectorRoutes, { prefix: '/api' });
  app.register(auditLogRoutes, { prefix: '/api' });
  app.register(uploadRoutes, { prefix: '/api' });
  app.register(generationRoutes, { prefix: '/api' });
  app.register(connectionRoutes, { prefix: '/api' });
  if (authEnabled) {
    app.register(authRoutes, { prefix: '/api' });
  }

  // Scheduler (only in production mode)
  if (schedulerEnabled) {
    app.addHook('onReady', () => {
      const scheduler = new SchedulerService(db, connectorRegistry, app.log);
      scheduler.start();
      app.addHook('onClose', () => scheduler.stop());
    });
  }

  // Production: serve client build output
  const clientDist = path.join(__dirname, '../../client/dist');
  if (process.env.NODE_ENV === 'production' && fs.existsSync(clientDist)) {
    app.register(fastifyStatic, {
      root: clientDist,
      wildcard: false,
    });

    // SPA fallback: non-API routes → index.html
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api')) {
        reply.code(404).send({
          error: { code: 'NOT_FOUND', message: 'Not found' },
        });
      } else {
        return reply.sendFile('index.html');
      }
    });
  } else {
    // Dev mode: root → redirect to /api/health, unknown API → 404
    app.get('/', async (_request, reply) => {
      return reply.redirect('/api/health');
    });

    app.setNotFoundHandler((request, reply) => {
      reply.code(404).send({
        error: { code: 'NOT_FOUND', message: `Route ${request.method}:${request.url} not found` },
      });
    });
  }

  return app;
}
