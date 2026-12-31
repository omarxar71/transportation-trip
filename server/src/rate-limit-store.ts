import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';
import { pool } from './db.js';

export class PostgresRateLimitStore implements Store {
  private windowMs = 0;

  init(options: Options): void { this.windowMs = options.windowMs; }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const result = await pool.query(
      `insert into login_attempts as a (key, hits, reset_at) values ($1, 1, now() + $2 * interval '1 millisecond')
       on conflict (key) do update set
         hits = case when a.reset_at <= now() then 1 else a.hits + 1 end,
         reset_at = case when a.reset_at <= now() then excluded.reset_at else a.reset_at end
       returning hits, reset_at`, [key, this.windowMs]);
    return { totalHits: result.rows[0].hits, resetTime: result.rows[0].reset_at };
  }
  async decrement(key: string): Promise<void> {
    await pool.query('update login_attempts set hits = greatest(hits - 1, 0) where key = $1', [key]);
  }
  async resetKey(key: string): Promise<void> {
    await pool.query('delete from login_attempts where key = $1', [key]);
  }
}
