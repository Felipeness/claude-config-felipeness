// Rodar: node --test lint-after-edit.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

const HOOK = join(import.meta.dirname, 'lint-after-edit.js');
let projeto;

// Linter de mentira: reprova e mostra o que recebeu.
function instala(raiz, bin) {
  const pasta = join(raiz, 'node_modules', '.bin');
  mkdirSync(pasta, { recursive: true });
  writeFileSync(join(pasta, bin), '#!/bin/sh\necho "recebi $*"\nexit 1\n');
  chmodSync(join(pasta, bin), 0o755);
  writeFileSync(join(pasta, `${bin}.cmd`), '@echo recebi %*\r\n@exit /b 1\r\n');
}

before(() => {
  projeto = mkdtempSync(join(tmpdir(), 'lint-'));
  writeFileSync(join(projeto, 'package.json'), '{}');
  writeFileSync(join(projeto, '.oxlintrc.json'), '{}');
  for (const nome of ['a.ts', 'b.tsx', 'LEIA.md']) writeFileSync(join(projeto, nome), 'export const a = 1\n');
  instala(projeto, 'oxlint');
});
after(() => rmSync(projeto, { recursive: true, force: true }));

function roda(evento) {
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(evento), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : '';
}
const edita = (nome) => roda({ tool_name: 'Edit', tool_input: { file_path: join(projeto, nome) }, tool_response: { filePath: join(projeto, nome), structuredPatch: [] } });
const pelaLinha = (nomes, extra) => roda({ tool_name: 'Bash', tool_input: { command: 'python muda.py' }, tool_response: { bashEditDiff: { files: nomes.map((nome) => ({ filePath: join(projeto, nome), hunks: [] })), ...extra } } });

describe('lint depois da edicao', () => {
  it('roda o oxlint no arquivo editado', () => assert.match(edita('a.ts'), /oxlint found lint errors[^]*recebi .*a\.ts/));
  it('ouve o que o shell mudou, num processo so', () => assert.match(pelaLinha(['a.ts', 'LEIA.md', 'b.tsx']), /recebi .*a\.ts.* .*b\.tsx/));
  it('ouve duas chamadas em paralelo', () => assert.match(pelaLinha(['a.ts'], { shared: true }), /recebi .*a\.ts/));
  it('cala com arquivo que nao e codigo ou foi apagado', () => {
    assert.equal(edita('LEIA.md'), '');
    assert.equal(pelaLinha(['sumiu.ts']), '');
  });
});
