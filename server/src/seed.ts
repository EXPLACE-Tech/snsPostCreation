/**
 * seed.ts — デモ用サンプルデータ投入スクリプト
 *
 * 使い方:
 *   npx tsx src/seed.ts
 *
 * 冪等性: 既存データがある場合はスキップ (posts テーブルにデータがあれば何もしない)
 */
import bcrypt from 'bcryptjs';
import { createDb, getDefaultDbPath } from './db/index.js';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { posts, connectorConfigs, auditLogs, users } from './db/schema.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function main() {
  const dbPath = getDefaultDbPath();
  const { sqlite, db } = createDb(dbPath);

  // Apply migrations
  migrate(db, { migrationsFolder: path.join(__dirname, '../drizzle') });

  const now = new Date().toISOString();

  // ── Ensure admin user exists ──
  const existingUsers = db.select().from(users).all();
  if (existingUsers.length === 0) {
    console.log('[seed] No users found. Creating admin user...');
    const passwordHash = await bcrypt.hash('password123', 10);

    const adminId = crypto.randomUUID();
    db.insert(users).values({
      id: adminId, email: 'admin@example.com', passwordHash,
      displayName: 'Admin', role: 'admin', createdAt: now, updatedAt: now,
    }).run();

    console.log('[seed] Created admin user (password: password123):');
    console.log('[seed]   admin@example.com');
  } else {
    console.log(`[seed] ${existingUsers.length} user(s) already exist. Skipping user seed.`);
  }

  // Idempotent check for posts
  const existing = db.select().from(posts).all();
  if (existing.length > 0) {
    console.log(`[seed] Already ${existing.length} posts exist. Skipping post seed.`);
    console.log('[seed] To re-seed, delete server/.data/app.db and run again.');
    sqlite.close();
    return;
  }

  console.log('[seed] Seeding demo data...');

  // ── 1. Connector configs (placeholder URLs — replace with real ones) ──
  const slackConnectorId = crypto.randomUUID();
  const discordConnectorId = crypto.randomUUID();

  db.insert(connectorConfigs)
    .values({
      id: slackConnectorId,
      type: 'slack',
      webhookUrl: 'https://hooks.slack.com/services/YOUR/WEBHOOK/URL',
      channelName: '#general',
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(connectorConfigs)
    .values({
      id: discordConnectorId,
      type: 'discord',
      webhookUrl: 'https://discord.com/api/webhooks/YOUR/WEBHOOK/URL',
      channelName: '#announcements',
      enabled: true,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  console.log('[seed] Created connector configs (Slack + Discord)');

  // ── 2. Sample posts (all draft) ──
  const post1Id = crypto.randomUUID();
  db.insert(posts)
    .values({
      id: post1Id,
      title: 'New Feature Release v2.0',
      content:
        'We are excited to announce the release of v2.0!\n\nKey highlights:\n- Improved performance by 50%\n- New dashboard design\n- Dark mode support\n\nPlease update at your earliest convenience.',
      status: 'draft',
      connectors: JSON.stringify(['slack']),
      sourceType: 'manual',
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(auditLogs)
    .values({
      id: crypto.randomUUID(),
      actor: 'system',
      action: 'post.created',
      resourceType: 'post',
      resourceId: post1Id,
      detail: JSON.stringify({ title: 'New Feature Release v2.0' }),
      createdAt: now,
    })
    .run();

  const post2Id = crypto.randomUUID();
  db.insert(posts)
    .values({
      id: post2Id,
      title: 'Community Event Announcement',
      content:
        'Join us for the annual community meetup!\n\nWhen: March 15, 2026\nWhere: Online (Discord)\nTopics: Open source contributions, roadmap discussion\n\nRSVP in the #events channel.',
      status: 'draft',
      connectors: JSON.stringify(['discord']),
      sourceType: 'manual',
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(auditLogs)
    .values({
      id: crypto.randomUUID(),
      actor: 'system',
      action: 'post.created',
      resourceType: 'post',
      resourceId: post2Id,
      createdAt: now,
    })
    .run();

  console.log('[seed] Created 2 sample posts (all draft):');
  console.log(`[seed]   1. "${post1Id}" - draft (Slack)`);
  console.log(`[seed]   2. "${post2Id}" - draft (Discord)`);

  console.log('');
  console.log('[seed] Done! Start the server with: npm run dev');
  console.log('[seed] Open: http://localhost:5173');
  console.log('[seed] Login: admin@example.com / password123');
  console.log('');
  console.log('[seed] IMPORTANT: Replace the placeholder Webhook URLs in Connectors page');
  console.log('[seed]   before testing real publish.');

  sqlite.close();
}

main().catch(console.error);
