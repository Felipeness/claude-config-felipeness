// Rodar: node --test gate-comentario-pr.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

const HOOK = join(import.meta.dirname, 'gate-comentario-pr.js');
let casa;

const instala = (skill) => {
  mkdirSync(join(casa, '.claude/skills', skill), { recursive: true });
  writeFileSync(join(casa, '.claude/skills', skill, 'SKILL.md'), '');
};

before(() => {
  casa = mkdtempSync(join(tmpdir(), 'gate-comentario-'));
  const marca = (sessao, agente, skill) => {
    const pasta = join(casa, '.claude/.state/skills-por-sessao', sessao, agente);
    mkdirSync(pasta, { recursive: true });
    writeFileSync(join(pasta, skill), '');
  };
  instala('escrita-felipe');
  instala('code-review-comments');
  marca('completa', 'principal', 'escrita-felipe');
  marca('completa', 'agente-7', 'code-review-comments');
  marca('metade', 'principal', 'escrita-felipe');
});
after(() => rmSync(casa, { recursive: true, force: true }));

const decide = (command, session_id = 'nova') => {
  const r = spawnSync('node', [HOOK], {
    encoding: 'utf8', env: { ...process.env, USERPROFILE: casa, HOME: casa },
    input: JSON.stringify({ session_id, tool_name: 'Bash', tool_input: { command } }),
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason : null;
};

for (const comando of [
  'gh pr comment 12 --body "oi"', 'gh pr review 12 --comment -b "oi"', 'cd app && gh pr comment 12 --body-file x.md',
  'gh api repos/a/b/pulls/1/comments -f body="oi"', 'gh api repos/a/b/pulls/1/comments --input x.json',
]) test(`cobra a voz em: ${comando}`, () => assert.match(decide(comando), /escrita-felipe, code-review-comments/));

for (const comando of [
  'gh pr view 12 --comments', 'gh pr review 12 --approve', 'gh api repos/a/b/pulls/1/comments', 'git status',
  'grep -rn "gh pr comment --body" .', 'echo "gh pr comment 1 --body x"',
]) test(`deixa passar: ${comando}`, () => assert.equal(decide(comando), null));

test('aceita skill carregada por outro agente da sessao', () => assert.equal(decide('gh pr comment 1 --body x', 'completa'), null));
test('pede so a que falta', () => assert.match(decide('gh pr comment 1 --body x', 'metade'), /Skill: code-review-comments\./));
test('nao cobra skill que a maquina nao tem', () => {
  rmSync(join(casa, '.claude/skills/escrita-felipe'), { recursive: true });
  assert.match(decide('gh pr comment 1 --body x'), /Skill: code-review-comments\./);
});
