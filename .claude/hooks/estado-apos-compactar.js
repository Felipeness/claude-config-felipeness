#!/usr/bin/env node
// SessionStart (compact): devolve o estado medido agora dos repositorios da sessao.
// Pedidos, CLAUDE.md e skills ja voltam sozinhos; o que envelhece no resumo e o git,
// porque o resumo pode ser escrito antes das ultimas mensagens.

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { promisify } = require('util');

const roda = promisify(execFile);
const CAUDA_MAX = 8 * 1024 * 1024;
const MAX_REPOS = 8;
const MAX_ARQUIVOS = 6;
const TEMPO_GIT_MS = 5000;
const TAREFA_RE = /\.claude[\\/]+guidelines[\\/]+([\w.-]+\.md)/g;
const NO_WINDOWS = process.platform === 'win32';
// Expressao com os repositorios que ficam de fora, por exemplo "/pasta-da-empresa/".
const IGNORADOS = process.env.REPOS_IGNORADOS && new RegExp(process.env.REPOS_IGNORADOS, 'i');
const PASTA_RE = /"(?:cwd|file_path)":"((?:[^"\\]|\\.)+)"|\bcd (?:\\"([^"\\]+)\\"|([^\s"'\\;&|$]+))/g;

if (require.main === module) executa();
module.exports = { reposDaSessao };

async function executa() {
  const { transcript_path: transcript } = JSON.parse(fs.readFileSync(0, 'utf8'));
  const cauda = leCauda(transcript);
  const tarefa = tarefaDaSessao(cauda);
  if (tarefa) process.stdout.write(`Tarefa em andamento: releia ${tarefa} antes de editar qualquer arquivo.\n`);
  const estados = await Promise.all(reposDaSessao(cauda).map(mede));
  const pendentes = estados.filter((e) => !e.emDia).map((e) => e.linha);
  const emDia = estados.filter((e) => e.emDia).map((e) => e.linha);
  if (estados.length === 0) return;
  process.stdout.write([
    'Estado do git medido agora, depois da compactacao. Onde o resumo disser outra coisa, vale isto:',
    ...pendentes,
    ...(emDia.length > 0 ? [`- Sem nada pendente: ${emDia.join('; ')}`] : []),
  ].join('\n'));
}

function leCauda(arquivo) {
  const tamanho = fs.statSync(arquivo).size;
  const lido = Buffer.alloc(Math.min(tamanho, CAUDA_MAX));
  const fd = fs.openSync(arquivo, 'r');
  fs.readSync(fd, lido, 0, lido.length, tamanho - lido.length);
  fs.closeSync(fd);
  return lido.toString('utf8');
}

// Arquivo de estado da skill guidelines citado por ultimo na sessao. O exemplo do proprio
// texto da skill tambem casa, por isso so vale o que existe no disco e ainda tem o que fazer.
function tarefaDaSessao(texto) {
  const citados = [...texto.matchAll(TAREFA_RE)].map((m) => m[1]).reverse();
  const arquivos = [...new Set(citados)].map((nome) => path.join(os.homedir(), '.claude', 'guidelines', nome));
  return arquivos.find(aberta)?.replace(/\\/g, '/');
}

// Sem bloco nenhum tambem e tarefa aberta: pode estar esperando o ok do desenho.
function aberta(arquivo) {
  if (!fs.existsSync(arquivo)) return false;
  const estado = fs.readFileSync(arquivo, 'utf8');
  return /^\s*- \[ \]/m.test(estado) || !/^\s*- \[x\]/im.test(estado);
}

// Do mais recente para o mais antigo.
function reposDaSessao(texto) {
  const pastas = [...texto.matchAll(PASTA_RE)].map((m) => (m[1] ? JSON.parse(`"${m[1]}"`) : m[2] ?? m[3])).reverse();
  const raizes = [...new Set(pastas)].map(absoluta).filter(Boolean).map(raizGit).filter(Boolean);
  return [...new Set(raizes)].filter((raiz) => !IGNORADOS?.test(raiz)).slice(0, MAX_REPOS);
}

function absoluta(pasta) {
  const p = pasta.replace(/^~(?=\/|$)/, () => os.homedir());
  if (!NO_WINDOWS) return path.isAbsolute(p) ? path.resolve(p) : null;
  const comUnidade = p.replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:/');
  return /^[a-zA-Z]:/.test(comUnidade) ? path.resolve(comUnidade) : null;
}

function raizGit(pasta) {
  if (fs.existsSync(path.join(pasta, '.git'))) return pasta[0].toUpperCase() + pasta.slice(1).replace(/\\/g, '/');
  const acima = path.dirname(pasta);
  return acima === pasta ? null : raizGit(acima);
}

async function mede(raiz) {
  try {
    const [branch, status, semPush] = await Promise.all([
      git(raiz, 'branch', '--show-current'),
      git(raiz, 'status', '--porcelain'),
      git(raiz, 'log', '--oneline', '--max-count=20', 'HEAD', '--not', '--remotes'),
    ]);
    return descreve({ raiz, branch: branch[0] ?? 'HEAD solto', arquivos: status, semPush });
  } catch (erro) {
    return { emDia: false, linha: `- ${raiz}: nao consegui ler (${erro.message.split('\n')[0]})` };
  }
}

async function git(raiz, ...args) {
  const { stdout } = await roda('git', ['-c', 'core.fsmonitor=false', '-C', raiz, ...args], {
    timeout: TEMPO_GIT_MS, windowsHide: true, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
  return stdout.split('\n').filter(Boolean);
}

function descreve({ raiz, branch, arquivos, semPush }) {
  if (arquivos.length === 0 && semPush.length === 0) return { emDia: true, linha: `${raiz} (${branch})` };
  const nomes = arquivos.slice(0, MAX_ARQUIVOS).map((l) => l.slice(3)).join(', ');
  const resto = arquivos.length > MAX_ARQUIVOS ? ` e mais ${arquivos.length - MAX_ARQUIVOS}` : '';
  const partes = [
    arquivos.length > 0 && `${arquivos.length} sem commit (${nomes}${resto})`,
    semPush.length > 0 && `${semPush.length}${semPush.length === 20 ? ' ou mais' : ''} commit sem push, ultimo "${semPush[0].replace(/^\S+ /, '')}"`,
  ].filter(Boolean);
  return { emDia: false, linha: `- ${raiz} em ${branch}: ${partes.join('; ')}` };
}
