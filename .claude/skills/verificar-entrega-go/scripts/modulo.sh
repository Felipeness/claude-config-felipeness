# Modulo Go do gate verificar-entrega. Carregado pelo check.sh do roteador.

go_extensoes() { echo '\.go$'; }
go_teste()     { echo '_test\.go$'; }

go_runtime() { # $1 codigo
  local codigo=$1 alvo img local_v df
  alvo=$(grep -hoE '^go [0-9]+\.[0-9]+' go.mod 2>/dev/null | grep -oE '[0-9]+$' | head -1)
  [ -z "$alvo" ] && { warn "nao achei a diretiva 'go 1.x' no go.mod"; return; }
  df=$(git ls-files 'Dockerfile' '*/Dockerfile' 2>/dev/null | head -1)
  [ -n "$df" ] && img=$(grep -iE '^FROM .*golang:' "$df" | grep -oE 'golang:1\.[0-9]+' | grep -oE '[0-9]+$' | head -1)
  local_v=$(go version 2>/dev/null | grep -oE 'go1\.[0-9]+' | grep -oE '[0-9]+$' || echo "?")
  echo "  destino: Go 1.$alvo (go.mod)${img:+   imagem de build: golang:1.$img}   local: Go 1.$local_v"
  abre
  [ -n "${img:-}" ] && [ "$img" -lt "$alvo" ] && fail "go.mod pede Go 1.$alvo e a imagem de build e golang:1.$img"
  [ "$local_v" != "?" ] && [ "$local_v" -lt "$alvo" ] && warn "Go local (1.$local_v) abaixo do go.mod (1.$alvo)"
  go_exige() { # $1 regex  $2 minor minimo  $3 descricao
    [ "$alvo" -ge "$2" ] && return 0
    local hit; hit=$(echo "$codigo" | no_diff "$1" | head -4)
    [ -n "$hit" ] && { fail "$3 exige Go 1.$2+, go.mod e 1.$alvo:"; echo "$hit" | mostra; }
    return 0
  }
  go_exige '\b(min|max)\('                               21 "builtin min/max"
  go_exige '"(slices|maps|cmp|log/slog)"'                21 "pacote slices/maps/cmp/slog"
  go_exige 'for [a-z_]+ := range [0-9]+|for range [0-9]+' 22 "range sobre inteiro"
  go_exige 'iter\.Seq|"iter"'                            23 "pacote iter"
  fecha "nenhuma sintaxe acima do Go 1.$alvo no diff"
}

go_testes() { # $1 codigo  $2 testes
  local codigo=$1 testes=$2 hit
  if [ -z "$testes" ]; then
    if [ -n "$codigo" ]; then warn "diff mexe em codigo e nao toca nenhum _test.go"; else ok "sem codigo, sem teste esperado"; fi
    return
  fi
  abre
  hit=$(echo "$testes" | no_diff 't\.Skip(Now|f)?\(' | grep -v 'testing\.Short' || true)
  [ -n "$hit" ] && { fail "teste desligado (t.Skip fora de testing.Short):"; echo "$hit" | mostra 8; }
  hit=$(echo "$testes" | no_diff '^\s*//\s*(assert\.|require\.|t\.(Fatal|Error))')
  [ -n "$hit" ] && { fail "assert comentado:"; echo "$hit" | mostra 8; }
  hit=$(echo "$testes" | no_diff 'time\.Sleep\(')
  [ -n "$hit" ] && { warn "time.Sleep em teste (instavel sob carga; sincronize por canal ou Eventually):"; echo "$hit" | mostra; }
  hit=$(echo "$testes" | no_diff 'os\.Setenv\(')
  [ -n "$hit" ] && { warn "os.Setenv em teste vaza entre testes. use t.Setenv:"; echo "$hit" | mostra; }
  hit=$(echo "$testes" | while read -r f; do
          [ -f "$f" ] && grep -qE '^func (Test|Fuzz)' "$f" \
            && ! grep -qE 't\.(Error|Errorf|Fatal|Fatalf|Fail|FailNow)\(|assert\.|require\.|Expect\(|cmp\.Diff' "$f" && echo "$f"
        done)
  [ -n "$hit" ] && { fail "arquivo de teste sem nenhuma asserção:"; echo "$hit" | mostra; }
  fecha "$(echo "$testes" | wc -l | tr -d ' ') arquivo(s) de teste, nenhum desligado"
}

go_sobras() { # $1 codigo
  local codigo=$1 hit
  hit=$(echo "$codigo" | no_diff 'fmt\.Print(ln|f)?\(|\bprintln\(')
  [ -n "$hit" ] && { warn "fmt.Print novo (use slog/logger estruturado):"; echo "$hit" | mostra; }
  hit=$(echo "$codigo" | no_diff '\bpanic\(')
  [ -n "$hit" ] && { warn "panic novo fora de init/main (devolva erro):"; echo "$hit" | mostra 4; }
  return 0
}

go_desenho() { # $1 codigo
  local arquivos; arquivos=$(echo "$1" | grep -v '^$')
  [ -z "$arquivos" ] && { ok "so teste no diff"; return; }
  # shellcheck disable=SC2086
  roda_py "$VE_SCRIPTS/desenho.py" $arquivos
  # shellcheck disable=SC2086
  roda_py "$(dirname "${BASH_SOURCE[0]}")/desenho_go.py" $arquivos
}
