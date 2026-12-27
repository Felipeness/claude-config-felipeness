#!/usr/bin/env node
// Stop: cobra uma vez o que o usuario sempre precisa pedir depois.
//   1. PR criada no turno sem o link na resposta
//   2. tela mexida no turno sem ninguem ter olhado
//   3. docker ligado no turno e esquecido
//   4. "os testes passaram" com codigo editado depois do ultimo teste, ou com so parte da suite
const fs = require('fs');
const { BIN, OPCOES, comoOShellLe, naPosicao, soComandos } = require('./trava/sintaxe.js');

const JANELA_BYTES = 8 * 1024 * 1024;
const AGENTE = new Set(['subagent', 'workflow', 'teammate']);
const URL_PR = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+/g;
const TELA = /\.(tsx|jsx|vue|svelte|css|scss|html)$/i;
const NAO_E_TELA = /\.(test|spec|stories)\.|[\\/](scratchpad|node_modules)[\\/]/i;
const IMAGEM = /\.(png|jpe?g|webp|gif|pdf)$/i;
const DISSE_QUE_NAO_OLHOU = /n[ãa]o (olhei|abri|vi|conferi) (a|na) tela/i;
const SOBE_DOCKER = /\bdocker(-| )compose\b[^\n;|&]*\bup\b|\bdocker (run\b[^\n;|&]* (-d|--detach)\b|start\b)/;
const DESCE_DOCKER = /\bdocker(-| )compose\b[^\n;|&]*\b(down|stop)\b|\bdocker (stop|rm|kill)\b/;
const CODIGO = /\.([cm]?[jt]sx?|vue|svelte|py|go|rs|cs|java|kt|php|rb|swift|sql|sh|css|scss|html)$/i;
const RASCUNHO = /[\\/](scratchpad|node_modules|Temp)[\\/]/i;
const TROCA_DE_BRANCH = /\bgit\b[^\n;|&]*\s(switch|checkout|pull|stash|worktree)\b/;

const GERENTE = String.raw`(?:npm|pnpm|yarn|bun|uvx?)\s+${OPCOES}(?:(?:run|exec)\s+${OPCOES})?`;
const TESTA = [
  String.raw`${GERENTE}(?:test\b|(?:check|verify)(?![\w:-]))`,
  String.raw`(?:${GERENTE})?(?:vitest|jest|pytest|playwright\s+test)\b`,
  String.raw`(?:go|cargo|dotnet)\s+test\b`,
  String.raw`(?:python3?|py)${BIN}[^\n;|&]*?[\s/._:-](?:py|unit)?test`,
  // Para no interpretador: o nome do arquivo fica nos argumentos, onde "soma.test.js" conta como parte.
  String.raw`(?:node|bash|sh)${BIN}(?=[^\n;|&]*?(?:[\s/._:-](?:vi)?test|\bjest))`,
  String.raw`make\s[^\n;|&]*?(?:test|check|verify)\b`,
  String.raw`(?:mvnw?|gradlew?)\s[^\n;|&]*?(?:test|check|verify|package|install|build)\b`,
  // Suite por script do projeto. O check.sh da verificar-entrega confere o diff e nao roda teste.
  String.raw`(?:bash|sh)${BIN}(?![^\n;|&]*verificar-entrega)[^\n;|&]*?(?:check|completo|suite)[\w-]*\.sh`,
  // Levam a linha toda: filtro do turbo escolhe pacote, e texto de PR nao escolhe teste.
  // O CI e o gate de PR rodam a suite no commit: valem como teste.
  String.raw`(?:(?:turbo|nx)\s[^\n;|&]*?\btest|gh\s+(?:pr\s+(?:checks|create)|run\s+(?:watch|view)))\b[^\n;|&]*`,
];
const RODA_TESTE = naPosicao(TESTA, 'g');
const RODA_CHECAGEM = naPosicao([
  ...TESTA,
  String.raw`${GERENTE}(?:build|lint|typecheck|check|tsc)`,
  String.raw`(?:ruff|pyright|mypy|tsc|eslint|biome|make|mvnw?|gradlew?)\b`,
  String.raw`(?:go|cargo|dotnet)\s+(?:build|vet|check|clippy)\b`,
  String.raw`(?:bash|sh)\s[^\n;|&]*check\.sh`,
], 'g');
const SO_PARTE = /[^\s*]+[._](?:test|spec)\.\w+|\btest_\w+\.py\b|\btests?\/(?!\S*(?:proj|\.Tests?|\.[cm]?js|\.sh)\b)[\w.-]+|::\w|^:(?:e2e|smoke|changed)\b|\s(?:-t|-k|-run|--grep|--filter|--testNamePattern|--test-name-pattern|--changed|--onlyChanged)(?=[\s=]|$)/;

