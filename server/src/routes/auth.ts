import type { FastifyInstance } from 'fastify';
import { AuthService } from '../services/auth.service.js';
import { RegisterInput, LoginInput } from 'shared';
import { NotFoundError } from '../lib/errors.js';

export async function authRoutes(fastify: FastifyInstance) {
  const service = new AuthService(fastify.db, fastify.jwtSecret);

  // POST /api/auth/register
  fastify.post('/auth/register', async (request, reply) => {
    const input = RegisterInput.parse(request.body);
    const result = await service.register(input);
    return reply.code(201).send(result);
  });

  // POST /api/auth/login
  fastify.post('/auth/login', async (request) => {
    const input = LoginInput.parse(request.body);
    return service.login(input);
  });

  // GET /api/auth/me
  fastify.get('/auth/me', async (request) => {
    const user = service.findById(request.actor.id);
    if (!user) throw new NotFoundError('User not found');
    return user;
  });
}
