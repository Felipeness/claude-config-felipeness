# Modulo Python do gate verificar-entrega. Carregado pelo check.sh do roteador.
# O desenho de Python e o mais completo do desenho.py compartilhado (AST real).

python_extensoes() { echo '\.pyi?$'; }
python_teste()     { echo '(^|/)test_[^/]*\.py$|_test\.py$|(^|/)tests?/|conftest\.py$'; }

python_versao_destino() {
  local v df
  v=$(grep -hoE 'requires-python[[:space:]]*=[[:space:]]*"[^"]*' pyproject.toml 2>/dev/null | grep -oE '3\.[0-9]+' | head -1 | cut -d. -f2)
  [ -n "$v" ] && { echo "$v pyproject.toml requires-python"; return; }
  v=$(grep -oE '3\.[0-9]+' .python-version 2>/dev/null | head -1 | cut -d. -f2)
  [ -n "$v" ] && { echo "$v .python-version"; return; }
  df=$(git ls-files 'Dockerfile' '*/Dockerfile' 2>/dev/null | head -1)
  [ -n "$df" ] && v=$(grep -iE '^FROM .*python:' "$df" | tail -1 | grep -oE 'python:3\.[0-9]+' | cut -d. -f2)
  [ -n "$v" ] && echo "$v $df"
}

python_runtime() { # $1 codigo
  local codigo=$1 destino alvo local_v
  destino=$(python_versao_destino)
  [ -z "$destino" ] && { warn "nao achei a versao de Python do destino (requires-python, .python-version, Dockerfile)"; return; }
  alvo=${destino%% *}
  local_v=$(python3 -c 'import sys;print(sys.version_info[1])' 2>/dev/null || echo "?")
  echo "  destino: Python 3.$alvo (de ${destino#* })   local: Python 3.$local_v"
  abre
  [ "$local_v" != "?" ] && [ "$local_v" -lt "$alvo" ] && warn "Python local (3.$local_v) abaixo do destino (3.$alvo)"
  python_exige() { # $1 regex  $2 minor minimo  $3 descricao
    [ "$alvo" -ge "$2" ] && return 0
    local hit; hit=$(echo "$codigo" | no_diff "$1" | head -4)
    [ -n "$hit" ] && { fail "$3 exige Python 3.$2+, destino e 3.$alvo:"; echo "$hit" | mostra; }
    return 0
  }
  python_exige '^\s*match [^=]+:\s*$'                  10 "match/case"
  python_exige ':\s*\w+(\[[^]]*\])?\s*\|\s*None|->\s*\w+\s*\|\s*None' 10 "union com | em anotacao"
  python_exige 'except\*|ExceptionGroup|import tomllib|from typing import .*\bSelf\b' 11 "except*/tomllib/Self"
  python_exige '^\s*type \w+(\[[^]]*\])?\s*=|itertools\.batched|def \w+\[' 12 "type alias/generics PEP 695/batched"
  fecha "nenhuma sintaxe acima do Python 3.$alvo no diff"
}

python_testes() { # $1 codigo  $2 testes
  local codigo=$1 testes=$2 hit
  if [ -z "$testes" ]; then
    if [ -n "$codigo" ]; then warn "diff mexe em codigo e nao toca nenhum arquivo de teste"; else ok "sem codigo, sem teste esperado"; fi
    return
  fi
  abre
  hit=$(echo "$testes" | no_diff '@pytest\.mark\.skip\b|@unittest\.skip\b|pytest\.skip\(|@pytest\.mark\.xfail\b')
  [ -n "$hit" ] && { fail "teste desligado (skip/xfail):"; echo "$hit" | mostra 8; }
  hit=$(echo "$testes" | no_diff '^\s*#\s*(assert\b|self\.assert)')
  [ -n "$hit" ] && { fail "assert comentado:"; echo "$hit" | mostra 8; }
  hit=$(echo "$testes" | no_diff 'time\.sleep\(|asyncio\.sleep\([^0]')
  [ -n "$hit" ] && { warn "sleep em teste (instavel sob carga; espere a condicao):"; echo "$hit" | mostra; }
  hit=$(echo "$testes" | no_diff 'os\.environ\[[^]]+\]\s*=')
  [ -n "$hit" ] && { warn "os.environ alterado direto em teste. use monkeypatch.setenv:"; echo "$hit" | mostra; }
  hit=$(echo "$testes" | while read -r f; do
          [ -f "$f" ] && grep -qE '^\s*(async )?def test_' "$f" \
            && ! grep -qE '\bassert\b|self\.assert|pytest\.raises|\.assert_called|snapshot' "$f" && echo "$f"
        done)
  [ -n "$hit" ] && { fail "arquivo de teste sem nenhuma asserção:"; echo "$hit" | mostra; }
  fecha "$(echo "$testes" | wc -l | tr -d ' ') arquivo(s) de teste, nenhum desligado"
}

python_sobras() { # $1 codigo
  local codigo=$1 hit
  hit=$(echo "$codigo" | no_diff '\bbreakpoint\(\)|pdb\.set_trace\(|import i?pdb')
  [ -n "$hit" ] && { fail "breakpoint esquecido:"; echo "$hit" | mostra; }
  hit=$(echo "$codigo" | no_diff '^\s*print\(')
  [ -n "$hit" ] && { warn "print novo (use logging estruturado):"; echo "$hit" | mostra; }
  hit=$(echo "$codigo" | no_diff 'raise \w+\(str\((e|err|exc)\)\)$')
  [ -n "$hit" ] && { warn "nova exceção com str(e) perde a causa. use 'raise X(...) from e':"; echo "$hit" | mostra 4; }
  return 0
}

python_desenho() { # $1 codigo
  # shellcheck disable=SC2046
  roda_py "$VE_SCRIPTS/desenho.py" $(echo "$1" | grep -v '^$')
}