const PASSOU = /\b(?:passou|passaram|passando|passam?|verdes?|limpo|sem erro|ok)\b/i;
// Duas destas na mesma frase prometem teste: "os testes passaram", "208 de 208 passou", "testes: 12 de 12".
const PISTAS_DE_TESTE = [/\b(?:testes?|su[ií]te)\b/i, /\b([\d.]*\d)\s*(?:de|\/)\s*\1\b/, PASSOU];
const OUTRA_CHECAGEM = /\b(?:build|lint|typecheck|tipos?|checks?|CI)\b/i;
// Nao promete nada: "etapa 3 de 3", e o que o "nao" nega em "os testes ainda nao estao passando".
const NAO_PROMETE = /\b(?:etapa|passo|parte|rodada)\s+\d+\s*(?:de|\/)\s*\d+|\bn[ãa]o(?:[ \t]+[^\s.,;|]+){1,3}/gi;
const DISSE_QUE_FALTOU = /n[ãa]o (rodei|rodou|testei|verifiquei|validei|provado)|sem rodar|falta rodar|s[óo] (rodei|rodou|os testes|parte)/i;

if (require.main === module) principal();
module.exports = { cobrancas, turnoAtual };

function principal() {
  const evento = JSON.parse(fs.readFileSync(0, 'utf8'));
  if (evento.stop_hook_active) return;
  if (evento.background_tasks?.some((tarefa) => AGENTE.has(tarefa.type))) return;
  const faltas = cobrancas(turnoAtual(leFim(evento.transcript_path)), evento.last_assistant_message ?? '');
  if (faltas.length === 0) return;
  // JSON, e nao exit 2: no Stop, exit 2 com "No such file" no stderr e lido como hook ausente.
  process.stdout.write(JSON.stringify({ decision: 'block', reason: `Antes de encerrar:\n- ${faltas.join('\n- ')}` }));
}

function leFim(arquivo) {
  const fd = fs.openSync(arquivo, 'r');
  const tamanho = fs.fstatSync(fd).size;
  const buffer = Buffer.alloc(Math.min(tamanho, JANELA_BYTES));
  fs.readSync(fd, buffer, 0, buffer.length, tamanho - buffer.length);
  fs.closeSync(fd);
  const linhas = buffer.toString('utf8').split('\n');
  // A primeira linha pode ter sido cortada pela janela.
  return (tamanho > JANELA_BYTES ? linhas.slice(1) : linhas).filter(Boolean).map((linha) => JSON.parse(linha));
}

function ehPedido(entrada) {
  if (entrada.type !== 'user' || entrada.isMeta || entrada.isSidechain) return false;
  const conteudo = entrada.message?.content;
  if (Array.isArray(conteudo)) return !conteudo.some((bloco) => bloco.type === 'tool_result');
  return !/^<(task-notification|local-command|command-)/.test(conteudo ?? '');
}

function turnoAtual(entradas) {
  return entradas.slice(entradas.findLastIndex(ehPedido) + 1);
}

function cobrancas(turno, resposta) {
  const blocos = turno.filter((e) => !e.isSidechain).flatMap((e) => (Array.isArray(e.message?.content) ? e.message.content : []));
  const usos = blocos.filter((bloco) => bloco.type === 'tool_use');
  const saidas = new Map(blocos.filter((b) => b.type === 'tool_result').map((b) => [b.tool_use_id, JSON.stringify(b.content ?? '')]));
  return [semLink(usos, saidas, resposta), semOlhar(usos, resposta), dockerLigado(usos, resposta), semProva(usos, mudancasDoShell(turno), resposta)].filter(Boolean);
}

function semLink(usos, saidas, resposta) {
  const criadas = usos
    .filter((uso) => /\bgh pr create\b/.test(uso.input?.command ?? ''))
    .flatMap((uso) => saidas.get(uso.id)?.match(URL_PR) ?? []);
  const faltando = [...new Set(criadas)].filter((url) => !resposta.includes(url));
  return faltando.length > 0 && `escreva a resposta final inteira (o que mudou, a prova e o que falta), com o link completo da PR: ${faltando.join(' ')}`;
}

