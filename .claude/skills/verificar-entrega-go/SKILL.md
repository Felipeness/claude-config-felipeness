---
name: verificar-entrega-go
description: Módulo Go do gate verificar-entrega. Checa a diretiva go do go.mod contra a imagem golang do Dockerfile e a sintaxe do diff, t.Skip e time.Sleep em teste, fmt.Print e panic, e desenho de Go (erro descartado com _, context.Background fora do main, HTTP sem timeout, goroutine solta, estado de pacote, CQS). Não se chama sozinho; use a skill verificar-entrega, que roteia para este módulo quando o diff tem .go. Leia quando um achado de Go precisar de explicação ou quando for criar ou ajustar uma regra de Go.
---

# Verificar entrega: Go

Módulo carregado pelo roteador `verificar-entrega`. Boas práticas da linguagem, com o porquê de cada regra, estão na skill `go`. Rodar o gate é sempre pelo roteador:

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh [base]
```

Arquivos deste módulo: `.go`. Teste é `*_test.go`.

## RUNTIME

O alvo é a diretiva `go 1.N` do `go.mod`.

| Checagem | Nível |
|---|---|
| imagem `golang:1.M` do Dockerfile abaixo do `go.mod` | FALHOU, o build quebra no pipeline |
| Go local abaixo do `go.mod` | ATENÇÃO |
| sintaxe ou pacote acima do alvo | FALHOU |

| Recurso | Exige |
|---|---|
| `min`/`max` embutidos; pacotes `slices`, `maps`, `cmp`, `log/slog` | Go 1.21 |
| `range` sobre inteiro (`for i := range 10`) | Go 1.22 |
| pacote `iter` | Go 1.23 |

## TESTE

| Achado | Nível | Por quê |
|---|---|---|
| `t.Skip` fora de `testing.Short()` | FALHOU | teste desligado |
| `// assert.`, `// require.`, `// t.Fatal` | FALHOU | assert comentado |
| arquivo com `func Test`/`func Fuzz` sem `t.Error`, `t.Fatal`, `assert`, `require` ou `cmp.Diff` | FALHOU | teste que não afirma nada |
| `time.Sleep` | ATENÇÃO | instável; sincronize por canal ou `Eventually` |
| `os.Setenv` | ATENÇÃO | vaza entre testes; use `t.Setenv` |

## SOBRAS

`fmt.Print*`/`println` novo (use `slog`) e `panic(` novo fora de `init`/`main` (devolva erro).

## DESENHO

O `desenho.py` compartilhado mede forma e duplicação. O `desenho_go.py`, só em linha
adicionada:

| Regra | Nível | Por quê |
|---|---|---|
| função `Get*`/`Find*`/`Is*`... chamando `Exec`, `Insert*`, `Update*`, `Delete*`, `Set`, `Publish` | FALHOU | CQS |
| `v, _ := f()` ou `_ = f()` | ATENÇÃO | erro descartado |
| `if err != nil { return nil }` | ATENÇÃO | erro engolido |
| `context.Background()`/`context.TODO()` | ATENÇÃO | corta cancelamento e timeout de quem chamou |
| `http.Get`, `http.DefaultClient`, `&http.Client{}` | ATENÇÃO | sem timeout, dependência lenta prende a goroutine para sempre |
| `go func` sem `errgroup`, `recover`, `wg.Done` ou sinal de término | ATENÇÃO | goroutine solta: erro e pânico somem |
| `interface{}`/`any` | ATENÇÃO | perde o tipo |
| `var` de pacote | ATENÇÃO | estado global mutável |
| `Query`/`Exec`/`Do` dentro de `for` tocado pelo diff | ATENÇÃO | N+1 |

## Regra nova

1. Verificação no `scripts/modulo.sh`; desenho no `scripts/desenho_go.py`.
2. Defeito em `verificar-entrega/scripts/bateria/fixture_outras.sh` (bloco `go`) e frase
   esperada no bloco `go` do `rodar.sh`, junto com um caso negativo.
3. `bash ~/.claude/skills/verificar-entrega/scripts/bateria/rodar.sh go`
