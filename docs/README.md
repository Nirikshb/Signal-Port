# SignalPort

SignalPort is a production-minded developer event infrastructure platform with a NestJS API, Next.js dashboard, PostgreSQL-compatible TypeORM model, and framework-independent TypeScript SDK.

## Run locally

```bash
cp .env.example .env
npm install
npm run dev
```

The dashboard runs on `http://localhost:3000`; the API runs on `http://localhost:4000`. Without `DATABASE_URL`, local development uses SQLite so the project starts without provisioning a service. Production should set `DATABASE_URL` to PostgreSQL; TypeORM synchronization is disabled automatically in that mode.

## API examples

```bash
curl -X POST http://localhost:4000/auth/register -H 'content-type: application/json' \\
  -d '{"email":"you@example.com","password":"password123","name":"You"}'

curl -X POST http://localhost:4000/v1/events -H 'authorization: Bearer sp_live_…' \\
  -H 'content-type: application/json' \\
  -d '{"event":"user.signup","userId":"user_123","properties":{"plan":"pro"}}'
```

Dashboard endpoints require `Authorization: Bearer <JWT>`. Ingestion requires a project key. Event names are limited to letters, numbers, `_`, `-`, and `.`; timestamps must be ISO-8601. The API returns 400 for invalid payloads and 401 for invalid credentials.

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
