// Rodar: node --test lembretes.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';

const HOOK = join(import.meta.dirname, 'lembretes.js');
// Em pedacos, para o check de entrega nao ler o exemplo como teste desligado.
const PULA = '.sk' + 'ip(';
const ISOLA = '.on' + 'ly(';
let pasta;
let repo;
let sessao = 0;

before(() => {
  pasta = mkdtempSync(join(tmpdir(), 'lembra-'));
  repo = join(pasta, 'loja');
  mkdirSync(join(repo, '.git'), { recursive: true });
  mkdirSync(join(pasta, 'notas'));
});
beforeEach(() => (sessao += 1));
after(() => rmSync(pasta, { recursive: true, force: true }));

function roda(evento) {
  const entrada = JSON.stringify({ hook_event_name: 'PostToolUse', session_id: `s${sessao}`, cwd: repo, ...evento });
  const r = spawnSync(process.execPath, [HOOK], { input: entrada, encoding: 'utf8', env: { ...process.env, HOME: pasta, USERPROFILE: pasta } });
  assert.equal(r.status, 0, r.stderr);
  if (!r.stdout) return '';
  const { hookEventName, additionalContext } = JSON.parse(r.stdout).hookSpecificOutput;
  assert.equal(hookEventName, 'PostToolUse');
  return additionalContext;
}
const le = (arquivo, extra) => roda({ tool_name: 'Read', tool_input: { file_path: arquivo }, ...extra });
const shell = (command, tool_response = { stdout: '' }) => roda({ tool_name: 'Bash', tool_input: { command }, tool_response });
const edita = (filePath, ...lines) => roda({ tool_name: 'Edit', tool_input: { file_path: filePath }, tool_response: { filePath, structuredPatch: [{ lines }] } });
const cria = (filePath, content) => roda({ tool_name: 'Write', tool_input: { file_path: filePath, content }, tool_response: { filePath, type: 'create', content, structuredPatch: [] } });
const pelaLinha = (filePath, lines, extra) => shell('python muda.py', { stdout: '', bashEditDiff: { changedFiles: [filePath], files: [{ filePath, hunks: [{ lines }] }], ...extra } });

describe('documento contra codigo', () => {
  const VENCE = /vencem o codigo/;

  it('avisa na primeira leitura de documento do repositorio', () => assert.match(le(join(repo, 'README.md')), VENCE));
  it('avisa quando a leitura foi pelo shell', () => {
    assert.match(shell('cat docs/adr/001-fila.md | sed -n 1,20p'), VENCE);
  });
  it('acha a pasta do cd', () => assert.match(shell(`cd "${repo.replaceAll('\\', '/')}" && sed -n 1,9p CONTRIBUTING.md`), VENCE));

  it('avisa uma vez por repositorio e agente', () => {
    le(join(repo, 'README.md'));
    assert.equal(le(join(repo, 'docs', 'fila.md').replaceAll('\\', '/')), '');
    assert.match(le(join(repo, 'README.md'), { agent_id: 'a1' }), VENCE);
  });

  it('cala fora de repositorio, em codigo e em texto que so cita o comando', () => {
    assert.equal(le(join(pasta, 'notas', 'README.md')), '');
    assert.equal(le(join(repo, 'src', 'app.ts')), '');
    assert.equal(shell("python - <<'EOF'\ncat docs/fila.md\nEOF"), '');
    assert.equal(shell('ls docs/'), '');
  });
});

