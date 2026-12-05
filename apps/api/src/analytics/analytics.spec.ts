import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { Repository } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Event, Membership, Organization, Project, User } from '../entities';
import { EventsService } from '../events/events.service';
import { createTestApp } from '../testing/app';

describe('Analytics aggregation (HTTP integration)', () => {
  let app: INestApplication;
  let service: EventsService;
  let eventsRepo: Repository<Event>;
  let tokenA: string;
  let tokenB: string;
  let userIdA: string;
  let projectAId: string;
  let projectBId: string;
  let emptyProjectId: string;
  let savedRows: Event[];

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    app = await createTestApp();
    service = app.get(EventsService);
    eventsRepo = app.get<Repository<Event>>(getRepositoryToken(Event));
    const memberships = app.get<Repository<Membership>>(getRepositoryToken(Membership));
    const projects = app.get<Repository<Project>>(getRepositoryToken(Project));
    const users = app.get<Repository<User>>(getRepositoryToken(User));
    const orgs = app.get<Repository<Organization>>(getRepositoryToken(Organization));

    const register = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({ email, password: 'password123', name: email });
      expect(res.status).toBe(201);
      const m = await memberships.findOne({ where: { userId: res.body.user.id } });
      const org = await orgs.findOne({ where: { id: m!.organizationId } });
      const p = await projects.save(projects.create({ name: `${email} project`, organizationId: org!.id }));
      return { token: res.body.accessToken as string, userId: res.body.user.id as string, org: org!, project: p };
    };

    const a = await register('analytics-a@example.com');
    const b = await register('analytics-b@example.com');
    tokenA = a.token;
    tokenB = b.token;
    userIdA = a.userId;
    projectAId = a.project.id;
    projectBId = b.project.id;
    const emptyProject = await projects.save(projects.create({ name: 'empty project', organizationId: a.org.id }));
    emptyProjectId = emptyProject.id;

    const specs: Array<[string, string | null, string]> = [
      ['signup', 'u1', '2024-01-01T23:59:59.000Z'],
      ['signup', 'u1', '2024-01-02T00:00:00.000Z'],
      ['purchase', 'u2', '2024-01-02T12:00:00.000Z'],
      ['purchase', null, '2024-01-03T01:00:00.000Z'],
      ['purchase', '', '2024-01-03T02:00:00.000Z'],
      ['view', 'u3', '2024-01-03T03:00:00.000Z'],
      ['click', 'u3', '2024-01-03T04:00:00.000Z'],
      ['login', 'u4', '2024-01-03T05:00:00.000Z'],
      ['logout', 'u4', '2024-01-03T06:00:00.000Z'],
      ['share', 'u5', '2024-01-03T07:00:00.000Z'],
    ];
    savedRows = await eventsRepo.save(
      specs.map(([eventName, externalUserId, ts]) =>
        eventsRepo.create({
          projectId: projectAId,
          organizationId: a.org.id,
          eventName,
          externalUserId,
          properties: { seed: eventName },
          occurredAt: new Date(ts),
        }),
      ),
    );

    await eventsRepo.save(
      eventsRepo.create({
        projectId: projectBId,
        organizationId: b.org.id,
        eventName: 'foreign',
        externalUserId: 'outsider',
        properties: {},
        occurredAt: new Date('2024-01-02T00:00:00.000Z'),
      }),
    );
    expect(await users.count()).toBeGreaterThan(0);
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    await app.close();
  });

  function legacyExpected(rows: Event[]) {
    const sorted = [...rows].sort((x, y) => new Date(x.occurredAt).getTime() - new Date(y.occurredAt).getTime());
    const names = sorted.reduce<Record<string, number>>((acc, e) => {
      acc[e.eventName] = (acc[e.eventName] || 0) + 1;
      return acc;
    }, {});
    const users = new Set(sorted.map((e) => e.externalUserId).filter(Boolean));
    const daily = sorted.reduce<Record<string, number>>((acc, e) => {
      const day = new Date(e.occurredAt).toISOString().slice(0, 10);
      acc[day] = (acc[day] || 0) + 1;
      return acc;
    }, {});
    return {
      totalEvents: sorted.length,
      uniqueUsers: users.size,
      eventTypes: Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 6),
      daily: Object.entries(daily).map(([date, count]) => ({ date, count })),
      recent: sorted.slice(-8).reverse(),
    };
  }

  it('matches the previous analytics response contract exactly', async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${projectAId}/analytics`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(['totalEvents', 'uniqueUsers', 'eventTypes', 'daily', 'recent']);
    expect(res.body.totalEvents).toBe(10);
    expect(res.body.uniqueUsers).toBe(5);
    expect(res.body.eventTypes).toEqual([
      ['purchase', 3],
      ['signup', 2],
      ['view', 1],
      ['click', 1],
      ['login', 1],
      ['logout', 1],
    ]);
    expect(res.body.daily).toEqual([
      { date: '2024-01-01', count: 1 },
      { date: '2024-01-02', count: 2 },
      { date: '2024-01-03', count: 7 },
    ]);
    expect(res.body.recent).toHaveLength(8);
  });

  it('produces the same result as the legacy in-memory algorithm', async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${projectAId}/analytics`)
      .set('Authorization', `Bearer ${tokenA}`);
    const expected = legacyExpected(savedRows);
    expect({ ...res.body, recent: res.body.recent.map((e: any) => e.id) }).toEqual({
      ...expected,
      recent: expected.recent.map((e) => e.id),
    });
  });

  it('returns an empty analytics response for a project with no events', async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${emptyProjectId}/analytics`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ totalEvents: 0, uniqueUsers: 0, eventTypes: [], daily: [], recent: [] });
  });

  it('does not load the full event collection to calculate aggregates', async () => {
    const findSpy = vi.spyOn(eventsRepo, 'find');
    await service.analytics(userIdA, projectAId);
    expect(findSpy).toHaveBeenCalledTimes(1);
    expect(findSpy).toHaveBeenCalledWith(expect.objectContaining({ take: 8 }));
  });

  it('preserves UTC date boundaries and excludes null/empty user ids', async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${projectAId}/analytics`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.body.totalEvents).toBe(10);
    expect(res.body.uniqueUsers).toBe(5);
    expect(res.body.daily.find((d: any) => d.date === '2024-01-01').count).toBe(1);
    expect(res.body.daily.find((d: any) => d.date === '2024-01-02').count).toBe(2);
  });

  it('excludes another project and rejects another organization', async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${projectAId}/analytics`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(res.body.totalEvents).toBe(10);
    const foreign = await request(app.getHttpServer())
      .get(`/projects/${projectBId}/analytics`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(foreign.status).toBe(403);
    const otherOrg = await request(app.getHttpServer())
      .get(`/projects/${projectAId}/analytics`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(otherOrg.status).toBe(403);
  });
});
