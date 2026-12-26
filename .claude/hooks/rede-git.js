#!/usr/bin/env node
// PreToolUse (Bash|PowerShell): antes de comando que joga fora trabalho nao commitado,
// guarda uma copia em refs/resgate/<data>. Nunca bloqueia.
//
// Usa um indice temporario em vez de `git stash create` porque o stash trava com
// conflito de merge aberto, disputa o index.lock e ignora arquivo ainda nao versionado.

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PREFIXO_REF = 'refs/resgate/';
const VALIDADE_MS = 14 * 24 * 60 * 60 * 1000;
const TAMANHO_MAX = 5 * 1024 * 1024;
const MAX_REPOS = 5;
const TEMPO_GIT_MS = 8000;

const DESCARTA_RE = /\bgit(?:\.exe)?\b[^\n;|&]*?\s(?:checkout(?![^\n;|&]*\s-\w*[bB]\b)|restore|reset(?=[^\n;|&]*\s--(?:hard|merge|keep)\b)|clean|switch(?=[^\n;|&]*\s(?:-f|--force|--discard-changes)\b))(?=\s|$)/;
const APAGA_RE = /(?:^|[;&|({\n])\s*(?:rtk\s+)?(?:proxy\s+)?(?:rm|Remove-Item|ri|del|rd|rmdir)\s+([^;&|\n]+)/gi;
const PASTA_RE = /(?:(?:^|[;&|({\n])\s*(?:cd|Set-Location|sl|pushd)|\bgit\s+-C)\s+("[^"]+"|'[^']+'|[^\s;&|]+)/gi;
const SEGREDO_RE = /(?:^|\/)(?:\.env(?!\.example)[^/]*|[^/]*\.(?:pem|key|pfx)|[^/]*credentials[^/]*)$/i;

if (require.main === module) executa();
module.exports = { reposEmRisco, guarda };

function executa() {
  const evento = JSON.parse(fs.readFileSync(0, 'utf8'));
  const repos = reposEmRisco(evento.tool_input?.command ?? '', evento.cwd ?? process.cwd());
  const linhas = repos.map(relata).filter(Boolean);
  if (linhas.length === 0) return;
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: linhas.join('\n') },
  }));
}

function relata(raiz) {
  try {
    const ref = guarda(raiz);
    return ref && `Copia do que nao estava commitado em ${raiz}: ${ref} (14 dias). `
      + `Ver: git -C "${raiz}" diff HEAD ${ref}. Trazer de volta: git -C "${raiz}" restore --source=${ref} -- <arquivo>.`;
  } catch (erro) {
    return `Nao consegui guardar copia de ${raiz} antes deste comando: ${erro.message}`;
  }
}

