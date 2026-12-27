// O que as regras da trava e os hooks de edição compartilham.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { soComandos } = require('./sintaxe.js');

const NO_WINDOWS = process.platform === 'win32';
const BASH = NO_WINDOWS ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';

// Roda `bash "$@"` com prazo de $0 segundos e derruba também os filhos: o corte do spawn mata só o bash.
// O macOS não traz o `timeout` do coreutils; lá quem corta é o perl, que vem de fábrica, com a mesma saída 124.
const PRAZO_PERL = String.raw`exec perl -e '$s = shift; $p = fork; if (!$p) { setpgrp; exec @ARGV; exit 127 }
$SIG{ALRM} = sub { kill KILL => -$p; exit 124 }; alarm $s; waitpid $p, 0; exit($? >> 8 || ($? ? 1 : 0))' "$0" bash "$@"`;
const COM_PRAZO = `if command -v timeout >/dev/null; then exec timeout -k 5 "$0" bash "$@"; fi\n${PRAZO_PERL}`;

class Bloqueio extends Error {
  constructor(...linhas) {
    super(linhas.join('\n'));
    this.name = 'Bloqueio';
  }
}

const SO_O_USUARIO = 'Se for mesmo o pretendido, explique o motivo e peça ao usuário para rodar ele mesmo.';

// Pasta que pode sumir sem perda: temporária ou gerada por ferramenta.
const DESCARTAVEL = /(?:^|[\\/])(?:te?mp|node_modules|dist|build|coverage|out|obj|target|\.venv|\.next|\.turbo|\.cache|__pycache__|\.pytest_cache|\.ruff_cache|\.mypy_cache|test-results|playwright-report)(?:[\\/]|$)|^\/(?:private\/)?var\/folders\/|^\$(?:env:)?\{?(?:TMP|TEMP|TMPDIR)\b/i;

const CODIGO = /\.(?:[cm]?[jt]sx?|vue|svelte|py|go|rs|cs|java|kt|php|rb|swift)$/i;
// Rascunho não vai para a PR, e código gerado já nasce com o lint desligado.
const NAO_E_DO_PROJETO = /[\\/](?:scratchpad|node_modules|dist|migrations)[\\/]|\.(?:designer|g|gen|generated)\.\w+$|ModelSnapshot\.cs$/i;
// Trazem código que já estava no git, muitas vezes de outra pessoa. O primeiro grupo pode deixá-lo fora do commit; no
// segundo ele fica igual ao commit atual. `switch -c nome` só cria a branch.
const GIT = String.raw`\bgit\s+(?:-\S+(?:\s+[^\s-]\S*)?\s+)*`;
const TRAZ_SEM_COMMIT = new RegExp(String.raw`${GIT}(?:pull|merge|rebase|cherry-pick|revert|stash)\b(?!-)`);
const TROCA_DE_VERSAO = new RegExp(String.raw`${GIT}(?:(?:checkout|switch)\b(?!\s+(?:-q\s+)?-[cCbB]\s+\S+\s*(?:$|[;&|\n]))|(?:reset|restore|clone)\b)|\bgh\s+pr\s+checkout\b`);

// O hook só sobe depois do comando: folga para achar o que ele mudou e o commit de antes dele.
const FOLGA_MS = 2000;

function caminhoLocal(caminho) {
  const local = caminho.replace(/^~(?=[\\/]|$)/, os.homedir());
  return NO_WINDOWS ? local.replace(/^\/([a-zA-Z])\//, '$1:/') : local;
}

function pastaDoComando(comando, cwd) {
  const cd = comando.match(/(?:^|[;&|\n])[ \t]*cd\s+["']?([^"';&|\n]+?)["']?\s*(?:&&|;|\n)/);
  return path.resolve(cwd, caminhoLocal(cd?.[1] || '.'));
}

// [{ filePath, hunks, base }] do que a ferramenta mudou. Edit e Write trazem o próprio diff. No Bash ele vem em bashEditDiff,
// com trechos só dos primeiros arquivos. Vem marcado `shared` se outra chamada da mesma conversa rodava junto, e conta igual.
function arquivosMudados(evento) {
  const { tool_name: ferramenta, tool_input: pedido, tool_response: resposta } = evento;
  if (ferramenta === 'Bash') return mudadosPeloShell(evento);
  if (!resposta?.filePath) return [];
  const criado = [{ lines: String(pedido?.content ?? '').split('\n').map((linha) => `+${linha}`) }];
  return [{ filePath: resposta.filePath, hunks: resposta.type === 'create' ? criado : resposta.structuredPatch ?? [] }];
}

function mudadosPeloShell(evento) {
  const diff = evento.tool_response?.bashEditDiff;
  const falhou = evento.hook_event_name === 'PostToolUseFailure';
  if (!diff && !falhou) return [];
  const comandos = soComandos(evento.tool_input.command);
  if (TRAZ_SEM_COMMIT.test(comandos)) return [];
  if (falhou || diff.unavailable || TROCA_DE_VERSAO.test(comandos)) return mudadosPeloGit(evento);
  const { files = [], changedFiles = [] } = diff;
  const comTrecho = new Set(files.map(({ filePath }) => filePath));
  return [...files, ...changedFiles.filter((filePath) => !comTrecho.has(filePath)).map((filePath) => ({ filePath }))];
}

// Sem diff que sirva (o comando que termina em erro vem sem nenhum), o git diz o que mudou enquanto ele rodava.
// shortcut: não vê o que o próprio comando já commitou, isso fica para o gate da PR.
function mudadosPeloGit({ tool_input: { command }, cwd, duration_ms: duracao = 0 }) {
  const raiz = repositorioDe(path.join(pastaDoComando(command, cwd), '.git'));
  if (!raiz) return [];
  const inicio = Date.now() - duracao - FOLGA_MS;
  const { status, stdout, stderr, error } = spawnSync('git', ['-C', raiz, '-c', 'core.fsmonitor=false', 'status', '--porcelain', '-z', '--untracked-files=all', '--no-renames'], { encoding: 'utf8', timeout: 5000 });
  if (status !== 0) throw new Error(`git status em ${raiz}: ${error?.message ?? stderr}`);
  return stdout.split('\0').filter(Boolean)
    .map((linha) => ({ filePath: path.join(raiz, linha.slice(3)), base: 'HEAD' }))
    .filter(({ filePath }) => fs.statSync(filePath, { throwIfNoEntry: false })?.mtimeMs >= inicio);
}

function repositorioDe(arquivo) {
  const pasta = path.dirname(arquivo);
  if (fs.existsSync(path.join(pasta, '.git'))) return pasta;
  return pasta === arquivo || pasta === path.dirname(pasta) ? null : repositorioDe(pasta);
}

module.exports = { BASH, Bloqueio, CODIGO, COM_PRAZO, DESCARTAVEL, FOLGA_MS, NAO_E_DO_PROJETO, NO_WINDOWS, PRAZO_PERL, SO_O_USUARIO, arquivosMudados, caminhoLocal, pastaDoComando, repositorioDe };
