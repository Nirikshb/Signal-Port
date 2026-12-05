import { INestApplication } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { Repository } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Event, Membership, Organization, Project, User } from '../entities';
import { createTestApp } from '../testing/app';

describe('Analytics event-type tie ordering', () => {
  let app: INestApplication;
  let eventsRepo: Repository<Event>;
  let token: string;
  let projectId: string;
  let orgId: string;

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    app = await createTestApp();
    eventsRepo = app.get<Repository<Event>>(getRepositoryToken(Event));
    const memberships = app.get<Repository<Membership>>(getRepositoryToken(Membership));
    const projects = app.get<Repository<Project>>(getRepositoryToken(Project));
    const orgs = app.get<Repository<Organization>>(getRepositoryToken(Organization));

    const reg = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email: 'ordering@example.com', password: 'password123', name: 'Ordering' });
    token = reg.body.accessToken;
    const m = await memberships.findOne({ where: { userId: reg.body.user.id } });
    const org = await orgs.findOne({ where: { id: m!.organizationId } });
    orgId = org!.id;
    projectId = (await projects.save(projects.create({ name: 'ordering project', organizationId: orgId }))).id;

    // 'early' and 'late' have equal counts but different earliest timestamps.
    // 'tie-a' and 'tie-b' have equal counts AND identical earliest timestamps.
    // Plus enough singleton types to exceed the top-six limit.
    const specs: Array<[string, string]> = [
      ['early', '2024-04-01T01:00:00.000Z'],
      ['early', '2024-04-01T02:00:00.000Z'],
      ['late', '2024-04-02T01:00:00.000Z'],
      ['late', '2024-04-02T02:00:00.000Z'],
      ['tie-a', '2024-04-03T01:00:00.000Z'],
      ['tie-b', '2024-04-03T01:00:00.000Z'],
      ['single-c', '2024-04-04T01:00:00.000Z'],
      ['single-d', '2024-04-05T01:00:00.000Z'],
      ['single-e', '2024-04-06T01:00:00.000Z'],
      ['single-f', '2024-04-07T01:00:00.000Z'],
      ['single-g', '2024-04-08T01:00:00.000Z'],
    ];
    await eventsRepo.save(
      specs.map(([eventName, ts]) =>
        eventsRepo.create({
          projectId,
          organizationId: orgId,
          eventName,
          externalUserId: null,
          properties: {},
          occurredAt: new Date(ts),
        }),
      ),
    );
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  const getEventTypes = async () => {
    const res = await request(app.getHttpServer())
      .get(`/projects/${projectId}/analytics`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    return res.body.eventTypes as Array<[string, number]>;
  };

  it('orders by count descending, then earliest occurredAt ascending', async () => {
    const eventTypes = await getEventTypes();
    expect(eventTypes[0]).toEqual(['early', 2]);
    expect(eventTypes[1]).toEqual(['late', 2]);
  });

  it('returns only the top six event types', async () => {
    const eventTypes = await getEventTypes();
    expect(eventTypes).toHaveLength(6);
  });

  it('is deterministic across repeated calls even when counts and earliest timestamps tie', async () => {
    const first = await getEventTypes();
    const second = await getEventTypes();
    const third = await getEventTypes();
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    const names = first.map(([name]) => name);
    expect(names).toContain('tie-a');
    expect(names).toContain('tie-b');
    // With equal counts, equal earliest occurredAt and equal ingestedAt, the
    // final portable tiebreaker is the minimum (random) UUID. Legacy in-memory
    // ordering relied on DB row order for this case, so exact legacy order is
    // not reproducible; only determinism is asserted here.
  });

  it('still returns the same ordering after a new event changes a count', async () => {
    await eventsRepo.save(
      eventsRepo.create({
        projectId,
        organizationId: orgId,
        eventName: 'single-g',
        externalUserId: null,
        properties: {},
        occurredAt: new Date('2024-04-09T01:00:00.000Z'),
      }),
    );
    const eventTypes = await getEventTypes();
    expect(eventTypes[0]).toEqual(['early', 2]);
    expect(eventTypes[1]).toEqual(['late', 2]);
    expect(eventTypes[2]).toEqual(['single-g', 2]);
  });
});
