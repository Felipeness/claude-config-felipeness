// node --test mencao.test.mjs   casos tirados de commits, PRs e branches reais, sem nome de cliente
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import mencao from './mencao-regras.js';
import gancho from './mencao.js';

const { achaMencoes, reescreve } = mencao;
const { avalia, achadosDoDiff } = gancho;
const camadas = (texto, tipo, opcoes) => [...new Set(achaMencoes(texto, tipo, opcoes).map((a) => a.camada))];

const ASSINATURA = [
  'fix: x\n\nClaude-Session: https://claude.ai/code/session_abc',
  'fix: x\n\nCo-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>',
  'fix: x\n\nCo-authored-by: Cursor Agent <cursoragent@cursor.com>',
  'fix: x\n\nCo-authored-by: Copilot <198982749+Copilot@users.noreply.github.com>',
  'fix: x\n\nAssisted-by: Claude Code',
  '🤖 Generated with [Claude Code](https://claude.com/claude-code)',
  'Generated with Claude Code',
  '_Gerado pelo Claude_',
  '*Sent using* @Claude',
  'Made with Cursor',
  'veja https://claude.ai/share/abc',
];
for (const texto of ASSINATURA) {
  test(`barra assinatura em todo tipo: ${JSON.stringify(texto).slice(0, 60)}`, () => {
    for (const tipo of mencao.TIPOS) assert.ok(camadas(texto, tipo).includes('assinatura'), tipo);
  });
}

const PROCESSO = [
  'docs: add CLAUDE.md with full architecture',
  'docs(superpowers): spec, design, gate e plano',
  'Spec em docs/superpowers/specs/2026-07-06-*.',
  'docs: phase gate post-spec do contrato de fluxo',
  'docs: auditoria e gate post-plan dos servicos',
  'chore: add project constitution',
  'fix: aplica findings da review adversarial (3 agentes) no counts',
  '26 metodos matematicos via 11 agentes paralelos.',
  'fix: aplica correcoes dos agentes espelho na onda 0',
  'docs(app): persist 25-agent audit findings',
  'docs: auditoria multi-agente e plano de remediacao',
  'Melhorias baseadas no Ultrathink Code Review:',
  'fix: address ultrathink-review findings on cost guard',
  'dead code removal per the code-quality skill audit',
  '// ponytail: um SET NX por protocolo em paralelo',
  'passou no verificar-entrega antes de subir',
  'cores do segundo handoff do Claude Design',
  'Descrição gerada automaticamente.',
  'commit escrito por IA',
  'texto feito com ajuda da IA',
  'revisado por subagente',
  'worktree-agent-a8cc780c7cb66b626',
];
for (const texto of PROCESSO) {
  test(`barra rastro em produto e libera em ferramenta: ${texto.slice(0, 50)}`, () => {
    assert.ok(camadas(texto, 'comum').includes('processo'));
    assert.ok(camadas(texto, 'produto').includes('processo'));
    assert.deepEqual(camadas(texto, 'ferramenta'), []);
  });
}

const ASSUNTO = [
  'feat(llm): adapter openai com ferramentas e embeddings',
  'extrai o ranking via Claude, sem chave vira vazio',
  'fix: acesso ao studio de ia',
  'a skill carrega o tom e a IA aciona o fluxo',
  'troca claude-haiku-4-5 por sonnet 4.6',
  'erro na API do Gemini',
  'fix(studio-copilot): visao compacta',
  'feat: resposta sugerida gerada por IA no chat',
];
for (const texto of ASSUNTO) {
  test(`barra assunto so em comum: ${texto.slice(0, 50)}`, () => {
    assert.ok(camadas(texto, 'comum').includes('assunto'));
    assert.deepEqual(camadas(texto, 'produto'), []);
  });
}

const LIMPO = [
  'com a tela de login ligada o logout ia pro Angular do mesmo jeito',
  'cada lote ia na federada dentro da requisicao',
  'depois de ir para a fila, o evento ia com actor null',
  'perf: rolagem do chat pagina pelo cursor do all_msgs',
  'fix: Cursor de paginacao volta nulo no fim',
  'converte audio para opus 48 kHz com ffmpeg',
  'codec opus 1.3 no container ogg',
  'filtra por signo: touro, gemini e virgo no horoscopo',
  'fix: set identifiable user-agent on shared http client',
  'bloqueia ClaudeBot e GPTBot no robots.txt',
  'painel mostra 3 agentes online na fila de atendimento',
  'atribui o protocolo ao agente humano do turno',
  'docs: add OpenAPI spec auto-generated from Zod schemas',
  'client gerado automaticamente a partir do OpenAPI',
  'Co-authored-by: Ana Souza <ana@example.com>',
  'Co-authored-by: Claude Dupont <claude.dupont@example.com>',
  'foto de Jean-Claude no cadastro',
  'O CADASTRO NAO IA PARA A TELA SEGUINTE',
  'talent pick in the skill build table',
  'refactor: hook de pre-commit roda a suite',
  'constitution of the board in the condo bylaws',
  'suporte a IA-32 removido do build',
];
for (const texto of LIMPO) {
  test(`deixa passar em comum: ${texto.slice(0, 55)}`, () => assert.deepEqual(achaMencoes(texto, 'comum').map((a) => a.termo), []));
}

