import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ACCOUNT_ID = process.env.CF_ACCOUNT_ID;
const PROJECT_NAME = 'mwiseco-secretary';
const API_TOKEN = process.env.CF_API_TOKEN;
const DIST = './dist';
const CF_API = 'https://api.cloudflare.com/client/v4';

async function cf(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { 'Authorization': `Bearer ${API_TOKEN}`, ...opts.headers }
  });
  const data = await res.json();
  if (!data.success) throw new Error(JSON.stringify(data.errors));
  return data.result;
}

async function walk(dir, base = dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full, base)));
    else out.push(path.relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

console.log('📦 Inasoma faili...');
const files = await walk(DIST);
const manifest = {};
const fileData = {};

for (const f of files) {
  const content = await fs.readFile(path.join(DIST, f));
  const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 32);
  manifest[f] = hash;
  fileData[hash] = content;
}
console.log(`Faili ${files.length} zimepatikana`);

console.log('🔑 Inapata upload token...');
const { jwt } = await cf(`${CF_API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT_NAME}/upload-token`);

console.log('📤 Inapakia faili...');
const payload = Object.entries(fileData).map(([hash, content]) => ({
  key: hash,
  value: content.toString('base64'),
  metadata: { contentType: 'application/octet-stream' },
  base64: true
}));

const uploadRes = await fetch(`${CF_API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT_NAME}/assets`, {
  method: 'POST',
  headers: { 'Authorization': `Bearer ${jwt}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(payload)
});
if (!uploadRes.ok) throw new Error(await uploadRes.text());

console.log('🚀 Inaunda deployment...');
const form = new FormData();
form.append('manifest', JSON.stringify(manifest));
form.append('branch', 'main');
const deploy = await cf(`${CF_API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT_NAME}/deployments`, {
  method: 'POST',
  body: form
});

console.log('✅ Imefanikiwa! URL:', deploy.url);
