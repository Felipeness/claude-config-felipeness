---
name: verificar-entrega-rust
description: Regras de Rust do verificar-entrega: MSRV, #[ignore], dbg! e todo! esquecidos, unwrap em produção, static mut, bloqueio dentro de async. Leia quando um achado de Rust precisar de explicação ou ao criar regra nova.
disable-model-invocation: true
---

# Verificar entrega: Rust

O `verificar-entrega` carrega estas regras sozinho quando o diff tem a linguagem. Boas práticas estão na skill `rust`. Para rodar:

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh [base]
```

Arquivos deste módulo: `.rs`. Teste de integração mora em `tests/` e `benches/`; teste
unitário mora no próprio arquivo, em `#[cfg(test)]`. Por isso a fase de teste olha todo
`.rs` do diff que tenha `#[test]` ou `#[tokio::test]`, não só `tests/`.

## RUNTIME

O alvo é o MSRV: `rust-version` do `Cargo.toml`, senão o canal do `rust-toolchain(.toml)`,
senão a imagem `rust:1.N` do Dockerfile. Sem nenhum dos três, o gate avisa: fixe o MSRV.

| Recurso | Exige |
|---|---|
| `let ... else` | Rust 1.65 |
| `async fn` em trait | Rust 1.75 |
| `LazyLock`, `LazyCell` | Rust 1.80 |
| `&raw const`, `&raw mut` | Rust 1.82 |
| closure `async \|...\|` | Rust 1.85 |

Imagem de build abaixo do MSRV é FALHOU; sintaxe acima do MSRV também.

## TESTE

| Achado | Nível | Por quê |
|---|---|---|
| `#[ignore]` | FALHOU | teste desligado |
| `// assert!`, `// assert_eq!` | FALHOU | assert comentado |
| arquivo com teste sem `assert*!`, `should_panic`, `is_err()` ou `unwrap_err()` | FALHOU | teste que não afirma nada |
| `thread::sleep`, `tokio::time::sleep` | ATENÇÃO | instável; use `tokio::time::pause` ou canal |

## SOBRAS

| Achado | Nível |
|---|---|
| `dbg!(` | FALHOU |
| `todo!()`, `unimplemented!()` | FALHOU, entra em pânico em produção |
| `println!`, `eprintln!` | ATENÇÃO, use `tracing` |

## DESENHO

O `desenho.py` compartilhado mede forma e duplicação. O `desenho_rust.py`, só em linha
adicionada e fora do bloco `#[cfg(test)]` (em teste, `unwrap` é a asserção):

| Regra | Nível | Por quê |
|---|---|---|
| `static mut` | FALHOU | estado global sem sincronização; use `OnceLock`, `Mutex` ou atomic |
| `.unwrap()`, `.expect(` | ATENÇÃO | pânico em produção; propague com `?` |
| bloco `unsafe` novo | ATENÇÃO | diga na PR qual invariante garante a segurança |
| `let _ = f(...)` | ATENÇÃO | `Result` descartado |
| `reqwest::get(`, `Client::new()` | ATENÇÃO | sem timeout; use `Client::builder().timeout(...)` |
| `std::thread::sleep`, `std::fs::`, `.blocking_*`, `std::sync::Mutex` dentro de `async fn` | ATENÇÃO | trava o executor; use `tokio::fs` ou `spawn_blocking` |
| `.await` dentro de laço tocado pelo diff | ATENÇÃO | N+1; `join_all` ou `buffer_unordered` com limite |

O tokenizador trata `r"..."`/`r#"..."#` como string e `'a` como lifetime, não como char, para
a contagem de chaves não errar.

## Regra nova

1. Versão, teste, config ou sobra: na tabela da linguagem, no `verificar-entrega/scripts/check.py`. Desenho: uma função `regra(arq, achados)` no `scripts/desenho_rust.py`, posta na lista `REGRAS`.
2. Um caso que acusa e um que cala no `test_check.py`. Se for defeito comum da linguagem, ponha também no `bateria/fixture_outras.sh` com a frase esperada no `rodar.sh`.
3. Rode os dois, na pasta `verificar-entrega/scripts`: `python test_check.py` e `bash bateria/rodar.sh rust`.
