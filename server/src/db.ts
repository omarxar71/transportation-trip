import 'dotenv/config';
import pg from 'pg';
import { attachDatabasePool } from '@vercel/functions';

const { Pool, types } = pg;
// Keep DATE columns as 'YYYY-MM-DD' text. A JS Date would shift the day between time zones.
types.setTypeParser(types.builtins.DATE, value => value);
const serverless = Boolean(process.env.VERCEL);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required. Copy .env.example to .env and set the Supabase Postgres connection string.');
export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  max: Number(process.env.DB_POOL_SIZE || (serverless ? 3 : 8)),
  idleTimeoutMillis: serverless ? 5_000 : 30_000,
  connectionTimeoutMillis: 10_000
});
// Closes idle connections before Vercel suspends an instance.
if (serverless) attachDatabasePool(pool);
