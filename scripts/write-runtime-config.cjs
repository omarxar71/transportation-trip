const fs = require('node:fs');
const path = require('node:path');

const apiUrl = (process.env.API_URL || 'http://localhost:3000/api').trim().replace(/\/$/, '');
if (process.env.API_URL && !apiUrl.startsWith('https://')) {
  throw new Error('Production API_URL must begin with https://');
}
const output = path.resolve('dist/rahma-trips/browser/assets/runtime-config.js');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `window.rahmaConfig = ${JSON.stringify({ apiUrl })};\n`, 'utf8');
console.log(`Frontend runtime API URL configured (${new URL(apiUrl).host}).`);
