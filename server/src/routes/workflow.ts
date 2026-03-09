import type { FastifyInstance } from 'fastify';
import { WorkflowService } from '../services/workflow.service.js';
import { PublishInput, ScheduleInput, BroadcastPublishInput } from 'shared';

export async function workflowRoutes(fastify: FastifyInstance) {
  const service = new WorkflowService(fastify.db, fastify.connectorRegistry);

  // POST /api/posts/:id/actions/publish
  fastify.post<{ Params: { id: string } }>(
    '/posts/:id/actions/publish',
    async (request) => {
      const input = PublishInput.parse(request.body);
      return service.publish(request.params.id, input.endpointId, request.actor);
    },
  );

  // POST /api/posts/:id/actions/publish-all (broadcast to all connections)
  fastify.post<{ Params: { id: string } }>(
    '/posts/:id/actions/publish-all',
    async (request) => {
      const input = BroadcastPublishInput.parse(request.body);
      return service.publishAll(request.params.id, input.providers, request.actor);
    },
  );

  // POST /api/posts/:id/actions/schedule
  fastify.post<{ Params: { id: string } }>(
    '/posts/:id/actions/schedule',
    async (request) => {
      const input = ScheduleInput.parse(request.body);
      return service.schedule(
        request.params.id,
        input.endpointId,
        input.scheduledAt,
        request.actor,
      );
    },
  );

  // POST /api/posts/:id/actions/cancel-schedule
  fastify.post<{ Params: { id: string } }>(
    '/posts/:id/actions/cancel-schedule',
    async (request) => {
      return service.cancelSchedule(request.params.id, request.actor);
    },
  );
}
