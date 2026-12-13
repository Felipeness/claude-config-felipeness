#!/usr/bin/env bash
# Gate mecanico antes de abrir PR. Roteador: os blocos comuns rodam aqui, e cada
# linguagem presente no diff traz o seu modulo (runtime, teste, sobras, desenho).
#
# Uso: bash check.sh [base]     (base default: origin/master, fallback origin/main)
#
# Modulos: ~/.claude/skills/verificar-entrega-<linguagem>/scripts/modulo.sh
# Contrato de cada modulo (prefixo = nome da linguagem, ex. `dotnet`):
#   <l>_extensoes     regex ERE das extensoes de codigo da linguagem
#   <l>_teste         regex ERE que reconhece arquivo de teste
#   <l>_runtime       [1] versao do destino vs. sintaxe/API do diff
#   <l>_testes        [2] teste desligado, assert comentado, espera fixa...
#   <l>_config        [3] (opcional) drift de configuracao da linguagem
#   <l>_sobras        [5] log de depuracao, stack perdido...
#   <l>_desenho       [7] desenho.py compartilhado + regras da linguagem
# Os modulos usam fail/warn/ok/mostra/no_diff/acrescentadas definidos aqui.
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILLS="$(dirname "$(dirname "$AQUI")")"
export VE_SCRIPTS="$AQUI"
PY=$(command -v python3 || command -v python || true)

BASE="${1:-}"
if [ -z "$BASE" ]; then
  if git rev-parse --verify -q origin/master >/dev/null; then BASE=origin/master
  elif git rev-parse --verify -q origin/main >/dev/null; then BASE=origin/main
  else echo "nao achei origin/master nem origin/main. passe a base: check.sh <base>"; exit 2; fi
fi
git rev-parse --verify -q "$BASE" >/dev/null || { echo "base '$BASE' nao existe"; exit 2; }

MERGE_BASE=$(git merge-base "$BASE" HEAD 2>/dev/null) || MERGE_BASE="$BASE"
# uniao de: commitado na branch + staged + working tree + untracked.
# so olhar o commitado deixa passar exatamente o que voce acabou de escrever.
FILES=$( { git diff --name-only "$MERGE_BASE"...HEAD 2>/dev/null
           git diff --name-only --cached 2>/dev/null
           git diff --name-only 2>/dev/null
           git ls-files --others --exclude-standard 2>/dev/null
         } | sort -u | grep -v '^$' || true)

if [ -z "$FILES" ]; then echo "nenhum arquivo alterado em relacao a $BASE"; exit 0; fi

FAIL=0; WARN=0
red()  { printf '\033[31m%s\033[0m\n' "$*"; }
ylw()  { printf '\033[33m%s\033[0m\n' "$*"; }
grn()  { printf '\033[32m%s\033[0m\n' "$*"; }
fail() { red   "  FALHOU  $*"; FAIL=1; }
warn() { ylw   "  ATENCAO $*"; WARN=1; }
ok()   { grn   "  ok      $*"; }
mostra() { head -"${2:-5}" | sed 's/^/            /'; }
# Cada fase mede so o que ela achou: abre zera, fecha diz ok se nada apareceu
# e devolve o estado anterior somado ao da fase.
abre()  { _F=$FAIL; _W=$WARN; FAIL=0; WARN=0; }
fecha() { [ $FAIL -eq 0 ] && [ $WARN -eq 0 ] && [ -n "${1:-}" ] && ok "$1"
          [ "$_F" -eq 1 ] && FAIL=1; [ "$_W" -eq 1 ] && WARN=1; return 0; }
