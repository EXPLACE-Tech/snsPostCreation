import type { FastifyInstance } from 'fastify';
import { AuditLogService } from '../services/audit-log.service.js';

export async function auditLogRoutes(fastify: FastifyInstance) {
  const service = new AuditLogService(fastify.db);

  // GET /api/audit-logs
  fastify.get<{
    Querystring: {
      postId?: string;
      resourceType?: string;
      resourceId?: string;
      action?: string;
      limit?: string;
      offset?: string;
    };
  }>('/audit-logs', async (request) => {
    const { postId, resourceType, resourceId, action, limit, offset } = request.query;
    return service.findAll({
      postId,
      resourceType,
      resourceId,
      action,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  });
}
