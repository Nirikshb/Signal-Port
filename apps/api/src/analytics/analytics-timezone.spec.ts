import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { Repository } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Event, Membership, Organization, Project, User } from '../entities';
import { createTestApp } from '../testing/app';

describe('Analytics UTC daily buckets under a non-UTC process timezone', () => {
  let app: INestApplication;
  let eventsRepo: Repository<Event>;
  let token: string;
  let projectId: string;
  const originalTz = process.env.TZ;

  beforeAll(async () => {
    // Force a timezone with a large offset so local-date interpretation would
    // produce different buckets than the stored UTC timestamps.
    process.env.TZ = 'America/New_York';
    expect(new Date('2024-03-11T00:00:01Z').getTimezoneOffset()).toBeGreaterThan(0);

    process.env.JWT_SECRET = 'test-jwt-secret';
    app = await createTestApp();
    eventsRepo = app.get<Repository<Event>>(getRepositoryToken(Event));
    const memberships = app.get<Repository<Membership>>(getRepositoryToken(Membership));
    const projects = app.get<Repository<Project>>(getRepositoryToken(Project));
    const orgs = app.get<Repository<Organization>>(getRepositoryToken(Organization));

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'tz-analytics@example.com', password: 'password123', name: 'TZ Analytics' });
    token = reg.body.accessToken;
    const m = await memberships.findOne({ where: { userId: reg.body.user.id } });
    const org = await orgs.findOne({ where: { id: m!.organizationId } });
    projectId = (await projects.save(projects.create({ name: 'tz project', organizationId: org!.id }))).id;

    const timestamps = [
      '2024-03-10T23:59:59.000Z',
      '2024-03-11T00:00:01.000Z',
      '2024-03-11T23:59:59.000Z',
      '2024-03-12T00:00:01.000Z',
    ];
    await eventsRepo.save(
      timestamps.map((ts) =>
        eventsRepo.create({
          projectId,
          organizationId: org!.id,
          eventName: 'boundary',
          externalUserId: null,
          properties: {},
          occurredAt: new Date(ts),
        }),
      ),
    );
  });

  afterAll(async () => {
    if (app) await app.close();
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('buckets by the UTC day, not the server local day', async () => {
    // Sanity check: the local date of the second event is the previous day.
    const boundary = new Date('2024-03-11T00:00:01.000Z');
    expect(boundary.getUTCDate()).toBe(11);
    expect(boundary.getDate()).toBe(10);

    const res = await request(app.getHttpServer())
      .get(`/projects/${projectId}/analytics`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.daily).toEqual([
      { date: '2024-03-10', count: 1 },
      { date: '2024-03-11', count: 2 },
      { date: '2024-03-12', count: 1 },
    ]);
    expect(res.body.totalEvents).toBe(4);
  });

  it('returns the same UTC buckets on repeated calls', async () => {
    const fetchDaily = async () => {
      const res = await request(app.getHttpServer())
        .get(`/projects/${projectId}/analytics`)
        .set('Authorization', `Bearer ${token}`);
      return res.body.daily;
    };
    const first = await fetchDaily();
    const second = await fetchDaily();
    const third = await fetchDaily();
    expect(second).toEqual(first);
    expect(third).toEqual(first);
  });
});
