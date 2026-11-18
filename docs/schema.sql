-- PostgreSQL reference schema. TypeORM entities are the executable source of truth.
CREATE TABLE organizations (id uuid PRIMARY KEY, name varchar(255) NOT NULL UNIQUE, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE users (id uuid PRIMARY KEY, email varchar(255) NOT NULL UNIQUE, password_hash text NOT NULL, name varchar(255) NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE memberships (id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), organization_id uuid NOT NULL REFERENCES organizations(id), role varchar(32) NOT NULL DEFAULT 'member', UNIQUE(user_id, organization_id));
CREATE TABLE projects (id uuid PRIMARY KEY, name varchar(255) NOT NULL, status varchar(32) NOT NULL DEFAULT 'active', organization_id uuid NOT NULL REFERENCES organizations(id), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE api_keys (id uuid PRIMARY KEY, label varchar(255) NOT NULL, prefix varchar(32) NOT NULL, secret_hash text NOT NULL, status varchar(32) NOT NULL DEFAULT 'active', project_id uuid NOT NULL REFERENCES projects(id), created_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz);
CREATE TABLE events (id uuid PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), organization_id uuid NOT NULL REFERENCES organizations(id), event_name varchar(120) NOT NULL, external_user_id varchar(255), properties jsonb NOT NULL DEFAULT '{}', occurred_at timestamptz NOT NULL, ingested_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX events_project_occurred_idx ON events(project_id, occurred_at DESC);
CREATE INDEX events_project_name_idx ON events(project_id, event_name);
CREATE INDEX events_project_user_idx ON events(project_id, external_user_id);
