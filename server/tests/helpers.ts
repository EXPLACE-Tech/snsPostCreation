import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp, type BuildAppOptions } from '../src/app.js';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function setupTestApp(options?: Partial<BuildAppOptions>) {
  const app = buildApp({ dbPath: ':memory:', logger: false, ...options });
  await app.ready();

  // Apply migrations so tables exist in the in-memory DB
  migrate(app.db, { migrationsFolder: path.join(__dirname, '../drizzle') });

  return app;
}
