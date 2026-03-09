import type { FastifyInstance } from 'fastify';
import { ConnectorService } from '../services/connector.service.js';
import { ConnectorConfigInput } from 'shared';

export async function connectorRoutes(fastify: FastifyInstance) {
  const service = new ConnectorService(fastify.db, fastify.connectorRegistry);

  // GET /api/connectors
  fastify.get('/connectors', async () => {
    return service.findAll();
  });

  // GET /api/connectors/:type
  fastify.get<{ Params: { type: string } }>('/connectors/:type', async (request) => {
    return service.findByType(request.params.type);
  });

  // PUT /api/connectors/:type
  fastify.put<{ Params: { type: string } }>('/connectors/:type', async (request) => {
    const input = ConnectorConfigInput.parse(request.body);
    return service.upsert(request.params.type, input, request.actor);
  });

  // POST /api/connectors/:type/test
  fastify.post<{ Params: { type: string } }>('/connectors/:type/test', async (request) => {
    return service.test(request.params.type, request.actor);
  });
}
