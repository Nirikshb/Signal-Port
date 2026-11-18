# SignalPort architecture plan

## Product boundary
SignalPort is a multi-tenant event infrastructure service. The API owns identity, authorization, project credentials, validation, persistence, analytics, and rate limits. The dashboard is a client of that API. The SDK is a thin typed transport wrapper and never owns business rules.

## Data model
`users` own `memberships`; `organizations` own `projects`; `memberships` join users to organizations with an owner/admin/member role. `projects` own `api_keys` and `events`. Events keep flexible `properties` as JSONB in PostgreSQL (SQLite uses JSON text in local mode), while relational columns preserve common query dimensions. Composite indexes support project/time, project/name, and project/user reads.

## API contract
- `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- `GET/POST /organizations`, `GET/POST/PATCH /projects`
- `GET/POST/DELETE /projects/:id/keys`
- `POST /v1/events` with `Authorization: Bearer <project-key>`
- `GET /projects/:id/events`, `GET /projects/:id/analytics`
- `GET /health`

Dashboard access tokens are JWTs. Ingestion keys are hashed at rest and only returned once at creation. Every project read is scoped through the authenticated user's membership.

## Design direction
Three candidate styles: Terminal editorial (0.06), Swiss developer console (0.08), **Night-shift observatory (0.07)**. Chosen: a dark, precise observatory UI with ink-black surfaces, off-white type, and a signal-coral accent.

Core principles: high information density without clutter; visible system status; restrained motion; every empty state explains the next useful action.

Color philosophy: near-black surfaces create a calm technical workspace; warm paper text avoids the coldness of pure white; coral marks user-actionable signals; muted blue-green is reserved for healthy ingestion states.

Layout paradigm: a fixed narrow rail plus wide, asymmetrical content canvas. Charts and tables align to a shared left edge rather than floating cards in a generic grid.

Signature elements: a coral pulse mark in the wordmark, compact monospace metadata, and a “signal line” chart motif.

Interaction philosophy: controls feel like instruments—clear focus states, short feedback loops, and no decorative buttons that do nothing.

Typography: Inter for UI copy, JetBrains Mono for event names, timestamps, and code. Scale runs from 11px metadata to 38px page titles.

Brand essence: event infrastructure for teams who want observability without operating another data pipeline. Precise, calm, dependable.
