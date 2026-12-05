import 'reflect-metadata';
import * as path from 'path';
import { DataSource, DataSourceOptions } from 'typeorm';

// Standalone DataSource for the TypeORM migration CLI
// (`migration:show | migration:run | migration:revert | migration:generate`).
// Kept separate from the NestJS TypeOrmModule configuration in app.ts so the
// CLI never boots the application. The CLI loads this file directly
// (build-first: dist/data-source.js), hence `import 'reflect-metadata'` first,
// mirroring main.ts.
//
// Migration safety flags (Phase 5B-2 scope):
//  - synchronize: false    -> the CLI never alters the schema implicitly;
//  - migrationsRun: false  -> merely opening the DataSource never applies
//    migrations; `migration:run` is always an explicit, deliberate command.
//
// Driver selection mirrors RootModule in app.ts: DATABASE_URL present means
// postgres, otherwise sqlite using SQLITE_PATH with the same './signalport.sqlite'
// fallback the API uses. Relative paths resolve against the process cwd, which
// is apps/api when invoked via `npm run ... --workspace @signalport/api`.
const baseOptions = {
  entities: [path.join(__dirname, 'entities.{js,ts}')],
  migrations: [path.join(__dirname, 'migrations', '*.{js,ts}')],
  migrationsTableName: 'migrations',
  synchronize: false,
  migrationsRun: false,
};

export const AppDataSource = new DataSource(
  (process.env.DATABASE_URL
    ? { ...baseOptions, type: 'postgres', url: process.env.DATABASE_URL }
    : {
        ...baseOptions,
        type: 'sqlite',
        database: process.env.SQLITE_PATH || './signalport.sqlite',
      }) as DataSourceOptions,
);
