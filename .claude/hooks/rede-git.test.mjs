// Rodar: node --test rede-git.test.mjs
// Os repos nascem em pasta temporaria; os comandos entram so como texto no JSON do hook.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const HOOK = fileURLToPath(new URL('./rede-git.js', import.meta.url));
let repo;

const git = (...args) => spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' });
const poe = (nome, texto) => writeFileSync(join(repo, nome), texto);
const refs = () => git('for-each-ref', 'refs/resgate/', '--format=%(refname)').stdout.split('\n').filter(Boolean);
const chama = (command, cwd = repo) => {
  const r = spawnSync('node', [HOOK], { input: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: 'Bash', cwd, tool_input: { command } }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout && JSON.parse(r.stdout).hookSpecificOutput;
};

describe('rede do git', () => {
  beforeEach(() => {
    repo = mkdtempSync(join(tmpdir(), 'rede-'));
    git('init', '-q', '-b', 'main');
    poe('a.txt', 'velho\n');
    git('add', '.');
    git('commit', '-qm', 'chore: base');
  });
  afterEach(() => rmSync(repo, { recursive: true, force: true }));

  it('devolve o arquivo perdido depois do checkout', () => {
    poe('a.txt', 'trabalho de uma hora\n');
    const saida = chama('git checkout -- a.txt');
    assert.equal(saida.permissionDecision, undefined);
    git('checkout', '--', 'a.txt');
    assert.equal(git('show', `${refs()[0]}:a.txt`).stdout, 'trabalho de uma hora\n');
    assert.match(saida.additionalContext, /restore --source=refs\/resgate\/\d{17}/);
  });

  it('guarda arquivo novo, mas nao segredo nem arquivo ignorado', () => {
    poe('.gitignore', 'lixo/\n');
    poe('novo.ts', 'x');
    poe('.env', 'CHAVE=1');
    chama('rm novo.ts');
    const nomes = git('ls-tree', '-r', '--name-only', refs()[0]).stdout;
    assert.match(nomes, /novo\.ts/);
    assert.doesNotMatch(nomes, /\.env/);
  });

  for (const comando of [
    'git checkout a.txt', 'git restore a.txt', 'git checkout HEAD~1 -- a.txt', 'git checkout -f main',
    'git switch --discard-changes main', 'cd /x && git restore src', 'rtk proxy git checkout -- a.txt', 'rm -f a.txt',
  ]) it(`guarda antes de: ${comando}`, () => {
    poe('a.txt', 'sujo\n');
    chama(comando);
    assert.equal(refs().length, 1);
  });

  for (const comando of ['git checkout -b feat/x', 'git checkout -q -b feat/x', 'git switch main', 'git status', 'git reset -q', 'npm run rm-cache', 'ls'])
    it(`nao faz nada em: ${comando}`, () => {
      poe('a.txt', 'sujo\n');
      assert.equal(chama(comando), '');
      assert.equal(refs().length, 0);
    });

  it('acha o repo pelo cd, pelo -C e pelo caminho apagado', () => {
    poe('a.txt', 'sujo\n');
    const barra = repo.replaceAll('\\', '/');
    const posix = barra.replace(/^([A-Za-z]):/, (_, d) => `/${d.toLowerCase()}`);
    for (const c of [`cd "${barra}" && git checkout a.txt`, `git -C ${posix} restore a.txt`, `rm ${posix}/a.txt`]) {
      assert.match(chama(c, tmpdir()).additionalContext, /refs\/resgate/, c);
    }
    assert.equal(refs().length, 1, 'mesmo conteudo nao gera copia repetida');
  });

  it('nao gera copia com arvore limpa nem mexe no indice', () => {
    chama('git checkout a.txt');
    assert.equal(refs().length, 0);
    poe('a.txt', 'staged\n');
    git('add', 'a.txt');
    const antes = git('ls-files', '-s').stdout;
    chama('git restore a.txt');
    assert.equal(git('ls-files', '-s').stdout, antes);
    assert.equal(existsSync(join(repo, '.git', 'index.lock')), false);
  });

  it('funciona com conflito aberto e index.lock preso, onde o stash create falha', () => {
    git('checkout', '-qb', 'outra');
    poe('a.txt', 'outra\n');
    git('commit', '-qam', 'chore: outra');
    git('checkout', '-q', 'main');
    poe('a.txt', 'main\n');
    git('commit', '-qam', 'chore: main');
    git('merge', 'outra');
    assert.notEqual(git('stash', 'create').status, 0);
    writeFileSync(join(repo, '.git', 'index.lock'), '');
    chama('git checkout a.txt');
    unlinkSync(join(repo, '.git', 'index.lock'));
    assert.equal(refs().length, 1);
  });

  it('apaga copia com mais de 14 dias', () => {
    git('update-ref', 'refs/resgate/20200101000000000', 'HEAD');
    poe('a.txt', 'sujo\n');
    chama('git checkout a.txt');
    assert.equal(refs().includes('refs/resgate/20200101000000000'), false);
    assert.equal(refs().length, 1);
  });

  it('funciona em repo sem commit', () => {
    git('update-ref', '-d', 'HEAD');
    chama('git checkout a.txt');
    assert.equal(refs().length, 1);
  });
});
