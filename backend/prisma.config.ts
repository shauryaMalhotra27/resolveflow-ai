import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const rawDbUrl = process.env.DATABASE_URL ?? 'pglite://./data/resolveflow-pg';
const cliDatasourceUrl = rawDbUrl.startsWith('pglite://')
  ? 'postgresql://postgres:postgres@127.0.0.1:5432/resolveflow?schema=public'
  : rawDbUrl;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: cliDatasourceUrl,
  },
});
