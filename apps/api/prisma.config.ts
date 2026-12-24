import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Allow `prisma validate` and `prisma generate` to run cleanly before `.env` is provisioned.
    url:
      process.env.DATABASE_URL ??
      'postgresql://safeher_dev:placeholder@localhost:5432/safeher_db?schema=public',
  },
});
