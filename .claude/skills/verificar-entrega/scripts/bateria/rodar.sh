#!/usr/bin/env bash
# Bateria de regressao por linguagem. Cada fixture cria um repo com base limpa e
# um diff cheio de defeitos conhecidos; aqui confiro que cada defeito aparece.
#
# Uso: bash rodar.sh            (todas)
#      bash rodar.sh dotnet go  (so as escolhidas)
#
# Regra nova numa linguagem: acrescente o defeito no fixture e a frase esperada
# na lista dela abaixo. Sem isso a regra nao tem prova de que funciona.
set -uo pipefail
AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CHECK="$AQUI/../check.sh"
ERROS=0

espera() { # $1 linguagem  $2 saida  $3... frases que precisam aparecer
  local l=$1 saida=$2; shift 2
  for frase in "$@"; do
    if grep -qF -- "$frase" <<<"$saida"; then echo "  ok    $l: $frase"
    else echo "  FALTA $l: $frase"; ERROS=$((ERROS + 1)); fi
  done
}

nao_espera() { # $1 linguagem  $2 saida  $3... frases que NAO podem aparecer
  local l=$1 saida=$2; shift 2
  for frase in "$@"; do
    if grep -qF -- "$frase" <<<"$saida"; then echo "  FALSO $l: $frase"; ERROS=$((ERROS + 1))
    else echo "  ok    $l: sem '$frase'"; fi
  done
}

roda() { # $1 fixture  $2 argumento
  local dir; dir=$(bash "$AQUI/$1" ${2:-} | tail -1)
  (cd "$dir" && bash "$CHECK" origin/main 2>&1 | sed 's/\x1b\[[0-9;]*m//g')
}

LINGS=("${@:-node dotnet go rust python}")
for l in ${LINGS[*]}; do
  echo "== $l"
  case $l in
  node)
    s=$(roda fixture_node.sh)
    espera node "$s" "nullish coalescing (??) exige Node 14+" "teste desligado (.skip/.only/xit)" \
      "assert comentado" "CQS: nome de query executando escrita" "tipo \`any\`" "console.log novo" \
      "cast forcado \`as User\`" "window.__flag"
    ;;
  dotnet)
    s=$(roda fixture_dotnet.sh)
    espera dotnet "$s" "teste desligado ([Ignore]" "arquivo de teste sem nenhuma asserção" \
      "espera fixa em teste" "Limits:Dead" "Console.WriteLine novo" "async void fora de event handler" \
      "sync-over-async" "catch vazio" "CQS: nome de consulta executando escrita" "new HttpClient()" \
      "operador ! (null-forgiving)" "DateTime.Now" "campo static mutável" "I/O dentro de laço" \
      "OtpHandler.cs:7: if (code != \"1\") throw new StatusCodeException" "\`Mobile(...) ?? throw\` repetido 2x" \
      "3 \`if (...) signals.Add(...)\` seguidos"
    # comentario e string com `catch {}` e `async void` nao sao codigo;
    # collection expression e legitima em net8 (C# 12)
    nao_espera dotnet "$s" "UserService.cs:17" "collection expression" "OtpHandler.cs:6:" "few.Add"
    ;;
  go)
    s=$(roda fixture_outras.sh go)
    espera go "$s" "golang:1.19" "builtin min/max exige Go 1.21+" "pacote slices/maps/cmp/slog" \
      "t.Skip fora de testing.Short" "time.Sleep em teste" "arquivo de teste sem nenhuma asserção" \
      "fmt.Print novo" "CQS: nome de consulta executando escrita" "erro descartado com _" \
      "context.Background/TODO" "cliente HTTP sem timeout" "goroutine sem errgroup" "I/O dentro de laço"
    ;;
  rust)
    s=$(roda fixture_outras.sh rust)
    espera rust "$s" "LazyLock/LazyCell exige Rust 1.80+" "teste desligado (#[ignore])" "dbg! esquecido" \
      "println! novo" "static mut" "unwrap/expect em código de produção" "Result descartado com let _" \
      "chamada bloqueante dentro de async fn" "await dentro de laço"
    # unwrap dentro de #[cfg(test)] e a assercao do teste, nao defeito
    nao_espera rust "$s" "svc.rs:20"
    ;;
  python)
    s=$(roda fixture_outras.sh python)
    espera python "$s" "match/case exige Python 3.10+" "union com | em anotacao" "teste desligado (skip/xfail)" \
      "sleep em teste" "arquivo de teste sem nenhuma asserção" "breakpoint esquecido" "print novo"
    ;;
  esac
done

echo
[ $ERROS -eq 0 ] && echo "BATERIA: tudo como esperado" || echo "BATERIA: $ERROS divergencia(s)"
exit $((ERROS > 0))
