import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../testing/app';

describe('Events (HTTP integration)', () => {
  let app: INestApplication;
  let tokenA: string;
  let tokenB: string;
  let projectAId: string;
  let keyAId: string;
  let keyASecret: string;
  let keyAStatus: string;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeAll(async () => {
    const regA = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'event-a@example.com', password: 'password123', name: 'Event A' });
    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'event-b@example.com', password: 'password123', name: 'Event B' });
    const loginA = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'event-a@example.com', password: 'password123' });
    const loginB = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'event-b@example.com', password: 'password123' });
    tokenA = loginA.body.accessToken;
    tokenB = loginB.body.accessToken;
    const res = await request(app.getHttpServer())
      .post('/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Event A Project' });
    projectAId = res.body.id;
    const key = await request(app.getHttpServer())
      .post(`/projects/${projectAId}/keys`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ label: 'Event key' });
    keyAId = key.body.id;
    keyASecret = key.body.secret;
    keyAStatus = key.body.status;
  });

  beforeEach(async () => {
    await request(app.getHttpServer())
      .post('/v1/events')
      .set('Authorization', `Bearer ${keyASecret}`)
      .send({ event: 'event.init', userId: 'user_a', properties: { ok: true } });
  });

  describe('event ingestion', () => {
    it('accepts a valid SDK-compatible event', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'user.signup', userId: 'user_123', properties: { plan: 'pro' } });
      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('accepted');
    });

    it('rejects a missing event name', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ userId: 'user_123' });
      expect(res.status).toBe(400);
    });

    it('rejects an event name with invalid characters', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'bad name' });
      expect(res.status).toBe(400);
    });

    it('rejects an event name longer than 120 characters', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'a'.repeat(121) });
      expect(res.status).toBe(400);
    });

    it('accepts a valid userId', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'user.custom', userId: 'user_longenough_123' });
      expect(res.status).toBe(201);
    });

    it('rejects a userId longer than 255 characters', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'user.long', userId: 'x'.repeat(256) });
      expect(res.status).toBe(400);
    });

    it('rejects properties of an invalid type', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'user.badprops', properties: 'nope' });
      expect(res.status).toBe(400);
    });

    it('rejects properties exceeding the serialized size limit', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'user.big', properties: { blob: 'x'.repeat(70000) } });
      expect(res.status).toBe(400);
    });

    it('rejects an invalid timestamp', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'user.badtime', timestamp: 'not-a-date' });
      expect(res.status).toBe(400);
    });

    it('rejects unknown request properties', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .set('Authorization', `Bearer ${keyASecret}`)
        .send({ event: 'user.unknown', foo: 'bar' });
      expect(res.status).toBe(400);
    });

    it('rejects a missing API key', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .send({ event: 'user.nokey' });
      expect(res.status).toBe(401);
    });

    it('rejects an invalid API key', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/events')
        .send({ event: 'user.badkey' })
        .set('Authorization', 'Bearer sp_live_invalidinvalidinvalidinvalidinvalid');
      expect(res.status).toBe(401);
    });
  });

  describe('event listing and pagination', () => {
    it('returns default first page and totals', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/events`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.total).toBeGreaterThan(0);
      expect(res.body.page).toBe(1);
      expect(res.body.pageSize).toBe(25);
    });

    it('rejects an invalid page', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/events?page=0`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(400);
    });

    it('rejects a decimal page', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/events?page=1.5`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(400);
    });

    it('rejects a non-numeric page', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/events?page=abc`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(400);
    });

    it('rejects a page above the maximum', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/events?page=10001`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(400);
    });

    it('filters by a valid search query', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/events?q=event.init`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      expect(res.body.total).toBeGreaterThan(0);
    });

    it('treats an empty search query as no filter', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/events?q=`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      expect(res.body.total).toBeGreaterThan(0);
    });
  });

  describe('analytics and tenant isolation', () => {
    it('returns analytics for the authorized project', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/analytics`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('totalEvents');
      expect(res.body).toHaveProperty('uniqueUsers');
    });

    it('rejects another organization from reading events', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/events`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(res.status).toBe(403);
    });

    it('rejects another organization from reading analytics', async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectAId}/analytics`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(res.status).toBe(403);
    });
  });
});
