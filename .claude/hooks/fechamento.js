#!/usr/bin/env node
// Stop: cobra uma vez o que o usuario sempre precisa pedir depois.
//   1. PR criada no turno sem o link na resposta
//   2. tela mexida no turno sem ninguem ter olhado
//   3. docker ligado no turno e esquecido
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
  return [semLink(usos, saidas, resposta), semOlhar(usos, resposta), dockerLigado(usos, resposta)].filter(Boolean);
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
