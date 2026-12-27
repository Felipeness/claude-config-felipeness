#!/usr/bin/env node
// PostToolUse (Edit|Write|Bash): lint the TS/JS files the tool changed, via biome, oxlint or eslint.
// Port of lint-after-edit.sh — fixes Windows dirname infinite loop,
// bounds project-root walk, and uses hard timeout.
// Exit 0 always (advisory only — never blocks writes).

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { arquivosMudados } = require('./trava/comum.js');

const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx']);
const MAX_WALK_DEPTH = 12;
const LINT_TIMEOUT_MS = 3000;

const ESLINT_CONFIG_FILES = [
  '.eslintrc',
  '.eslintrc.js',
  '.eslintrc.cjs',
  '.eslintrc.json',
  '.eslintrc.yml',
  '.eslintrc.yaml',
  'eslint.config.js',
  'eslint.config.mjs',
  'eslint.config.cjs',
  'eslint.config.ts',
];

let raw = '';
process.stdin.on('data', (c) => (raw += c));
process.stdin.on('end', () => {
  const changed = arquivosMudados(JSON.parse(raw))
    .map(({ filePath }) => filePath)
    .filter((file) => CODE_EXTS.has(path.extname(file).toLowerCase()) && fs.existsSync(file));
  const byProject = Object.groupBy(changed, (file) => findProjectRoot(path.dirname(file)) ?? '');
  const problems = Object.entries(byProject).map(([projectDir, files]) => projectDir && lint(projectDir, files)).filter(Boolean);
  if (problems.length === 0) return;
  // Feed lint errors back to Claude as context (not just stderr) so it self-corrects this turn.
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `${problems.join('\n\n')}\n\nFix these before moving on.` },
    }),
  );
});

function lint(projectDir, files) {
  const linter = detectLinter(projectDir);
  if (!linter) return null;

  const binName = process.platform === 'win32' ? `${linter.bin}.cmd` : linter.bin;
  const linterBin = path.join(projectDir, 'node_modules', '.bin', binName);
  if (!fs.existsSync(linterBin)) return null;

  const result = spawnSync(linterBin, [...linter.args, ...files], {
    cwd: projectDir,
    timeout: LINT_TIMEOUT_MS,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (result.signal === 'SIGTERM' || result.error?.code === 'ETIMEDOUT' || result.status === 0) return null;

  const trimmed = `${result.stdout ?? ''}${result.stderr ?? ''}`.split('\n').slice(0, 20).join('\n');
  return trimmed.trim() && `${linter.bin} found lint errors after editing ${files.map((file) => path.basename(file)).join(', ')}:\n\n${trimmed}`;
}

function findProjectRoot(startDir) {
  let dir = startDir;
  for (let i = 0; i < MAX_WALK_DEPTH; i++) {
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
  return null;
}

function detectLinter(projectDir) {
  if (
    fs.existsSync(path.join(projectDir, 'biome.json')) ||
    fs.existsSync(path.join(projectDir, 'biome.jsonc'))
  ) {
    return { bin: 'biome', args: ['check'] };
  }
  if (fs.existsSync(path.join(projectDir, '.oxlintrc.json'))) return { bin: 'oxlint', args: [] };
  for (const cfg of ESLINT_CONFIG_FILES) {
    if (fs.existsSync(path.join(projectDir, cfg))) {
      // --no-warn-ignored is ESLint v9+ only; detect version before using it
      const eslintBin = path.join(projectDir, 'node_modules', '.bin', 'eslint');
      const versionResult = spawnSync(
        process.platform === 'win32' ? `${eslintBin}.cmd` : eslintBin,
        ['--version'],
        { cwd: projectDir, encoding: 'utf8', shell: process.platform === 'win32' },
      );
      const versionLine = (versionResult.stdout || '').trim(); // e.g. "v8.57.1"
      const major = parseInt((versionLine.match(/^v?(\d+)/) || [])[1], 10);
      const args = major >= 9 ? ['--no-warn-ignored'] : [];
      return { bin: 'eslint', args };
    }
  }
  return null;
}
