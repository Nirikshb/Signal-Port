import { MigrationInterface, QueryRunner } from 'typeorm';

// Initial SignalPort schema, derived from the entity metadata (entities.ts) —
// NOT from docs/schema.sql, which drifts from the entities (snake_case columns,
// timestamptz, role default) and must never be used to generate migrations.
//
// DDL is TypeORM 0.3.31's own output for these entities:
//  - sqlite:   captured from a throwaway `synchronize` run via
//              `SELECT type, name, sql FROM sqlite_master` (probe, DB deleted);
//  - postgres: captured from RdbmsSchemaBuilder.log() in SQL-memory mode
//              (`enableSqlMemory` records queries instead of executing them,
//              so no database server was required or contacted).
// Constraint names (PK_/UQ_/FK_/IDX_) come from the default naming strategy
// (sha1-based, driver-independent) and are therefore identical on both engines.
// Columns that depend on the driver (occurredAt/createdAt/ingestedAt
// datetime vs timestamptz, properties simple-json/text vs jsonb) are selected
// by the same DATABASE_URL condition as entities.ts at DataSource build time;
// here they are branched on the connected driver instead, which is equivalent
// because data-source.ts picks the driver from the same condition.
//
// Timestamp columns that represent absolute instants (occurredAt and the five
// createDate columns) are timestamptz on postgres with DEFAULT now(); SQLite
// keeps datetime text with DEFAULT (datetime('now')) — unchanged behaviour.
//
// On postgres, uuid PK defaults use uuid_generate_v4(); the uuid-ossp extension
// is installed by the driver during DataSource.initialize() (driver.afterConnect,
// which runs before migrations) — no CREATE EXTENSION statement here, matching
// TypeORM's own generated migrations.
//
// down() drops tables children-first (indexes and FK constraints drop with
// their tables), which is safe on both engines; the typeorm schema-log's
// reverse-order down list would not be (it drops parents before constraints).
export class InitialSchema1795096964381 implements MigrationInterface {
  name = 'InitialSchema1795096964381';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (queryRunner.connection.options.type === 'postgres') {
      await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "email" character varying NOT NULL, "passwordHash" character varying NOT NULL, "name" character varying NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
      await queryRunner.query(`CREATE TABLE "organizations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_9b7ca6d30b94fef571cff876884" UNIQUE ("name"), CONSTRAINT "PK_6b031fcd0863e3f6b44230163f9" PRIMARY KEY ("id"))`);
      await queryRunner.query(`CREATE TABLE "memberships" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "organizationId" uuid NOT NULL, "role" character varying NOT NULL DEFAULT 'owner', CONSTRAINT "PK_25d28bd932097a9e90495ede7b4" PRIMARY KEY ("id"))`);
      await queryRunner.query(`CREATE UNIQUE INDEX "IDX_64893eb3c6fcaeaaee71a4d0ae" ON "memberships" ("userId", "organizationId") `);
      await queryRunner.query(`CREATE TABLE "projects" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'active', "organizationId" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_6271df0a7aed1d6c0691ce6ac50" PRIMARY KEY ("id"))`);
      await queryRunner.query(`CREATE TABLE "api_keys" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "label" character varying NOT NULL, "prefix" character varying NOT NULL, "secretHash" character varying NOT NULL, "status" character varying NOT NULL DEFAULT 'active', "projectId" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "lastUsedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_5c8a79801b44bd27b79228e1dad" PRIMARY KEY ("id"))`);
      await queryRunner.query(`CREATE TABLE "events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "projectId" uuid NOT NULL, "organizationId" character varying NOT NULL, "eventName" character varying NOT NULL, "externalUserId" character varying, "properties" jsonb NOT NULL, "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL, "ingestedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_40731c7151fe4be3116e45ddf73" PRIMARY KEY ("id"))`);
      await queryRunner.query(`CREATE INDEX "IDX_6bb81cd9c254ef425315da8135" ON "events" ("projectId", "externalUserId") `);
      await queryRunner.query(`CREATE INDEX "IDX_d59f153d6a2366778e2be79516" ON "events" ("projectId", "eventName") `);
      await queryRunner.query(`CREATE INDEX "IDX_64ea824a25499a29504a279f92" ON "events" ("projectId", "occurredAt") `);
      await queryRunner.query(`ALTER TABLE "memberships" ADD CONSTRAINT "FK_187d573e43b2c2aa3960df20b78" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
      await queryRunner.query(`ALTER TABLE "memberships" ADD CONSTRAINT "FK_98d23786d647f0ccf477b3b2867" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
      await queryRunner.query(`ALTER TABLE "projects" ADD CONSTRAINT "FK_eec93fd979bdcf5a0141da324d6" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
      await queryRunner.query(`ALTER TABLE "api_keys" ADD CONSTRAINT "FK_70b1a470121648a05b2e7d8df2d" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
      await queryRunner.query(`ALTER TABLE "events" ADD CONSTRAINT "FK_a5fce1673d6b50efc8128ea7ae6" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
    } else {
      await queryRunner.query(`CREATE TABLE "users" ("id" varchar PRIMARY KEY NOT NULL, "email" varchar NOT NULL, "passwordHash" varchar NOT NULL, "name" varchar NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"))`);
      await queryRunner.query(`CREATE TABLE "organizations" ("id" varchar PRIMARY KEY NOT NULL, "name" varchar NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "UQ_9b7ca6d30b94fef571cff876884" UNIQUE ("name"))`);
      await queryRunner.query(`CREATE TABLE "memberships" ("id" varchar PRIMARY KEY NOT NULL, "userId" varchar NOT NULL, "organizationId" varchar NOT NULL, "role" varchar NOT NULL DEFAULT ('owner'), CONSTRAINT "FK_187d573e43b2c2aa3960df20b78" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION, CONSTRAINT "FK_98d23786d647f0ccf477b3b2867" FOREIGN KEY ("organizationId") REFERENCES "organizations" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION)`);
      await queryRunner.query(`CREATE UNIQUE INDEX "IDX_64893eb3c6fcaeaaee71a4d0ae" ON "memberships" ("userId", "organizationId") `);
      await queryRunner.query(`CREATE TABLE "projects" ("id" varchar PRIMARY KEY NOT NULL, "name" varchar NOT NULL, "status" varchar NOT NULL DEFAULT ('active'), "organizationId" varchar NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_eec93fd979bdcf5a0141da324d6" FOREIGN KEY ("organizationId") REFERENCES "organizations" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION)`);
      await queryRunner.query(`CREATE TABLE "api_keys" ("id" varchar PRIMARY KEY NOT NULL, "label" varchar NOT NULL, "prefix" varchar NOT NULL, "secretHash" varchar NOT NULL, "status" varchar NOT NULL DEFAULT ('active'), "projectId" varchar NOT NULL, "createdAt" datetime NOT NULL DEFAULT (datetime('now')), "lastUsedAt" datetime, CONSTRAINT "FK_70b1a470121648a05b2e7d8df2d" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION)`);
      await queryRunner.query(`CREATE TABLE "events" ("id" varchar PRIMARY KEY NOT NULL, "projectId" varchar NOT NULL, "organizationId" varchar NOT NULL, "eventName" varchar NOT NULL, "externalUserId" varchar, "properties" text NOT NULL, "occurredAt" datetime NOT NULL, "ingestedAt" datetime NOT NULL DEFAULT (datetime('now')), CONSTRAINT "FK_a5fce1673d6b50efc8128ea7ae6" FOREIGN KEY ("projectId") REFERENCES "projects" ("id") ON DELETE NO ACTION ON UPDATE NO ACTION)`);
      await queryRunner.query(`CREATE INDEX "IDX_6bb81cd9c254ef425315da8135" ON "events" ("projectId", "externalUserId") `);
      await queryRunner.query(`CREATE INDEX "IDX_d59f153d6a2366778e2be79516" ON "events" ("projectId", "eventName") `);
      await queryRunner.query(`CREATE INDEX "IDX_64ea824a25499a29504a279f92" ON "events" ("projectId", "occurredAt") `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Children first on both engines: every FK constraint is owned by the
    // child table, and each table's indexes/uniques drop with the table.
    const tables = ['events', 'api_keys', 'memberships', 'projects', 'organizations', 'users'];
    for (const table of tables) {
      await queryRunner.query(`DROP TABLE IF EXISTS "${table}"`);
    }
  }
}
