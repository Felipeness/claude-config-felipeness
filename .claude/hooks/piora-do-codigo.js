#!/usr/bin/env node
// PostToolUse (Edit|Write|Bash) e PostToolUseFailure (Bash): compara cada funcao mexida com ela mesma antes desta edicao,
// com a regua do gate de entrega. Piorou, o aviso volta na hora. Stop: o que continua pior segura o fim do turno, uma vez.
// Vale em todo repositorio git, sem cadastro. Teste, codigo gerado e rascunho ficam de fora.
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { CODIGO, FOLGA_MS, NAO_E_DO_PROJETO, arquivosMudados, repositorioDe } = require('./trava/comum.js');

const GATE = path.join(__dirname, '..', 'skills', 'verificar-entrega', 'scripts', 'check.py');
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';
const TEMPO_MAX_MS = 20000;
const MAX_ARQUIVOS = 30; // mais que isso e scaffold, formatador ou codemod: quem confere e o gate da PR
const MAX_ACHADOS = 8;
const TRABALHO_DE_AGENTE = new Set(['subagent', 'workflow', 'teammate']);

const evento = JSON.parse(fs.readFileSync(0, 'utf8'));
// Junto das marcas do skills-gate.js, que ja apaga as sessoes velhas.
const PENDENTES = path.join(os.homedir(), '.claude', '.state', 'skills-por-sessao', String(evento.session_id).replace(/[^\w-]/g, ''), '_piora');

if (evento.hook_event_name === 'Stop') seguraOFim();
else avisaNaHora();

function avisaNaHora() {
  const antesDoComando = `HEAD@{${Math.ceil(((evento.duration_ms ?? 0) + FOLGA_MS) / 1000)}.seconds.ago}`;
  const edicoes = arquivosMudados(evento)
    .filter(({ filePath }) => CODIGO.test(filePath) && !NAO_E_DO_PROJETO.test(filePath) && fs.existsSync(filePath))
    .map((mudado) => ({ raiz: repositorioDe(mudado.filePath), base: mudado.base ?? antesDoComando, arquivo: mudado.filePath, antes: antesDaEdicao(mudado) }))
    .filter(({ raiz, antes }) => raiz && antes !== undefined);
  if (edicoes.length === 0 || edicoes.length > MAX_ARQUIVOS) return;

  const pioras = mede(edicoes);
  pioras.forEach(guarda);
  cobra(pioras, 'Esta edicao deixou o codigo pior do que estava:',
    'Conserte agora, antes do proximo passo: parta da versao de antes ou divida a funcao. Comentario e regra desligada nao resolvem.');
}

// O shell, e muitas vezes o Edit, trazem so os trechos. Sem trecho nenhum, `null` manda ler na base.
function antesDaEdicao({ filePath, hunks }) {
  const { type: tipo, originalFile } = evento.tool_response ?? {};
  if (tipo === 'create') return '';
  return originalFile ?? (hunks ? desfaz(filePath, hunks) : null);
}

// Devolve undefined se o arquivo ja mudou de novo: ai quem confere e a edicao seguinte.
function desfaz(arquivo, hunks) {
  const semCR = (linha) => linha.replace(/\r$/, '');
  const linhas = fs.readFileSync(arquivo, 'utf8').split('\n').map(semCR);
  for (const { newStart, newLines, lines } of hunks.toReversed()) {
    const [velhas, novas] = ['+', '-'].map((sinal) => lines.filter((linha) => linha[0] !== sinal).map((linha) => semCR(linha.slice(1))));
    const trocadas = linhas.splice(newLines ? newStart - 1 : newStart, newLines, ...velhas);
    if (trocadas.join('\n') !== novas.join('\n')) return undefined;
  }
  return linhas.join('\n');
}

function seguraOFim() {
  if (!fs.existsSync(PENDENTES) || evento.background_tasks?.some(({ type }) => TRABALHO_DE_AGENTE.has(type))) return;
  const guardadas = fs.readdirSync(PENDENTES).map((nome) => JSON.parse(fs.readFileSync(path.join(PENDENTES, nome), 'utf8')));
  fs.rmSync(PENDENTES, { recursive: true });
  cobra(mede(guardadas.filter(({ arquivo }) => fs.existsSync(arquivo))), 'O turno ia terminar com codigo pior do que estava:',
    'Conserte. Se a funcao precisa mesmo ser assim, escreva o motivo nela num comentario `shortcut:` e conte em Atalhos.');
}

function mede(edicoes) {
  return Object.values(Object.groupBy(edicoes, ({ raiz }) => raiz)).flatMap(medeRepositorio);
}

function medeRepositorio(edicoes) {
  const [{ raiz, base }] = edicoes;
  const nomeNoGit = (arquivo) => path.relative(raiz, arquivo).replaceAll('\\', '/');
  const input = JSON.stringify({ base, arquivos: Object.fromEntries(edicoes.map(({ arquivo, antes }) => [nomeNoGit(arquivo), antes])) });
  const { status, stdout, stderr, error } = spawnSync(PYTHON, [GATE, '--edicao'], { cwd: raiz, input, encoding: 'utf8', timeout: TEMPO_MAX_MS });
  if (status !== 0) throw new Error(`medir ${raiz}: ${error?.message ?? stderr}`);
  return JSON.parse(stdout).map(({ caminho, ...piora }) => ({ ...piora, raiz, arquivo: path.join(raiz, caminho) }));
}

// "wx": a primeira versao guardada e a boa. Remendo em cima da pior nao vira a nova regua.
function guarda({ raiz, base, arquivo, antes }) {
  fs.mkdirSync(PENDENTES, { recursive: true });
  try {
    fs.writeFileSync(path.join(PENDENTES, createHash('sha1').update(arquivo).digest('hex')), JSON.stringify({ raiz, base, arquivo, antes }), { flag: 'wx' });
  } catch (erro) {
    if (erro.code !== 'EEXIST') throw erro;
  }
}

function cobra(pioras, abertura, pedido) {
  if (pioras.length === 0) return;
  const lista = pioras.slice(0, MAX_ACHADOS).map(({ local, mensagem }) => `- ${local}: ${mensagem}`);
  const resto = pioras.length > MAX_ACHADOS ? [`- e mais ${pioras.length - MAX_ACHADOS}`] : [];
  const reason = [abertura, ...lista, ...resto, pedido].join('\n');
  const falhou = evento.hook_event_name === 'PostToolUseFailure'; // esse evento nao aceita `decision`
  process.stdout.write(JSON.stringify(falhou ? { hookSpecificOutput: { hookEventName: 'PostToolUseFailure', additionalContext: reason } } : { decision: 'block', reason }));
}