# Roda um script de desenho em Python e repassa FALHOU/ATENCAO. $1 script, resto arquivos.
roda_py() {
  local script=$1; shift
  [ $# -eq 0 ] && return 0
  local out; out=$(DESENHO_BASE="$MERGE_BASE" "$PY" "$script" "$@" 2>&1)
  echo "$out" | sed 's/^  FALHOU/\x1b[31m  FALHOU\x1b[0m/; s/^  ATENCAO/\x1b[33m  ATENCAO\x1b[0m/; s/^  ok/\x1b[32m  ok\x1b[0m/'
  echo "$out" | grep -q "FALHOU" && FAIL=1
  echo "$out" | grep -q "ATENCAO" && WARN=1
  return 0
}

# linhas adicionadas (commitado + staged + working tree) de um arquivo
acrescentadas() {
  { git diff "$MERGE_BASE"...HEAD -- "$1" 2>/dev/null
    git diff HEAD -- "$1" 2>/dev/null
  } | grep -E '^\+[^+]' | cut -c2- || true
}
# stdin: arquivos. $1: regex. Saida arquivo:linha:conteudo sobre o arquivo inteiro.
no_arquivo() { while read -r f; do [ -f "$f" ] && grep -nE "$1" "$f" | sed "s|^|$f:|"; done; return 0; }
# stdin: arquivos. $1: regex. So em linha que o diff adicionou (legado vizinho nao e a entrega).
no_diff() { while read -r f; do [ -f "$f" ] && acrescentadas "$f" | grep -E "$1" | sed "s|^|$f: |"; done; return 0; }

# ---------------------------------------------------------------- modulos
LINGS=()
for m in "$SKILLS"/verificar-entrega-*/scripts/modulo.sh; do
  [ -f "$m" ] || continue
  # shellcheck source=/dev/null
  source "$m"
  l=$(basename "$(dirname "$(dirname "$m")")"); l=${l#verificar-entrega-}
  if echo "$FILES" | grep -qE "$("${l}_extensoes")"; then LINGS+=("$l"); fi
done

# codigo e teste de cada linguagem presente
codigo_de() { echo "$FILES" | grep -E "$("${1}_extensoes")" | grep -vE "$("${1}_teste")" || true; }
testes_de() { echo "$FILES" | grep -E "$("${1}_extensoes")" | grep -E "$("${1}_teste")" || true; }
TODO_TESTE=$(for l in "${LINGS[@]:-}"; do [ -n "$l" ] && "${l}_teste" ; done | paste -sd'|' -)
TODO_CODIGO=$(for l in "${LINGS[@]:-}"; do [ -n "$l" ] && codigo_de "$l"; done)

echo "base: $BASE   arquivos alterados: $(echo "$FILES" | wc -l | tr -d ' ')   linguagens: ${LINGS[*]:-nenhuma}"
echo

por_linguagem() { # $1 = fase (runtime|testes|config|sobras|desenho)
  local l
  for l in "${LINGS[@]:-}"; do
    [ -z "$l" ] && continue
    declare -F "${l}_$1" >/dev/null || continue
    [ ${#LINGS[@]} -gt 1 ] && echo "  ($l)"
    "${l}_$1" "$(codigo_de "$l")" "$(testes_de "$l")"
  done
}

# ---------------------------------------------------------------- 1. RUNTIME
echo "[1] RUNTIME"
if [ ${#LINGS[@]} -eq 0 ]; then ok "nenhuma linguagem de codigo no diff"; else por_linguagem runtime; fi
echo

# ---------------------------------------------------------------- 2. TESTE
echo "[2] TESTE"
if [ ${#LINGS[@]} -eq 0 ]; then ok "sem codigo, sem teste esperado"; else por_linguagem testes; fi
echo

# ---------------------------------------------------------------- 3. CONFIG
echo "[3] CONFIG"
abre
VALS=$(ls .deploy/values/*.y*ml 2>/dev/null || true)
if [ -n "$VALS" ]; then
  ALLK=$(grep -hoE '^\s{2,}[A-Z][A-Z0-9_]{3,}:' $VALS 2>/dev/null | tr -d ' :' | sort -u || true)
  DRIFT=0
  for f in $VALS; do
    MISS=$(comm -23 <(echo "$ALLK") <(grep -oE '^\s{2,}[A-Z][A-Z0-9_]{3,}:' "$f" | tr -d ' :' | sort -u) | tr '\n' ' ')
    [ -n "$(echo "$MISS" | tr -d ' ')" ] && { warn "$f nao tem: $MISS"; DRIFT=1; }
  done
  [ $DRIFT -eq 0 ] && ok "mesmas chaves em todos os values/*.yaml"
fi
CONFIGS=$(echo "$FILES" | grep -E '(values/.*\.ya?ml|\.env[.a-zA-Z]*|appsettings\.[A-Za-z]*\.json)$' || true)
FLAGON=$(echo "$CONFIGS" | grep -iE 'prd|prod' | no_diff '(_ENABLED|_FLAG|_TOGGLE|"Enabled"|"Enforce")"?[[:space:]]*:[[:space:]]*"?true' || true)
[ -n "$FLAGON" ] && { warn "flag nascendo LIGADA em producao (sem rollback sem deploy):"; echo "$FLAGON" | mostra; }
por_linguagem config
fecha "$([ -z "$VALS" ] && echo "nada de configuracao com drift")"
echo

# ---------------------------------------------------------------- 4. TAMANHO
echo "[4] TAMANHO"
ADD=$( { git diff --numstat "$MERGE_BASE"...HEAD 2>/dev/null; git diff --numstat HEAD 2>/dev/null; } | awk '$1 ~ /^[0-9]+$/ {s+=$1} END {print s+0}')
NF=$(echo "$FILES" | wc -l | tr -d ' ')
NC=$(git rev-list --count "$MERGE_BASE"..HEAD 2>/dev/null || echo 0)
echo "  +$ADD linhas, $NF arquivos, $NC commits"
[ "${ADD:-0}" -gt 400 ] && warn "acima de 400 linhas. fatie (Fase 3 da skill) ou justifique na descricao."
[ "$NF" -gt 20 ]        && warn "acima de 20 arquivos."
[ "${NC:-0}" -gt 50 ]   && fail "acima de 50 commits: a branch saiu da base errada. refatie do master atual."
[ "${ADD:-0}" -le 400 ] && [ "$NF" -le 20 ] && ok "tamanho revisavel"
echo

# ---------------------------------------------------------------- 5. SOBRAS
echo "[5] SOBRAS"
abre
# Documentacao e comentario que DESCREVEM o detector nao sao o defeito. Este gate
# ja se reprovou duas vezes: primeiro por uma tabela na propria SKILL.md, depois
# pelo comentario que explicava a correcao. Falar de uma coisa nao e faze-la.
NAODOC=$(echo "$FILES" | grep -vE '\.(md|mdx|txt|rst)$' || true)
DBG=$(echo "$NAODOC" | no_diff 'debug:[[:space:]]*true|DEBUG[[:space:]]*=[[:space:]]*true' | grep -vE ': [[:space:]]*(#|//|\*|--)' || true)
[ -n "$DBG" ] && { fail "debug ligado:"; echo "$DBG" | mostra; }

PLAN=$(echo "$FILES" | grep -E 'docs/(superpowers|plans)/|\.claude/plans/|PLANO|-plan\.md$' || true)
[ -n "$PLAN" ] && { warn "plano de execucao commitado (vira ruido permanente no repo):"; echo "$PLAN" | mostra; }

TODOS=$(echo "$TODO_CODIGO" | no_diff 'TODO|FIXME|XXX' | wc -l | tr -d ' ')
[ "${TODOS:-0}" -gt 0 ] && warn "$TODOS TODO/FIXME novos no diff"

por_linguagem sobras
fecha "sem sobras"
echo

# ---------------------------------------------------------------- 6. SEGREDO
echo "[6] SEGREDO"
# so em arquivo de producao: fixture de teste com credencial falsa e esperado
PRODF=$(echo "$FILES" | grep -vE "${TODO_TESTE:-\.(test|spec)\.}|(^|/)(__tests__|__mocks__|fixtures|test|tests)/" || true)
SEC=$(echo "$PRODF" | no_diff '(api[_-]?key|secret|password|passwd|token|authorization)[[:space:]]*[:=][[:space:]]*["'\''][^"'\'']{12,}' \
        | grep -viE 'process\.env|placeholder|example|xxx|\*\*\*|fake|dummy|redacted|<[a-z]' | head -5 || true)
[ -n "$SEC" ] && { fail "possivel credencial em arquivo de producao:"; echo "$SEC" | mostra; }
[ -z "$SEC" ] && ok "nada aparente em arquivo de producao"
echo

# ---------------------------------------------------------------- 7. DESENHO
echo "[7] DESENHO"
if [ -z "$PY" ]; then
  warn "python nao encontrado, fase de desenho pulada"
elif [ ${#LINGS[@]} -eq 0 ]; then
  ok "nenhum arquivo de codigo no diff"
else
  por_linguagem desenho
fi
echo

# ---------------------------------------------------------------- resultado
echo "--------------------------------------------------"
if [ $FAIL -eq 1 ]; then
  red "RESULTADO: FALHOU. nao abra a PR e nao escreva 'verificado'."
  exit 1
elif [ $WARN -eq 1 ]; then
  ylw "RESULTADO: PASSOU COM ATENCAO. justifique cada ATENCAO na descricao da PR."
  exit 0
else
  grn "RESULTADO: LIMPO."
  exit 0
fi
