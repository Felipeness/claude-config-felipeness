#!/usr/bin/env bash
# Bateria executavel dos casos de arquivos irmaos do desenho.py (casos 7, 7b e 7c
# da tabela na SKILL.md). Os demais casos da tabela seguem conferidos a mao.
# Uso: bash bateria_irmaos.sh          exit 0 = todos os casos passaram
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PY=$(command -v python3 || command -v python || true)
[ -z "$PY" ] && { echo "python nao encontrado"; exit 2; }
TMP=$(mktemp -d)
trap 'cd /; rm -rf "$TMP"' EXIT
RESULTADO=0

linhas() { # $1 arquivo  $2 quantas  $3 molde printf com %02d
  for i in $(seq 1 "$2"); do printf "$3\n" "$i" >> "$1"; done
}

confere() { # $1 nome do caso  $2 FALHOU de irmaos esperados  $3 saida  [$4 trecho obrigatorio]
  local achou
  achou=$(printf '%s\n' "$3" | grep -c "arquivos do mesmo diff" || true)
  if [ "$achou" -ne "$2" ]; then
    echo "FALHOU  $1: $achou par(es) reportado(s), esperado $2"
    printf '%s\n' "$3" | sed 's/^/          /'
    RESULTADO=1
    return
  fi
  if [ -n "${4:-}" ] && ! printf '%s' "$3" | grep -q "$4"; then
    echo "FALHOU  $1: falta '$4' na mensagem"
    printf '%s\n' "$3" | sed 's/^/          /'
    RESULTADO=1
    return
  fi
  echo "ok      $1"
}

# ---------------------------------------------------------------- caso 7
# Dois arquivos NOVOS com 90%+ de linhas iguais (duas paginas copiadas).
# Sem contexto git: par sem base e par novo, tem que falhar como introduzido.
d="$TMP/caso7"; mkdir -p "$d"
linhas "$d/pagina_a.js" 28 "const paginaCampo%02d = 'valor compartilhado entre as paginas';"
linhas "$d/pagina_b.js" 28 "const paginaCampo%02d = 'valor compartilhado entre as paginas';"
echo "const nomePagina = 'pagina de contratos';"  >> "$d/pagina_a.js"
echo "const nomePagina = 'pagina de garantias';" >> "$d/pagina_b.js"
SAIDA=$(cd "$d" && "$PY" "$AQUI/desenho.py" pagina_a.js pagina_b.js 2>&1)
confere "caso 7  (dois arquivos novos 90%+ iguais -> 1 FALHOU)" 1 "$SAIDA" "similaridade introduzida"

# ---------------------------------------------------------------- caso 7b
# Gemeos pre-existentes na base recebendo o mesmo patch
# pequeno em paralelo: similaridade estavel, nada a reportar.
d="$TMP/caso7b"; mkdir -p "$d"
SAIDA=$(
  cd "$d" && git init -q &&
  git config user.email bateria@local && git config user.name bateria &&
  git config core.autocrlf false &&
  linhas modulo_a.js 28 "const controleEtapa%02d = 'rotina compartilhada dos modulos';" &&
  linhas modulo_b.js 28 "const controleEtapa%02d = 'rotina compartilhada dos modulos';" &&
  echo "const nomeModulo = 'atendimentos do primeiro';" >> modulo_a.js &&
  echo "const nomeModulo = 'atendimentos do segundo';" >> modulo_b.js &&
  git add -A &&
  git -c core.hooksPath="$TMP/sem-hooks" -c commit.gpgsign=false commit -qm "chore: gemeos na base" &&
  echo "const canalCorrigido = 'push saneado no mesmo ponto';" >> modulo_a.js &&
  echo "const canalCorrigido = 'push saneado no mesmo ponto';" >> modulo_b.js &&
  DESENHO_BASE=HEAD "$PY" "$AQUI/desenho.py" modulo_a.js modulo_b.js 2>&1
)
confere "caso 7b (gemeos pre-existentes, patch paralelo -> 0)" 0 "$SAIDA"

# ---------------------------------------------------------------- caso 7c
# Par que existia a 50% na base e que o diff eleva acima do limiar: o diff
# aprofundou a copia, tem que falhar dizendo de quanto para quanto.
d="$TMP/caso7c"; mkdir -p "$d"
SAIDA=$(
  cd "$d" && git init -q &&
  git config user.email bateria@local && git config user.name bateria &&
  git config core.autocrlf false &&
  linhas fluxo_a.js 10 "const rotinaComum%02d = 'trecho compartilhado de bootstrap';" &&
  linhas fluxo_b.js 10 "const rotinaComum%02d = 'trecho compartilhado de bootstrap';" &&
  linhas fluxo_a.js 10 "const rotinaPropriaA%02d = 'trecho exclusivo do fluxo a';" &&
  linhas fluxo_b.js 10 "const rotinaPropriaB%02d = 'trecho exclusivo do fluxo b';" &&
  git add -A &&
  git -c core.hooksPath="$TMP/sem-hooks" -c commit.gpgsign=false commit -qm "chore: par a 50 na base" &&
  linhas fluxo_a.js 20 "const trechoColado%02d = 'bloco copiado entre os fluxos';" &&
  linhas fluxo_b.js 20 "const trechoColado%02d = 'bloco copiado entre os fluxos';" &&
  DESENHO_BASE=HEAD "$PY" "$AQUI/desenho.py" fluxo_a.js fluxo_b.js 2>&1
)
confere "caso 7c (50% na base, diff eleva a 75% -> 1 FALHOU)" 1 "$SAIDA" "aumentou de 50% para 75%"

echo
if [ "$RESULTADO" -eq 0 ]; then
  echo "bateria de irmaos: todos os casos passaram"
else
  echo "bateria de irmaos: caso(s) com divergencia acima"
fi
exit "$RESULTADO"
