#!/usr/bin/env node
/**
 * AURA Secret-Scanning Guard (CI & local pre-commit / test gate).
 * Scans tracked Git files (with workspace walk fallback) for private keys,
 * API tokens, credential-bearing DB URLs, and forbidden credential files.
 * Never prints matched secret values.
 */
import { execFileSync } from 'node:child_process';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const IGNORED_DIRS = new Set(['node_modules', 'dist', 'build', 'coverage', '.git', '.aistudio']);
const IGNORED_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip',
  '.woff', '.woff2', '.ttf', '.otf', '.map', '.lock', '.xlsx', '.xls',
  '.parquet', '.mp4', '.mp3',
]);

const FORBIDDEN_FILE_PATTERNS = [
  /^firebase-applet-config\.json$/i,
  /firebase-adminsdk.*\.json$/i,
  /service-account.*\.json$/i,
  /\.pem$/i,
  /\.key$/i,
];

// Explicit synthetic test fixture used exclusively by the DLP redaction unit test.
// Never add real credentials to this allowlist.
const ALLOWED_SYNTHETIC_FIXTURES = new Set([
  'sk-proj-abcdefghijklmnopqrstuvwxyz123456',
]);

export const SECRET_RULES = [
  { name: 'Private key PEM', regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { name: 'Google API key', regex: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: 'OpenAI-style API key', regex: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g },
  { name: 'GitHub token', regex: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/g },
  { name: 'GitHub fine-grained token', regex: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: 'AWS access key ID', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'Credential-bearing PostgreSQL URL', regex: /\bpostgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]+@[^\s]+/gi },
];

export function scanTextForSecrets(content, filePath = '<memory>') {
  const findings = [];
  if (!content || content.includes('\u0000')) return findings;

  const lines = content.split(/\r?\n/);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    for (const rule of SECRET_RULES) {
      rule.regex.lastIndex = 0;
      for (const match of line.matchAll(rule.regex)) {
        if (ALLOWED_SYNTHETIC_FIXTURES.has(match[0])) continue;
        findings.push({ file: filePath, line: lineIndex + 1, rule: rule.name });
      }
    }
  }
  return findings;
}

function shouldSkipPath(relPath) {
  const normalized = relPath.replaceAll('\\', '/');
  const ext = path.extname(normalized).toLowerCase();
  if (IGNORED_EXTENSIONS.has(ext)) return true;
  if (normalized === '.env.example') return true;
  if (normalized.startsWith('node_modules/') || normalized.startsWith('dist/')) return true;
  if (normalized.startsWith('public/assets/aistudio/')) return true;
  return false;
}

function listWorkspaceFilesFallback(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(ROOT, fullPath).replaceAll('\\', '/');
    if (entry.isDirectory()) {
      listWorkspaceFilesFallback(fullPath, acc);
    } else {
      acc.push(relPath);
    }
  }
  return acc;
}

function getFilesToScan() {
  try {
    const output = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const tracked = output.split('\0').filter(Boolean);
    if (tracked.length > 0) return { mode: 'git-tracked', files: tracked };
  } catch {
    // Fallback when running outside a Git worktree (e.g. packaged artifact sandbox)
  }
  return { mode: 'workspace-walk', files: listWorkspaceFilesFallback(ROOT) };
}

export function scanRepository() {
  const { mode, files } = getFilesToScan();
  const findings = [];

  for (const relPath of files) {
    const baseName = path.basename(relPath);
    if (FORBIDDEN_FILE_PATTERNS.some((re) => re.test(baseName))) {
      findings.push({ file: relPath, line: 0, rule: 'Forbidden credential/config file' });
      continue;
    }

    if (shouldSkipPath(relPath)) continue;

    let stat;
    try {
      stat = lstatSync(path.join(ROOT, relPath));
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 2 * 1024 * 1024) continue;

    let content;
    try {
      content = readFileSync(path.join(ROOT, relPath), 'utf8');
    } catch {
      continue;
    }

    findings.push(...scanTextForSecrets(content, relPath));
  }

  return { mode, scannedCount: files.length, findings };
}

const isCliRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliRun) {
  const result = scanRepository();
  if (result.findings.length > 0) {
    console.error(`\n[SECRET SCAN FAILED] ${result.findings.length} possible secret(s) detected:`);
    for (const f of result.findings) {
      console.error(`  - ${f.file}${f.line ? `:${f.line}` : ''} (${f.rule}; value hidden)`);
    }
    process.exit(1);
  }
  console.log(`✓ Secret scan passed (${result.mode}: ${result.scannedCount} files checked).`);
}
