// Rodar: node --test piora-do-codigo.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';

const HOOK = join(import.meta.dirname, 'piora-do-codigo.js');
const DECLARATIVA = `export const aprovado = (mensagens: Mensagem[]): boolean => {
  const pedido = mensagens.findLastIndex((m) => m.papel === 'usuario');
  const resposta = mensagens.slice(pedido + 1).findLast((m) => m.tipo === 'aprovacao');
  return resposta?.valor === 'sim';
};
`;
const LACO = `export const aprovado = (mensagens: Mensagem[]): boolean => {
  let decisao: string | undefined;
  for (const m of [...mensagens].reverse()) {
    if (m.papel === 'usuario') break;
    if (m.tipo === 'aprovacao') decisao ??= m.valor;
  }
  return decisao === 'sim';
};
`;
const decide = (nome, desvios, fim = '') => `export function ${nome}(caso: number) {
${Array.from({ length: desvios }, (_, n) => `  if (caso === ${n}) return envia(${n});\n`).join('')}${fim}  return 0;
}
`;
const RAMO = '  if (caso > 50) {\n    if (caso > 90) return envia(9);\n  }\n';

let casa;
let repo;
let sessao = 0;

const git = (...args) => assert.equal(spawnSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args]).status, 0, args.join(' '));
const grava = (arquivo, texto) => {
  mkdirSync(dirname(join(repo, arquivo)), { recursive: true });
  writeFileSync(join(repo, arquivo), texto);
};

before(() => {
  casa = mkdtempSync(join(tmpdir(), 'piora-'));
  repo = join(casa, 'loja');
  mkdirSync(repo);
  git('init', '-q', '-b', 'main');
  for (const [chave, valor] of [['user.name', 'Teste'], ['user.email', 'teste@local'], ['core.autocrlf', 'false'], ['core.fsmonitor', 'false']]) git('config', chave, valor);
  grava('src/taxa.ts', decide('taxa', 20));
  git('add', '-A');
  git('commit', '-qm', 'chore: base');
});
beforeEach(() => (sessao += 1));
after(() => rmSync(casa, { recursive: true, force: true }));

function roda(evento) {
  const input = JSON.stringify({ session_id: `s${sessao}`, cwd: repo, ...evento });
  const r = spawnSync(process.execPath, [HOOK], { input, encoding: 'utf8', env: { ...process.env, HOME: casa, USERPROFILE: casa } });
  assert.equal(r.status, 0, r.stderr);
  if (!r.stdout) return '';
  const { decision, reason, hookSpecificOutput } = JSON.parse(r.stdout);
  if (evento.hook_event_name !== 'PostToolUseFailure') {
    assert.equal(decision, 'block');
    return reason;
  }
  assert.equal(hookSpecificOutput.hookEventName, 'PostToolUseFailure');
  return hookSpecificOutput.additionalContext;
}

// Um trecho so, do arquivo inteiro: e o formato do diff que o Bash devolve.
const trecho = (antes, agora) => {
  const linhas = (texto) => (texto ? texto.replace(/\n$/, '').split('\n') : []);
  const [velhas, novas] = [linhas(antes), linhas(agora)];
  return { oldStart: 1, oldLines: velhas.length, newStart: 1, newLines: novas.length, lines: [...velhas.map((l) => `-${l}`), ...novas.map((l) => `+${l}`)] };
};
const pelaLinha = (arquivo, antes, agora, { command = 'python muda.py', ...diff } = {}) => {
  grava(arquivo, agora);
  const files = [{ filePath: join(repo, arquivo), hunks: [trecho(antes, agora)] }];
  return roda({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { bashEditDiff: { files, changedFiles: [join(repo, arquivo)], ...diff } } });
};
const edita = (arquivo, antes, agora, originalFile = antes) => {
  grava(arquivo, agora);
  return roda({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: join(repo, arquivo) }, tool_response: { filePath: join(repo, arquivo), originalFile, structuredPatch: [trecho(antes, agora)] } });
};
const cria = (arquivo, content) => {
  grava(arquivo, content);
  return roda({ hook_event_name: 'PostToolUse', tool_name: 'Write', tool_input: { file_path: join(repo, arquivo), content }, tool_response: { filePath: join(repo, arquivo), type: 'create', content, originalFile: null, structuredPatch: [] } });
};
// O comando que termina em erro chega por outro evento, sem dizer o que mudou.
const falha = (command, extra) => roda({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command }, error: 'Exit code 1', duration_ms: 50, ...extra });
const termina = (extra) => roda({ hook_event_name: 'Stop', ...extra });

