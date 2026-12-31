import 'dotenv/config';
import bcrypt from 'bcryptjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pool } from '../db.js';

async function main() {
  const accounts = [1, 2].map(index => ({
    username: process.env[`INITIAL_USER_${index}_USERNAME`]?.trim().toLocaleLowerCase() || '',
    password: process.env[`INITIAL_USER_${index}_PASSWORD`] || ''
  }));
  if (accounts.some(account => !account.username || account.username.length > 80 || account.password.length < 12)) {
    throw new Error('Fill both initial usernames and passwords in .env. Each password must be at least 12 characters.');
  }
  if (accounts[0].username === accounts[1].username) throw new Error('The two usernames must be different.');
  const hashes = await Promise.all(accounts.map(account => bcrypt.hash(account.password, 12)));
  const client = await pool.connect();
  try {
    await client.query('begin');
    for (let i = 0; i < accounts.length; i++) {
      await client.query('insert into app_users(username,password_hash) values($1,$2) on conflict(username) do update set password_hash=excluded.password_hash, active=true', [accounts[i].username,hashes[i]]);
    }
    await client.query('commit');
  } catch (error) { await client.query('rollback').catch(() => undefined); throw error; }
  finally { client.release(); }

  const envPath = path.resolve(process.cwd(), '.env');
  try {
    const source = await fs.readFile(envPath, 'utf8');
    const cleaned = source.split(/\r?\n/).filter(line => !/^\s*INITIAL_USER_[12]_(USERNAME|PASSWORD)=/.test(line)).join('\n');
    await fs.writeFile(envPath, cleaned.endsWith('\n') ? cleaned : `${cleaned}\n`, { mode: 0o600 });
  } catch (error) {
    console.error('Accounts were created, but the bootstrap variables could not be removed from .env. Remove INITIAL_USER_1_PASSWORD and INITIAL_USER_2_PASSWORD manually.');
  }
  console.log('Both private app accounts are ready. Bootstrap credentials were removed from .env.');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
