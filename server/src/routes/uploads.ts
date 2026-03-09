import type { FastifyPluginAsync } from 'fastify';
import { eq, and } from 'drizzle-orm';
import path from 'node:path';
import fs from 'node:fs';
import { posts, postAttachments } from '../db/schema.js';
import { NotFoundError, ValidationError } from '../lib/errors.js';

const ALLOWED_MIME_PREFIXES = ['image/', 'video/', 'application/pdf'];
const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50 MB

function getUploadDir(): string {
  const dir = path.join(process.cwd(), '.data', 'uploads');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export const uploadRoutes: FastifyPluginAsync = async (app) => {
  // POST /api/posts/:id/attachments — upload file
  app.post<{ Params: { id: string } }>('/posts/:id/attachments', async (request, reply) => {
    const { id } = request.params;

    // Verify post exists
    const post = app.db.select().from(posts).where(eq(posts.id, id)).get();
    if (!post) throw new NotFoundError('Post not found');

    const data = await request.file();
    if (!data) throw new ValidationError('ファイルが送信されていません');

    // Validate MIME type
    const mimeType = data.mimetype;
    if (!ALLOWED_MIME_PREFIXES.some((p) => mimeType.startsWith(p))) {
      throw new ValidationError(
        `対応していないファイル形式です: ${mimeType}。画像、動画、PDF のみアップロード可能です。`,
      );
    }

    // Read file into buffer
    const chunks: Buffer[] = [];
    let totalSize = 0;
    for await (const chunk of data.file) {
      totalSize += chunk.length;
      if (totalSize > MAX_FILE_SIZE) {
        throw new ValidationError(`ファイルサイズが上限 (${MAX_FILE_SIZE / 1024 / 1024}MB) を超えています`);
      }
      chunks.push(chunk as Buffer);
    }
    const buffer = Buffer.concat(chunks);

    // Save to disk
    const attachmentId = crypto.randomUUID();
    const safeFilename = data.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uploadDir = path.join(getUploadDir(), id);
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    const storagePath = path.join(uploadDir, `${attachmentId}-${safeFilename}`);
    fs.writeFileSync(storagePath, buffer);

    // Save to DB
    const now = new Date().toISOString();
    app.db
      .insert(postAttachments)
      .values({
        id: attachmentId,
        postId: id,
        filename: data.filename,
        storagePath,
        mimeType,
        sizeBytes: buffer.length,
        createdAt: now,
      })
      .run();

    return reply.code(201).send({
      id: attachmentId,
      filename: data.filename,
      mimeType,
      sizeBytes: buffer.length,
      url: `/api/uploads/${id}/${attachmentId}/${safeFilename}`,
    });
  });

  // GET /api/posts/:id/attachments — list attachments
  app.get<{ Params: { id: string } }>('/posts/:id/attachments', async (request) => {
    const { id } = request.params;

    const post = app.db.select().from(posts).where(eq(posts.id, id)).get();
    if (!post) throw new NotFoundError('Post not found');

    const attachments = app.db
      .select()
      .from(postAttachments)
      .where(eq(postAttachments.postId, id))
      .all();

    return {
      items: attachments.map((a) => ({
        id: a.id,
        filename: a.filename,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        url: `/api/uploads/${id}/${a.id}/${a.filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
      })),
    };
  });

  // DELETE /api/posts/:id/attachments/:attachmentId — delete attachment
  app.delete<{ Params: { id: string; attachmentId: string } }>(
    '/posts/:id/attachments/:attachmentId',
    async (request, reply) => {
      const { id, attachmentId } = request.params;

      const attachment = app.db
        .select()
        .from(postAttachments)
        .where(and(eq(postAttachments.id, attachmentId), eq(postAttachments.postId, id)))
        .get();

      if (!attachment) throw new NotFoundError('Attachment not found');

      // Delete file from disk
      if (fs.existsSync(attachment.storagePath)) {
        fs.unlinkSync(attachment.storagePath);
      }

      // Delete from DB
      app.db.delete(postAttachments).where(eq(postAttachments.id, attachmentId)).run();

      return reply.code(204).send();
    },
  );

  // GET /api/uploads/:postId/:attachmentId/:filename — serve file
  app.get<{ Params: { postId: string; attachmentId: string; filename: string } }>(
    '/uploads/:postId/:attachmentId/:filename',
    async (request, reply) => {
      const { attachmentId } = request.params;

      const attachment = app.db
        .select()
        .from(postAttachments)
        .where(eq(postAttachments.id, attachmentId))
        .get();

      if (!attachment || !fs.existsSync(attachment.storagePath)) {
        throw new NotFoundError('File not found');
      }

      const fileBuffer = fs.readFileSync(attachment.storagePath);
      return reply
        .header('Content-Type', attachment.mimeType)
        .header('Content-Disposition', `inline; filename="${attachment.filename}"`)
        .send(fileBuffer);
    },
  );
};
