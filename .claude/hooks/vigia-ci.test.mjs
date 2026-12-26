// Rodar: node --test vigia-ci.test.mjs (GitHub e relogio falsos, sem rede)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';

const { dispensa, pastaDoPush, vigia, mensagem } = createRequire(import.meta.url)('./vigia-ci.js');

const check = (name, conclusion) => ({ id: name, name, conclusion, status: conclusion ? 'completed' : 'in_progress', html_url: `https://x/${name}` });
const LOG = '2026-12-26T10:00:00.1Z E   assert 1 == 2\n2026-12-26T10:00:00.2Z ##[error]Process completed with exit code 1.\n2026-12-26T10:00:01Z Cleaning up';

// `voltas` e o que a API devolve em cada consulta do commit novo; a ultima se repete.
const cenario = ({ voltas, antes = [], trocaNaVolta = Infinity }) => {
  let relogio = 0;
  let volta = 0;
  const gh = async (rota) => {
    if (rota.endsWith('/logs')) return LOG;
    if (rota.includes('/velho/')) return JSON.stringify({ check_runs: antes });
    const atual = voltas[Math.min(volta, voltas.length) - 1];
    if (atual === 'rede') throw new Error('rede');
    return JSON.stringify({ check_runs: atual });
  };
  return vigia({
    gh, repo: 'o/r', sha: 'novo', anterior: 'velho', agora: () => relogio,
    espera: async (ms) => { relogio += ms; volta += 1; },
    substituido: async () => volta >= trocaNaVolta,
  }).then((vermelhos) => ({ nomes: vermelhos.map((v) => v.name), vermelhos, relogio }));
};

describe('vigia do CI', () => {
  it('avisa no primeiro vermelho, com o trecho do log', async () => {
    const r = await cenario({ voltas: [[], [check('api', null)], [check('api', 'failure'), check('web', null)]] });
    assert.deepEqual(r.nomes, ['api']);
    assert.equal(r.vermelhos[0].log, 'E   assert 1 == 2');
    assert.match(mensagem({ repo: 'o/r', branch: 'feat/x', sha: 'abcdef123' }, r.vermelhos), /feat\/x \(abcdef1\)[\s\S]*assert 1 == 2/);
  });
  it('fica calado quando tudo passa', async () => assert.deepEqual((await cenario({ voltas: [[check('api', null)], [check('api', 'success')]] })).nomes, []));
  it('fica calado com vermelho que ja existia no commit anterior', async () =>
    assert.deepEqual((await cenario({ voltas: [[check('api', 'failure'), check('web', 'failure')]], antes: [check('api', 'failure')] })).nomes, ['web']));
  it('desiste cedo quando o repo nao tem CI', async () => assert.ok((await cenario({ voltas: [[]] })).relogio <= 120000));
  it('para quando outro push substitui o commit', async () => assert.deepEqual((await cenario({ voltas: [[check('api', null)], [check('api', 'failure')]], trocaNaVolta: 2 })).nomes, []));
  it('tenta de novo quando a rede cai', async () => assert.deepEqual((await cenario({ voltas: ['rede', [check('api', 'failure')]] })).nomes, ['api']));
  it('termina antes do timeout do hook', async () => assert.ok((await cenario({ voltas: [[check('api', null)]] })).relogio < 1800000));

  for (const [comando, esperado] of [
    ['git push', 'C:/w'], ['git push -u origin feat/x 2>&1 | tail -2', 'C:/w'], ['cd /c/a/b && git add . && git push', 'C:/a/b'],
    ['cd ~/repos/x && git push', `${homedir()}/repos/x`], ['git -C "C:/a b" push origin main', 'C:/a b'], ['GH_TOKEN=x gh pr create --fill', 'C:/w'],
    ['cd api && git push', 'C:/w/api'],
  ]) it(`acha a pasta de: ${comando}`, { skip: process.platform !== 'win32' && /C:|\/c\//.test(comando) && 'caminho do Windows' }, () => assert.equal(pastaDoPush(comando, 'C:/w'), resolve(esperado)));

  for (const [entrada, comando, tela, esperado] of [
    [undefined, 'git push', 'cli', false], ['pr', 'gh pr create --fill', 'cli', false], ['pr', 'gh pr create --fill', undefined, false],
    ['pr', 'git push -u origin feat/x && gh pr create --fill', 'cli', true], [undefined, 'git push -u origin feat/x && gh pr create --fill', 'cli', false],
    [undefined, 'git push', 'sdk-cli', true], [undefined, 'git push', 'sdk-ts', true],
  ]) it(`${esperado ? 'dispensa' : 'vigia'}: ${comando}, entrada ${entrada ?? 'push'}, tela ${tela}`, () => assert.equal(dispensa({ comando, entrada, tela }), esperado));

  for (const comando of ['git status', 'echo "git push"', 'git push --dry-run', 'grep -n "gh pr create" x.js'])
    it(`ignora: ${comando}`, () => assert.equal(pastaDoPush(comando, 'C:/w'), null));
});
