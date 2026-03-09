import type { FastifyPluginAsync } from 'fastify';
import { ConnectionService } from '../services/connection.service.js';
import { CreateConnectionInput, UpdateConnectionInput } from 'shared';

export const connectionRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new ConnectionService(fastify.db, fastify.connectorRegistry);

  // GET /api/connections — list all connections
  fastify.get('/connections', async () => {
    return service.findAll();
  });

  // GET /api/connections/:id — get single connection
  fastify.get<{ Params: { id: string } }>('/connections/:id', async (request) => {
    return service.findById(request.params.id);
  });

  // POST /api/connections — create new connection
  fastify.post('/connections', async (request, reply) => {
    const input = CreateConnectionInput.parse(request.body);
    const result = service.create(input, request.actor);
    return reply.code(201).send(result);
  });

  // PUT /api/connections/:id — update connection
  fastify.put<{ Params: { id: string } }>('/connections/:id', async (request) => {
    const input = UpdateConnectionInput.parse(request.body);
    return service.update(request.params.id, input, request.actor);
  });

  // DELETE /api/connections/:id — delete connection
  fastify.delete<{ Params: { id: string } }>('/connections/:id', async (request, reply) => {
    service.delete(request.params.id, request.actor);
    return reply.code(204).send();
  });

  // POST /api/connections/:id/test — test connection
  fastify.post<{ Params: { id: string } }>('/connections/:id/test', async (request) => {
    return service.test(request.params.id, request.actor);
  });
};
