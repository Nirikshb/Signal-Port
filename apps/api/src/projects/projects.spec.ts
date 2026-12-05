import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../testing/app';

describe('Projects / API keys (HTTP integration)', () => {
  let app: INestApplication;
  let tokenA: string;
  let tokenB: string;
  let projectAId: string;
  let keyAId: string;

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
      .send({ email: 'tenant-a@example.com', password: 'password123', name: 'Tenant A' });
    const regB = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'tenant-b@example.com', password: 'password123', name: 'Tenant B' });
    const loginA = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'tenant-a@example.com', password: 'password123' });
    const loginB = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: 'tenant-b@example.com', password: 'password123' });
    tokenA = loginA.body.accessToken;
    tokenB = loginB.body.accessToken;
    const res = await request(app.getHttpServer())
      .post('/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Tenant A Project' });
    expect(res.status).toBe(201);
    projectAId = res.body.id;
    const key = await request(app.getHttpServer())
      .post(`/projects/${projectAId}/keys`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ label: 'Test key' });
    expect(key.status).toBe(201);
    keyAId = key.body.id;
    expect(key.body.secret).toBeDefined();
  });

  it('allows the owner to list keys for the project', async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${projectAId}/keys`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
    const k = res.body.find((x: any) => x.id === keyAId);
    expect(k).toBeDefined();
    expect(k.secret).toBeUndefined();
    expect(k.secretHash).toBeUndefined();
    expect(k.prefix).toBeDefined();
    expect(k.status).toBeDefined();
  });

  it('rejects another organization from listing keys', async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${projectAId}/keys`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(res.status).toBe(403);
  });

  it('rejects another organization from creating a key for the project', async () => {
    const res = await request(app.getHttpServer())
      .post(`/projects/${projectAId}/keys`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ label: 'Intruder key' });
    expect(res.status).toBe(403);
  });

  it('rejects another organization from revoking a key', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/projects/${projectAId}/keys/${keyAId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(res.status).toBe(403);
  });

  it('allows the owner to revoke their own key', async () => {
    const res = await request(app.getHttpServer())
      .delete(`/projects/${projectAId}/keys/${keyAId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it('rejects ingestion with a revoked key', async () => {
    const created = await request(app.getHttpServer())
      .post(`/projects/${projectAId}/keys`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ label: 'Temp key' });
    expect(created.status).toBe(201);
    const revoked = await request(app.getHttpServer())
      .delete(`/projects/${projectAId}/keys/${created.body.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(revoked.status).toBe(200);
    const ingest = await request(app.getHttpServer())
      .post('/v1/events')
      .set('Authorization', `Bearer ${created.body.secret}`)
      .send({ event: 'after.revoke' });
    expect(ingest.status).toBe(401);
  });

  it('creates a usable key and returns the raw secret only at creation', async () => {
    const created = await request(app.getHttpServer())
      .post(`/projects/${projectAId}/keys`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ label: 'Creation test key' });
    expect(created.status).toBe(201);
    expect(created.body).toHaveProperty('id');
    expect(created.body).toHaveProperty('label', 'Creation test key');
    expect(created.body).toHaveProperty('secret');
    expect(typeof created.body.secret).toBe('string');
    expect(created.body.secret.length).toBeGreaterThan(0);
    expect(created.body).toHaveProperty('prefix');
    expect(typeof created.body.prefix).toBe('string');
    expect(created.body.prefix.length).toBeGreaterThan(0);

    const listed = await request(app.getHttpServer())
      .get(`/projects/${projectAId}/keys`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listed.status).toBe(200);
    const found = listed.body.find((x: any) => x.id === created.body.id);
    expect(found).toBeDefined();
    expect(found.secret).toBeUndefined();
    expect(found.secretHash).toBeUndefined();
    expect(found.hash).toBeUndefined();
    expect(found.prefix).toBe(created.body.prefix);

    const ingest = await request(app.getHttpServer())
      .post('/v1/events')
      .set('Authorization', `Bearer ${created.body.secret}`)
      .send({ event: 'key.creation.ingestion', userId: 'user_key_creation' });
    expect(ingest.status).toBe(201);
    expect(ingest.body).toHaveProperty('accepted', true);
  });

  it('does not disclose another tenant project via the project detail route', async () => {
    const outsider = await request(app.getHttpServer())
      .get(`/projects/${projectAId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    // GET /projects/:id is not a registered route; the request resolves to 404
    // and discloses no project data rather than an authorization-specific status.
    expect(outsider.status).toBe(404);
    expect(outsider.body).not.toHaveProperty('id');
    expect(outsider.body).not.toHaveProperty('name');
    expect(outsider.body).not.toHaveProperty('organizationId');

    const ownerList = await request(app.getHttpServer())
      .get('/projects')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ownerList.status).toBe(200);
    expect(ownerList.body.some((p: any) => p.id === projectAId)).toBe(true);
  });
});
