#!/usr/bin/env node
import fs from 'fs';
import path from 'path';

// High-entropy & secret pattern regexes
const SECRET_RULES = [
  { id: 'supabase-service-role', name: 'Supabase Service Role Key', regex: /eyJ[a-zA-Z0-9_-]+\.eyJ[a-zA-Z0-9_-]*"role"\s*:\s*"service_role"[a-zA-Z0-9_-]*\.[a-zA-Z0-9_-]+/i },
  { id: 'google-oauth-secret', name: 'Google OAuth Client Secret', regex: /GOCSPX-[a-zA-Z0-9_-]{28}/ },
  { id: 'private-key-block', name: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/ },
  { id: 'aws-secret-key', name: 'AWS Secret Access Key', regex: /(?<![A-Z0-9])[A-Z0-9]{20}(?![A-Z0-9]).*?[a-zA-Z0-9/+=]{40}/ }
];

const IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'dist-ssr', 'dist-new-design', '.gemini', 'imp']);
const IGNORE_FILES = new Set(['.env.example', 'package-lock.json', '.gitleaks.toml']);

let leakedCount = 0;

function scanDir(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORE_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      scanDir(fullPath);
    } else if (entry.isFile()) {
      if (IGNORE_FILES.has(entry.name)) continue;
      scanFile(fullPath);
    }
  }
}

function scanFile(filePath) {
  // Only scan text files
  const ext = path.extname(filePath);
  const textExts = new Set(['.ts', '.tsx', '.js', '.jsx', '.cjs', '.mjs', '.json', '.md', '.html', '.css', '.sql', '.toml', '.yml', '.yaml', '.env']);
  if (!textExts.has(ext)) return;

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    for (const rule of SECRET_RULES) {
      if (rule.regex.test(content)) {
        console.error(`[SECRET VIOLATION] Found ${rule.name} in file: ${filePath}`);
        leakedCount++;
      }
    }
  } catch {
    // Ignore binary/read errors
  }
}

console.log('[Atlas Security] Scanning repository for leaked secrets...');
scanDir(process.cwd());

if (leakedCount > 0) {
  console.error(`\n[Atlas Security] FAILED: ${leakedCount} secret(s) found! Remove them before committing.`);
  process.exit(1);
} else {
  console.log('[Atlas Security] PASSED: 0 leaked server secrets found in repository code.');
}
