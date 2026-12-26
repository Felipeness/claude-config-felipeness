#!/usr/bin/env node
// Texto que sai da máquina: commit, branch, PR, comentário, issue, release e conector (Jira, Slack, e-mail).
// As regras estão em mencao-regras.js. Aqui é só tirar o texto do evento, ler o tipo do repositório e barrar.
//
//   checaMencao(...)                chamada pela trava de comandos, sem processo novo
//   node mencao.js                  hook dos conectores que escrevem, evento no stdin
//   node mencao.js --diff <base>    gate de PR: branch, commits, arquivos novos e linhas somadas

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { Bloqueio, caminhoLocal } = require('./comum.js');
const { achaMencoes, descreve, TIPO_PADRAO } = require('./mencao-regras.js');
const { GIT, INICIO, semPadraoDeBusca } = require('./sintaxe.js');

// Pega a assinatura mesmo em comando escrito de forma torta, que o recorte de texto abaixo não entende.
const ASSINATURA_RE = /claude-session:|co-authored-by:\s*claude|generated with \[?claude|claude\.ai\/code|noreply@anthropic/i;
const ESCREVE_RE = new RegExp(
  `${INICIO}(?:${GIT}commit\\b|` +
  String.raw`gh(?:\.exe)?\s+(?:-R\s+\S+\s+)?(?:(?:pr|issue|release)\s+(?:create|new|edit|comment|review|merge|close)\b|api\b[^\n]*\s(?:-X\s*(?:POST|PATCH|PUT)|-[fF]|--(?:raw-)?field|--input)\b))`,
);

const PUBLICA_RE = /\bgit\s+(?:-\S+\s+(?:"[^"]*"\s+|[^-\s]\S*\s+)?)*(?:commit|tag|push|checkout|switch|branch)\b|\bgh\s+(?:(?:pr|issue|release|gist|repo)\s+(?:create|edit|comment|review|merge|close|reopen)\b|api\b)/;
// O pedaco tem de comecar no git ou no gh: comando citado dentro de echo ou de JSON nao publica nada.
const COMECA_NO_CLIENTE_RE = /^\s*(?:(?:[({]|then|do|else|if|rtk|proxy|env|command|time|timeout\s+\S+|\w+=(?:"(?:\\[\s\S]|[^"\\])*"|'[^']*'|\S*))\s*)*(?:git|gh)\s/;
const LINHA_DE_HEREDOC_RE = /<<-?\s*(['"]?)(\w+)\1/;
const FLAG_DE_TEXTO_RE = /\s(?:-[a-zA-Z]*m|--message|--title|--subject|--body|--notes|--description|-t|-b|-n)(?:=|\s+)(@'[\s\S]*?\n'@|@"[\s\S]*?\n"@|"(?:\\[\s\S]|[^"\\])*"|'[^']*'|[^\s;&|]+)/g;
const CAMPO_DE_API_RE = /\s(?:-f|-F|--field|--raw-field)(?:=|\s+)(?:"(\w+)=((?:\\[\s\S]|[^"\\])*)"|'(\w+)=([^']*)'|(\w+)=("(?:\\[\s\S]|[^"\\])*"|'[^']*'|[^\s;&|]+))/g;
const ARQUIVO_RE = /\s(?:-F|--file|--body-file|--notes-file|--input)(?:=|\s+)(?:"([^"]+)"|'([^']+)'|([^\s;&|=]+)(?=[\s;&|)]|$))/g;
const BRANCH_NOVA_RE = /\bgit\s+(?:-\S+\s+(?:"[^"]*"\s+|[^-\s]\S*\s+)?)*(?:checkout\s+-[bB]|switch\s+(?:-[cC]|--create)|branch\s+-[mM])\s+([^\s;&|]+)/g;
const PUSH_RE = /\bgit\s+(?:-\S+\s+(?:"[^"]*"\s+|[^-\s]\S*\s+)?)*push\b([^;&|\n]*)/g;
const MUDA_CHAVE_RE = /\bgit\s[^;&|\n]*\bconfig\b(?![^;&|\n]*--get)[^;&|\n]*\bmencao\.tipo[\s=]+\S/;
// Campo de texto de conector. Id, url e cursor ficam de fora.
const CAMPO_FORA_RE = /^(?:.*(?:id|ids|url|uri|key|cursor|token|jql|cql|query|ts)|to|cc|bcc|channel|path|thread_id)$/i;
// Documento pode ter IA como assunto (página sobre um gateway de LLM). Mensagem no nome dele, não.
const DOCUMENTO_RE = /confluence|google_(?:docs|drive|sheets|slides)/i;
const CONECTOR_LE_RE = /__(?:slack_)?(?:get|list|read|search|fetch|lookup|query|discover|resolve|download)|executeRead/i;

const semAspas = (v) => v.replace(/^@?(["'])([\s\S]*)\1@?$/, '$2');

/** Separa os heredocs do resto e guarda a linha que abriu cada um. */
function separaHeredocs(comando) {
  const linhas = comando.split('\n');
  const heredocs = [];
  const resto = [];
  for (let i = 0; i < linhas.length; i++) {
    resto.push(linhas[i]);
    const fim = linhas[i].match(LINHA_DE_HEREDOC_RE)?.[2];
    if (!fim) continue;
    const abertura = linhas[i];
    const corpo = [];
    for (i++; i < linhas.length && linhas[i].trim() !== fim; i++) corpo.push(linhas[i]);
    heredocs.push({ abertura, corpo: corpo.join('\n') });
  }
  return { resto: resto.join('\n'), heredocs };
}

const ENTRE_ASPAS_RE = /"(?:\\.|[^"\\])*"|'[^']*'/g;
const SEPARA_COMANDO_RE = /;|&&|\|\||(?<![>&])&(?![&>])/;

// A linha que abre o heredoc pode ter outros comandos: so vale quem esta na mesma cadeia de pipes.
function donoDoHeredoc(abertura) {
  const i = abertura.search(LINHA_DE_HEREDOC_RE);
  const comandos = (texto) => texto.replace(ENTRE_ASPAS_RE, '""').split(SEPARA_COMANDO_RE);
  return comandos(abertura.slice(0, i)).at(-1) + comandos(abertura.slice(i))[0];
}

/** Texto que o comando publica. leArquivo devolve '' quando o arquivo ainda nao existe. */
function textosDoComando(comando, leArquivo) {
  if (!PUBLICA_RE.test(comando)) return { textos: [], branches: [] };
  const { resto, heredocs } = separaHeredocs(comando);
  const pedacos = pedacosQuePublicam(resto);
  const arquivos = pedacos.flatMap((p) => [...p.matchAll(ARQUIVO_RE)]).map((m) => m[1] || m[2] || m[3]).filter((a) => a !== '-');
  const pertence = ({ abertura }) => PUBLICA_RE.test(donoDoHeredoc(abertura)) || arquivos.some((a) => abertura.includes(path.basename(a)));
  const textos = [
    ...pedacos.flatMap((p) => [...p.matchAll(FLAG_DE_TEXTO_RE)].map((m) => semAspas(m[1]))),
    ...pedacos.flatMap((p) => [...p.matchAll(CAMPO_DE_API_RE)].map((m) => campoDeApi(semAspas(m[2] ?? m[4] ?? m[6]), leArquivo))),
    ...heredocs.filter(pertence).map((h) => h.corpo),
    ...arquivos.map(leArquivo),
  ].filter((t) => t && !t.startsWith('$(cat <<'));
  const branches = [
    ...pedacos.flatMap((p) => [...p.matchAll(BRANCH_NOVA_RE)].map((m) => m[1])),
    ...pedacos.flatMap((p) => [...p.matchAll(PUSH_RE)]).flatMap((m) => m[1].split(/\s+/).filter((a) => a.includes('/') || /^worktree-/.test(a))),
  ].map(semAspas);
  return { textos, branches };
}

// gh api -F body=@arquivo publica o conteudo do arquivo.
const campoDeApi = (valor, leArquivo) => (valor.startsWith('@') ? leArquivo(valor.slice(1)) : valor);

// Corta o comando em ; && || e quebra de linha, fora de aspas.
function pedacosQuePublicam(comando) {
  return (comando.match(/(?:"(?:\\[\s\S]|[^"\\])*"|'[^']*'|(?<!&)&(?!&)|(?<!\|)\|(?!\|)|[^;&|\n"'])+/g) || [])
    .filter((p) => COMECA_NO_CLIENTE_RE.test(p) && PUBLICA_RE.test(p) && !/\bgh\s+api\b[^\n]*(?:-X\s*GET|--method\s+GET)/.test(p));
}

function textosDoConector(valor, campo = '') {
  if (typeof valor === 'string') return CAMPO_FORA_RE.test(campo) ? [] : [valor];
  if (Array.isArray(valor)) return valor.flatMap((v) => textosDoConector(v, campo));
  if (valor && typeof valor === 'object') return Object.entries(valor).flatMap(([k, v]) => textosDoConector(v, k));
  return [];
}

function pastaDoComando(comando, cwd) {
  const alvo = comando.match(/\bgit\s+-C\s+(?:"([^"]+)"|'([^']+)'|(\S+))/) || comando.match(/(?:^|[;&|\n])\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))/);
  return path.resolve(cwd, caminhoLocal(alvo?.[1] || alvo?.[2] || alvo?.[3] || '.'));
}

const git = (pasta, ...args) => execFileSync('git', ['-C', pasta, ...args], {
  encoding: 'utf8', timeout: 20_000, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'],
});

// Sem chave, fora de repositorio ou git ausente: vale o tipo mais rigido.
function tipoDoRepositorio(pasta) {
  try {
    return git(pasta, 'config', '--get', 'mencao.tipo').trim() || TIPO_PADRAO;
  } catch {
    return TIPO_PADRAO;
  }
}

function leArquivoDe(pasta) {
  return (arquivo) => {
    const alvo = path.resolve(pasta, caminhoLocal(arquivo));
    return fs.existsSync(alvo) && fs.statSync(alvo).isFile() ? fs.readFileSync(alvo, 'utf8') : '';
  };
}

/** @returns {string|null} mensagem de bloqueio */
function avalia({ tool_name: ferramenta = '', tool_input: entrada = {}, cwd = process.cwd() }, tipoDe = tipoDoRepositorio) {
  const comando = entrada.command || '';
  if (MUDA_CHAVE_RE.test(comando)) return 'BLOCKED: a chave mencao.tipo é decisão do usuário. Mostre o comando e peça para ele rodar.';
  const eConector = ferramenta.startsWith('mcp__');
  if (eConector && CONECTOR_LE_RE.test(ferramenta)) return null;
  const pasta = eConector ? cwd : pastaDoComando(comando, cwd);
  const { textos, branches } = eConector
    ? { textos: textosDoConector(entrada), branches: [] }
    : textosDoComando(comando, leArquivoDe(pasta));
  const acha = (tipo) => [
    ...textos.flatMap((t) => achaMencoes(t, tipo)),
    ...branches.flatMap((b) => achaMencoes(b, tipo, { branch: true })),
  ];
  // O git so e chamado quando o texto tem algo a barrar no tipo mais rigido.
  if (acha(TIPO_PADRAO).length === 0) return null;
  const tipo = tipoDe(pasta);
  const eDocumento = eConector && DOCUMENTO_RE.test(`${ferramenta} ${entrada.name ?? ''}`);
  const achados = acha(eDocumento && tipo === TIPO_PADRAO ? 'produto' : tipo);
  if (achados.length === 0) return null;
  return eConector ? `${mensagem(achados)}\nSe o assunto é mesmo esse, mostre o texto na conversa e deixe o usuário enviar.` : mensagem(achados);
}

const mensagem = (achados) => [
  'BLOCKED: o texto cita IA ou mostra como o trabalho foi feito.',
  descreve(achados),
  'Reescreva o texto e repita. Não troque por sinônimo que diga a mesma coisa.',
].join('\n');

// ---------- gate de PR ----------
const NAO_E_TEXTO_DELE_RE = /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|go\.sum|Cargo\.lock|uv\.lock|poetry\.lock)$|\.(?:snap|svg|min\.js|map)$|(?:^|\/)(?:vendor|node_modules|dist)\//;
const COMENTARIO_RE = /^\s*(?:\/\/|\/\*|\*|#(?!include|define|if|endif)|<!--|--\s|;;)|\s\/\/\s/;

function linhasSomadas(diff) {
  const saida = [];
  let arquivo = '';
  for (const linha of diff.split('\n')) {
    if (linha.startsWith('+++ ')) arquivo = linha.slice(4).replace(/^b\//, '').trim();
    else if (linha.startsWith('+') && !NAO_E_TEXTO_DELE_RE.test(arquivo)) saida.push({ arquivo, texto: linha.slice(1) });
  }
  return saida;
}

// Em codigo, o assunto so conta em comentario: nome de pacote e de variavel nao e citacao.
function achadosDoDiff(diff, tipo, fora = new Set()) {
  return linhasSomadas(diff).filter(({ arquivo }) => !fora.has(arquivo)).flatMap(({ arquivo, texto }) => achaMencoes(texto, tipo)
    .filter((a) => a.camada !== 'assunto' || /\.(?:md|txt|adoc)$/.test(arquivo) || COMENTARIO_RE.test(texto))
    .map((a) => ({ ...a, trecho: `${arquivo}: ${a.trecho}` })));
}

// O arquivo inteiro e de plano ou de ferramenta: um aviso so, com o que resolve, em vez de um por linha dele.
const arquivosDeProcesso = (nomes) => (nomes.length === 0 ? [] : [{
  camada: 'processo',
  termo: `${nomes.length} arquivo(s) de plano ou de ferramenta`,
  trecho: nomes.slice(0, 3).join(', ') + (nomes.length > 3 ? ` e mais ${nomes.length - 3}` : ''),
  sugestao: 'tire do git com git rm --cached em cada um e faça commit. Eles continuam no disco.',
}]);

function achadosDaBranch(pasta, base) {
  const tipo = tipoDoRepositorio(pasta);
  const faixa = `${base}...HEAD`;
  const autor = git(pasta, 'config', 'user.email').trim(); // commit de colega na mesma branch nao e dele para corrigir
  const deProcesso = git(pasta, 'diff', '--name-only', '--diff-filter=AR', faixa).split('\n')
    .filter((nome) => achaMencoes(nome, tipo).some((a) => a.camada !== 'assunto'));
  return [
    ...achaMencoes(git(pasta, 'branch', '--show-current').trim(), tipo, { branch: true }),
    ...achaMencoes(git(pasta, 'log', '--no-merges', `--author=${autor}`, '--format=%B', `${base}..HEAD`), tipo),
    ...arquivosDeProcesso(deProcesso),
    ...achadosDoDiff(git(pasta, 'diff', '--unified=0', '--no-color', '--no-ext-diff', faixa), tipo, new Set(deProcesso)),
  ];
}

function rodaDiff(base) {
  const achados = achadosDaBranch(process.cwd(), base);
  if (!achados.length) return 0;
  process.stderr.write(`${mensagem(achados)}\n`);
  return 2;
}

// Evento ilegível estoura aqui de propósito: com onFailure "block", o envio não sai sem conferência.
function rodaHook() {
  const motivo = avalia(JSON.parse(fs.readFileSync(0, 'utf8')));
  if (motivo) process.stderr.write(`${motivo}\n`);
  return motivo ? 2 : 0;
}

function checaMencao(lido, publicado, cwd) {
  const arquivos = [...publicado.matchAll(ARQUIVO_RE)].map((m) => m[1] || m[2] || m[3]).map(leArquivoDe(pastaDoComando(publicado, cwd)));
  if (ESCREVE_RE.test(lido) && ASSINATURA_RE.test([semPadraoDeBusca(publicado), ...arquivos].join('\n'))) {
    throw new Bloqueio('BLOCKED: assinatura de ferramenta em commit, PR ou comentário.', 'Remova o trailer ou a linha e repita.');
  }
  // Comando só citado dentro de aspas não aparece em `lido` e não publica nada.
  const motivo = [PUBLICA_RE, MUDA_CHAVE_RE].some((re) => re.test(lido)) && avalia({ tool_input: { command: publicado }, cwd });
  if (motivo) throw new Bloqueio(motivo);
}

if (require.main === module) {
  const base = process.argv[2] === '--diff' ? process.argv[3] : null;
  process.exitCode = base ? rodaDiff(base) : rodaHook();
}

module.exports = { avalia, checaMencao, achadosDoDiff, achadosDaBranch };