test('trata tipo desconhecido como o mais rigido', () => {
  assert.equal(achaMencoes('usa LLM', 'qualquer').length, 1);
});

test('le ia em nome de branch sem acusar palavra comum', () => {
  assert.deepEqual(camadas('fix/studio-ia-seed', 'comum', { branch: true }), ['assunto']);
  assert.deepEqual(camadas('fix/http-client-user-agent', 'comum', { branch: true }), []);
});

test('apaga o selo e preserva o resto da mensagem', () => {
  const r = reescreve('fix: corrige o total\n\nO imposto entrava duas vezes.\n\nClaude-Session: https://claude.ai/code/session_x');
  assert.deepEqual(r, { texto: 'fix: corrige o total\n\nO imposto entrava duas vezes.', pendentes: [] });
});

test('troca o que e mecanico e devolve o que pede reescrita', () => {
  assert.equal(reescreve('fix: aplica findings da review adversarial (3 agentes) no counts').texto, 'fix: aplica findings da review adversarial no counts');
  assert.equal(reescreve('// ponytail: teto de 100').texto, '// shortcut: teto de 100');
  assert.equal(reescreve('usa LLM no resumo').pendentes.length, 1);
});

test('reescrever duas vezes da o mesmo texto', () => {
  for (const t of [...ASSINATURA, ...PROCESSO, ...ASSUNTO, ...LIMPO]) {
    const uma = reescreve(t).texto;
    assert.equal(reescreve(uma).texto, uma);
  }
});

test('nao muda texto limpo', () => {
  for (const t of LIMPO) assert.equal(reescreve(t).texto, t);
});

test('termina rapido em texto grande', () => {
  const inicio = performance.now();
  achaMencoes('review de agentes com a IA e o cursor '.repeat(5000), 'comum');
  assert.ok(performance.now() - inicio < 1500);
});

// ---------- hook ----------
const bash = (command) => ({ tool_name: 'Bash', tool_input: { command }, cwd: tmpdir() });
const comum = () => 'comum';
const BARRADOS = [
  'git commit -m "docs: add CLAUDE.md"',
  'cd /c/x && git add -A && git commit -q -m "fix: x" -m "Achado na revisao com 3 agentes" 2>&1 | tail -1',
  "git commit -m \"$(cat <<'EOF'\nfix: x\n\nClaude-Session: https://claude.ai/code/session_1\nEOF\n)\"",
  "cat > corpo.md <<'EOF'\nplano em docs/superpowers/plans/x.md\nEOF\ngh pr create --title \"fix: x\" --body-file corpo.md",
  'GH_TOKEN="$(gh auth token -u alguem)" gh pr comment 12 --body "feito com ajuda do Claude"',
  "gh api repos/a/b/issues/1/comments -f body='usei a IA pra revisar'",
  "gh api -X PATCH repos/a/b/pulls/1 -f body='usa LLM'",
  'git push -u origin worktree-agent-a8cc780c7cb66b626',
  'git checkout -b claude/fix-login',
  "git commit -m @'\nfix: x\n\nGenerated with Claude Code\n'@",
];
for (const c of BARRADOS) test(`hook barra: ${c.slice(0, 60).replace(/\n/g, ' ')}`, () => assert.match(avalia(bash(c), comum) ?? '', /BLOCKED/));

const LIBERADOS = [
  'git log --grep="Claude-Session" --oneline',
  'gh pr view 12 --comments | grep "Claude Code"',
  'git -C C:/Users/felip/.claude commit -m "chore: ajusta config"',
  'git commit -F C:/Users/felip/AppData/Local/Temp/claude/s/1/msg.txt',
  'cd ~/.claude && git add hooks && git commit -m "fix: corrige o hook"',
  "python - <<'EOF'\nprint('claude')\nEOF\ngit commit -m \"fix: x\"",
  'gh api -X GET search/issues -f q="repo:a/b claude"',
  "echo '{\"command\":\"git commit -m claude\"}' | node hook.js",
  'git config --get mencao.tipo',
];
for (const c of LIBERADOS) test(`hook libera: ${c.slice(0, 60).replace(/\n/g, ' ')}`, () => assert.equal(avalia(bash(c), comum), null));

