# Modulo Rust do gate verificar-entrega. Carregado pelo check.sh do roteador.
# Teste unitario em Rust mora no mesmo arquivo (#[cfg(test)]), entao a fase de
# teste olha qualquer .rs do diff que tenha #[test], nao so tests/.

rust_extensoes() { echo '\.rs$'; }
rust_teste()     { echo '(^|/)tests/|(^|/)benches/'; }

rust_runtime() { # $1 codigo
  local codigo=$1 alvo fonte img local_v df
  alvo=$(grep -hoE '^rust-version[[:space:]]*=[[:space:]]*"1\.[0-9]+' Cargo.toml 2>/dev/null | grep -oE '[0-9]+$' | head -1)
  fonte="Cargo.toml rust-version"
  if [ -z "$alvo" ]; then
    alvo=$(grep -hoE '1\.[0-9]+' rust-toolchain.toml rust-toolchain 2>/dev/null | head -1 | cut -d. -f2); fonte="rust-toolchain"
  fi
  df=$(git ls-files 'Dockerfile' '*/Dockerfile' 2>/dev/null | head -1)
  [ -n "$df" ] && img=$(grep -iE '^FROM .*rust:' "$df" | grep -oE 'rust:1\.[0-9]+' | grep -oE '[0-9]+$' | head -1)
  [ -z "$alvo" ] && [ -n "${img:-}" ] && { alvo=$img; fonte="$df"; }
  [ -z "$alvo" ] && { warn "sem MSRV: fixe rust-version no Cargo.toml ou um rust-toolchain.toml"; return; }
  local_v=$(rustc --version 2>/dev/null | grep -oE '1\.[0-9]+' | cut -d. -f2 || echo "?")
  echo "  destino: Rust 1.$alvo (de $fonte)${img:+   imagem: rust:1.$img}   local: Rust 1.$local_v"
  abre
  [ -n "${img:-}" ] && [ "$img" -lt "$alvo" ] && fail "MSRV e 1.$alvo e a imagem de build e rust:1.$img"
  rust_exige() { # $1 regex  $2 minor minimo  $3 descricao
    [ "$alvo" -ge "$2" ] && return 0
    local hit; hit=$(echo "$codigo" | no_diff "$1" | head -4)
    [ -n "$hit" ] && { fail "$3 exige Rust 1.$2+, MSRV e 1.$alvo:"; echo "$hit" | mostra; }
    return 0
  }
  rust_exige 'let .*=.* else \{'                    65 "let-else"
  rust_exige 'trait .*\{[^}]*async fn|^\s*async fn \w+\(&self' 75 "async fn em trait"
  rust_exige 'LazyLock|LazyCell'                    80 "LazyLock/LazyCell"
  rust_exige '&raw (const|mut)'                     82 "&raw const/mut"
  rust_exige 'async \|'                             85 "closure async"
  fecha "nenhuma sintaxe acima do Rust 1.$alvo no diff"
}

rust_testes() { # $1 codigo  $2 testes
  local codigo=$1 testes=$2 hit com_teste
  com_teste=$( { echo "$testes"; echo "$codigo" | while read -r f; do [ -f "$f" ] && grep -qE '#\[(tokio::)?test' "$f" && echo "$f"; done; } | grep -v '^$' | sort -u)
  if [ -z "$com_teste" ]; then
    if [ -n "$codigo" ]; then warn "diff mexe em codigo e nenhum arquivo tocado tem #[test]"; else ok "sem codigo, sem teste esperado"; fi
    return
  fi
  abre
  hit=$(echo "$com_teste" | no_diff '#\[ignore')
  [ -n "$hit" ] && { fail "teste desligado (#[ignore]):"; echo "$hit" | mostra 8; }
  hit=$(echo "$com_teste" | no_diff '^\s*//\s*(assert|assert_eq|assert_ne|debug_assert)!')
  [ -n "$hit" ] && { fail "assert comentado:"; echo "$hit" | mostra 8; }
  hit=$(echo "$com_teste" | no_diff 'thread::sleep\(|tokio::time::sleep\(')
  [ -n "$hit" ] && { warn "sleep em teste (instavel; use tokio::time::pause ou sincronize por canal):"; echo "$hit" | mostra; }
  hit=$(echo "$com_teste" | while read -r f; do
          [ -f "$f" ] && ! grep -qE 'assert(_eq|_ne|_matches)?!|should_panic|\.is_err\(\)|\.unwrap_err\(' "$f" && echo "$f"
        done)
  [ -n "$hit" ] && { fail "arquivo com #[test] sem nenhuma asserção:"; echo "$hit" | mostra; }
  fecha "$(echo "$com_teste" | wc -l | tr -d ' ') arquivo(s) com teste, nenhum desligado"
}

rust_sobras() { # $1 codigo
  local codigo=$1 hit
  hit=$(echo "$codigo" | no_diff '\bdbg!\(')
  [ -n "$hit" ] && { fail "dbg! esquecido:"; echo "$hit" | mostra; }
  hit=$(echo "$codigo" | no_diff '\b(todo|unimplemented)!\(')
  [ -n "$hit" ] && { fail "todo!/unimplemented! entra em panico em producao:"; echo "$hit" | mostra; }
  hit=$(echo "$codigo" | no_diff '\be?println!\(')
  [ -n "$hit" ] && { warn "println! novo (use tracing):"; echo "$hit" | mostra; }
  return 0
}

rust_desenho() { # $1 codigo
  local arquivos; arquivos=$(echo "$1" | grep -v '^$')
  [ -z "$arquivos" ] && { ok "so teste no diff"; return; }
  # shellcheck disable=SC2086
  roda_py "$VE_SCRIPTS/desenho.py" $arquivos
  # shellcheck disable=SC2086
  roda_py "$(dirname "${BASH_SOURCE[0]}")/desenho_rust.py" $arquivos
}
