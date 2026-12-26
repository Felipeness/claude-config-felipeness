// O que as regras da trava compartilham.
const os = require('node:os');
const path = require('node:path');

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

function caminhoLocal(caminho) {
  const local = caminho.replace(/^~(?=[\\/]|$)/, os.homedir());
  return NO_WINDOWS ? local.replace(/^\/([a-zA-Z])\//, '$1:/') : local;
}

function pastaDoComando(comando, cwd) {
  const cd = comando.match(/(?:^|[;&|\n])[ \t]*cd\s+["']?([^"';&|\n]+?)["']?\s*(?:&&|;|\n)/);
  return path.resolve(cwd, caminhoLocal(cd?.[1] || '.'));
}

module.exports = { BASH, Bloqueio, COM_PRAZO, DESCARTAVEL, NO_WINDOWS, PRAZO_PERL, SO_O_USUARIO, caminhoLocal, pastaDoComando };