test('hook nao deixa o agente mudar a chave do repositorio', () => {
  assert.match(avalia(bash('git config --local mencao.tipo ferramenta')), /decisão do usuário/);
});

test('hook olha conector que escreve e ignora o que le', () => {
  const evento = (tool_name, tool_input) => ({ tool_name, tool_input, cwd: tmpdir() });
  assert.match(avalia(evento('mcp__claude_ai_Slack__slack_send_message', { channel_id: 'C1', text: 'pedi pro Claude revisar' }), comum), /BLOCKED/);
  assert.match(avalia(evento('mcp__atlassian__addOrEditJiraIssueComment', { body: { content: [{ text: 'gate post-plan ok' }] } }), comum), /BLOCKED/);
  assert.equal(avalia(evento('mcp__claude_ai_Slack__slack_send_message', { channel_id: 'C1', text: 'subiu em hml' }), comum), null);
  assert.equal(avalia(evento('mcp__atlassian__search', { query: 'claude' }), comum), null);
  assert.equal(avalia(evento('mcp__atlassian__createConfluenceContent', { title: 'Gateway de LLM', body: 'limite por modelo' }), comum), null);
  assert.equal(avalia(evento('mcp__atlassian__executeWrite', { name: 'updateConfluencePage', inputs: { body: 'uso de IA no suporte' } }), comum), null);
  assert.match(avalia(evento('mcp__atlassian__createConfluenceContent', { body: 'revisado por subagente' }), comum), /deixe o usuário enviar/);
});

test('diff conta comentario e ignora nome de pacote', () => {
  const diff = '+++ b/src/a.ts\n+import x from "@anthropic-ai/sdk";\n+// chama a Anthropic direto\n+++ b/package-lock.json\n+"openai": "1"';
  assert.equal(achadosDoDiff(diff, 'comum').length, 1);
  assert.equal(achadosDoDiff(diff, 'produto').length, 0);
});

test('heredoc so conta para o comando que o recebe', () => {
  const corpo = 'feito por subagente\nEOF';
  const passa = [
    `git commit -q -m "fix: corrige total" && python - <<'EOF'\n${corpo}`,
    `git commit -m "fix: a; b"; cat > nota.txt <<'EOF'\n${corpo}`,
  ];
  const barra = [
    `git commit -F - <<'EOF'\n${corpo}`,
    `git commit -F - 2>&1 <<'EOF'\n${corpo}`,
    `ls; git commit -m "$(cat <<'EOF'\n${corpo}\n)"`,
    `cat <<'EOF' | git commit -F -\n${corpo}`,
    `cat > m.txt <<'EOF'\n${corpo}\ngit commit -F m.txt`,
    `git -C "C:/x y" commit -F - <<'EOF'\n${corpo}`,
  ];
  for (const comando of passa) assert.equal(avalia({ ...bash(comando), cwd: tmpdir() }), null, comando);
  for (const comando of barra) assert.match(avalia({ ...bash(comando), cwd: tmpdir() }) ?? 'passou', /subagente/, comando);
});

test('de ponta a ponta: le a chave do repositorio e confere a branch', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'mencao-'));
  const git = (...a) => execFileSync('git', ['-C', pasta, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.hooksPath=/dev/null', ...a], { stdio: 'pipe' });
  const gate = () => spawnSync(process.execPath, [join(import.meta.dirname, 'mencao.js'), '--diff', 'main'], { cwd: pasta, encoding: 'utf8' });
  try {
    git('init', '-q', '-b', 'main');
    git('config', 'user.email', 't@example.com'); // a conferencia le o e-mail do repositorio; sem isto vale o da maquina
    git('commit', '-q', '--allow-empty', '-m', 'chore: inicio');
    git('switch', '-q', '-c', 'feat/resumo');
    writeFileSync(join(pasta, 'a.js'), '// resumo feito pelo LLM do produto\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'feat: resumo do atendimento');
    assert.equal(gate().status, 2);
    git('config', '--local', 'mencao.tipo', 'produto');
    assert.equal(gate().status, 0);
    assert.equal(avalia({ ...bash('git commit -m "feat: resumo com LLM"'), cwd: pasta }), null);

    // Plano versionado sai num aviso so, com o comando que resolve, e nao um por linha dele.
    mkdirSync(join(pasta, 'docs/superpowers/plans'), { recursive: true });
    writeFileSync(join(pasta, 'docs/superpowers/plans/x.md'), '# Plano\nUse superpowers:executing-plans\nPhase Gate post-plan\n');
    git('add', '-A', '-f');
    git('commit', '-q', '-m', 'docs: anota o desenho');
    const { status, stderr } = gate();
    assert.equal(status, 2);
    assert.equal(stderr.match(/^- \[/gm).length, 1);
    assert.match(stderr, /git rm --cached/);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
