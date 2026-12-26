// node --test ~/.claude/hooks/trava/trava.test.mjs
// Todo alarme falso ou furo novo vira uma linha em casos.json antes do conserto. Nenhum comando daqui é executado.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const require = createRequire(import.meta.url);
const { avalia } = require('../trava-comandos.js');
const { medeTudo } = require('./reescritas.cjs');
const casos = require('./casos.json');
const HOOK = path.join(import.meta.dirname, '..', 'trava-comandos.js');
const ASSINATURA = ['Co-Authored-By: Clau', 'de <a@b.c>'].join('');

let pasta;
const motivo = (comando, ferramenta = 'Bash', cwd = pasta) =>
  avalia(JSON.stringify({ cwd, tool_name: ferramenta, tool_input: { command: comando } }));
const errados = (esperado) => casos.filter((caso) => caso.esperado === esperado)
  .filter((caso) => Boolean(motivo(caso.comando, caso.ferramenta, path.join(pasta, 'sem-env'))) !== (esperado === 2))
  .map((caso) => caso.comando);

before(() => {
  pasta = mkdtempSync(path.join(tmpdir(), 'trava-'));
  writeFileSync(path.join(pasta, 'assinada.txt'), `fix: ajusta login\n\n${ASSINATURA}\n`);
  writeFileSync(path.join(pasta, 'limpa.txt'), 'fix: ajusta login\n');
  writeFileSync(path.join(pasta, '.env'), 'CHAVE=valor\n');
  mkdirSync(path.join(pasta, 'sem-env'));
  spawnSync('git', ['init', '-q', '-b', 'feat/ABC-12-login', 'repo'], { cwd: pasta });
  spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'chore: inicio'], { cwd: path.join(pasta, 'repo') });
});
after(() => rmSync(pasta, { recursive: true, force: true }));

test('barra todo comando perigoso da lista', () => assert.deepEqual(errados(2), []));
test('libera todo comando inofensivo da lista', () => assert.deepEqual(errados(0), []));

test('barra o comando perigoso escrito de outro jeito', () => {
  const { Bash, PowerShell } = medeTudo();
  assert.ok(Bash.feitas.length > 2000 && PowerShell.feitas.length > 50, 'faltam reescritas');
  assert.deepEqual([...Bash.furos, ...PowerShell.furos], []);
});

test('lê o arquivo da mensagem antes de liberar', () => {
  assert.match(motivo('git commit -F assinada.txt'), /assinatura/);
  assert.match(motivo('gh pr create --title "fix: x" --body-file assinada.txt'), /assinatura/);
  assert.match(motivo('gh pr create --title "fix: x" --body (Get-Content -Raw assinada.txt)', 'PowerShell'), /assinatura/);
  assert.equal(motivo('git commit -F limpa.txt'), null);
  assert.equal(motivo('git commit -F nao-existe.txt'), null);
});

test('protege o .env que já existe e deixa criar um novo', () => {
  assert.match(motivo('echo A=1 > .env'), /já existe/);
  assert.match(motivo('cp .env.example .env'), /já existe/);
  assert.equal(motivo('cd sem-env && echo A=1 > .env'), null);
  assert.equal(motivo('git rm --cached -f .env'), null);
});

test('cobra o ticket da branch no repositório do comando', () => {
  assert.match(motivo('cd repo && git commit -m "feat: ajusta login"'), /ABC-12/);
  assert.match(motivo('git -C repo commit -m "feat: ajusta login"'), /ABC-12/);
  assert.equal(motivo('cd repo && git commit -m "feat(ABC-12): ajusta login"'), null);
});

test('responde a tempo em texto enorme', () => {
  const enormes = [
    'A="b" '.repeat(5000), 'env '.repeat(5000), `git push ${'origin '.repeat(5000)}`, `echo ${'a'.repeat(80_000)}`,
    'curl '.repeat(5000), 'rm -rf dist; '.repeat(1500), 'echo "'.repeat(4000), '('.repeat(20_000), 'psql '.repeat(4000),
    'docker exec '.repeat(3000), 'git -c a=b '.repeat(3000), `cat <<EOF\n${'git status\n'.repeat(5000)}EOF`,
  ];
  for (const comando of enormes) {
    const antes = performance.now();
    motivo(comando);
    const gasto = performance.now() - antes;
    assert.ok(gasto < 3000, `${comando.slice(0, 20)}... levou ${gasto.toFixed(0)} ms`);
  }
});

test('barra pedido que não dá para ler', () => {
  const pedidos = ['', 'lixo', '{"tool_input":{}}', '{"tool_input":{"command":["git","push"]}}', '{"tool_input":"git status"}', 'null'];
  for (const pedido of pedidos) assert.match(avalia(pedido) ?? 'liberou', /^BLOCKED/, pedido);
});

test('sugere a sigla inteira em minúscula', () =>
  assert.match(motivo('git commit -m "fix: CSV ignora a pagina"'), /Sugestão: fix: csv ignora a pagina/));

test('ignora byte nulo posto para esconder o comando', () => assert.ok(motivo('\0git push --force origin main')));

test('sai com 2 e motivo no stderr, ou com 0 em silêncio', () => {
  const roda = (comando) => spawnSync('node', [HOOK], {
    encoding: 'utf8', input: JSON.stringify({ cwd: pasta, tool_name: 'Bash', tool_input: { command: comando } }),
  });
  const barrado = roda('git push --force origin main');
  assert.equal(barrado.status, 2);
  assert.match(barrado.stderr, /push forçado/);
  const liberado = roda('git status');
  assert.deepEqual([liberado.status, liberado.stdout, liberado.stderr], [0, '', '']);
});
