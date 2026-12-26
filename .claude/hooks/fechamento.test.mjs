import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HOOK = join(import.meta.dirname, 'fechamento.js');
const PASTA = mkdtempSync(join(tmpdir(), 'fecha-'));
after(() => rmSync(PASTA, { recursive: true, force: true }));
const PR = 'https://github.com/dono/repo/pull/12';
const pedido = { type: 'user', message: { content: 'faz ai' } };
const uso = (id, name, input) => ({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const saida = (id, content) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
const bash = (id, command) => uso(id, 'Bash', { command });
const criaPr = [bash('1', 'gh pr ' + 'create --title x'), saida('1', PR)];
const tela = uso('2', 'Edit', { file_path: 'C:/app/src/Home.tsx' });

const casos = [
  ['cobra PR sem link', [pedido, ...criaPr], 'Abri a PR.', 2],
  ['aceita PR com link', [pedido, ...criaPr], `Pronto. ${PR}`, 0],
  ['ignora PR de turno anterior', [pedido, ...criaPr, pedido], 'ok', 0],
  ['ignora PR so consultada', [pedido, bash('1', 'gh pr view 12'), saida('1', PR)], 'Li a PR.', 0],
  ['cobra tela nao olhada', [pedido, tela], 'Pronto.', 2],
  ['aceita tela com print', [pedido, tela, uso('3', 'mcp__playwright__browser_take_screenshot', {})], 'Pronto.', 0],
  ['cobra quando o print veio antes da mudanca', [pedido, uso('3', 'mcp__playwright__browser_take_screenshot', {}), tela], 'Pronto.', 2],
  ['aceita quem assume que nao olhou', [pedido, tela], 'Pronto. Não olhei a tela: falta a VPN.', 0],
  ['ignora teste de componente', [pedido, uso('2', 'Edit', { file_path: 'C:/app/Home.test.tsx' })], 'Pronto.', 0],
  ['cobra docker esquecido', [pedido, bash('4', 'docker compose up -d')], 'Pronto.', 2],
  ['aceita docker desligado', [pedido, bash('4', 'docker compose up -d'), bash('5', 'docker compose down')], 'Pronto.', 0],
  ['ignora leitura de docker', [pedido, bash('4', 'docker ps')], 'Pronto.', 0],
];

// Saida 0 com decision no JSON: exit 2 no Stop pode ser lido como hook ausente.
function cobrou({ status, stdout, stderr }) {
  assert.equal(status, 0, stderr);
  return stdout ? JSON.parse(stdout).decision === 'block' : false;
}

function roda(entradas, resposta, extra = {}) {
  const transcript = join(PASTA, 't.jsonl');
  writeFileSync(transcript, entradas.map((e) => JSON.stringify(e)).join('\n') + '\n');
  const evento = { hook_event_name: 'Stop', transcript_path: transcript, last_assistant_message: resposta, background_tasks: [], ...extra };
  return spawnSync(process.execPath, [HOOK], { input: JSON.stringify(evento), encoding: 'utf8' });
}

for (const [nome, entradas, resposta, codigo] of casos) {
  test(nome, () => assert.equal(cobrou(roda(entradas, resposta)), codigo === 2));
}

test('pede a resposta inteira, nao so o link', () => {
  const { reason } = JSON.parse(roda([pedido, ...criaPr], 'O CI passou. Agora escrevo o resumo.').stdout);
  assert.match(reason, /resposta final inteira/);
  assert.ok(reason.includes(PR));
});
test('cobra uma vez so', () => assert.equal(roda([pedido, tela], 'Pronto.', { stop_hook_active: true }).stdout, ''));
test('espera agente em segundo plano', () => assert.equal(roda([pedido, tela], 'Pronto.', { background_tasks: [{ type: 'subagent' }] }).stdout, ''));
