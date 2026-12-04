#!/usr/bin/env node
/**
 * Local secret-scanning guard for AURA.
 * Fails non-zero if tracked/workspace source files contain API keys, private keys,
 * or forbidden credential config files.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', '.git', '.aistudio']);
const FORBIDDEN_FILES = [
  /^firebase-applet-config\.json$/i,
  /firebase-adminsdk.*\.json$/i,
  /service-account.*\.json$/i,
  /\.pem$/i,
  /\.key$/i,
];

const SECRET_PATTERNS = [
  { name: 'Google API Key', regex: /AIza[0-9A-Za-z_-]{20,}/g },
  { name: 'OpenAI API Key', regex: /sk-(?:proj-|live-|test-)?[0-9A-Za-z_-]{24,}/g },
  { name: 'GitHub Token', regex: /gh[pousr]_[0-9A-Za-z]{20,}/g },
  { name: 'Private Key Block', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
];

// Synthetic DLP unit-test fixtures that intentionally test redaction patterns
const ALLOWLISTED_TEST_FILES = new Set(['test/apiSecurity.test.ts']);

const findings = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(ROOT, fullPath).replace(/\\/g, '/');

    if (entry.isDirectory()) {
      walk(fullPath);
      continue;
    }

    if (FORBIDDEN_FILES.some((re) => re.test(entry.name))) {
      findings.push({ file: relPath, line: 0, type: 'Forbidden credential/config file' });
      continue;
    }

    if (ALLOWLISTED_TEST_FILES.has(relPath)) continue;

    // Skip binary files or large assets
    const stat = fs.statSync(fullPath);
    if (stat.size > 2 * 1024 * 1024) continue;

    const content = fs.readFileSync(fullPath, 'utf8');
    if (content.includes('\u0000')) continue;

    const lines = content.split('\n');
    lines.forEach((lineText, idx) => {
      for (const pattern of SECRET_PATTERNS) {
        pattern.regex.lastIndex = 0;
        if (pattern.regex.test(lineText)) {
          findings.push({ file: relPath, line: idx + 1, type: pattern.name });
        }
      }
    });
  }
}

walk(ROOT);

if (findings.length > 0) {
  console.error('\n[SECRET SCAN FAILED] Potential credentials detected:');
  for (const f of findings) {
    console.error(`  - ${f.file}${f.line ? `:${f.line}` : ''} (${f.type})`);
  }
  process.exit(1);
}

console.log('✓ Secret scan passed: no API keys, private keys, or credential files detected.');
