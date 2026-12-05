# SignalPort

SignalPort is a production-minded developer event infrastructure platform with a NestJS API, Next.js dashboard, PostgreSQL-compatible TypeORM model, and framework-independent TypeScript SDK.

## Run locally

```bash
cp .env.example .env
npm install
npm run dev
```

The dashboard runs on `http://localhost:3100`; the API runs on `http://localhost:4100`. Without `DATABASE_URL`, local development uses SQLite so the project starts without provisioning a service. Production should set `DATABASE_URL` to PostgreSQL; TypeORM synchronization is disabled automatically in that mode.

## Database migrations

Migrations are driven by a standalone TypeORM DataSource (`apps/api/src/data-source.ts`) that never boots the application. It opens with `synchronize: false` and `migrationsRun: false`: opening the DataSource never changes the schema, and `migration:run` is always an explicit command. Driver selection mirrors the API — `DATABASE_URL` present means PostgreSQL, otherwise SQLite using `SQLITE_PATH` (falling back to `./signalport.sqlite` relative to `apps/api`).

Commands (run from the repo root; the CLI executes compiled output, so `npm run build --workspace @signalport/api` first):

```bash
npm run migration:show    --workspace @signalport/api   # [ ] pending / [X] executed
npm run migration:run     --workspace @signalport/api   # apply pending migrations
npm run migration:revert  --workspace @signalport/api   # roll back the last migration
npm run migration:generate --workspace @signalport/api -- src/migrations/<Name>  # diff entities vs DB
```

Key semantics:

- **Transactionality.** Migrations run in a single transaction per run (TypeORM's default `transaction: "all"`). If any migration in the batch fails, the whole run — including earlier migrations of the same batch and their bookkeeping rows — is rolled back and the command exits non-zero. Verified empirically: a deliberately failing second migration left the database with no tables and no records.
- **Idempotence.** Re-running `migration:run` with nothing pending exits 0 and executes no SQL.
- **Derivation.** The initial migration (`1795096964381-InitialSchema`) is derived from the entity metadata, not from `docs/schema.sql`, which drifts from the entities (snake_case columns, different defaults) and must never be used to generate migrations. Its DDL is TypeORM's own output for both engines, and constraint names (`PK_`/`UQ_`/`FK_`/`IDX_`) are deterministic and identical across SQLite and PostgreSQL.
- **Existing databases — baseline procedure.** For a database that already has the schema (e.g. a SQLite dev database created by synchronization):
  1. Back up the database file.
  2. Structurally compare its schema against the initial migration (read-only `sqlite_master` dump vs. migrated reference). Do not proceed unless they are identical.
  3. Smoke-test the application against a copy of the backup.
  4. Only then record the baseline: `npm run migration:run --workspace @signalport/api -- --fake`.
     `--fake` only inserts the bookkeeping row; it applies no schema changes — and it must **never** run before step 2, because a faked record marks the migration as executed permanently.
- **PostgreSQL specifics.** UUID primary keys default to `uuid_generate_v4()`; TypeORM installs the `uuid-ossp` extension during `DataSource.initialize()` (before migrations run) and only warns if that fails, in which case the migration would fail on the missing function — preinstall the extension or grant the role rights. `timestamptz` columns (event timestamps and all create-date columns) store absolute instants with `DEFAULT now()`.
- **Local SQLite development** keeps `synchronize: true` (see `apps/api/src/app.ts`), so the API still self-creates its schema in dev; migrations are the controlled path for PostgreSQL and for any environment where schema changes must be explicit. A migrated database and the synchronized schema are byte-identical (verified), so startup synchronization against a migrated database is a no-op.

## API examples

```bash
curl -X POST http://localhost:4100/auth/register -H 'content-type: application/json' \\
  -d '{"email":"you@example.com","password":"password123","name":"You"}'

curl -X POST http://localhost:4100/v1/events -H 'authorization: Bearer sp_live_…' \\
  -H 'content-type: application/json' \\
  -d '{"event":"user.signup","userId":"user_123","properties":{"plan":"pro"}}'
```

Dashboard endpoints require `Authorization: Bearer <JWT>`. Ingestion requires a project key. Event names are limited to letters, numbers, `_`, `-`, and `.` (max 120 chars); timestamps must be ISO-8601. The API returns 400 for invalid payloads and 401 for invalid credentials.

## API endpoints (implemented)

- `GET /health` — public health check.
- `POST /auth/register` — register; body `{email,password,name?}`.
- `POST /auth/login` — login; body `{email,password}`.
- `GET /auth/me` — current user (Bearer JWT).
- `GET /organizations/current` — current organization (Bearer JWT).
- `GET /projects` — list projects (Bearer JWT).
- `POST /projects` — create project; body `{name}` (Bearer JWT).
- `GET /projects/:id/keys` — list project keys (Bearer JWT).
- `POST /projects/:id/keys` — create key; body `{label}` (Bearer JWT).
- `DELETE /projects/:id/keys/:keyId` — revoke key (Bearer JWT).
- `POST /v1/events` — ingest event with project key; body `{event,userId?,properties?,timestamp?}`.
- `GET /projects/:id/events?q=&page=` — list events (Bearer JWT; page default 1, max 10000).
- `GET /projects/:id/analytics` — project analytics (Bearer JWT).

Note: project update (`PATCH /projects`) is not currently implemented.

## SDK

```ts
import { SignalPort } from '@signalport/sdk';
const client = new SignalPort({ apiKey: process.env.SIGNALPORT_API_KEY! });
await client.track('user.signup', { userId: 'user_123', properties: { plan: 'pro' } });
```

`track` maps to `POST /v1/events`. `trackBatch` is a typed convenience that sends multiple supported events, `identify` emits `user.identified`, and `getProjectInfo` is a safe local metadata helper. The SDK has timeout and retry behavior for transient failures and never stores business logic.

## Security and data model

Passwords use bcrypt. Dashboard sessions use short-lived JWTs. API secrets are shown only at creation and stored as bcrypt hashes. Project reads are checked against the authenticated user's organization membership. Events store flexible properties as JSONB in PostgreSQL, which keeps the event contract extensible; indexed relational columns handle common filters without creating a column for every customer property.

The `events` indexes are `(projectId, occurredAt)`, `(projectId, eventName)`, and `(projectId, externalUserId)`, matching explorer and analytics access patterns. Production should add a reverse proxy rate limit, secret manager, structured redacted logs, TLS, managed migrations, and refresh-token rotation.
