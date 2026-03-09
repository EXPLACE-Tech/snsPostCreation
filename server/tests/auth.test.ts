import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import supertest from 'supertest';
import { setupTestApp } from './helpers.js';
import type { FastifyInstance } from 'fastify';

describe('Auth API', () => {
  let app: FastifyInstance;
  let request: ReturnType<typeof supertest>;

  beforeAll(async () => {
    app = await setupTestApp({
      authEnabled: true,
      jwtSecret: 'test-secret-key',
    });
    request = supertest(app.server);
  });
  afterAll(async () => app.close());

  let token: string;

  it('registers a new user', async () => {
    const res = await request
      .post('/api/auth/register')
      .send({
        email: 'admin@test.com',
        password: 'password123',
        displayName: 'Admin User',
        role: 'admin',
      })
      .expect(201);

    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('admin@test.com');
    expect(res.body.user.displayName).toBe('Admin User');
    expect(res.body.user.role).toBe('admin');
    token = res.body.token;
  });

  it('rejects duplicate email registration', async () => {
    await request
      .post('/api/auth/register')
      .send({
        email: 'admin@test.com',
        password: 'other123',
        displayName: 'Duplicate',
      })
      .expect(409);
  });

  it('logs in with valid credentials', async () => {
    const res = await request
      .post('/api/auth/login')
      .send({
        email: 'admin@test.com',
        password: 'password123',
      })
      .expect(200);

    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('admin@test.com');
  });

  it('rejects invalid password', async () => {
    await request
      .post('/api/auth/login')
      .send({
        email: 'admin@test.com',
        password: 'wrongpassword',
      })
      .expect(401);
  });

  it('rejects non-existent email', async () => {
    await request
      .post('/api/auth/login')
      .send({
        email: 'nobody@test.com',
        password: 'password123',
      })
      .expect(401);
  });

  it('gets current user with valid token', async () => {
    const res = await request
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body.email).toBe('admin@test.com');
    expect(res.body.role).toBe('admin');
  });

  it('rejects /me without token', async () => {
    await request.get('/api/auth/me').expect(401);
  });

  it('rejects invalid token', async () => {
    await request
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid-token')
      .expect(401);
  });

  it('requires auth for regular API routes', async () => {
    await request.get('/api/posts').expect(401);
  });

  it('allows access to regular API with valid token', async () => {
    const res = await request
      .get('/api/posts')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(res.body.items).toBeInstanceOf(Array);
  });
});
