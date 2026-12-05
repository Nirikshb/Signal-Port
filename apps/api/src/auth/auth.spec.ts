import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../testing/app';

describe('Auth (HTTP integration)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers a user and returns an access token', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'auth-ok@example.com', password: 'password123', name: 'Auth User' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('accessToken');
    expect(res.body.user).toHaveProperty('email');
  });

  it('accepts registration when the optional name is omitted', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'auth-optional@example.com', password: 'password123' });
    expect(res.status).toBe(201);
  });

  it('rejects registration with an invalid email', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'not-an-email', password: 'password123', name: 'Bad' });
    expect(res.status).toBe(400);
  });

  it('rejects registration without a required password', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'auth-nopass@example.com' });
    expect(res.status).toBe(400);
  });

  it('logs in with valid credentials', async () => {
    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'auth-login@example.com', password: 'password123', name: 'Auth Login' });
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'auth-login@example.com', password: 'password123' });
    expect(reg.status).toBe(201);
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('accessToken');
  });

  it('rejects login with invalid credentials with a 401', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'auth-login@example.com', password: 'wrongpassword' });
    expect(res.status).toBe(401);
  });

  it('returns the current user from /auth/me with a valid token', async () => {
    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'auth-me@example.com', password: 'password123', name: 'Auth Me' });
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'auth-me@example.com', password: 'password123' });
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('email');
  });

  it('rejects /auth/me without a token', async () => {
    const res = await request(app.getHttpServer()).get('/auth/me');
    expect(res.status).toBe(401);
  });

  it('rejects /auth/me with an invalid token', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });
});
