import type { FastifyInstance } from 'fastify';
import { PostService } from '../services/post.service.js';
import { WorkflowService } from '../services/workflow.service.js';
import { CreatePostInput, UpdatePostInput } from 'shared';

export async function postRoutes(fastify: FastifyInstance) {
  const service = new PostService(fastify.db);
  const workflowService = new WorkflowService(fastify.db);

  // POST /api/posts
  fastify.post('/posts', async (request, reply) => {
    const input = CreatePostInput.parse(request.body);
    const post = service.create(input, request.actor);
    return reply.code(201).send(post);
  });

  // GET /api/posts
  fastify.get<{
    Querystring: { status?: string; limit?: string; offset?: string };
  }>('/posts', async (request) => {
    const { status, limit, offset } = request.query;
    return service.findAll({
      status,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    });
  });

  // GET /api/posts/:id (with workflowEvents)
  fastify.get<{ Params: { id: string } }>('/posts/:id', async (request, reply) => {
    const post = workflowService.findByIdWithEvents(request.params.id);
    if (!post) {
      return reply.code(404).send({
        error: { code: 'NOT_FOUND', message: 'Post not found' },
      });
    }
    return post;
  });

  // PATCH /api/posts/:id
  fastify.patch<{ Params: { id: string } }>('/posts/:id', async (request) => {
    const input = UpdatePostInput.parse(request.body);
    return service.update(request.params.id, input, request.actor);
  });

  // DELETE /api/posts/:id
  fastify.delete<{ Params: { id: string } }>('/posts/:id', async (request, reply) => {
    service.remove(request.params.id, request.actor);
    return reply.code(204).send();
  });
}
