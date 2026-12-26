#!/usr/bin/env bash
# Bateria do gate de linhas adicionadas em padroes_conhecidos() do desenho.py.
# Caso real: trocas de 1 linha em .phtml legados reprovadas por `echo` cru de
# anos atras nos mesmos arquivos. O detector deve
# julgar a entrega (linhas do diff), nao o arquivo inteiro; sem contexto git o
# fallback continua varrendo tudo.
# Uso: bash bateria_padroes_legado.sh     exit 0 = todos os casos passaram
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PY=$(command -v python3 || command -v python || true)
[ -z "$PY" ] && { echo "python nao encontrado"; exit 2; }
TMP=$(mktemp -d)
trap 'cd /; rm -rf "$TMP"' EXIT
RESULTADO=0

MSG="valor PHP dentro de literal JS por"

roda() { # $1 diretorio  $2 arquivo relativo
  (cd "$1" && "$PY" "$AQUI/desenho.py" "$2" 2>&1)
}

confere() { # $1 nome do caso  $2 FALHOU de echo cru esperados  $3 saida
  local achou
  achou=$(printf '%s\n' "$3" | grep -c "$MSG" || true)
  if [ "$achou" -ne "$2" ]; then
    echo "FALHOU  $1: $achou acusacao(oes), esperado $2"
    printf '%s\n' "$3" | sed 's/^/          /'
    RESULTADO=1
    return
  fi
  echo "ok      $1"
}

# Repo com legado commitado: o echo cru ja existia na base.
REPO="$TMP/repo"
mkdir -p "$REPO"
git -C "$REPO" init -q
git -C "$REPO" -c user.email=b@b -c user.name=b commit -q --allow-empty -m base
cat > "$REPO/legado.js" <<'EOF'
var urlAntiga = '<?php echo $url ?>';
function carregarTela() {
    return montarPainel();
}
EOF
git -C "$REPO" add legado.js
git -C "$REPO" -c user.email=b@b -c user.name=b commit -q -m legado

# ------------------------------------------------------------ caso 1 negativo
# Diff adiciona linha inofensiva; o echo cru vizinho e legado, nao a entrega.
printf 'var contadorNovo = 0;\n' >> "$REPO/legado.js"
confere "caso 1 (edit inofensivo em arquivo com echo cru legado -> 0)" 0 \
        "$(roda "$REPO" legado.js)"
git -C "$REPO" checkout -q -- legado.js

# ------------------------------------------------------------ caso 2 positivo
# Diff adiciona um NOVO echo cru: e a entrega, tem que acusar.
printf "var urlNova = '<?php echo \$outra ?>';\n" >> "$REPO/legado.js"
confere "caso 2 (diff adiciona echo cru -> 1)" 1 "$(roda "$REPO" legado.js)"
git -C "$REPO" checkout -q -- legado.js

# ------------------------------------------------------------ caso 3 negativo
# Diff que SO remove: conjunto de adds vazio e confiavel, detector em silencio.
grep -v carregarTela "$REPO/legado.js" > "$REPO/legado.js.tmp" \
  && mv "$REPO/legado.js.tmp" "$REPO/legado.js"
confere "caso 3 (diff so remove em arquivo com echo cru legado -> 0)" 0 \
        "$(roda "$REPO" legado.js)"
git -C "$REPO" checkout -q -- legado.js

# ------------------------------------------------------------ caso 4 fallback
# Sem contexto git: adds=None vira varredura completa, echo cru acusa.
FORA="$TMP/fora"
mkdir -p "$FORA"
cat > "$FORA/solto.js" <<'EOF'
var url = '<?php echo $url ?>';
EOF
confere "caso 4 (sem git, fallback varre tudo -> 1)" 1 "$(roda "$FORA" solto.js)"

# ------------------------------------------------------------ caso 5 negativo (CQS)
# Query legada com escrita num arquivo onde o diff so remove: CQS em silencio.
# Caso real: remocao de 9 linhas de um arquivo reprovada por getEndpoint* de
# 95 linhas que o diff nao tocava.
confere_cqs() { # $1 nome  $2 esperado  $3 saida
  local achou
  achou=$(printf '%s\n' "$3" | grep -c "CQS" || true)
  if [ "$achou" -ne "$2" ]; then
    echo "FALHOU  $1: $achou acusacao(oes) CQS, esperado $2"
    printf '%s\n' "$3" | sed 's/^/          /'
    RESULTADO=1
    return
  fi
  echo "ok      $1"
}
cat > "$REPO/query.js" <<'EOF'
function getPerfil(id) {
    cache.set(id, 1);
    return cache[id];
}
function listarNomes() {
    return nomes;
}
EOF
git -C "$REPO" add query.js
git -C "$REPO" -c user.email=b@b -c user.name=b commit -q -m query
grep -v listarNomes "$REPO/query.js" > "$REPO/query.js.tmp" \
  && mv "$REPO/query.js.tmp" "$REPO/query.js"
