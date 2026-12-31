const fs = require('node:fs');
const path = require('node:path');

// On Vercel the API is served from the same domain, so no API_URL is needed there.
const defaultUrl = process.env.VERCEL ? '/api' : 'http://localhost:3000/api';
const apiUrl = (process.env.API_URL || defaultUrl).trim().replace(/\/$/, '');
if (process.env.API_URL && !apiUrl.startsWith('https://')) {
  throw new Error('Production API_URL must begin with https://');
}
const output = path.resolve('dist/rahma-trips/browser/assets/runtime-config.js');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `window.rahmaConfig = ${JSON.stringify({ apiUrl })};\n`, 'utf8');
console.log(`Frontend runtime API URL configured (${apiUrl}).`);
