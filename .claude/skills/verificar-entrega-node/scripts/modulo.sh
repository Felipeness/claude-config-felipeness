# Modulo Node (JS/TS) do gate verificar-entrega. Carregado pelo check.sh do roteador.
# PHP entra aqui tambem: e o template do front legado, e o desenho.py ja sabe le-lo.

node_extensoes() { echo '\.(js|jsx|ts|tsx|mjs|cjs|php|phtml)$'; }
node_teste()     { echo '\.(test|spec)\.(js|jsx|ts|tsx|mjs|cjs)$|(^|/)__tests__/'; }

# Versao de Node do destino: engines.node, .nvmrc, Dockerfile, tag em .deploy.
node_versao_destino() {
  local v=""
  [ -f package.json ] && v=$(grep -o '"node"[[:space:]]*:[[:space:]]*"[^"]*"' package.json | head -1 | grep -oE '[0-9]+' | head -1 || true)
  [ -n "$v" ] && { echo "$v package.json engines.node"; return; }
  [ -f .nvmrc ] && v=$(grep -oE '[0-9]+' .nvmrc | head -1)
  [ -n "$v" ] && { echo "$v .nvmrc"; return; }
  local df; df=$(ls Dockerfile* 2>/dev/null | head -1 || true)
  [ -n "$df" ] && v=$(grep -iE '^FROM .*node:' "$df" | grep -oE 'node:[0-9]+' | grep -oE '[0-9]+' | head -1 || true)
  [ -n "$v" ] && { echo "$v $df"; return; }
  v=$(grep -rhoE 'node:[0-9]+' .deploy 2>/dev/null | grep -oE '[0-9]+' | sort -n | head -1 || true)
  [ -n "$v" ] && echo "$v .deploy"
}

node_runtime() { # $1 codigo
  local codigo=$1 destino alvo fonte local_v
  destino=$(node_versao_destino)
  if [ -z "$destino" ]; then
    warn "nao achei a versao de Node do destino (engines.node, .nvmrc, Dockerfile, .deploy)."
    echo "          descubra e fixe em package.json engines.node antes de abrir a PR."
    return
  fi
  alvo=${destino%% *}; fonte=${destino#* }
  local_v=$(node -v 2>/dev/null | grep -oE '[0-9]+' | head -1 || echo "?")
  echo "  destino: Node $alvo (de $fonte)   local: Node $local_v"
  [ "$local_v" != "?" ] && [ "$local_v" != "$alvo" ] && warn "seu Node local ($local_v) != destino ($alvo). rode no destino antes de abrir."
  abre
  node_exige() { # $1 regex  $2 versao minima  $3 descricao
    [ "$alvo" -ge "$2" ] && return 0
    local hit; hit=$(echo "$codigo" | no_arquivo "$1" | head -4)
    [ -n "$hit" ] && { fail "$3 exige Node $2+, destino e $alvo:"; echo "$hit" | mostra; }
    return 0
  }
  node_exige '\?\?[^=]|\?\?='                               14 "nullish coalescing (??)"
  node_exige '\?\.'                                         14 "optional chaining (?.)"
  node_exige 'crypto\.randomUUID'                           15 "crypto.randomUUID()"
  node_exige 'String\.prototype\.replaceAll|\.replaceAll\(' 15 ".replaceAll()"
  node_exige 'Object\.hasOwn'                               17 "Object.hasOwn()"
  node_exige 'structuredClone'                              17 "structuredClone()"
  node_exige '\.at\(-'                                      17 "Array.prototype.at()"
  node_exige '\|\|=|&&='                                    15 "logical assignment (||= &&=)"
  fecha "nenhuma sintaxe acima do Node $alvo no diff"
}

node_testes() { # $1 codigo  $2 testes
  local codigo=$1 testes=$2 hit
  if [ -z "$testes" ]; then
    if [ -n "$codigo" ]; then warn "diff mexe em codigo e nao toca nenhum arquivo de teste"; else ok "sem codigo, sem teste esperado"; fi
    return
  fi
  abre
  hit=$(echo "$testes" | no_arquivo '(it|test|describe)\.(skip|only)\(|^\s*(xit|xdescribe)\(')
  [ -n "$hit" ] && { fail "teste desligado (.skip/.only/xit):"; echo "$hit" | mostra 8; }
  hit=$(echo "$testes" | no_arquivo '^\s*//\s*(expect|assert|chai)')
  [ -n "$hit" ] && { fail "assert comentado:"; echo "$hit" | mostra 8; }
  hit=$(echo "$testes" | no_arquivo 'new Promise\(.*setTimeout|await .*setTimeout\(')
  [ -n "$hit" ] && { warn "espera por setTimeout em teste (falso positivo sob carga; use vi.waitFor/waitFor):"; echo "$hit" | mostra; }
  hit=$(echo "$testes" | while read -r f; do [ -f "$f" ] && ! grep -qE '\b(expect|assert)[.(]' "$f" && echo "$f"; done)
  [ -n "$hit" ] && { fail "arquivo de teste sem nenhum expect/assert:"; echo "$hit" | mostra; }
  hit=$(echo "$testes" | while read -r f; do [ -f "$f" ] && grep -qE 'Module\.prototype\.require|process\.env\.[A-Z_]+\s*=' "$f" && ! grep -qE 'afterAll|afterEach' "$f" && echo "$f"; done)
  [ -n "$hit" ] && { warn "teste altera estado global sem afterAll/afterEach (vaza entre suites):"; echo "$hit" | mostra; }
  fecha "$(echo "$testes" | wc -l | tr -d ' ') arquivo(s) de teste, nenhum desligado"
}

node_sobras() { # $1 codigo
  local codigo=$1 hit
  hit=$(echo "$codigo" | no_diff 'console\.(log|debug)')
  [ -n "$hit" ] && { warn "console.log novo (use o logger estruturado):"; echo "$hit" | mostra; }
  hit=$(echo "$codigo" | no_arquivo 'new Error\((err|error)\.message\)')
  [ -n "$hit" ] && { warn "new Error(error.message) perde o stack original. use 'throw error' ou { cause }:"; echo "$hit" | mostra 4; }
  return 0
}

node_desenho() { # $1 codigo
  # shellcheck disable=SC2046
  roda_py "$VE_SCRIPTS/desenho.py" $(echo "$1" | grep -v '^$')
}
