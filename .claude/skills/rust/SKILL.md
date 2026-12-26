---
name: rust
description: Rust standards for backend services, engines and tools. Use when writing Rust code, choosing whether a service should be Rust, or working with ownership, error handling, tokio and axum services, tracing, sqlx, or Rust CI.
user_invocable: true
---

# Rust Standards

Rust trades delivery speed and learning curve for predictable performance and memory, without a garbage collector, and for safety checked at compile time. Use it only where those guarantees are a requirement.

## When to Choose Rust

- System software: parser, engine, storage
- Code that processes untrusted input, where a memory bug is unacceptable
- Predictable latency and memory, no GC pauses
- WASM
- Network service or CLI as a single binary -> Go is usually enough, with a smaller curve
- Business CRUD, BFF, webhook -> Node (Fastify). Rust does not pay for itself there
- One service, one language. Rust enters by a measured requirement, never by preference

## Ownership and Borrowing

- Every value has exactly one owner. Passing by value moves it
- Many shared references (`&T`) OR one exclusive reference (`&mut T`), never both
- The signature tells what the function does with the data: `&[T]` reads, `&mut T` changes in place, `T` consumes
- Ownership before `clone`. `clone()` to silence the compiler hides a design mistake. Ask who should own the data
- Accept `&str` and `&[T]`, not `String` and `Vec<T>`, when you only read
- Return an owned value when the caller will keep it
- Shared data between tokio tasks goes in `Arc<T>`. Prefer sending messages over a channel to sharing state behind a `Mutex`
- A struct full of references and explicit lifetimes is a signal to hold owned values

## Errors

- Expected failure is `Result<T, E>`. Propagate with `?`
- `thiserror` in libraries (the caller can match each case), `anyhow` at the application edge
- No `unwrap()` or `expect()` in production paths. Enforce with `#![warn(clippy::unwrap_used)]` and `-D warnings` in CI. Tests may unwrap (`allow-unwrap-in-tests = true`)
- Error context names the operation, without a redundant "failed to"
- `panic!` is for bugs and violated invariants only

## Types

- Newtype against primitive obsession: `OrderId(Uuid)`, `AmountCents(i64)`, private field, validating constructor
- Enum for state: each variant carries only the data that exists in that state. `match` is exhaustive
- `Option<T>` instead of null. Prefer `match`, `if let`, `?` and combinators to `unwrap`
- Parse at the boundary (serde + validation), trust the type inside

## Async Service (tokio + axum)

- `tokio` runtime, `axum` for HTTP, `serde` for serialization
- Handlers are thin: extract, call the domain function, map the result to a response
- Never block inside an async task: use `spawn_blocking` for CPU or blocking I/O
- Explicit timeout on every external call
- Bounded concurrency. No unbounded task spawning
- `CatchPanicLayer` (tower-http) turns an escaped panic into a 500 instead of dropping the connection
- Graceful shutdown: handle SIGTERM, stop accepting, drain in-flight work, close pools. Use a `CancellationToken`

## Data and Messaging

- Relational is the default for new data: PostgreSQL with `sqlx`, with explicit `max_connections` and `acquire_timeout`
- MongoDB with the official `mongodb` crate for data that already lives there
- RabbitMQ with `lapin`, Kafka with `rdkafka`, Redis with `redis`
- Every list query has a limit and cursor pagination. No N+1
- Consumers are idempotent and acknowledge after processing
- Service architecture is chosen per service: Vertical Slice, or Hexagonal for a rich domain with several inputs and outputs (a port is a trait or a function type, an adapter implements it)

## Observability

- `tracing` with JSON output, one line per event. Spans carry the request id
- ERROR only for real errors. Log once, at the edge
- Never log PII, tokens or passwords
- An error has no stack by default: keep the cause chain (`source()`), never flatten it with `map_err(|e| e.to_string())`
- `debug = "line-tables-only"` in the release profile keeps file and line in backtraces

## CI

All four are mandatory in the pipeline:

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo deny check
```

- `clippy` and `rustfmt` ship with the toolchain and run through `cargo`: that is the single lint and format tool for Rust
- Tests live next to the code (`#[cfg(test)]`) or in `tests/` for integration, named with third-person verbs, no "should"
- Testcontainers for the real database and broker

## Long guide

For idioms, before and after examples and sources, read `references/guia.md`. Where it disagrees with this page, this page wins.

## Anti-patterns

- Rust for business CRUD
- `clone()` to silence the borrow checker
- `unwrap()` / `expect()` in production
- `anyhow` in a library
- Blocking code inside an async task
- `Arc<Mutex<T>>` for everything: global state in disguise
- Pool with default configuration
- External call without a timeout
- No graceful shutdown
- CI without `-D warnings`
