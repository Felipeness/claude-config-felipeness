// Rodar: node --test estado-apos-compactar.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('./estado-apos-compactar.js', import.meta.url));
let pasta;

const git = (repo, ...args) => {
  const r = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
};
const cria = (nome) => {
  const repo = join(pasta, nome);
  const remoto = join(pasta, `${nome}.git`);
  mkdirSync(repo);
  git(pasta, 'init', '-q', '--bare', remoto);
  git(repo, 'init', '-q', '-b', 'main');
  writeFileSync(join(repo, 'a.txt'), '1');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'chore: base');
  git(repo, 'remote', 'add', 'origin', remoto);
  git(repo, 'push', '-q', 'origin', 'main');
  return repo;
};
const roda = (...registros) => {
  const transcript = join(pasta, 't.jsonl');
  writeFileSync(transcript, registros.map((r) => JSON.stringify(r)).join('\n'));
  const r = spawnSync('node', [HOOK], { input: JSON.stringify({ hook_event_name: 'SessionStart', source: 'compact', transcript_path: transcript }), encoding: 'utf8', env: { ...process.env, USERPROFILE: pasta, HOME: pasta } });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

describe('estado depois da compactacao', () => {
  beforeEach(() => { pasta = mkdtempSync(join(tmpdir(), 'estado ')); });
  afterEach(() => rmSync(pasta, { recursive: true, force: true }));

  it('mostra arquivo sem commit e commit sem push do repo editado', () => {
    const repo = cria('um');
    writeFileSync(join(repo, 'a.txt'), '2');
    git(repo, 'commit', '-qam', 'fix: passo dois');
    writeFileSync(join(repo, 'b.txt'), 'x');
    const saida = roda({ message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: join(repo, 'b.txt') } }] } });
    assert.match(saida, /um em main: 1 sem commit \(b\.txt\); 1 commit sem push, ultimo "fix: passo dois"/);
  });

  it('acha o repo pelo cd do Bash e pelo cwd', () => {
    const [a, b] = [cria('a'), cria('b')];
    const saida = roda({ cwd: a }, { input: { command: `cd "${b.replaceAll('\\', '/')}" && ls` } });
    assert.match(saida, /Sem nada pendente: .*\/b \(main\); .*\/a \(main\)/);
  });

  it('aponta o arquivo da tarefa citado por ultimo', () => {
    const tarefas = join(pasta, '.claude', 'guidelines');
    mkdirSync(tarefas, { recursive: true });
    for (const nome of ['ABC-1.md', 'ABC-2.md']) writeFileSync(join(tarefas, nome), '- [ ] 1. x');
    const saida = roda({ input: { command: 'cat ~/.claude/guidelines/ABC-1.md' } }, { input: { file_path: join(tarefas, 'ABC-2.md') } }, { texto: 'exemplo da skill: ~/.claude/guidelines/ABC-123.md' });
    assert.match(saida, /Tarefa em andamento: releia .*\/ABC-2\.md/);
  });

  it('so aponta tarefa que ainda tem o que fazer', () => {
    const tarefas = join(pasta, '.claude', 'guidelines');
    mkdirSync(tarefas, { recursive: true });
    const comEstado = (estado) => {
      writeFileSync(join(tarefas, 'ABC-1.md'), estado);
      return roda({ input: { command: 'cat ~/.claude/guidelines/ABC-1.md' } });
    };
    assert.equal(comEstado('- [x] 1. x\n- [x] 2. y'), '');
    assert.match(comEstado('- [x] 1. x\n- [ ] 2. y'), /ABC-1\.md/);
    assert.match(comEstado('# ABC-1\nEsperando o ok do desenho'), /ABC-1\.md/);
  });

  it('ignora tarefa citada que nao existe no disco', () => assert.equal(roda({ input: { command: 'cat ~/.claude/guidelines/ABC-9.md' } }), ''));

  it('sai calado quando a sessao nao tocou repositorio', () => assert.equal(roda({ cwd: pasta }), ''));
});
