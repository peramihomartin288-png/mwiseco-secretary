import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const ACCOUNT_ID = '3cd0914b64b281f3bc12ecffe7c2bd79';
const PROJECT = 'mwiseco-secretary';
const TOKEN = 'cfut_xwxSTG0iC59w5XiM48u4bZ0JfXyxAvsAFK2DaUZGca256240';
const DIST = './dist';
const API = 'https://api.cloudflare.com/client/v4';

async function api(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${TOKEN}`, ...opts.headers }
  });
  const data = await res.json();
  if (!data.success) throw new Error(JSON.stringify(data.errors));
  return data.result;
}

const files = [];
async function walk(dir, base = dir) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await walk(full, base);
    else {
      const rel = path.relative(base, full).replace(/\\/g, '/');
      const buf = await fs.readFile(full);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      files.push({ rel, hash, buf });
    }
  }
}
await walk(DIST);

const manifest = {};
for (const f of files) manifest[f.rel] = f.hash;

console.log('1. Inapata upload token...');
const { jwt } = await api(`${API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/upload-token`);
console.log('Upload token imepatikana');

console.log('2. Inapakia assets...');
for (const f of files) {
  const form = new FormData();
  form.append('file', new Blob([f.buf]), f.rel);
  const res = await fetch(`${API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/assets`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
    body: form
  });
  const data = await res.json();
  if (!data.success) console.log(`Onyo: ${f.rel}`, data.errors);
}
console.log('Assets zimepakiwa');

console.log('3. Inaunda deployment...');
const deployForm = new FormData();
deployForm.append('manifest', JSON.stringify(manifest));
deployForm.append('branch', 'main');
const deployment = await api(`${API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/deployments`, {
  method: 'POST',
  body: deployForm
});
console.log('✅ Deployment imekamilika:', deployment.url);
