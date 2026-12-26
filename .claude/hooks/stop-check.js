#!/usr/bin/env node
// PostToolUse e PostToolUseFailure: anota o que a sessao (e os subagentes dela) mudou em repo do checks.json.
// Stop: roda o check "rapido" desses repos e devolve a falha ao modelo.
// checks.json: { "C:/repo": "cmd" } ou { "C:/repo": { "rapido": "cmd", "completo": "cmd" } }
// O comando recebe CHECK_ARQUIVOS: arquivos mudados, relativos a pasta do check, separados por espaco.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createHash } = require('crypto');
const { spawn, spawnSync } = require('child_process');
const { BASH, COM_PRAZO, caminhoLocal } = require('./trava/comum.js');

const RAIZ = path.join(os.homedir(), '.claude');
const ARQUIVO_CHECKS = process.env.CHECKS_JSON || path.join(RAIZ, 'checks.json');
const PASTA_ESTADO = process.env.CHECKS_STATE || path.join(RAIZ, '.state', 'stop-check');
const SEGUNDOS_MAX = Number(process.env.CHECKS_SEGUNDOS) || 120;
const MAX_TENTATIVAS = 3;
const FOLGA_MS = 5000;
const DURACAO_PADRAO_MS = 120000;
const VALIDADE_MS = 14 * 24 * 3600 * 1000;
const MAX_ENV = 20000;
const TRABALHO_DE_AGENTE = new Set(['subagent', 'workflow', 'teammate']);
const SO_DOCUMENTO = /\.(md|txt|png|jpe?g|gif|webp|pdf|drawio|excalidraw)$/i;
const CAMINHO_NO_COMANDO = /(?:\b[A-Za-z]:[\\/]|(?<![\w.:/])\/(?:[A-Za-z]|Users|home|private|var|tmp)\/|~\/|\$HOME\/)[^\s'";|&)<>]*/g;
const LINHA_DE_FALHA = /\b(fail(ed|ure)?|error|erro|panic|exception|not ok)\b|[✗✘×✖]/i;
const LINHA_DE_TOTAL = /\b\d+ (failed|failures?|errors?|problems?|passed)\b/i;

const evento = JSON.parse(fs.readFileSync(0, 'utf8'));
const DIARIO = path.join(PASTA_ESTADO, 'sessoes', `${evento.session_id}.jsonl`);

if (evento.hook_event_name === 'Stop') cobra();
else anotaMudanca();

// ---------- anotar ----------

function anotaMudanca() {
  const { checks } = leChecks();
  const listados = [evento.tool_input?.file_path, ...(evento.tool_response?.bashEditDiff?.changedFiles ?? [])].filter(Boolean);
  const linhas = [...listados.flatMap((arquivo) => toqueEmArquivo(arquivo, checks)), ...janelasDoComando(checks)];
  if (linhas.length > 0) escreveNoDiario(linhas);
}

function toqueEmArquivo(arquivo, checks) {
  if (SO_DOCUMENTO.test(arquivo)) return [];
  const caminho = caminhoLocal(arquivo);
  const donos = alvosDe(path.dirname(caminho), checks).filter(({ pasta }) => normaliza(caminho).startsWith(`${pasta}/`));
  return donos.sort((a, b) => b.pasta.length - a.pasta.length).slice(0, 1).map((alvo) => ({ ...alvo, arquivo: caminho }));
}

// Comando de shell quase sempre chega sem a lista de arquivos: guarda onde e quando ele rodou,
// e o Stop procura arquivo gravado nesse intervalo.
function janelasDoComando(checks) {
  const comando = evento.tool_input?.command;
  if (!comando) return [];
  const agora = Date.now();
  const desde = agora - (evento.duration_ms ?? DURACAO_PADRAO_MS) - FOLGA_MS;
  const ate = evento.tool_input.run_in_background ? null : agora;
  const lugares = [evento.cwd, ...(comando.match(CAMINHO_NO_COMANDO) ?? [])].filter(Boolean).map((lugar) => caminhoLocal(lugar.replace(/^\$HOME(?=\/)/, '~')));
  const porPasta = new Map(lugares.flatMap((lugar) => alvosDe(lugar, checks)).map((alvo) => [alvo.pasta, alvo]));
  return [...porPasta.values()].map((alvo) => ({ ...alvo, desde, ate }));
}

// ---------- achar o repo, inclusive por worktree ----------

// Toda chave do checks.json que mora no repo de `lugar`, traduzida para o worktree em uso.
function alvosDe(lugar, checks) {
  const raiz = sobeAte(lugar, '.git');
  if (!raiz) return [];
  const principal = repoPrincipal(raiz);
  return Object.keys(checks)
    .filter((repo) => `${normaliza(repo)}/`.startsWith(`${normaliza(principal)}/`))
    .map((repo) => ({ repo: normaliza(repo), raiz: normaliza(raiz), pasta: normaliza(path.join(raiz, path.relative(principal, repo))) }));
}

function sobeAte(lugar, nome) {
  for (let pasta = path.resolve(lugar); ; pasta = path.dirname(pasta)) {
    if (fs.existsSync(path.join(pasta, nome))) return pasta;
    if (pasta === path.dirname(pasta)) return null;
  }
}

// Em worktree, .git e um arquivo: "gitdir: C:/repo/.git/worktrees/nome".
function repoPrincipal(raiz) {
  const git = path.join(raiz, '.git');
  if (fs.statSync(git).isDirectory()) return raiz;
  const destino = path.resolve(raiz, fs.readFileSync(git, 'utf8').replace(/^gitdir:\s*/, '').trim());
  const [principal, worktree] = destino.split(/[\\/]\.git[\\/]worktrees[\\/]/);
  return worktree ? principal : raiz;
}

// Windows e macOS nao diferenciam maiuscula no nome do arquivo; Linux diferencia.
function normaliza(caminho) {
  const semBarraFinal = caminho.replace(/\\/g, '/').replace(/\/+$/, '');
  return process.platform === 'linux' ? semBarraFinal : semBarraFinal.toLowerCase();
}

// ---------- cobrar no fim do turno ----------

async function cobra() {
  // Servidor de dev em background nao adia o check; agente ainda trabalhando, sim.
  if (evento.background_tasks?.some((tarefa) => TRABALHO_DE_AGENTE.has(tarefa.type))) return;
  const { checks, defeito } = leChecks();
  if (defeito) return responde([{ aviso: `checks.json invalido, nenhum check roda: ${defeito}` }]);

  const diario = leDiario();
  const comandos = new Map(Object.entries(checks).map(([repo, check]) => [normaliza(repo), check]));
  const pastas = [...new Set(diario.map((linha) => linha.pasta))].filter((pasta) => fs.existsSync(pasta));
  const resultados = (await Promise.all(pastas.map((pasta) => conferePasta(pasta, diario, comandos)))).filter(Boolean);
  if (resultados.length === 0) return;

  escreveNoDiario(resultados.map(({ pasta, cor, tentativa, assinatura }) => ({ pasta, cor, tentativa, assinatura, lidas: diario.length })));
  responde(resultados);
  apagaEstadoVelho();
}

async function conferePasta(pasta, diario, comandos) {
  const ultimo = diario.findLast((linha) => linha.pasta === pasta && linha.cor);
  const novas = diario.slice(ultimo?.lidas ?? 0).filter((linha) => linha.pasta === pasta && !linha.cor);
  const arquivos = arquivosMudados(novas);
  const continuando = evento.stop_hook_active && ultimo?.cor === 'vermelho';
  if (arquivos.length === 0) return continuando ? libera(ultimo, diario) : null;

  const { repo } = novas[0];
  const comando = comandos.get(repo);
  if (!comando) return null;
  if (faltaDependencia(pasta, repo)) return { pasta, cor: 'pulado', aviso: `${pasta}: worktree sem node_modules, o check nao rodou` };
  const execucao = await roda(comando, pasta, arquivos);
  return julga({ pasta, repo, comando, arquivos, ...execucao, tentativa: continuando ? ultimo.tentativa + 1 : 1 });
}

function arquivosMudados(novas) {
  const anotados = novas.filter((linha) => linha.arquivo).map((linha) => normaliza(linha.arquivo));
  const janelas = novas.filter((linha) => linha.desde);
  const gravados = janelas.length === 0 ? [] : candidatosDoGit(janelas).filter((arquivo) => gravadoEm(arquivo, janelas));
  return [...new Set([...anotados, ...gravados])].filter((arquivo) => !SO_DOCUMENTO.test(arquivo));
}

// Pendentes no working tree mais o que ja foi commitado desde o primeiro comando.
function candidatosDoGit(janelas) {
  const { raiz, pasta } = janelas[0];
  const desde = new Date(Math.min(...janelas.map((janela) => janela.desde))).toISOString();
  const pendentes = git(pasta, ['status', '--porcelain', '--no-renames', '-uall', '-z', '--', '.']).map((linha) => linha.slice(3));
  const commitados = git(pasta, ['log', '-50', `--since=${desde}`, '--name-only', '--format=', '-z', '--', '.']);
  return [...pendentes, ...commitados].map((arquivo) => normaliza(path.join(raiz, arquivo.trim())));
}

function git(pasta, args) {
  const r = spawnSync('git', ['--no-optional-locks', '-C', pasta, ...args], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  return (r.stdout ?? '').split('\0').filter(Boolean);
}

function gravadoEm(arquivo, janelas) {
  const gravado = fs.statSync(arquivo, { throwIfNoEntry: false })?.mtimeMs;
  return gravado !== undefined && janelas.some(({ desde, ate }) => gravado >= desde && gravado <= (ate ?? Infinity));
}

function faltaDependencia(pasta, repo) {
  return fs.existsSync(path.join(repo, 'node_modules')) && !sobeAte(pasta, 'node_modules');
}

function roda(comando, pasta, arquivos) {
  const saida = path.join(PASTA_ESTADO, 'saidas', `${evento.session_id}-${resumo(pasta)}.txt`);
  const destino = abre(saida);
  // Vitest, jest e tsc comparam caminho com maiuscula: o comando recebe a grafia do disco, nao a normalizada.
  const naGrafiaDoDisco = fs.realpathSync.native(pasta);
  const existentes = arquivos.filter((arquivo) => fs.existsSync(arquivo)).map((arquivo) => fs.realpathSync.native(arquivo));
  const relativos = existentes.map((arquivo) => path.relative(naGrafiaDoDisco, arquivo).replace(/\\/g, '/')).join(' ');
  const processo = spawn(BASH, ['-c', COM_PRAZO, String(SEGUNDOS_MAX), '-c', comando], {
    cwd: naGrafiaDoDisco,
    stdio: ['ignore', destino, destino],
    windowsHide: true,
    env: { ...process.env, CHECK_ARQUIVOS: relativos.length > MAX_ENV ? '' : relativos },
  });
  return new Promise((resolve) => {
    const termina = (codigo) => resolve({ codigo, saida });
    processo.on('error', () => termina(127));
    processo.on('close', termina);
  }).finally(() => fs.closeSync(destino));
}

function julga(check) {
  const { pasta, repo, comando, codigo, saida, tentativa } = check;
  if (codigo === 0) {
    gravaRepo(repo, { verde: true, conhecidas: [] });
    return { pasta, cor: 'verde' };
  }
  if (codigo === 124 || codigo === 137) return { pasta, cor: 'pulado', aviso: `${pasta}: "${comando}" passou de ${SEGUNDOS_MAX}s e foi cortado, nada foi conferido` };
  if (codigo === 126 || codigo === 127) return { pasta, cor: 'pulado', aviso: `${pasta}: "${comando}" nao existe ou nao pode ser executado (saida em ${saida})` };

  const texto = fs.readFileSync(saida, 'utf8').replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
  const assinatura = falhasDe(texto);
  if (soFalhaAntiga(assinatura, leRepo(repo).conhecidas)) {
    gravaRepo(repo, { verde: false, conhecidas: assinatura });
    return { pasta, cor: 'antigo', aviso: `${pasta}: segue vermelho so com as ${assinatura.length} falhas que ja existiam` };
  }
  const vermelho = { pasta, cor: 'vermelho', tentativa, assinatura };
  if (tentativa > MAX_TENTATIVAS) return { ...vermelho, aviso: `${pasta}: VERMELHO apos ${MAX_TENTATIVAS} tentativas (saida em ${saida})` };
  return { ...vermelho, cobranca: textoDaCobranca(check, texto) };
}

function falhasDe(texto) {
  const linhas = texto.split('\n').filter((linha) => LINHA_DE_FALHA.test(linha) && !LINHA_DE_TOTAL.test(linha));
  const semMedida = linhas.map((linha) => linha.replace(/\d+(\.\d+)?\s?m?s\b/g, '').replace(/[:(]\d+[:,]\d+\)?/g, '').replace(/\s+/g, ' ').trim());
  return [...new Set(semMedida)].slice(0, 200);
}

function soFalhaAntiga(assinatura, conhecidas = []) {
  return assinatura.length > 0 && assinatura.every((falha) => conhecidas.includes(falha));
}

// O modelo parou de novo sem mudar nada: decidiu que a falha nao e dele. Solta o turno e avisa o usuario.
// Se o repo nunca ficou verde aqui, essas falhas viram a linha de base e nao sao cobradas de novo.
function libera({ pasta, assinatura }, diario) {
  const { repo } = diario.find((linha) => linha.pasta === pasta && linha.repo);
  if (!leRepo(repo).verde) gravaRepo(repo, { verde: false, conhecidas: assinatura });
  return { pasta, cor: 'liberado', aviso: `${pasta}: turno terminou com o check VERMELHO, sem mudanca depois da cobranca` };
}

function textoDaCobranca({ pasta, comando, arquivos, saida, codigo, tentativa }, texto) {
  const cauda = texto.trimEnd().split('\n').slice(-50).join('\n').slice(-5000);
  return [
    `Check de fim de turno falhou em ${pasta} (tentativa ${tentativa} de ${MAX_TENTATIVAS}, saida ${codigo}): ${comando}`,
    `Mudado nesta sessao: ${arquivos.slice(0, 10).map((arquivo) => path.posix.relative(pasta, arquivo)).join(', ')}`,
    'Se a falha vem da sua mudanca, corrija a causa, sem desligar teste. Se ja existia ou e de arquivo que voce nao tocou, nao conserte: diga qual e em uma linha e encerre.',
    `Saida completa: ${saida}`,
    cauda,
  ].join('\n');
}

// JSON com saida 0, e nao exit 2: no Stop, exit 2 com "No such file" no stderr e ignorado.
function responde(resultados) {
  const avisos = resultados.map((r) => r.aviso).filter(Boolean);
  const cobrancas = resultados.map((r) => r.cobranca).filter(Boolean);
  if (avisos.length + cobrancas.length === 0) return;
  process.stdout.write(JSON.stringify({
    ...(avisos.length > 0 && { systemMessage: avisos.join('\n') }),
    ...(cobrancas.length > 0 && { decision: 'block', reason: cobrancas.join('\n\n') }),
  }));
}

// ---------- estado em disco ----------

function leChecks() {
  if (!fs.existsSync(ARQUIVO_CHECKS)) return { checks: {} };
  try {
    const bruto = Object.entries(JSON.parse(fs.readFileSync(ARQUIVO_CHECKS, 'utf8').replace(/^\uFEFF/, '')));
    const comandos = bruto.map(([repo, check]) => [repo, typeof check === 'string' ? check : check?.rapido]);
    return { checks: Object.fromEntries(comandos.filter(([, comando]) => typeof comando === 'string' && comando.trim())) };
  } catch (erro) {
    return { checks: {}, defeito: erro.message };
  }
}

// So acrescenta linha: hooks de subagentes em paralelo gravam ao mesmo tempo sem perder toque.
function escreveNoDiario(linhas) {
  fs.mkdirSync(path.dirname(DIARIO), { recursive: true });
  fs.appendFileSync(DIARIO, linhas.map((linha) => `${JSON.stringify(linha)}\n`).join(''));
}

function leDiario() {
  if (!fs.existsSync(DIARIO)) return [];
  return fs.readFileSync(DIARIO, 'utf8').split('\n').filter(Boolean).map((linha) => JSON.parse(linha));
}

function arquivoDoRepo(repo) {
  return path.join(PASTA_ESTADO, 'repos', `${resumo(repo)}.json`);
}

function leRepo(repo) {
  const arquivo = arquivoDoRepo(repo);
  return fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : {};
}

function gravaRepo(repo, estado) {
  const arquivo = arquivoDoRepo(repo);
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const provisorio = `${arquivo}.${process.pid}`;
  fs.writeFileSync(provisorio, JSON.stringify({ repo, ...estado }));
  fs.renameSync(provisorio, arquivo);
}

function abre(arquivo) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  return fs.openSync(arquivo, 'w');
}

function resumo(texto) {
  return createHash('sha1').update(texto).digest('hex').slice(0, 12);
}

function apagaEstadoVelho() {
  const limite = Date.now() - VALIDADE_MS;
  for (const pasta of ['sessoes', 'saidas'].map((nome) => path.join(PASTA_ESTADO, nome)).filter(fs.existsSync)) {
    const velhos = fs.readdirSync(pasta).map((nome) => path.join(pasta, nome)).filter((arquivo) => fs.statSync(arquivo).mtimeMs < limite);
    velhos.forEach((arquivo) => fs.rmSync(arquivo, { force: true }));
  }
}