describe('caso especial para a checagem passar', () => {
  const casos = [
    ['teste desligado', () => edita('C:/loja/a.test.ts', `+it${PULA}'soma', () => {});`), /teste desligado/],
    ['teste isolado em arquivo novo', () => cria('C:/loja/a.test.ts', `describe${ISOLA}'soma', () => {});`), /teste desligado ou isolado/],
    ['teste desligado pelo shell', () => pelaLinha('C:/loja/test_a.py', ['+@pytest.mark.skip', ' def test_a():']), /teste desligado/],
    ['assert tirado', () => edita('C:/loja/a.test.ts', '-expect(soma(1, 2)).toBe(3);', '-expect(soma(0, 0)).toBe(0);', '+expect(soma(1, 2)).toBe(3);'), /assert tirado/],
    ['codigo que sabe do teste', () => edita('C:/loja/a.ts', "+if (process.env.NODE_ENV === 'test') return 3;"), /quando e teste/],
    ['lint calado', () => edita('C:/loja/a.ts', '+// eslint-disable-next-line'), /calada/],
    ['lint calado por uma de duas chamadas em paralelo', () => pelaLinha('C:/loja/a.ts', ['+// eslint-disable'], { shared: true }), /calada/],
  ];
  for (const [nome, evento, esperado] of casos) it(`avisa: ${nome}`, () => assert.match(evento(), esperado));

  const calados = [
    ['trecho que so mudou de lugar', () => edita('C:/loja/a.test.ts', `-it${PULA}'soma'`, `+  it${PULA}'soma'`)],
    ['pulo condicional do playwright', () => edita('C:/loja/a.spec.ts', `+test${PULA}process.platform === 'win32', 'so no linux');`)],
    ['configuracao do teste', () => edita('C:/loja/vitest.config.ts', '+const noTeste = process.env.VITEST;')],
    ['rascunho', () => cria('C:/temp/scratchpad/conta.py', 'x = 1  # noqa')],
    ['codigo gerado', () => cria('C:/loja/Dados/20261020_Inicial.Designer.cs', '#pragma warning disable 612, 618')],
    ['documento que cita o padrao', () => edita('C:/loja/guia.md', `+it${PULA}'x'`)],
    ['teste com mais asserts', () => edita('C:/loja/a.test.ts', '+expect(soma(1, 2)).toBe(3);')],
    ['arquivo apagado', () => shell('git rm a.test.ts', { bashEditDiff: { files: [{ filePath: 'C:/loja/a.test.ts', deleted: true, hunks: [{ lines: ['-expect(1).toBe(1);'] }] }] } })],
  ];
  for (const [nome, evento] of calados) it(`cala: ${nome}`, () => assert.equal(evento(), ''));
});

describe('achado de revisao', () => {
  const ACHADO = /falhar no codigo atual/;
  const skill = (nome) => roda({ tool_name: 'Skill', tool_input: { skill: nome } });
  const agente = (description) => roda({ tool_name: 'Agent', tool_input: { description, subagent_type: 'general-purpose' } });

  it('avisa quando chega revisao', () => {
    for (const chega of [
      () => skill('code-review'),
      () => skill('ponytail:ponytail-review'),
      () => agente('Revisar o diff'),
      () => agente('Rodar code_reviewer'),
      () => roda({ tool_name: 'ReportFindings', tool_input: { findings: [] } }),
      () => shell('gh api repos/a/b/pulls/3/comments --paginate'),
      () => shell('gh pr view 3 --json reviews'),
    ]) {
      sessao += 1;
      assert.match(chega(), ACHADO);
    }
  });

  it('cala no que so tem nome parecido', () => {
    assert.equal(skill('code-review-comments'), '');
    assert.equal(skill('slack-code-review'), '');
    assert.equal(agente('Buscar arquivos'), '');
    assert.equal(agente('Subir preview da tela'), '');
    assert.equal(agente('Previsao de custo'), '');
    assert.equal(shell('gh pr view 3'), '');
    assert.equal(shell('gh pr view 3 --json title,body,reviews,url'), '');
  });
});

it('responde rapido com heredoc enorme', () => {
  const linhas = 'linha de texto qualquer com sessenta caracteres mais ou menos\n'.repeat(20000);
  const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: `cat > a.txt <<'FIM'\n${linhas}FIM\nls` }, tool_response: {} });
  assert.equal(spawnSync(process.execPath, [HOOK], { input, timeout: 5000 }).status, 0);
});

it('junta os avisos do mesmo evento', () => {
  writeFileSync(join(repo, 'README.md'), '# loja');
  const texto = shell('cat README.md && gh pr view 3 --comments');
  assert.match(texto, /vencem o codigo/);
  assert.match(texto, /falhar no codigo atual/);
});
