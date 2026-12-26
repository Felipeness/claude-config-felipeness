#!/usr/bin/env bash
# Bateria executavel do detector de estado custom em window do desenho.py
# (caso 15 da tabela na SKILL.md). O caso 7 tem a forma do codigo real que motivou o
# detector: handler registrado de novo a cada passo de um wizard, com a flag em window.
# Uso: bash bateria_estado_window.sh     exit 0 = todos os casos passaram
set -uo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PY=$(command -v python3 || command -v python || true)
[ -z "$PY" ] && { echo "python nao encontrado"; exit 2; }
TMP=$(mktemp -d)
trap 'cd /; rm -rf "$TMP"' EXIT
RESULTADO=0

roda() { # $1 arquivo relativo ao TMP
  (cd "$TMP" && "$PY" "$AQUI/desenho.py" "$1" 2>&1)
}

confere() { # $1 nome do caso  $2 ATENCAO de window esperadas  $3 saida  [$4 trecho obrigatorio]
  local achou
  achou=$(printf '%s\n' "$3" | grep -c "estado global mutavel em window" || true)
  if [ "$achou" -ne "$2" ]; then
    echo "FALHOU  $1: $achou acusacao(oes), esperado $2"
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

# ------------------------------------------------------------ caso 1 positivo
cat > "$TMP/caso1.js" <<'EOF'
window.__meuFlag = true;
EOF
confere "caso 1 (window.__meuFlag = true -> 1 ATENCAO)" 1 "$(roda caso1.js)" "window.__meuFlag"

# ------------------------------------------------------------ caso 2 positivo
cat > "$TMP/caso2.js" <<'EOF'
window['flag'] = 1;
EOF
confere "caso 2 (window['flag'] = 1 -> 1 ATENCAO)" 1 "$(roda caso2.js)" "window.flag"

# ------------------------------------------------------------ caso 3 negativo
# Escrita nativa: navegacao por location nao e estado custom.
cat > "$TMP/caso3.js" <<'EOF'
window.location.href = '/x';
EOF
confere "caso 3 (window.location.href -> 0)" 0 "$(roda caso3.js)"

# ------------------------------------------------------------ caso 4 negativo
# Chamada de metodo nao e atribuicao. O handler checa origin para o caso nao
# esbarrar no detector de postMessage, que nao e o que esta em teste aqui.
cat > "$TMP/caso4.js" <<'EOF'
window.addEventListener('message', function (event) {
    if (event.origin !== 'https://app.example.com') return;
    processa(event.data);
});
EOF
confere "caso 4 (window.addEventListener -> 0)" 0 "$(roda caso4.js)"

# ------------------------------------------------------------ caso 5 negativo
# Leitura da flag nao acusa; so a atribuicao.
cat > "$TMP/caso5.js" <<'EOF'
function registraUmaVez() {
    if (window.__meuFlag) return;
    registra();
}
EOF
confere "caso 5 (leitura de window.__meuFlag -> 0)" 0 "$(roda caso5.js)"

# ------------------------------------------------------------ caso 6 negativo
# Falar da flag em comentario nao e criar a flag.
cat > "$TMP/caso6.js" <<'EOF'
// window.__flag = true
var registrado = false;
EOF
confere "caso 6 (comentario com window.__flag -> 0)" 0 "$(roda caso6.js)"

# ------------------------------------------------------------ caso 7 REAL
# Uma atribuicao (acusa) e
# uma leitura no if (nao acusa): exatamente 1 ATENCAO.
cat > "$TMP/caso7.js" <<'EOF'
        // O wizard re-executa este hook a cada passo e os handlers acumulavam no canal do singleton.
        if (!window.__handlersRegistrados) {
            window.__handlersRegistrados = true;

            // Elementos resolvidos na execucao e escopados ao form do dialog: o hook re-renderiza a barra a cada passo e os mesmos ids existem no dash de despesas.
            canal_push.on('iniciouRemessa', function(data){
                var progresso = new Elemento('#formRemessa #progresso');
                progresso.mostrar();
            });
            // Elastic push no shared helpers remessa
            canal_push.on('iniciouBarraProgresso', function(data){
                var progresso = new Elemento('#formRemessa #progresso');
                var complementoProgressBar = new Elemento('#formRemessa #complementoProgressBar');
                var progressBar = new Elemento('#formRemessa #progressbar');
                var percentageProgressbar = new Elemento('#formRemessa #percentageProgressbar');
                progresso.mostrar();
                var quantidade = data.quantidade;
                var contador = data.contador;
                var conta = data['msg']['conta'];
                complementoProgressBar.conteudo("Conta Bancária :"+conta+ " - Gerando remessa.");
                porcentagem = ((contador*100)/quantidade);
                progressBar.css('width', porcentagem+'%');
                percentageProgressbar.conteudo(porcentagem.toFixed(2)+'%');
            });
            canal_push.on('terminouRemessa', function(data){
                var progressBar = new Elemento('#formRemessa #progressbar');
                var complementoProgressBar = new Elemento('#formRemessa #complementoProgressBar');
                progressBar.css('width', '100%' );
                complementoProgressBar.conteudo("Remessa concluído!");
            });
        }
EOF
confere "caso 7 (caso real -> 1 ATENCAO)" 1 "$(roda caso7.js)" "window.__handlersRegistrados"

# ------------------------------------------------------------ caso 8 negativo
# Diff que so REMOVE linhas do arquivo: a flag legada em window nao e do diff
# e nao acusa. Ja foi falso positivo: a remocao de uma biblioteca acusava a
# flag de window que estava no arquivo desde sempre.
d="$TMP/caso8"; mkdir -p "$d"
SAIDA=$(
  cd "$d" && git init -q &&
  git config user.email bateria@local && git config user.name bateria &&
  git config core.autocrlf false &&
  printf 'window.__flagLegada = true;\nvar canalPusher = criaCanal();\n' > legado.js &&
  git add -A &&
  git -c core.hooksPath="$TMP/sem-hooks" -c commit.gpgsign=false commit -qm "chore: legado" &&
  printf 'window.__flagLegada = true;\n' > legado.js &&
  DESENHO_BASE=HEAD "$PY" "$AQUI/desenho.py" legado.js 2>&1
)
confere "caso 8 (diff so remove, flag legada em window -> 0)" 0 "$SAIDA"

echo
if [ "$RESULTADO" -eq 0 ]; then
  echo "bateria de estado em window: todos os casos passaram"
else
  echo "bateria de estado em window: caso(s) com divergencia acima"
fi
exit "$RESULTADO"
