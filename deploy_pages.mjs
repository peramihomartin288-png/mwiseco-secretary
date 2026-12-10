import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ACCOUNT_ID = '3cd0914b64b281f3bc12ecffe7c2bd79';
const PROJECT = 'mwiseco-secretary';
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const DIST = './dist';
const API = 'https://api.cloudflare.com/client/v4';

if (!TOKEN) {
  throw new Error('CLOUDFLARE_API_TOKEN haijawekwa. Weka token mpya kupitia environment/GitHub Secrets; usiiandike kwenye source code.');
}

console.log('1. Inajenga upya application...');
execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });

await fs.access(path.join(DIST, 'index.html'));
const redirectsPath = path.join(DIST, '_redirects');
const redirects = await fs.readFile(redirectsPath, 'utf8');
for (const route of [
  '/payment-return/teacher https://mwiseco-teachers.pages.dev/?payment=success 302',
  '/payment-cancel/teacher https://mwiseco-teachers.pages.dev/?payment=cancelled 302',
]) {
  if (!redirects.split(/\\r?\\n/).includes(route)) {
    throw new Error('dist/_redirects haijumuishi route inayohitajika: ' + route);
  }
}
console.log('Redirects za Teacher zimethibitishwa ndani ya dist/_redirects.');

async function api(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: { Authorization: `Bearer ${TOKEN}`, ...opts.headers }
  });
  const data = await res.json();
  if (!res.ok || !data.success) throw new Error(JSON.stringify(data.errors || data));
  return data.result;
}

const files = [];
async function walk(dir, base = dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, base);
    else {
      const rel = path.relative(base, full).replace(/\\\\/g, '/');
      const buf = await fs.readFile(full);
      const hash = crypto.createHash('sha256').update(buf).digest('hex');
      files.push({ rel, hash, buf });
    }
  }
}
await walk(DIST);

const manifest = {};
for (const file of files) manifest[file.rel] = file.hash;

console.log('2. Inapata upload token...');
const { jwt } = await api(`${API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/upload-token`);

console.log('3. Inapakia assets...');
for (const file of files) {
  const form = new FormData();
  form.append('file', new Blob([file.buf]), file.rel);
  const response = await fetch(`${API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/assets`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${jwt}` },
    body: form
  });
  const data = await response.json();
  if (!response.ok || !data.success) {
    throw new Error(`Imeshindikana kupakia ${file.rel}: ${JSON.stringify(data.errors || data)}`);
  }
}

console.log('4. Inaunda deployment...');
const deployForm = new FormData();
deployForm.append('manifest', JSON.stringify(manifest));
deployForm.append('branch', 'main');
const deployment = await api(`${API}/accounts/${ACCOUNT_ID}/pages/projects/${PROJECT}/deployments`, {
  method: 'POST',
  body: deployForm
});
console.log('Deployment imekamilika:', deployment.url);
