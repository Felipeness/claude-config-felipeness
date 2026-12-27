#!/usr/bin/env node
// Stop: cobra uma vez o que o usuario sempre precisa pedir depois.
//   1. PR criada no turno sem o link na resposta
//   2. tela mexida no turno sem ninguem ter olhado
//   3. docker ligado no turno e esquecido
//   4. "os testes passaram" com codigo editado depois do ultimo teste, ou com so parte da suite
const fs = require('fs');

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
const RODA_TESTE = /\b((npm|pnpm|yarn|bun)\s+(run\s+|-\S+\s+)*test|(go|cargo|dotnet)\s+test|vitest|jest|pytest|playwright test|(node|python3?|bash|sh)\s[^\n;|&]*test)/;
// O CI e o gate de PR rodam a suite no commit: valem como checagem.
const CHECAGEM = new RegExp(`${RODA_TESTE.source}|\\b((npm|pnpm|yarn|bun)\\s+(run\\s+|-\\S+\\s+)*(build|lint|typecheck|check|tsc)|ruff|pyright|mypy|tsc|eslint|biome|(go|cargo|dotnet)\\s+(build|vet|check|clippy)|mvnw?|gradlew?|make|check\\.sh|gh (pr (checks|create)|run (watch|view)))\\b`);
const SO_PARTE = /[^\s*]+[._](test|spec)\.\w+|\btest_\w+\.py\b|\btests?\/[\w.-]+|::\w|\s(-t|-k|-run|--grep|--filter|--testNamePattern|--test-name-pattern)[\s=]/;
const DISSE_QUE_PASSOU = /\b(testes?|su[ií]te|build|lint|typecheck|tipos?|checks?|CI)\b[^.\n|]{0,70}(?<!n[ãa]o )\b(passou|passaram|passando|passam?|verdes?|limpo|sem erro|ok)\b|(?<!n[ãa]o )\b(passou|passaram|verde)\b[^.\n|]{0,40}\b(testes?|su[ií]te|build|lint|tipos?)\b|\b\d+\s*(de|\/)\s*\d+\b[^.\n|]{0,30}(teste|pass|verde)/i;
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
  if (!DISSE_QUE_PASSOU.test(resposta) || DISSE_QUE_FALTOU.test(resposta)) return false;
  const ultima = usos.findLastIndex((uso) => codigoEditado(uso, mudancas));
  if (ultima === -1) return false;
  const checagens = usos.slice(ultima).map((uso) => uso.input?.command ?? '').filter((comando) => CHECAGEM.test(comando));
  const testes = checagens.filter((comando) => RODA_TESTE.test(comando));
  if (checagens.length > 0 && !(testes.length > 0 && testes.every((comando) => SO_PARTE.test(comando)))) return false;
  const falta = checagens.length === 0 ? `voce editou ${codigoEditado(usos[ultima], mudancas)} depois da ultima checagem` : 'depois da ultima edicao rodou so parte da suite';
  return `${falta}, e a resposta diz que passou. Rode a suite inteira agora, uma vez, e responda com esse resultado. Se nao der, escreva o que nao rodou e por que.`;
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
