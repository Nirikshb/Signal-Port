import { DataSource } from 'typeorm';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Non-destructive portability checks: DataSource.buildMetadatas() runs TypeORM's
// EntityMetadataValidator (the exact validation DataSource.initialize() performs)
// without opening a database connection, so these tests need no database.
//
// The entity column types are evaluated when entities.ts is first imported, so
// each case resets the module registry and imports entities under the desired
// DATABASE_URL state, then restores the original environment.

const originalDatabaseUrl = process.env.DATABASE_URL;

const restoreDatabaseUrl = () => {
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
};

afterEach(() => {
  restoreDatabaseUrl();
  vi.resetModules();
});

// buildMetadatas() is protected in TypeORM's public typings; cast to reach the
// same validation entry point the runtime uses.
const buildMetadata = (ds: DataSource): Promise<void> =>
  (ds as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();

// Every non-virtual column must map to a type the target driver supports.
const unsupportedColumns = (ds: DataSource): string[] => {
  const supported = ds.driver.supportedDataTypes as readonly string[];
  const problems: string[] = [];
  for (const entityMetadata of ds.entityMetadatas) {
    for (const column of entityMetadata.columns) {
      if (column.isVirtualProperty) continue;
      const normalized = ds.driver.normalizeType(column);
      if (!supported.includes(normalized)) {
        problems.push(`${entityMetadata.tableName}.${column.propertyName} -> ${normalized}`);
      }
    }
  }
  return problems;
};

describe('Entity metadata portability (SQLite vs PostgreSQL)', () => {
  it('accepts every entity on sqlite and keeps occurredAt as datetime', async () => {
    delete process.env.DATABASE_URL;
    vi.resetModules();
    const { entities } = await import('./entities');
    const ds = new DataSource({
      type: 'sqlite',
      database: ':memory:',
      entities,
      synchronize: false,
      migrationsRun: false,
    });
    await buildMetadata(ds);
    expect(unsupportedColumns(ds)).toEqual([]);
    expect(entities).toHaveLength(6);
    const events = ds.entityMetadatas.find((m) => m.tableName === 'events');
    const occurredAt = events?.findColumnWithPropertyName('occurredAt');
    expect(occurredAt?.type).toBe('datetime');
    // CreateDateColumns keep SQLite's datetime type and driver-mapped default.
    expect(events?.findColumnWithPropertyName('ingestedAt')?.type).toBe('datetime');
    const users = ds.entityMetadatas.find((m) => m.tableName === 'users');
    const createdAt = users?.findColumnWithPropertyName('createdAt');
    expect(createdAt?.type).toBe('datetime');
    expect((createdAt?.default as () => string)()).toBe("datetime('now')");
  });

  it('accepts every entity on postgres with occurredAt as timestamptz', async () => {
    process.env.DATABASE_URL = 'postgres://user:pass@127.0.0.1:5432/metadata-only';
    vi.resetModules();
    const { entities } = await import('./entities');
    const ds = new DataSource({
      type: 'postgres',
      url: process.env.DATABASE_URL,
      entities,
      synchronize: false,
      migrationsRun: false,
    });
    // Must not throw DataTypeNotSupportedError (the Phase 5B blocker).
    await buildMetadata(ds);
    expect(unsupportedColumns(ds)).toEqual([]);

    const events = ds.entityMetadatas.find((m) => m.tableName === 'events');
    const occurredAt = events?.findColumnWithPropertyName('occurredAt');
    expect(occurredAt?.type).toBe('timestamptz');
    expect(ds.driver.normalizeType(occurredAt!)).toBe('timestamp with time zone');
    // Existing conditional columns keep their PostgreSQL representations.
    expect(events?.findColumnWithPropertyName('properties')?.type).toBe('jsonb');
    const apiKeys = ds.entityMetadatas.find((m) => m.tableName === 'api_keys');
    expect(apiKeys?.findColumnWithPropertyName('lastUsedAt')?.type).toBe('timestamptz');
    // CreateDateColumns are absolute instants: explicit timestamptz type wins,
    // while the default stays the driver-mapped now() (ColumnMetadata.build()).
    expect(events?.findColumnWithPropertyName('ingestedAt')?.type).toBe('timestamptz');
    expect(ds.driver.normalizeType(events!.findColumnWithPropertyName('ingestedAt')!)).toBe(
      'timestamp with time zone',
    );
    const users = ds.entityMetadatas.find((m) => m.tableName === 'users');
    const createdAt = users?.findColumnWithPropertyName('createdAt');
    expect(createdAt?.type).toBe('timestamptz');
    expect(ds.driver.normalizeType(createdAt!)).toBe('timestamp with time zone');
    expect((createdAt?.default as () => string)()).toBe('now()');
    // Every createDate column across all entities is covered (5 total).
    const createDates = ds.entityMetadatas
      .flatMap((m) => m.columns)
      .filter((c) => c.isCreateDate);
    expect(createDates).toHaveLength(5);
    for (const column of createDates) expect(column.type).toBe('timestamptz');
  });
});
