import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from '../db.js';

function hiddenPrompt(label: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    if (!input.isTTY || typeof input.setRawMode !== 'function') { reject(new Error('Run this command in a terminal, or set INITIAL_PASSWORD temporarily.')); return; }
    let value = '';
    process.stdout.write(label);
    input.setRawMode(true); input.resume();
    const onData = (chunk: Buffer) => {
      const char = chunk.toString('utf8');
      if (char === '\u0003') { cleanup(); reject(new Error('Cancelled.')); return; }
      if (char === '\r' || char === '\n') { cleanup(); resolve(value); return; }
      if (char === '\u007f' || char === '\b') value = value.slice(0, -1);
      else if (char >= ' ') value += char;
    };
    const cleanup = () => { input.off('data', onData); input.setRawMode(false); input.pause(); process.stdout.write('\n'); };
    input.on('data', onData);
  });
}

async function main() {
  const username = (process.argv[2] || await hiddenPrompt('Username: ')).trim().toLocaleLowerCase();
  const password = process.env.INITIAL_PASSWORD || await hiddenPrompt('Password (typing is hidden): ');
  if (!username || username.length > 80) throw new Error('Username must be between 1 and 80 characters.');
  if (!password || password.length < 12) throw new Error('Set INITIAL_PASSWORD to a value of at least 12 characters.');
  const hash = await bcrypt.hash(password, 12);
  await pool.query('insert into app_users(username,password_hash) values($1,$2) on conflict(username) do update set password_hash=excluded.password_hash, active=true', [username,hash]);
  console.log(`Account ready: ${username}`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => pool.end());
