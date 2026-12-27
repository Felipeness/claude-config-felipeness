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
const codigo = uso('6', 'Edit', { file_path: 'C:/app/src/soma.ts' });
const mudaPeloShell = (id, command, ...changedFiles) => [bash(id, command), { ...saida(id, ''), toolUseResult: { bashEditDiff: { changedFiles } } }];
const PASSOU = 'Pronto. Os testes passaram.';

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
  ['cobra edicao depois do teste', [pedido, bash('7', 'npm test'), codigo], PASSOU, 2],
  ['cobra edicao pelo shell depois do teste', [pedido, bash('7', 'npm test'), ...mudaPeloShell('8', 'sed -i s/a/b/ src/soma.ts', 'C:/app/src/soma.ts')], 'Suite: 12 de 12 passaram.', 2],
  ['cobra quando so parte da suite rodou', [pedido, codigo, bash('7', 'npx vitest run src/soma.test.ts')], PASSOU, 2],
  ['aceita suite inteira depois da edicao', [pedido, codigo, bash('7', 'npx vitest run src/soma.test.ts'), bash('8', 'pnpm run test')], PASSOU, 0],
  ['aceita todos os testes da pasta', [pedido, codigo, bash('7', 'node --test hooks/*.test.mjs')], PASSOU, 0],
  ['aceita edicao e teste no mesmo comando', [pedido, ...mudaPeloShell('7', 'node muda.js && npm test', 'C:/app/src/soma.ts')], PASSOU, 0],
  ['cobra total com ponto de milhar', [pedido, bash('7', 'npm test'), codigo], '1.213 de 1.213 casos passaram.', 2],
  ['aceita build depois da edicao', [pedido, codigo, bash('7', 'dotnet build tests/Soma.csproj')], 'O build passou.', 0],
  ['aceita CI verde', [pedido, codigo, bash('7', 'gh pr checks 12 --watch')], 'Os testes passaram no CI.', 0],
  ['cobra teste quando so o tipo rodou', [pedido, codigo, bash('7', 'npx tsc --noEmit')], PASSOU, 2],
  ['nao conta commit nem leitura como teste', [pedido, codigo, bash('7', 'git commit -m "fix: make soma right"'), bash('8', 'cat jest.config.js')], PASSOU, 2],
  ['cobra teste escolhido pelo nome', [pedido, codigo, bash('7', 'pnpm test -- -t soma')], PASSOU, 2],
  ['cobra so o que mudou', [pedido, codigo, bash('7', 'pnpm vitest run --changed')], PASSOU, 2],
  ['aceita teste de um pacote do monorepo', [pedido, codigo, bash('7', 'pnpm --filter web test')], PASSOU, 0],
  ['aceita projeto de teste do dotnet', [pedido, codigo, bash('7', 'dotnet test tests/Soma.Tests.csproj')], PASSOU, 0],
  ['aceita teste dentro do docker', [pedido, codigo, bash('7', 'docker compose run -t api npm test'), bash('8', 'docker compose down')], PASSOU, 0],
  ['aceita pytest do ambiente do projeto', [pedido, codigo, bash('7', 'cd apps/api && .venv/Scripts/python.exe -m pytest -q')], PASSOU, 0],
  ['aceita pytest pelo uv', [pedido, codigo, bash('7', 'timeout 200 uv run --extra dev pytest -q > base.log 2>&1')], PASSOU, 0],
  ['aceita vitest chamado pelo node', [pedido, codigo, bash('7', 'node node_modules/vitest/vitest.mjs run')], PASSOU, 0],
  ['aceita suite por script do projeto', [pedido, codigo, bash('7', 'bash tooling/check.sh completo')], PASSOU, 0],
  ['nao conta a conferencia do diff como teste', [pedido, codigo, bash('7', 'bash ~/.claude/skills/verificar-entrega/scripts/check.sh origin/main')], PASSOU, 2],
  ['aceita a conferencia do diff como checagem', [pedido, codigo, bash('7', 'bash ~/.claude/skills/verificar-entrega/scripts/check.sh origin/main')], 'O check passou.', 0],
  ['aceita py do Windows', [pedido, codigo, bash('7', 'py -m pytest -q')], PASSOU, 0],
  ['aceita maven que testa no caminho', [pedido, codigo, bash('7', './mvnw package')], PASSOU, 0],
  ['aceita turbo com filtro de pacote', [pedido, codigo, bash('7', 'pnpm turbo run test --filter=web')], PASSOU, 0],
  ['aceita suite por script da pasta de testes', [pedido, codigo, bash('7', 'bash tests/run.sh')], PASSOU, 0],
  ['aceita suite por indice em node', [pedido, codigo, bash('7', 'node test/index.js')], PASSOU, 0],
  ['cobra arquivo de teste rodado direto', [pedido, codigo, bash('7', 'node hooks/soma.test.mjs')], PASSOU, 2],
  ['cobra quando so o e2e rodou', [pedido, codigo, bash('7', 'npm run test:e2e')], PASSOU, 2],
  ['nao le o texto da PR como filtro de teste', [pedido, codigo, bash('7', 'gh pr ' + 'create -t "fix: soma" -b "cobre soma.test.ts"')], PASSOU, 0],
  ['aceita script de teste', [pedido, codigo, bash('7', 'cd scripts && python test_check.py')], 'check.py: 208/208 passou.', 0],
  ['aceita quem diz que rodou so parte', [pedido, codigo, bash('7', 'npx vitest run src/soma.test.ts')], 'Os testes da soma passaram. Só rodei os dela.', 0],
  ['aceita quem diz que falhou', [pedido, codigo], 'Os testes não passaram.', 0],
  ['aceita negacao longe do verbo', [pedido, codigo], 'Os testes ainda não estão passando.', 0],
  ['ignora contagem de etapa', [pedido, codigo], 'Etapa 3 de 8: falta o teste.', 0],
  ['ignora etapa concluida', [pedido, codigo], 'Etapa 3 de 3 ok.', 0],
  ['ignora resposta sem afirmar', [pedido, codigo], 'Mudei a soma.', 0],
  ['ignora troca de branch', [pedido, bash('7', 'npm test'), ...mudaPeloShell('8', 'git switch main', 'C:/app/src/soma.ts')], PASSOU, 0],
  ['ignora rascunho', [pedido, bash('7', 'npm test'), uso('8', 'Write', { file_path: 'C:/Temp/scratchpad/conta.py' })], PASSOU, 0],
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