// Pasta a mais so custa um git status; por isso nao ha parser de shell aqui.
function reposEmRisco(comando, cwd) {
  const apagados = [...comando.matchAll(APAGA_RE)].flatMap((m) => m[1].match(/"[^"]+"|'[^']+'|\S+/g) ?? []);
  if (!DESCARTA_RE.test(comando) && apagados.length === 0) return [];

  const pastas = [...comando.matchAll(PASTA_RE)].map((m) => resolve(cwd, m[1]));
  const alvos = apagados.filter((a) => !a.startsWith('-')).map((a) => path.dirname(resolve(cwd, a)));
  const raizes = [cwd, ...pastas, ...alvos].map(raizGit).filter(Boolean);
  return [...new Set(raizes)].slice(0, MAX_REPOS);
}

function resolve(cwd, bruto) {
  const limpo = bruto.replace(/["']/g, '')
    .replace(/^(?:~|\$HOME|\$env:USERPROFILE)(?=[\\/]|$)/i, os.homedir().replace(/\$/g, '$$$$'))
    .replace(/^\/([a-zA-Z])(?=\/|$)/, '$1:/');
  return path.resolve(cwd, limpo);
}

function raizGit(pasta) {
  if (fs.existsSync(path.join(pasta, '.git'))) return pasta.replace(/\\/g, '/');
  const acima = path.dirname(pasta);
  return acima === pasta ? null : raizGit(acima);
}

function guarda(raiz) {
  const mudancas = git(raiz, ['status', '--porcelain', '-z', '--untracked-files=all']);
  if (!mudancas) return null;

  const indice = path.join(os.tmpdir(), `resgate-${process.pid}-${Date.now()}`);
  try {
    return gravaCopia(raiz, { indice, novos: novosQueValemGuardar(raiz, mudancas) });
  } finally {
    fs.rmSync(indice, { force: true });
    fs.rmSync(`${indice}.lock`, { force: true });
  }
}

function novosQueValemGuardar(raiz, mudancas) {
  return mudancas.split('\0').filter((l) => l.startsWith('?? ')).map((l) => l.slice(3))
    .filter((arquivo) => !SEGREDO_RE.test(arquivo) && !arquivo.endsWith('/'))
    .filter((arquivo) => (fs.statSync(path.join(raiz, arquivo), { throwIfNoEntry: false })?.size ?? Infinity) <= TAMANHO_MAX);
}

function gravaCopia(raiz, { indice, novos }) {
  const { indiceReal, head, arvoreHead } = estadoDoRepo(raiz);
  if (fs.existsSync(indiceReal)) fs.copyFileSync(indiceReal, indice);

  const env = { GIT_INDEX_FILE: indice, GIT_LITERAL_PATHSPECS: '1' };
  git(raiz, ['add', '-u'], { env });
  if (novos.length > 0) git(raiz, ['add', '--pathspec-from-file=-', '--pathspec-file-nul'], { env, input: novos.join('\0') });
  const arvore = git(raiz, ['write-tree'], { env }).trim();
  if (arvore === arvoreHead) return null;

  const igual = podaVencidos(raiz).find((g) => g.arvore === arvore);
  if (igual) return igual.ref;

  const commit = git(raiz, ['commit-tree', arvore, ...(head ? ['-p', head] : []), '-m', 'resgate automatico']).trim();
  const ref = PREFIXO_REF + carimbo(Date.now());
  git(raiz, ['update-ref', ref, commit]);
  return ref;
}

// Repo sem commit falha no HEAD, mas ja imprimiu o caminho do indice.
function estadoDoRepo(raiz) {
  const r = rodaGit(raiz, ['rev-parse', '--git-path', 'index', 'HEAD^{commit}', 'HEAD^{tree}']);
  const [indice, head, arvoreHead] = r.stdout.split('\n');
  return { indiceReal: path.resolve(raiz, indice), ...(r.status === 0 && { head, arvoreHead }) };
}

function carimbo(ms) {
  return new Date(ms).toISOString().replace(/\D/g, '').slice(0, 17);
}

function podaVencidos(raiz) {
  const limite = carimbo(Date.now() - VALIDADE_MS);
  const todos = git(raiz, ['for-each-ref', PREFIXO_REF, '--format=%(refname) %(tree)']).split('\n').filter(Boolean)
    .map((l) => { const [ref, arvore] = l.split(' '); return { ref, arvore }; });
  const vencido = ({ ref }) => ref.slice(PREFIXO_REF.length) < limite;
  todos.filter(vencido).forEach(({ ref }) => git(raiz, ['update-ref', '-d', ref]));
  return todos.filter((g) => !vencido(g));
}

function git(raiz, args, opcoes) {
  const r = rodaGit(raiz, args, opcoes);
  if (r.status !== 0) throw new Error(`git ${args[0]}: ${(r.stderr || r.error?.message || 'sem saida').trim().slice(0, 200)}`);
  return r.stdout;
}

function rodaGit(raiz, args, { env = {}, input } = {}) {
  return spawnSync('git', ['-C', raiz, '-c', 'core.safecrlf=false', ...args], {
    encoding: 'utf8', input, timeout: TEMPO_GIT_MS, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
    env: {
      ...process.env, GIT_OPTIONAL_LOCKS: '0',
      GIT_AUTHOR_NAME: 'resgate', GIT_AUTHOR_EMAIL: 'resgate@local',
      GIT_COMMITTER_NAME: 'resgate', GIT_COMMITTER_EMAIL: 'resgate@local', ...env,
    },
  });
}