describe('acusa na hora', () => {
  it('busca que virou laco com let, editada pelo shell', () => {
    const aviso = pelaLinha('src/plano.ts', DECLARATIVA, LACO);
    assert.match(aviso, /src\/plano\.ts:1 aprovado: virou laco com let/);
    assert.match(aviso, /suba o `lib` do tsconfig/);
  });
  it('duas chamadas em paralelo', () => assert.match(pelaLinha('src/plano.ts', DECLARATIVA, LACO, { shared: true }), /virou laco/));
  it('a mesma troca pela ferramenta Edit', () => assert.match(edita('src/plano.ts', DECLARATIVA, LACO), /virou laco com let/));
  it('funcao ja complexa que ganhou um ramo', () => {
    assert.match(edita('src/regra.ts', decide('regra', 20), decide('regra', 20, RAMO)), /regra: funcao com complexidade 23, era 20/);
  });
  it('Edit que chega so com os trechos, sem o arquivo de antes', () => {
    assert.match(edita('src/regra.ts', decide('regra', 20), decide('regra', 20, RAMO), null), /complexidade 23, era 20/);
  });
  it('comando que volta um arquivo do git e edita outro', () => {
    const command = 'git checkout -q src/taxa.test.ts && python muda.py';
    const aviso = pelaLinha('src/taxa.ts', decide('taxa', 20), decide('taxa', 20, RAMO), { command });
    git('checkout', '-q', '--', 'src/taxa.ts');
    assert.match(aviso, /complexidade 23, era 20/);
  });
  it('arquivo novo que ja nasce com funcao complexa', () => assert.match(cria('src/novo.ts', decide('novo', 16)), /complexidade 16 /));
  it('arquivo com quebra de linha do Windows', () => {
    const crlf = (texto) => texto.replaceAll('\n', '\r\n');
    assert.match(pelaLinha('src/plano.ts', crlf(DECLARATIVA), crlf(LACO)), /virou laco com let/);
  });
  it('Python', () => {
    const python = (n) => `def taxa(caso):\n${Array.from({ length: n }, (_, i) => `    if caso == ${i} and ok:\n        return ${i}\n`).join('')}    return 0\n`;
    assert.match(edita('src/taxa.py', python(2), python(8)), /complexidade 16, era 4/);
  });
  it('arquivo que ficou fora do diff do shell e lido no commit de antes', () => {
    grava('src/taxa.ts', decide('taxa', 20, RAMO));
    const changedFiles = [join(repo, 'src/taxa.ts')];
    const aviso = roda({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'python muda.py' }, tool_response: { bashEditDiff: { files: [], moreFiles: 1, changedFiles } } });
    git('checkout', '-q', '--', 'src/taxa.ts');
    assert.match(aviso, /complexidade 23, era 20/);
  });
});

describe('comando que edita e termina em erro', () => {
  beforeEach(() => grava('src/taxa.ts', decide('taxa', 20, RAMO)));
  afterEach(() => git('checkout', '-q', '--', 'src/taxa.ts'));

  it('e medido contra o ultimo commit, e segura o fim do turno', () => {
    assert.match(falha('python muda.py && npm test'), /taxa: funcao com complexidade 23, era 20/);
    assert.match(termina(), /complexidade 23, era 20/);
  });
  it('acha o repositorio pelo cd do comando', () => assert.match(falha(`cd "${repo}/src" && python muda.py && npm test`, { cwd: casa }), /complexidade 23/));
  it('diff que o shell nao conseguiu tirar', () => {
    const tool_response = { bashEditDiff: { files: [], unavailable: true } };
    assert.match(roda({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'python muda.py' }, tool_response, duration_ms: 50 }), /complexidade 23/);
  });
  it('cala quando o arquivo ja estava assim antes do comando', () => {
    const antes = Date.now() / 1000 - 60;
    utimesSync(join(repo, 'src/taxa.ts'), antes, antes);
    assert.equal(falha('npm test'), '');
  });
  it('cala com merge que parou em conflito e fora de repositorio', () => {
    assert.equal(falha('git merge origin/main'), '');
    assert.equal(falha('npm test', { cwd: tmpdir() }), '');
  });
});

