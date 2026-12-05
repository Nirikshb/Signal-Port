import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from '../testing/app';

// UTC instant contract for event timestamps: ISO-8601 inputs (Z, positive and
// negative offsets) must persist as the intended instant, and daily analytics
// buckets must be UTC calendar days regardless of input encoding.
describe('Event timestamp persistence (UTC instant contract)', () => {
  let app: INestApplication;
  let token: string;
  let projectId: string;
  let keySecret: string;
  let midnightProjectId: string;
  let midnightKeySecret: string;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    app = await createTestApp();
    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'timestamps@example.com', password: 'password123', name: 'Timestamps' });
    token = reg.body.accessToken;

    const project = await request(app.getHttpServer())
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Timestamp project' });
    projectId = project.body.id;
    const key = await request(app.getHttpServer())
      .post(`/projects/${projectId}/keys`)
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Timestamp key' });
    keySecret = key.body.secret;

    const midnightProject = await request(app.getHttpServer())
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Midnight project' });
    midnightProjectId = midnightProject.body.id;
    const midnightKey = await request(app.getHttpServer())
      .post(`/projects/${midnightProjectId}/keys`)
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Midnight key' });
    midnightKeySecret = midnightKey.body.secret;
  });

  afterAll(async () => {
    await app.close();
  });

  const ingest = (secret: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/v1/events')
      .set('Authorization', `Bearer ${secret}`)
      .send(body);

  const listEvents = (pid: string, q: string) =>
    request(app.getHttpServer())
      .get(`/projects/${pid}/events?q=${q}`)
      .set('Authorization', `Bearer ${token}`);

  it('persists an ISO timestamp with Z as the same UTC instant', async () => {
    const res = await ingest(keySecret, {
      event: 'ts.z',
      userId: 'u_ts',
      timestamp: '2024-06-15T23:30:00.000Z',
    });
    expect(res.status).toBe(201);
    expect(res.body.accepted).toBe(true);
    expect(Date.parse(res.body.ingestedAt)).not.toBeNaN();

    const list = await listEvents(projectId, 'ts.z');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].occurredAt).toBe('2024-06-15T23:30:00.000Z');
  });

  it('persists a positive-offset ISO timestamp as the same instant', async () => {
    // Local date is the 16th, but the instant equals ts.z: UTC day must stay the 15th.
    const res = await ingest(keySecret, {
      event: 'ts.pos',
      userId: 'u_ts',
      timestamp: '2024-06-16T05:00:00.000+05:30',
    });
    expect(res.status).toBe(201);
    const list = await listEvents(projectId, 'ts.pos');
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].occurredAt).toBe('2024-06-15T23:30:00.000Z');
  });

  it('persists a negative-offset ISO timestamp as the same instant', async () => {
    // -05:00 local time on the 15th is 00:30 UTC on the 16th: rolls into the next UTC day.
    const res = await ingest(keySecret, {
      event: 'ts.neg',
      userId: 'u_ts',
      timestamp: '2024-06-15T19:30:00.000-05:00',
    });
    expect(res.status).toBe(201);
    const list = await listEvents(projectId, 'ts.neg');
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].occurredAt).toBe('2024-06-16T00:30:00.000Z');
  });

  it('defaults occurredAt to the ingestion time when the timestamp is omitted', async () => {
    const before = Date.now();
    const res = await ingest(keySecret, { event: 'ts.default' });
    const after = Date.now();
    expect(res.status).toBe(201);

    const list = await listEvents(projectId, 'ts.default');
    expect(list.body.data).toHaveLength(1);
    const occurredAt = Date.parse(list.body.data[0].occurredAt);
    expect(occurredAt).toBeGreaterThanOrEqual(before);
    expect(occurredAt).toBeLessThanOrEqual(after);
  });

  it('aggregates the offset encodings into their UTC calendar days', async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${projectId}/analytics`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.totalEvents).toBe(4);
    expect(res.body.uniqueUsers).toBe(1); // only the three explicit events carry a userId

    const daily = res.body.daily as { date: string; count: number }[];
    expect(daily.find((d) => d.date === '2024-06-15')).toEqual({ date: '2024-06-15', count: 2 });
    expect(daily.find((d) => d.date === '2024-06-16')).toEqual({ date: '2024-06-16', count: 1 });
    expect(daily.reduce((sum, d) => sum + d.count, 0)).toBe(4);
    // Ascending daily bucket order.
    expect(daily.map((d) => d.date)).toEqual([...daily.map((d) => d.date)].sort());
  });

  it('buckets UTC-midnight and year-boundary events by UTC calendar day', async () => {
    const a = await ingest(midnightKeySecret, {
      event: 'ts.midnight.a',
      timestamp: '2024-12-31T23:59:59.000Z',
    });
    const b = await ingest(midnightKeySecret, {
      event: 'ts.midnight.b',
      timestamp: '2025-01-01T00:00:00.000Z',
    });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);

    const res = await request(app.getHttpServer())
      .get(`/projects/${midnightProjectId}/analytics`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.totalEvents).toBe(2);
    expect(res.body.daily).toEqual([
      { date: '2024-12-31', count: 1 },
      { date: '2025-01-01', count: 1 },
    ]);
  });
});