function semOlhar(usos, resposta) {
  const primeira = usos.findIndex((uso) => mexeuNaTela(uso));
  if (primeira === -1 || DISSE_QUE_NAO_OLHOU.test(resposta)) return false;
  if (usos.slice(primeira).some(olhou)) return false;
  return `voce mexeu em ${usos[primeira].input.file_path} e nao olhou a tela. Abra, tire o print e olhe no tamanho de celular tambem. Se nao der, escreva "nao olhei a tela" e o motivo.`;
}

function mexeuNaTela(uso) {
  const arquivo = uso.input?.file_path ?? '';
  return (uso.name === 'Edit' || uso.name === 'Write') && TELA.test(arquivo) && !NAO_E_TELA.test(arquivo);
}

function olhou(uso) {
  if (/screenshot|gif_creator/.test(uso.name)) return true;
  if (/__computer$/.test(uso.name)) return /screenshot|zoom/.test(uso.input?.action ?? '');
  if (/__browser_batch$/.test(uso.name)) return /screenshot/.test(JSON.stringify(uso.input));
  return uso.name === 'Read' && IMAGEM.test(uso.input?.file_path ?? '');
}

function dockerLigado(usos, resposta) {
  const comandos = usos.map((uso) => uso.input?.command ?? '');
  const subiu = comandos.findLastIndex((comando) => SOBE_DOCKER.test(comando));
  if (subiu === -1 || /docker|cont[eêé]iner/i.test(resposta)) return false;
  if (comandos.slice(subiu).some((comando) => DESCE_DOCKER.test(comando))) return false;
  return 'voce ligou o docker neste turno. Desligue, ou diga na resposta que ele ficou ligado e por que.';
}

function semProva(usos, mudancas, resposta) {
  const prova = provaPrometida(resposta);
  const ultima = usos.findLastIndex((uso) => codigoEditado(uso, mudancas));
  if (!prova || ultima === -1 || DISSE_QUE_FALTOU.test(resposta)) return false;
  const rodadas = usos.slice(ultima).flatMap((uso) => argumentosDeCada(prova, uso.input?.command ?? ''));
  if (rodadas.some((argumentos) => prova !== RODA_TESTE || !SO_PARTE.test(argumentos))) return false;
  const falta = rodadas.length > 0
    ? 'depois da ultima edicao rodou so parte da suite'
    : `voce editou ${codigoEditado(usos[ultima], mudancas)} e nao rodou ${prova === RODA_TESTE ? 'os testes' : 'a checagem'} depois`;
  return `${falta}, e a resposta diz que passou. Rode agora, uma vez (teste: a suite inteira), e responda com esse resultado. Se nao der, escreva o que nao rodou e por que.`;
}

function provaPrometida(resposta) {
  const frases = resposta.replace(NAO_PROMETE, '').split(/\.(?=\s|$)|[\n|;]/);
  if (frases.some((frase) => PISTAS_DE_TESTE.filter((pista) => pista.test(frase)).length > 1)) return RODA_TESTE;
  return frases.some((frase) => OUTRA_CHECAGEM.test(frase) && PASSOU.test(frase)) && RODA_CHECAGEM;
}

// So o que vem depois de cada execucao: o "-t" do docker e o "--filter" do pnpm nao escolhem teste.
function argumentosDeCada(prova, comando) {
  const lido = comoOShellLe(soComandos(comando));
  return [...lido.matchAll(prova)].map((achado) => lido.slice(achado.index + achado[0].length).split(/[;&|\n]/)[0]);
}

// Editar e testar no mesmo comando conta como testado: a edicao fica na posicao do comando.
function codigoEditado(uso, mudancas) {
  const direto = uso.name === 'Edit' || uso.name === 'Write' ? [uso.input?.file_path ?? ''] : [];
  const peloShell = TROCA_DE_BRANCH.test(uso.input?.command ?? '') ? [] : mudancas.get(uso.id) ?? [];
  return [...direto, ...peloShell].find((arquivo) => CODIGO.test(arquivo) && !RASCUNHO.test(arquivo));
}

function mudancasDoShell(turno) {
  const comDiff = turno.filter((entrada) => entrada.toolUseResult?.bashEditDiff?.changedFiles && Array.isArray(entrada.message?.content));
  return new Map(comDiff.map(({ message, toolUseResult }) => [message.content[0].tool_use_id, toolUseResult.bashEditDiff.changedFiles]));
}
