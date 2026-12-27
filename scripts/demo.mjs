/**
 * npm run demo         Atlas on http://localhost:5173 with a real local database and demo data.
 * npm run demo:reset   The same, starting again from fresh demo data.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiPort = process.env.LOCAL_SERVER_PORT || '54321';
const webPort = Number(process.env.PORT || 5173);
const dir = process.env.ATLAS_DEMO_DIR || path.join(root, '.local-demo');
if (process.argv.includes('--reset')) fs.rmSync(dir, { recursive: true, force: true });

// New migrations are added to the database that is there, so your demo data stays. When a migration it
// was already made from has changed, that is not possible: set it aside (one copy is kept, nothing is thrown away) and make a new one.
const versions = [];
const madeFrom = createHash('sha256');
for (const f of fs.readdirSync(path.join(root, 'supabase/migrations')).filter((n) => n.endsWith('.sql')).sort()) {
  madeFrom.update(fs.readFileSync(path.join(root, 'supabase/migrations', f)));
  versions.push(madeFrom.copy().digest('hex'));
}
const stamp = path.join(dir, 'version.txt');
if (fs.existsSync(path.join(dir, 'db')) && (!fs.existsSync(stamp) || !versions.includes(fs.readFileSync(stamp, 'utf8')))) {
  fs.rmSync(`${dir}-old`, { recursive: true, force: true });
  fs.renameSync(dir, `${dir}-old`);
  console.log(`The database structure changed, so the demo starts with fresh data. Your old demo data is in ${dir}-old`);
}
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(stamp, versions[versions.length - 1]);

const api = spawn(process.execPath, [path.join(root, 'scripts/local-supabase-server.mjs')], {
  env: { ...process.env, ATLAS_DEMO: '1', ATLAS_DEMO_DIR: dir, LOCAL_SERVER_PORT: apiPort },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const stop = () => { api.kill(); process.exit(); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', () => api.kill());
api.on('exit', (code) => { console.error(`The local database stopped (code ${code}).`); process.exit(code || 1); });
await new Promise((ready) => api.stdout.on('data', (chunk) => { process.stdout.write(chunk); if (String(chunk).includes('Listening')) ready(); }));

process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${apiPort}`;
process.env.VITE_SUPABASE_ANON_KEY = 'local-demo-key-not-a-secret';
const web = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), cacheDir: process.env.VITE_CACHE_DIR, server: { port: webPort, strictPort: true } });
await web.listen();
console.log(`Atlas demo: http://localhost:${webPort}  (sign in with any demo email and any password)`);
