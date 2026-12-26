---
name: verificar-entrega-go
description: Regras de Go do verificar-entrega, com o porquê de cada uma: imagem e pacote acima do go.mod, t.Skip, erro descartado, HTTP sem timeout, goroutine solta, CQS. Leia quando um achado de Go precisar de explicação ou ao criar regra nova.
disable-model-invocation: true
---

# Verificar entrega: Go

O `verificar-entrega` carrega estas regras sozinho quando o diff tem a linguagem. Boas práticas estão na skill `go`. Para rodar:

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh [base]
```

Arquivos deste módulo: `.go`. Teste é `*_test.go`.

## RUNTIME

O alvo é a diretiva `go 1.N` do `go.mod`.

| Checagem | Nível |
|---|---|
| imagem `golang:1.M` do Dockerfile abaixo do `go.mod` | FALHOU se a branch mexeu num dos dois, senão ATENÇÃO |
| import de pacote acima do alvo: `slices`, `maps`, `cmp` e `log/slog` (Go 1.21), `iter` (Go 1.23) | FALHOU |

O compilador confere a sintaxe pelo `go.mod` (`min` e `max`, `range` sobre inteiro), mas deixa passar o pacote novo. Por isso só o pacote está aqui.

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

1. Versão, teste, config ou sobra: na tabela da linguagem, no `verificar-entrega/scripts/check.py`. Desenho: uma função `regra(arq, achados)` no `scripts/desenho_go.py`, posta na lista `REGRAS`.
2. Um caso que acusa e um que cala no `test_check.py`. Se for defeito comum da linguagem, ponha também no `bateria/fixture_outras.sh` com a frase esperada no `rodar.sh`.
3. Rode os dois, na pasta `verificar-entrega/scripts`: `python test_check.py` e `bash bateria/rodar.sh go`.
