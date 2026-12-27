#!/usr/bin/env node
// PostToolUse: repete uma regra do CLAUDE.md na hora em que ela decide alguma coisa. So avisa, nunca barra.
//   1. leu documento do repositorio: quem vence quando ele e o codigo discordam
//   2. a edicao calou uma checagem: nada de caso especial para o teste passar
//   3. chegou resultado de revisao: achado so vira edicao depois de falhar no codigo atual
// A quarta regra, a suite depois da ultima edicao, so da para cobrar no fim do turno: esta no fechamento.js.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { caminhoLocal, pastaDoComando } = require('./trava/comum.js');
const { soComandos } = require('./trava/sintaxe.js');

// Junto das marcas do skills-gate.js, que ja apaga as sessoes velhas.
const MARCAS = path.join(os.homedir(), '.claude', '.state', 'skills-por-sessao');

const DOCUMENTO = /(?:^|[\\/])(?:(?:README|CONTRIBUTING|ARCHITECTURE|CONVENTIONS|DECISIONS)[^\\/]*|(?:docs?|adrs?|rfcs?|decisions)[\\/].*\.(?:md|mdx|adoc|rst|txt))$/i;
// [ \t]* e nao \s*: corpo de heredoc chega aqui em branco, e atravessar linha custava 15 s em arquivo grande.
const LEITURA = /(?:^|[;&|(\n])[ \t]*(?:rtk\s+)?(?:cat|sed|awk|head|tail|less|bat|grep|rg|Get-Content|gc)\s([^;&|\n]*)/g;

const CODIGO = /\.(?:[cm]?[jt]sx?|vue|svelte|py|go|rs|cs|java|kt|php|rb|swift)$/i;
const TESTE = /[._-](?:test|spec)\.\w+$|[\\/](?:tests?|__tests__)[\\/]|[\\/]test_[^\\/]*\.py$|Tests?\.(?:cs|java|kt)$/i;
const CONFIGURACAO = /\.config\.\w+$/i;
// Rascunho nao vai para a PR, e codigo gerado ja nasce com o lint desligado.
const NAO_E_DO_PROJETO = /[\\/](?:scratchpad|node_modules|dist|migrations)[\\/]|\.(?:designer|g|gen|generated)\.\w+$|ModelSnapshot\.cs$/i;
const ASSERT = /\b(?:expect|assert\w*)\b|\.should\b|\bt\.(?:Error|Fatal)f?\(/g;
const ATALHOS = [
  {
    nome: 'teste desligado ou isolado',
    vale: () => true,
    // `.skip(condicao, motivo)` do Playwright e pulo condicional e passa: so conta nome literal ou vazio.
    padrao: /\b(?:it|test|describe|suite)(?:\.\w+)*\.(?:only\b|(?:skip|fixme)(?:\.each\b|\s*\(\s*(?:['"`)]|$)))|\bx(?:it|describe|test)\s*\(|@pytest\.mark\.(?:skip|xfail)\b|\bpytest\.skip\(|\bself\.skipTest\(|@unittest\.(?:skip|expectedFailure)\b|\bt\.Skip(?:f|Now)?\(|#\[ignore\b|@(?:Disabled|Ignore)\b|\b(?:Fact|Theory)\([^)]*\bSkip\s*=/gm,
  },
  {
    nome: 'codigo que muda de comportamento quando e teste',
    vale: (arquivo) => !TESTE.test(arquivo) && !CONFIGURACAO.test(arquivo),
    padrao: /\bNODE_ENV\b['"\]]*\s*[!=]==?\s*['"]test['"]|\b(?:JEST_WORKER_ID|PYTEST_CURRENT_TEST)\b|\benv\.VITEST\b|\btesting\.Testing\(\)/g,
  },
  {
    nome: 'checagem calada por comentario',
    vale: () => true,
    padrao: /@ts-(?:ignore|nocheck)\b|\beslint-disable\b|\bbiome-ignore\b|#\s*type:\s*ignore\b|#\s*noqa\b|\/\/\s*nolint\b|#pragma warning disable\b/g,
  },
];

const SKILL_DE_REVISAO = /(?<!slack-code-)review$/;
const AGENTE_DE_REVISAO = /(?<![a-z])(?:(?:code)?review|revis)/i;
// `--json title,body,reviews` e consulta de cadastro da PR. So conta quem foi buscar o comentario.
const LE_REVISAO = /\bgh\s+(?:api\s[^\n;|&]*pulls\/\d+\/(?:comments|reviews)\b|pr\s+view\b[^\n;|&]*\s(?:--comments|-c|--json[\s=]+(?:(?:comments|reviews|latestReviews),?)+)(?=\s|$))/;

const REGRAS = [leuDocumento, calouChecagem, chegouRevisao];

if (require.main === module) principal();

function principal() {
  const evento = JSON.parse(fs.readFileSync(0, 'utf8'));
  const avisos = REGRAS.map((regra) => regra(evento)).filter(Boolean).filter(({ chave }) => primeiraVez(evento, chave));
  if (avisos.length === 0) return;
  const additionalContext = avisos.map(({ texto }) => texto).join('\n');
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext } }));
}

// Uma vez por agente. "wx" falha se a marca ja existe, entao dois hooks ao mesmo tempo nao avisam em dobro.
function primeiraVez({ session_id: sessao = 'sem-sessao', agent_id: agente = 'principal' }, chave) {
  const pasta = path.join(MARCAS, soLetras(sessao), soLetras(agente));
  const marca = `_lembrete-${createHash('sha1').update(chave).digest('hex').slice(0, 16)}`;
  fs.mkdirSync(pasta, { recursive: true });
  try {
    fs.writeFileSync(path.join(pasta, marca), '', { flag: 'wx' });
    return true;
  } catch (erro) {
    if (erro.code === 'EEXIST') return false;
    throw erro;
  }
}

function soLetras(texto) {
  return String(texto).replace(/[^\w-]/g, '');
}

// ---------- 1. documento contra codigo ----------

function leuDocumento({ tool_name: nome, tool_input: pedido = {}, cwd = process.cwd() }) {
  const lidos = nome === 'Read' ? [path.resolve(pedido.file_path ?? '')] : lidosPeloComando(pedido.command ?? '', cwd);
  const raiz = lidos.filter((arquivo) => DOCUMENTO.test(arquivo)).map(repositorioDe).find(Boolean);
  return raiz && {
    chave: `documento ${raiz.toLowerCase()}`,
    texto: `Voce leu documento de ${path.basename(raiz)}. Se ele e o codigo discordarem: pedido, desenho e decisao aprovada vencem o codigo. `
      + 'Convencao escrita perde se o modulo inteiro faz o contrario, menos quando ela diz que e migracao ou regra para codigo novo. '
      + 'No fim, liste cada divergencia e o lado seguido.',
  };
}

function lidosPeloComando(comando, cwd) {
  const pasta = pastaDoComando(comando, cwd);
  return [...soComandos(comando).matchAll(LEITURA)]
    .flatMap(([, argumentos]) => argumentos.match(/"[^"]*"|'[^']*'|[^\s<>]+/g) ?? [])
    .map((argumento) => path.resolve(pasta, caminhoLocal(argumento.replace(/["']/g, ''))));
}

// Fora de repositorio nao ha codigo para discordar: nota, livro e relatorio ficam em silencio.
function repositorioDe(arquivo) {
  const pasta = path.dirname(arquivo);
  if (fs.existsSync(path.join(pasta, '.git'))) return pasta;
  return pasta === arquivo || pasta === path.dirname(pasta) ? null : repositorioDe(pasta);
}

// ---------- 2. caso especial para a checagem passar ----------

function calouChecagem(evento) {
  const achados = arquivosMudados(evento)
    .filter(({ filePath, deleted }) => !deleted && CODIGO.test(filePath) && !NAO_E_DO_PROJETO.test(filePath))
    .flatMap(({ filePath, hunks = [] }) => atalhosEm(filePath, hunks.flatMap(({ lines = [] }) => lines)));
  return achados.length > 0 && {
    chave: `atalho ${achados.join()}`,
    texto: `Esta edicao trouxe: ${achados.join('; ')}. Se e para uma checagem passar, desfaca e conserte o codigo. `
      + 'Se o teste contradiz a especificacao, ou depende do que nao existe aqui, pare e diga: item bloqueado e declarado e resultado aceito. '
      + 'Se foi o pedido que mudou a regra, siga e conte em Atalhos.',
  };
}

// Edit e Write trazem o proprio diff. No Bash ele vem em bashEditDiff; com outro comando rodando junto, pode nao ser deste.
function arquivosMudados({ tool_input: pedido, tool_response: resposta }) {
  const diff = resposta?.bashEditDiff;
  if (diff) return diff.shared ? [] : diff.files ?? [];
  if (!resposta?.filePath) return [];
  const criado = [{ lines: String(pedido?.content ?? '').split('\n').map((linha) => `+${linha}`) }];
  return [{ filePath: resposta.filePath, hunks: resposta.type === 'create' ? criado : resposta.structuredPatch ?? [] }];
}

function atalhosEm(arquivo, linhas) {
  const [novo, velho] = ['+', '-'].map((sinal) => linhas.filter((linha) => linha[0] === sinal).map((linha) => linha.slice(1)).join('\n'));
  const aumentou = (padrao) => conta(novo, padrao) > conta(velho, padrao);
  const nomes = ATALHOS.filter(({ vale, padrao }) => vale(arquivo) && aumentou(padrao)).map(({ nome }) => nome);
  if (TESTE.test(arquivo) && conta(velho, ASSERT) > conta(novo, ASSERT)) nomes.push('assert tirado');
  return nomes.map((nome) => `${nome} em ${path.basename(arquivo)}`);
}

function conta(texto, padrao) {
  return texto.match(padrao)?.length ?? 0;
}

// ---------- 3. achado de revisao ----------

function chegouRevisao(evento) {
  return trouxeRevisao(evento) && {
    chave: 'revisao',
    texto: 'Achado de revisao so vira edicao depois de falhar no codigo atual, num teste ou comando. '
      + 'Nao falhou? Nao edite: responda com o comando e a saida, e isso resolve o achado. '
      + 'Se a correcao quebrar outro teste, descarte a correcao, nao o achado.',
  };
}

function trouxeRevisao({ tool_name: nome, tool_input: pedido = {} }) {
  if (nome === 'ReportFindings') return true;
  if (nome === 'Skill') return SKILL_DE_REVISAO.test(pedido.skill ?? '');
  if (nome === 'Agent' || nome === 'Task') return AGENTE_DE_REVISAO.test(`${pedido.subagent_type} ${pedido.description}`);
  return LE_REVISAO.test(soComandos(pedido.command ?? ''));
}
