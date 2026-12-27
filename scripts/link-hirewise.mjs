/**
 * Lets this Atlas and the Hirewise app on the same computer talk to each other.
 * Writes one shared secret into both git-ignored env files. Values that are already there are kept, and nothing is printed.
 * Usage: node scripts/link-hirewise.mjs [path to hirewise]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const hirewise = path.resolve(process.argv[2] || path.join(root, '..', 'hvt-addons', 'hirewise'));
if (!fs.existsSync(path.join(hirewise, 'package.json'))) throw new Error(`Hirewise was not found in ${hirewise}`);

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
const value = (text, key) => new RegExp(`^${key}=(.+)$`, 'm').exec(text)?.[1].trim();
function add(file, values) {
  const text = read(file);
  const missing = Object.entries(values).filter(([k]) => !value(text, k));
  if (!missing.length) return console.log(`${path.basename(file)}: nothing to add`);
  const kept = missing.reduce((t, [k]) => t.replace(new RegExp(`^${k}=\\s*$\\r?\\n?`, 'm'), ''), text);
  fs.writeFileSync(file, `${kept.trimEnd()}${kept.trim() ? '\n' : ''}${missing.map(([k, v]) => `${k}=${v}`).join('\n')}\n`, { mode: 0o600 });
  console.log(`${path.basename(file)}: added ${missing.map(([k]) => k).join(', ')}`);
}

const [here, there] = [path.join(root, '.env.server.local'), path.join(hirewise, '.env.local')];
const secret = value(read(here), 'HIREWISE_PROVISION_SECRET') || value(read(there), 'HIREWISE_PROVISION_SECRET') || crypto.randomBytes(32).toString('hex');
add(here, { HIREWISE_URL: 'http://localhost:3102', HIREWISE_PROVISION_SECRET: secret, EXTENSIONS_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64') });
add(there, { HIREWISE_PROVISION_SECRET: secret });
