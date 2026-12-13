---
name: verificar-entrega-rust
description: Módulo Rust do gate verificar-entrega. Checa rust-version (MSRV), rust-toolchain ou imagem do Dockerfile contra a sintaxe do diff, #[ignore] e sleep em teste, dbg!/todo!/println! esquecidos, e desenho de Rust (unwrap em produção, static mut, unsafe, Result descartado, bloqueio dentro de async, HTTP sem timeout, await em laço). Não se chama sozinho; use a skill verificar-entrega, que roteia para este módulo quando o diff tem .rs. Leia quando um achado de Rust precisar de explicação ou quando for criar ou ajustar uma regra de Rust.
---

# Verificar entrega: Rust

Módulo carregado pelo roteador `verificar-entrega`. Boas práticas da linguagem, com o porquê de cada regra, estão na skill `rust`. Rodar o gate é sempre pelo roteador:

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

1. Verificação no `scripts/modulo.sh`; desenho no `scripts/desenho_rust.py`.
2. Defeito em `verificar-entrega/scripts/bateria/fixture_outras.sh` (bloco `rust`) e frase
   esperada no bloco `rust` do `rodar.sh`, junto com um caso negativo.
3. `bash ~/.claude/skills/verificar-entrega/scripts/bateria/rodar.sh rust`