describe('fica quieto', () => {
  it('laco que virou busca', () => assert.equal(edita('src/plano.ts', LACO, DECLARATIVA), ''));
  it('guarda a mais em funcao complexa', () => {
    const comGuarda = decide('regra', 20, '  if (!caso) return 0;\n');
    assert.equal(edita('src/regra.ts', decide('regra', 20), comGuarda), '');
    assert.equal(edita('src/regra.ts', decide('regra', 20), comGuarda, null), '');
  });
  it('teste, rascunho e arquivo que nao e codigo', () => {
    assert.equal(edita('src/plano.test.ts', DECLARATIVA, LACO), '');
    assert.equal(edita('scratchpad/plano.ts', DECLARATIVA, LACO), '');
    assert.equal(cria('LEIA.md', LACO), '');
  });
  it('codigo que so mudou de arquivo', () => assert.equal(cria('src/outra-pasta.ts', decide('taxa', 20)), ''));
  it('codigo que veio de outra branch', () => {
    for (const command of ['git -c core.fsmonitor=false pull -q', 'cd x && git stash pop']) assert.equal(pelaLinha('src/plano.ts', DECLARATIVA, LACO, { command }), '', command);
    git('switch', '-q', '-c', 'outra');
    git('add', 'src/plano.ts');
    git('clean', '-fdq'); // sobras dos outros casos
    git('commit', '-qm', 'feat: plano');
    for (const command of ['git switch outra', 'gh pr checkout 12', 'git restore src/plano.ts']) assert.equal(pelaLinha('src/plano.ts', DECLARATIVA, LACO, { command }), '', command);
    git('switch', '-q', 'main');
    assert.match(pelaLinha('src/plano.ts', DECLARATIVA, LACO, { command: 'git switch -c feat/x && python muda.py' }), /virou laco/);
  });
  it('arquivo que mudou de novo depois do comando', () => {
    grava('src/plano.ts', '// outra coisa\n');
    const files = [{ filePath: join(repo, 'src/plano.ts'), hunks: [trecho(DECLARATIVA, LACO)] }];
    assert.equal(roda({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'python a.py' }, tool_response: { bashEditDiff: { files, changedFiles: [] } } }), '');
  });
  it('fora de repositorio git', () => {
    const solto = join(casa, 'solto.ts');
    writeFileSync(solto, LACO);
    assert.equal(roda({ hook_event_name: 'PostToolUse', tool_name: 'Edit', tool_input: { file_path: solto }, tool_response: { filePath: solto, originalFile: DECLARATIVA, structuredPatch: [trecho(DECLARATIVA, LACO)] } }), '');
  });
  it('comando que nao mudou arquivo', () => {
    assert.equal(roda({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'ls' }, tool_response: { stdout: '' } }), '');
  });
});

describe('segura o fim do turno', () => {
  it('uma vez, com o que continua pior', () => {
    edita('src/plano.ts', DECLARATIVA, LACO);
    assert.match(termina(), /src\/plano\.ts:1 aprovado: virou laco com let/);
    assert.equal(termina({ stop_hook_active: true }), '');
  });
  it('nao, quando ja foi consertado', () => {
    edita('src/plano.ts', DECLARATIVA, LACO);
    edita('src/plano.ts', LACO, DECLARATIVA);
    assert.equal(termina(), '');
  });
  it('nao, quando o motivo esta escrito na funcao', () => {
    edita('src/plano.ts', DECLARATIVA, LACO);
    grava('src/plano.ts', `// shortcut: o Node do cliente nao tem findLast, trocar quando subir\n${LACO}`);
    assert.equal(termina(), '');
  });
  it('compara com a primeira versao, nao com a do ultimo remendo', () => {
    edita('src/plano.ts', DECLARATIVA, LACO);
    const remendo = LACO.replace('break;', 'break; // achou');
    edita('src/plano.ts', LACO, remendo);
    assert.match(termina(), /virou laco com let/);
  });
  it('nao, enquanto um agente ainda trabalha', () => {
    edita('src/plano.ts', DECLARATIVA, LACO);
    assert.equal(termina({ background_tasks: [{ type: 'subagent' }] }), '');
    assert.match(termina(), /virou laco com let/);
  });
  it('nao, quando nada piorou', () => assert.equal(termina(), ''));
});

it('o arquivo da conversa nao guarda o codigo depois do fim do turno', () => {
  edita('src/plano.ts', DECLARATIVA, LACO);
  termina();
  assert.throws(() => readFileSync(join(casa, '.claude', '.state', 'skills-por-sessao', `s${sessao}`, '_piora')), /ENOENT/);
});