confere_cqs "caso 5 (CQS legado em diff que so remove -> 0)" 0 "$(roda "$REPO" query.js)"
git -C "$REPO" checkout -q -- query.js

# ------------------------------------------------------------ caso 6 positivo (CQS)
# Diff que ADICIONA a escrita dentro da query: continua FALHOU.
printf 'function getSaldo(id) {\n    cache.set(id, 9);\n    return 9;\n}\n' >> "$REPO/query.js"
confere_cqs "caso 6 (diff adiciona query com escrita -> 1)" 1 "$(roda "$REPO" query.js)"

# ------------------------------------------------------------ caso 7 negativo (CQS)
# Query montando Map local e devolvendo: acumulador, nao comando (countIncoming
# do flow-schema, 2026-09-06). O getSaldo do caso 6 continua contando.
printf 'function countIncoming(nodes) {\n    const counts = new Map();\n    for (const n of nodes) counts.set(n, (counts.get(n) || 0) + 1);\n    return counts;\n}\n' >> "$REPO/query.js"
confere_cqs "caso 7 (query com Map local -> so o getSaldo, 1)" 1 "$(roda "$REPO" query.js)"

# ------------------------------------------------------------ caso 8 positivo (CQS)
# Set local nao esconde escrita em receptor externo na mesma funcao.
printf 'function findAndTrack(id) {\n    const seen = new Set();\n    seen.add(id);\n    registry.set(id, seen);\n    return seen;\n}\n' >> "$REPO/query.js"
confere_cqs "caso 8 (Set local mais escrita externa -> 2)" 2 "$(roda "$REPO" query.js)"

# ------------------------------------------------------------ caso 10 negativo (CQS)
# Builder imutavel do Angular: HttpParams/HttpContext .set devolve instancia nova.
# Cadeia no `new` e reatribuicao da variavel local nao sao escrita (all_msgs da
# ficha, contact.service.ts, 2026-10-02). O total segue nos 2 dos casos 6 e 8.
printf "function getMensagens(limite) {\n    let params = new HttpParams()\n        .set('limit', limite)\n        .set('offset', 0);\n    if (limite > 10) {\n        params = params.set('grande', 'sim');\n    }\n    if (limite > 20) {\n        params = params\n            .set('de', 1)\n            .set('ate', 2);\n    }\n    return http.get('/m', { params, context: new HttpContext().set(TOKEN, 65000) });\n}\n" >> "$REPO/query.js"
confere_cqs "caso 10 (query montando builder imutavel -> segue 2)" 2 "$(roda "$REPO" query.js)"

# ------------------------------------------------------------ caso 11 positivo (CQS)
# Builder local nao esconde escrita em receptor externo na mesma funcao.
printf "function getComCache(id) {\n    const params = new HttpParams().set('id', id);\n    cache.set(id, params);\n    return params;\n}\n" >> "$REPO/query.js"
confere_cqs "caso 11 (builder local mais escrita externa -> 3)" 3 "$(roda "$REPO" query.js)"


# ------------------------------------------------------------ caso 9 negativo (cast)
# `import { X as Y }` e `export { X as Y }` sao alias, nao cast; so o `as Tipo`
# em expressao acusa (Position as HandlePosition no BlockNode.tsx, 2026-09-09).
confere_cast() { # $1 nome  $2 esperado  $3 saida
  local achou
  achou=$(printf '%s\n' "$3" | grep -c "cast forcado" || true)
  if [ "$achou" -ne "$2" ]; then
    echo "FALHOU  $1: $achou acusacao(oes) de cast, esperado $2"
    printf '%s\n' "$3" | sed 's/^/          /'
    RESULTADO=1
    return
  fi
  echo "ok      $1"
}
printf 'export const base = 1;\n' > "$REPO/alias.ts"
git -C "$REPO" add alias.ts
git -C "$REPO" -c user.email=b@b -c user.name=b commit -q -m alias
printf "import { Position as HandlePosition, type NodeProps } from '@xyflow/react';\nimport {\n  Foo as Bar,\n  Baz,\n} from './x';\nexport { Bar as Alias };\nconst p = HandlePosition.Right;\nconst forced = value as Widget;\n" >> "$REPO/alias.ts"
confere_cast "caso 9 (alias de import/export nao e cast -> 1)" 1 "$(roda "$REPO" alias.ts)"

exit $RESULTADO
