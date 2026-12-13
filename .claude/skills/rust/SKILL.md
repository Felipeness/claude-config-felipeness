---
name: rust
description: Rust standards for safe, idiomatic, performant backend code (tokio/axum services, CLIs). Use when writing or reviewing any Rust code. Mirrors the typescript skill for someone fluent in Node.
user_invocable: true
---

# Rust Standards

Written for someone fluent in Node/TS (NestJS, Zod, Result types, FP core/imperative shell, CQS, strict TS) who does not yet master Rust. Terse rules, HARD ones marked. Every non-obvious rule is cited.

## Coming from Node/TS — concept map

| TS concept | Rust equivalent | Note |
|---|---|---|
| `Result<T, E>` (your own type) | `Result<T, E>` (built in) + `?` operator | `?` auto-propagates `Err`, converting via `From` — no manual `if (!result.ok) return result` |
| Discriminated union + `ts-pattern` `.exhaustive()` | `enum` + `match` | `match` is exhaustive by default at compile time — no library needed |
| `T \| null \| undefined` | `Option<T>` | No null. `None` must be handled; no `!` equivalent exists in safe code |
| Zod `.safeParse` ("parse, don't validate") | `serde` deserialize + newtype constructors | Validate at the boundary into a type that can't represent invalid data again |
| `Promise<T>` (eager — runs on creation) | `impl Future<Output = T>` (**lazy** — does nothing until polled/awaited) | HARD mental shift: an un-awaited, unspawned future is inert, not "fire and forget" |
| `async`/`await` + Node event loop | `async`/`await` + `tokio` runtime | No runtime ships with the language; you choose and start one (`#[tokio::main]`) |
| `AbortController` / `AbortSignal` | `CancellationToken` ([tokio-util docs](https://docs.rs/tokio-util/latest/tokio_util/sync/struct.CancellationToken.html)), `tokio::select!`, or just `drop` | Dropping a future cancels it — cancellation is structural, not a separate signal object |
| `p-limit(n)` | `tokio::sync::Semaphore` or `StreamExt::buffer_unordered(n)` | Bound concurrency explicitly; nothing is unbounded by default like `Promise.all` |
| Jest / Vitest | `cargo test` + `#[test]`, `insta` (snapshot), `proptest`/`fast-check`-equivalent | Unit tests live in the same file by convention |
| ESLint + Prettier | `clippy` + `rustfmt` | Clippy has correctness-level lints that are effectively compiler errors in CI |
| Garbage collector | Ownership + borrowing (compile-time, no GC pause) | Every value has exactly one owner; the compiler proves no use-after-free |
| `class` | `struct` + `impl` blocks + `trait` | No inheritance; behavior is composed via traits |
| `interface` | `trait` | Traits can have default methods, trait objects (`dyn Trait`) are the closest to a TS interface used polymorphically |
| npm / package.json | cargo / `Cargo.toml` | `Cargo.lock` is the equivalent of `package-lock.json` — commit it for binaries |
| `unknown` + type guard | `enum` variant + `match`, or generics with trait bounds | There is no "any" escape hatch that compiles — `Box<dyn Any>` exists but is rare |
| Structural typing | Nominal typing | Two structs with identical fields are still different types — no accidental duck-typing |
| `try/catch` | `Result` + `?` for expected errors; `panic!`/`catch_unwind` only for bugs | Panics are not exceptions for control flow — they unwind the stack and are meant to crash |
| Branded types (`string & {__brand}`) | Newtype (`struct UserId(Uuid);`) | Zero runtime cost — newtype is a real distinct type, not a type-system-only trick |

---

## Ownership and borrowing in practice

- **HARD**: don't fight the borrow checker by sprinkling `.clone()` everywhere to make errors go away — first ask whether a borrow (`&T`/`&mut T`) is enough; `clone()` is a deliberate escape hatch, not a reflex.
- Pass `&T` when reading, `&mut T` when mutating in place, owned `T` when the callee must own/store it (e.g., inserting into a collection, moving across a thread boundary, spawning a task).
- Use `Rc<T>` for shared ownership single-threaded, `Arc<T>` for shared ownership across threads/tasks. `Arc` is the common case in a tokio service because tasks run on arbitrary worker threads.
- Use `Arc<Mutex<T>>` / `Arc<RwLock<T>>` only for genuinely shared mutable state (caches, connection pools' internal bookkeeping). Prefer message-passing (`mpsc` channel to an owning task) over shared mutable state when the access pattern allows it — this mirrors "no global mutable state" from the TS rules, just enforced by the type system instead of convention.
- Interior mutability (`Cell`, `RefCell`, `Mutex`, `RwLock`) lets you mutate through a shared reference `&T`. Reach for it only when the borrow checker's static rules are provably too strict for a safe pattern (e.g., a cache behind `&self`) — not as a first resort to silence borrow errors.
- `Cow<'a, str>` / `Cow<'a, [T]>` avoid cloning when a function usually borrows but occasionally must own (e.g., returning input unchanged vs. a modified copy).
- Lifetimes on structs (`struct Parser<'a> { input: &'a str }`) are usually a sign the struct should either own its data (`String`) or be short-lived and local. Prefer owned data in public APIs and long-lived structs; borrow only in narrow, fast internal helpers.

```rust
// Bad: cloning to dodge a borrow-checker complaint
fn total(items: &Vec<Item>) -> u64 {
    let items = items.clone(); // unnecessary allocation, silences nothing useful
    items.iter().map(|i| i.price).sum()
}

// Good: borrow, no clone needed
fn total(items: &[Item]) -> u64 {
    items.iter().map(|i| i.price).sum()
}

// Bad: Arc<Mutex<HashMap>> reached for by default
struct Cache {
    data: Arc<Mutex<HashMap<String, String>>>,
}

// Good: owning task + message passing, no shared mutable state
struct CacheHandle {
    tx: mpsc::Sender<CacheMsg>,
}
enum CacheMsg {
    Get { key: String, respond_to: oneshot::Sender<Option<String>> },
    Set { key: String, value: String },
}
// A single task owns the HashMap and processes messages sequentially — no lock contention, no deadlocks.
```

---

## Error handling

- **HARD**: no `.unwrap()` / `.expect()` on the production request-handling path. Acceptable only: tests, `fn main` top-level setup you want to crash loudly on (e.g., a malformed hardcoded regex you control), or where you've proven the invariant (`expect("mutex poisoned")` after a lock that can't realistically fail) — always pass a message explaining *why* it can't fail, never a bare `.unwrap()`.
- Use `thiserror` to define error enums for libraries/domain code — callers get a typed error they can `match` on. Use `anyhow::Error` (or `eyre`) in application/binary code (handlers, `main`) where you just need to propagate with context and don't care about the concrete type. This is the documented split: thiserror "lets you design your own dedicated error type(s)... for library-like code", anyhow is for "you don't care what error type your functions return, you just want it to be easy" — and `anyhow` is explicitly discouraged in a public library API ([thiserror docs](https://docs.rs/thiserror), [anyhow docs](https://docs.rs/anyhow)).
- Propagate with `?`, not manual `match` + early return, unless you need to transform/add context at that point.
- Add context with `anyhow::Context::context("...")` / `.with_context(|| ...)` — write what operation failed, not a redundant "failed to" (same rule as the TS error-message guidance: `"persist invoice: {e}"` not `"failed to persist invoice: failed to insert: ..."`).
- A domain/business error that the caller is expected to handle (not a bug) belongs in your `Result<T, E>` return type (Result/Either pattern, same as TS) — not a panic, not `anyhow`.
- `panic!`, `unreachable!`, array-index-out-of-bounds, integer overflow in debug builds — these are bugs, not control flow. Equivalent to letting a Node process crash on a programmer error, not something you `catch` and swallow.

```rust
// Bad: library forces callers into string-matching errors, app code chokes on unwrap
pub fn parse_amount(s: &str) -> Result<u64, String> {
    s.parse().map_err(|e| format!("bad amount: {e}"))
}
let amount = parse_amount(input).unwrap(); // panics on bad user input

// Good: typed domain error (thiserror) in library code, propagated with ?
#[derive(Debug, thiserror::Error)]
pub enum ParseAmountError {
    #[error("amount must be a non-negative integer: {0}")]
    InvalidFormat(#[from] std::num::ParseIntError),
    #[error("amount exceeds maximum of {max}")]
    TooLarge { max: u64 },
}

pub fn parse_amount(s: &str) -> Result<u64, ParseAmountError> {
    let value: u64 = s.parse()?; // `?` converts ParseIntError via #[from]
    if value > MAX_AMOUNT {
        return Err(ParseAmountError::TooLarge { max: MAX_AMOUNT });
    }
    Ok(value)
}

// Good: application code uses anyhow, adds context, never unwraps
async fn handle_payment(input: &str) -> anyhow::Result<()> {
    let amount = parse_amount(input).context("parse payment amount")?;
    charge(amount).await.context("charge payment provider")?;
    Ok(())
}
```

---

## Type-driven design

- Newtypes prevent primitive obsession, same motivation as TS branded types, but a *real* distinct type, zero-cost: `struct UserId(Uuid);` — the compiler, not a phantom field, rejects `get_post(user_id)` where `PostId` is expected. The Rust API Guidelines call this out explicitly: "newtypes provide static distinctions" (`C-NEWTYPE`) and should encapsulate implementation details (`C-NEWTYPE-HIDE`) ([API Guidelines checklist](https://rust-lang.github.io/api-guidelines/checklist.html)).
- Model state machines as `enum` variants carrying only the data valid for that state — exactly "discriminated unions, impossible states unrepresentable" from the TS skill, enforced by `match` exhaustiveness instead of `ts-pattern`.
- `Option<T>` replaces null — there is no equivalent of TS's `!`; every `Option` must be handled (`match`, `if let`, `?` inside a function returning `Option`, `.unwrap_or`, `.ok_or`).
- Parse, don't validate: constructors that validate and return `Self` or `Result<Self, E>` — same idea as a Zod `.brand()` constructor, but the type itself (not a runtime tag) is the proof.
- Builders (`C-BUILDER` in the API Guidelines) for types with many optional fields — same motivation as the fluent builder in the TS skill.
- `#[must_use]` on a type or function marks "ignoring this value is almost certainly a bug" — `Result` is `#[must_use]` in std for exactly this reason: silently swallowing an `Err` compiles without it, so apply it to your own `Result`-like or guard types too.
- `#[non_exhaustive]` on public enums/structs means downstream crates can't exhaustively `match` or struct-literal construct — use it when you expect to add variants/fields later without that being a breaking change (an explicit alternative to TS's implicit structural flexibility).

```rust
// Bad: stringly-typed IDs, boolean-flag state
struct Order {
    id: String,
    user_id: String,
    is_paid: bool,
    is_shipped: bool, // can be shipped but not paid — invalid state is representable
}

// Good: newtypes + enum state machine
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct OrderId(Uuid);
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
struct UserId(Uuid);

enum OrderStatus {
    Draft,
    Paid { paid_at: DateTime<Utc> },
    Shipped { paid_at: DateTime<Utc>, tracking_id: String },
    Cancelled { reason: String },
}

struct Order {
    id: OrderId,
    user_id: UserId,
    status: OrderStatus, // "shipped without paid" cannot compile
}
```

---

## Traits and generics

- Static dispatch (`fn process<T: Processor>(p: T)` or `impl Processor`) is the default: zero runtime cost, monomorphized per call site, full inlining. Use it unless you have a concrete reason not to.
- Dynamic dispatch (`Box<dyn Processor>` / `&dyn Processor`) when you need a *heterogeneous collection* (`Vec<Box<dyn Handler>>`), when the concrete type is only known at runtime, or to avoid code-size blowup from excessive monomorphization in a hot generic. This is the same trade-off as TS's "interface used polymorphically" — except TS interfaces are always dynamic-dispatch-shaped at runtime, while Rust lets you choose.
- Trait objects (`dyn Trait`) require the trait to be object-safe (no generic methods, no `Self: Sized` returns) — if you hit this, the trait is usually trying to do too much; split it.
- Blanket impls (`impl<T: Display> MyTrait for T`) are powerful but can make error messages and "where did this impl come from" hard to trace — use sparingly, document why.
- Prefer accepting `impl Trait` in function arguments over generic type parameters when you don't need to name the type or require it twice — equivalent to narrowing a TS parameter to the minimal interface it needs, not a concrete class.

```rust
// Static dispatch: compiled, inlined per concrete type, no vtable
fn log_event(sink: &impl EventSink, event: &Event) {
    sink.record(event);
}

// Dynamic dispatch: needed because the list is heterogeneous at runtime
struct Pipeline {
    handlers: Vec<Box<dyn Handler>>,
}
impl Pipeline {
    fn run(&self, ctx: &mut Context) {
        for handler in &self.handlers {
            handler.handle(ctx);
        }
    }
}
```

---

## Async with tokio

- **HARD**: futures are lazy. Creating `let fut = do_thing();` runs nothing. Nothing happens until you `.await` it, `tokio::spawn` it, or pass it to something that polls it (`select!`, `join!`). This is the opposite of a `Promise`, which starts executing at construction — the single biggest conceptual trap for a Node developer.
- **HARD**: never block the executor. No `std::thread::sleep`, no synchronous file I/O, no CPU-heavy loop inside an `async fn` body running on a tokio worker thread — it stalls every other task multiplexed on that thread. Move blocking/CPU-bound work to `tokio::task::spawn_blocking`, which runs it on a dedicated blocking-pool thread rather than a worker thread ([tokio docs: spawn_blocking](https://docs.rs/tokio/latest/tokio/task/fn.spawn_blocking.html)).
- `spawn_blocking` is for *bounded* blocking work — each call holds a pool thread for its duration; for long-running/persistent blocking workers use `std::thread::spawn` instead, and self-limit CPU-bound parallelism with a semaphore (the pool's default thread cap is large) ([tokio docs](https://docs.rs/tokio/latest/tokio/task/fn.spawn_blocking.html)).
- `tokio::spawn` requires the future to be `'static + Send` — if a type you capture isn't `Send` (commonly: holding a `Rc`, or a non-Send guard across an await), the compiler rejects the spawn. Don't fight this with `unsafe impl Send`; fix the capture (use `Arc` instead of `Rc`, drop the guard before the await point).
- `tokio::select!` races multiple futures; the first to complete wins and **all other branches are dropped** — cancellation in async Rust is "drop the future." Implement `Drop` on a type if cancelling mid-operation needs cleanup ([tokio tutorial: select](https://tokio.rs/tokio/tutorial/select)).
- Cancellation safety for `select!`: re-used futures across loop iterations must be pinned (`tokio::pin!`) and selected by `&mut`, not recreated each iteration, or progress is lost every time another branch wins; disable a branch that has already completed with a guard condition or the poll panics ("async fn resumed after completion") ([tokio tutorial: select](https://tokio.rs/tokio/tutorial/select)). `JoinSet::join_next` and `CancellationToken::cancelled()` are documented cancel-safe building blocks for this pattern ([JoinSet docs](https://docs.rs/tokio/latest/tokio/task/struct.JoinSet.html), [CancellationToken docs](https://docs.rs/tokio-util/latest/tokio_util/sync/struct.CancellationToken.html)).
- Use `JoinSet<T>` instead of `Vec<JoinHandle<T>>` when spawning many same-typed tasks and you want results as they complete (not in spawn order), and automatic abort-on-drop of unfinished tasks — this is the tokio-native alternative to manually tracking and cancelling a batch of handles ([JoinSet docs](https://docs.rs/tokio/latest/tokio/task/struct.JoinSet.html)).
- Use `tokio_util::sync::CancellationToken` for the `AbortController` equivalent: clone/derive child tokens into tasks, `select!` on `token.cancelled()` against real work, call `.cancel()` once to wake every holder ([CancellationToken docs](https://docs.rs/tokio-util/latest/tokio_util/sync/struct.CancellationToken.html)).
- Always set an explicit timeout on external calls: `tokio::time::timeout(duration, future)`. Never trust a library's default (same HARD rule as TS: "timeouts and retry limits explicit on every external call").
- Bounded channels (`tokio::sync::mpsc::channel(capacity)`) by default, not `unbounded_channel()` — an unbounded channel is a memory leak under backpressure, equivalent to `Promise.all` with unlimited concurrency.
- Holding a `std::sync::MutexGuard` across an `.await` point is a common bug: the guard often isn't `Send`, so the future can't be spawned, and if it is `Send` you risk blocking the executor while the lock is held. Keep `std::sync::Mutex` critical sections synchronous and short (lock, mutate, drop before any `.await`); use `tokio::sync::Mutex` only when the lock genuinely must be held across an await — tokio's own docs state it's fine, and often preferable, to use `std::sync::Mutex` in async code as long as the lock is never held across an await.

```rust
// Bad: blocks the whole worker thread, stalls every other task on it
async fn read_config() -> Config {
    let data = std::fs::read_to_string("config.toml").unwrap(); // sync, blocking
    toml::from_str(&data).unwrap()
}

// Good: blocking work on the blocking pool
async fn read_config() -> anyhow::Result<Config> {
    let data = tokio::task::spawn_blocking(|| std::fs::read_to_string("config.toml"))
        .await??;
    Ok(toml::from_str(&data)?)
}

// Bad: future recreated every loop iteration — cancellation safety broken
loop {
    tokio::select! {
        res = fetch_next() => handle(res), // new future each iteration, fine here,
        _ = shutdown.cancelled() => break, // but see below for a stateful operation
    }
}

// Good: pin a long-lived operation so select! doesn't restart it
let operation = fetch_large_payload();
tokio::pin!(operation);
loop {
    tokio::select! {
        res = &mut operation => { handle(res); break; }
        _ = shutdown.cancelled() => break,
    }
}

// Good: timeout on every external call
let resp = tokio::time::timeout(Duration::from_secs(5), client.get(url).send())
    .await
    .context("request timed out")??;
```

---

## Concurrency primitives

- `Arc<Mutex<T>>`: shared mutable state across threads/tasks. Keep the critical section tiny — lock, read/write, drop. Never do I/O or `.await` while holding a `std::sync::Mutex` guard.
- `Arc<RwLock<T>>`: many readers / occasional writer. Don't default to it over `Mutex` for "maybe performance" — profile first; `RwLock` has higher overhead per-lock and writer starvation is possible depending on the implementation.
- Atomics (`AtomicU64`, `AtomicBool`, ...) for single-value counters/flags — cheaper than a `Mutex<u64>` for simple increments (`fetch_add`), same idempotent-write preference as the TS "SET > INCREMENT" rule doesn't apply here (an atomic increment is fine, it's linearizable) but still prefer the smallest primitive that expresses the invariant.
- Channels (`mpsc`, `oneshot`, `broadcast`, `watch`) over shared state when one side naturally "owns" the data and others just need to ask or be notified — same preference as TS message-passing over shared global state, just with compiler-enforced ownership transfer per message.
- Deadlocks: never acquire two locks in inconsistent order across different code paths; if you must hold two, always acquire in the same global order, or restructure to avoid holding both at once. A single actor-style task owning state end-to-end (see channel pattern above) sidesteps lock ordering entirely.

```rust
// Bad: lock ordering inconsistent across functions → deadlock risk
fn transfer_a_then_b(a: &Mutex<Account>, b: &Mutex<Account>) {
    let mut a = a.lock().unwrap();
    let mut b = b.lock().unwrap();
    // ...
}
fn transfer_b_then_a(a: &Mutex<Account>, b: &Mutex<Account>) {
    let mut b = b.lock().unwrap(); // opposite order — deadlock if called concurrently
    let mut a = a.lock().unwrap();
}

// Good: always lock in a fixed, documented order (e.g., by account id)
fn transfer(a: &Mutex<Account>, b: &Mutex<Account>, a_id: u64, b_id: u64) {
    let (first, second) = if a_id < b_id { (a, b) } else { (b, a) };
    let mut first = first.lock().unwrap();
    let mut second = second.lock().unwrap();
    // ...
}
```

---

## HTTP (reqwest + axum + tower)

- `reqwest::Client` is designed to be built once and reused (it pools connections internally) — building a new `Client` per request defeats connection pooling. Store one `Client` in app state / a static, and set explicit `.timeout(...)` / `.connect_timeout(...)` at build time rather than trusting defaults (the HARD "timeouts on every external call" rule applies directly here).
- axum extractors (`Json<T>`, `Query<T>`, `Path<T>`, `State<T>`) parse the request into typed data — this *is* axum's "parse, don't validate" boundary; pair `Json<T>` with a `T: Deserialize` that encodes your invariants (newtypes, enums) rather than `Json<serde_json::Value>` plus manual checks.
- Use `State<AppState>` (typed, `Clone`-cheap `Arc`-wrapped state) for shared dependencies (DB pool, `reqwest::Client`, config) instead of global statics.
- Map domain errors to HTTP responses by implementing `IntoResponse` for your error enum — one place that translates `ParseAmountError::TooLarge` etc. into the right status code and JSON body, instead of scattering `StatusCode` construction through handlers (same "errors with context, mapped once at the boundary" idea as a NestJS exception filter).
- `tower` middleware (`tower_http::trace::TraceLayer`, `TimeoutLayer`, `CompressionLayer`) for cross-cutting concerns — the direct equivalent of NestJS interceptors/middleware; compose them with `.layer(...)` rather than duplicating logic (auth, logging, timeout) inside each handler.

```rust
// Bad: new client per call, no timeout, error handling ad-hoc per handler
async fn fetch_price() -> String {
    let client = reqwest::Client::new(); // no pooling benefit, rebuilt every call
    client.get("https://api.example.com/price").send().await.unwrap().text().await.unwrap()
}

// Good: shared client with timeouts, typed error → HTTP mapping
#[derive(Clone)]
struct AppState {
    http: reqwest::Client,
}

fn build_http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .connect_timeout(Duration::from_secs(2))
        .build()
        .expect("static client config is valid")
}

#[derive(Debug, thiserror::Error)]
enum ApiError {
    #[error("upstream request failed: {0}")]
    Upstream(#[from] reqwest::Error),
}
impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let status = match &self {
            ApiError::Upstream(_) => StatusCode::BAD_GATEWAY,
        };
        (status, self.to_string()).into_response()
    }
}

async fn fetch_price(State(state): State<AppState>) -> Result<Json<Price>, ApiError> {
    let price = state.http.get(PRICE_URL).send().await?.json::<Price>().await?;
    Ok(Json(price))
}
```

---

## Immutability and functional style

- `let` bindings are immutable by default; `mut` is an explicit, visible opt-in — stronger than TS's `const` (which only prevents rebinding, not mutation through the reference).
- Iterator combinators (`.map`, `.filter`, `.fold`, `.collect`) over manual `for` loops with index tracking and a mutable accumulator — same "declarative over imperative" preference as TS's `.map/.filter` over `for`.
- Reach for an explicit `for` loop when: the body has early-exit control flow (`break`/`continue` with labels) that a combinator chain would obscure, or when you need `?` to propagate an error mid-iteration in a way `.try_fold` makes less readable than a loop — clarity over dogmatic point-free style.
- `Iterator` is lazy (like a generator, unlike TS's eager `.map().filter()`) — a chain of adapters does no work until a terminal operation (`.collect()`, `.sum()`, `.for_each()`, a `for` loop) drives it. This means chaining many adapters is cheap and doesn't allocate intermediate `Vec`s, unlike TS array methods.
- `.collect::<Result<Vec<_>, _>>()` turns an iterator of `Result<T, E>` into a `Result<Vec<T>, E>`, short-circuiting on the first error — the Rust equivalent of the Railway-Oriented `chain` helper from the FP skill, built into std.

```rust
// Imperative: manual accumulation, index tracking
let mut total = 0u64;
for item in &items {
    if item.active {
        total += item.price;
    }
}

// Declarative: lazy iterator chain, no intermediate allocation
let total: u64 = items.iter().filter(|i| i.active).map(|i| i.price).sum();

// Railway-style short-circuit over Results
fn parse_all(raw: &[&str]) -> Result<Vec<u64>, ParseAmountError> {
    raw.iter().map(|s| parse_amount(s)).collect() // stops at first Err
}
```

---

## Logging and observability (tracing)

- **HARD**: no `println!`/`eprintln!` in production code paths — use the `tracing` crate's macros (`info!`, `warn!`, `error!`, `debug!`), which support structured fields and integrate with subscribers (JSON output, OpenTelemetry export, log level filtering), the same "JSON structured logs with requestId/operation" requirement from the TS rules.
- Fields use `name = value` syntax: `info!(user_id = %user_id, order_id = %order_id, "order created");` — this is the structured-field mechanism, not string interpolation into the message ([tracing crate docs](https://docs.rs/tracing)).
- Use `#[tracing::instrument]` on functions to automatically create a span covering the function body with its arguments as fields — the equivalent of auto-attaching `operation`/`requestId` context without manually threading it through every log call. Exclude large/sensitive arguments explicitly: `#[instrument(skip(password, raw_body))]`.
- Spans nest and carry context across `.await` points (with the `Instrument` adapter / `#[instrument]`, which handles this for you) — this is how a single request's logs stay correlated across async hops, analogous to AsyncLocalStorage-based request-scoped logging in Node, but built into the tracing model itself.
- Libraries should depend only on `tracing` (emit events/spans) and let the *application* decide the subscriber — never have a library crate force a specific log format or sink ([tracing crate docs](https://docs.rs/tracing)).
- Log level contract is the same as the TS rule: ERROR = pages someone, WARN = investigate eventually, INFO = business event, DEBUG = dev context. Never log secrets, tokens, PII, or full request bodies — apply `#[instrument(skip(...))]` to keep them out of spans by construction.

```rust
// Bad: println, no structure, secret in the clear
println!("charging user {} card {} amount {}", user_id, card_number, amount);

// Good: structured span + event, sensitive field excluded
#[tracing::instrument(skip(card_number), fields(user_id = %user_id, amount_cents = amount))]
async fn charge_card(user_id: UserId, card_number: &str, amount: u64) -> Result<(), ChargeError> {
    tracing::info!("charging card");
    let result = provider::charge(card_number, amount).await;
    match &result {
        Ok(_) => tracing::info!("charge succeeded"),
        Err(e) => tracing::error!(error = %e, "charge failed"),
    }
    result
}
```

---

## Testing

- Unit tests co-locate in the same file, in a `#[cfg(test)] mod tests { use super::*; ... }` block — closer to "colocation" than TS's separate `.test.ts`, but still "next to the source," just inside the same file by convention.
- Integration tests (hitting the public API as a black box, e.g., spinning up the axum app) go in a top-level `tests/` directory — each file there is compiled as its own crate.
- `#[tokio::test]` for async tests — plain `#[test]` cannot `.await`.
- Table-driven tests: a `Vec` of `(input, expected)` tuples iterated in one `#[test]`, or a small macro that generates one test per case — same motivation as the TS table-driven pattern, eliminates copy-pasted test functions.
- `proptest` for property-based testing of pure functions/invariants (round-trip serialization, idempotency, commutativity) — direct equivalent of `fast-check` from the FP skill.
- `insta` for snapshot testing of larger structured outputs (serialized structs, rendered templates) where hand-writing the expected value is tedious — review diffs with `cargo insta review`.
- Mock at trait boundaries: define a trait for the dependency (`trait PaymentGateway { async fn charge(...) -> Result<...>; }`), inject `Arc<dyn PaymentGateway>`, and provide a fake in-memory implementation for tests — same "mock what you don't control, fake what you control" rule as the TS skill, implemented via traits instead of jest.mock.
- Test naming: verb in third person describing behavior, no "should" — `rejects_invalid_amount`, `creates_order_with_valid_input` (snake_case is Rust convention, same rule as TS otherwise).

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_amount_above_maximum() {
        let result = parse_amount("999999999999");
        assert!(matches!(result, Err(ParseAmountError::TooLarge { .. })));
    }

    #[tokio::test]
    async fn charges_card_and_logs_success() {
        let gateway = FakePaymentGateway::always_succeeds();
        let result = charge_card_with_gateway(&gateway, UserId::new(), 500).await;
        assert!(result.is_ok());
    }

    // table-driven
    #[test]
    fn parses_valid_amounts() {
        let cases = [("0", 0u64), ("42", 42), ("1000", 1000)];
        for (input, expected) in cases {
            assert_eq!(parse_amount(input).unwrap(), expected, "input={input}");
        }
    }
}
```

---

## Unsafe policy and performance basics

- **HARD**: no `unsafe` blocks without a `// SAFETY: ...` comment directly above explaining which invariant makes it sound, and without first checking whether a safe abstraction (std, or a well-audited crate) already exists for the need.
- Almost no backend service code needs `unsafe`. If you find yourself reaching for it, you're very likely solving a problem std or an existing crate already solved safely — search first.
- `&str` vs `String`: borrow (`&str`) in function parameters whenever you don't need to own/store the data; only take `String` (or `impl Into<String>`) when the callee must own it. Same logic as `Cow` above.
- Avoid unnecessary `.clone()` on `Vec`/`String`/`HashMap` — each is a heap allocation plus a memcpy. Pass `&[T]`/`&str`/`&HashMap` instead when read-only access suffices.
- Prefer `Vec::with_capacity(n)` when the final size is known ahead of time, to avoid repeated reallocation/copy as the vector grows.
- `format!` and string concatenation allocate; avoid building strings in hot loops where a `Write`r (`write!` into an existing buffer) or structured logging fields would do.

```rust
// Bad: owns and clones strings that are only ever read
fn describe(name: String, tags: Vec<String>) -> String {
    format!("{name}: {}", tags.join(", "))
}
describe(user.name.clone(), user.tags.clone()); // two needless allocations at the call site

// Good: borrow; caller keeps ownership, no clones needed
fn describe(name: &str, tags: &[String]) -> String {
    format!("{name}: {}", tags.join(", "))
}
describe(&user.name, &user.tags);
```

---

## Tooling

- `rustfmt` formats on save/CI; don't hand-format or bikeshed style — it has no meaningful config surface by design, same philosophy as Prettier.
- `clippy` is mandatory in CI: `cargo clippy --all-targets -- -D warnings` at minimum. The `correctness` lint group is deny-by-default and should never be allowed away; `suspicious`/`style`/`complexity`/`perf` are warn-by-default and should be fixed, not suppressed, outside of a documented exception ([Clippy lints](https://doc.rust-lang.org/clippy/lints.html)).
- Enable `clippy::pedantic` selectively (`#![warn(clippy::pedantic)]` plus targeted `#![allow(...)]` for the handful of pedantic lints that don't fit your codebase, e.g. `missing_errors_doc`) rather than leaving it off entirely — it catches real API-design smells (`must_use_candidate`, `cast_possible_truncation`) that `style`/`complexity` miss ([Clippy lints](https://doc.rust-lang.org/clippy/lints.html)).
- `cargo audit` (RustSec advisory DB) and/or `cargo deny check` in CI for dependency vulnerabilities and license policy — the Rust equivalent of `npm audit`, not optional for a backend service with external dependencies.
- Declare an explicit MSRV (`rust-version` in `Cargo.toml`) and pin the `edition` (2024 for new projects) — don't let CI silently pick up whatever toolchain happens to be installed.
- `Cargo.lock` is committed for binaries/services (reproducible builds) — only library crates meant for wide reuse sometimes omit it; a backend service is not that case.

---

## Gate-worthy rules

Mechanical, diff-detectable rules a CI gate could enforce via grep/regex, beyond what's already codified above:

| Pattern | Why | Severity |
|---|---|---|
| `#[ignore]` on a test | Silently skips a test forever; if it's flaky or broken, fix or delete it, don't hide it | FALHOU |
| Commented-out `assert!`/`assert_eq!` | Dead check left in place gives false confidence the behavior is verified | FALHOU |
| `std::thread::sleep` / `tokio::time::sleep` inside a `#[test]`/`#[tokio::test]` | Sleep-based waits make tests slow and flaky; use channels, `tokio::time::pause`, or polling with a timeout instead | ATENCAO |
| `#[test]`/`#[tokio::test]` function with no `assert!`/`assert_eq!`/`assert_ne!`/`.unwrap()` on an expected value | A test that can't fail isn't testing anything | FALHOU |
| `dbg!(...)` | Debug-only macro, prints to stderr with file/line noise; never belongs in committed code | FALHOU |
| `todo!()` / `unimplemented!()` | Compiles but panics at runtime; shipping this means an incomplete code path reached production | FALHOU |
| `println!`/`eprintln!` outside `fn main` bootstrap or a CLI's actual user-facing output | Bypasses structured logging/tracing entirely; see Logging section | ATENCAO |
| `static mut` | Unsynchronized global mutable state, require `unsafe` to touch, UB-prone under concurrency; use `OnceLock`/`Lazy`/atomics instead | FALHOU |
| `.unwrap()` / `.expect(...)` outside `#[cfg(test)]` / `tests/` | Converts a recoverable error into a guaranteed crash on that path; see Error handling section | ATENCAO |
| `unsafe` block without a `// SAFETY:` comment immediately above it | Undocumented invariant — reviewer and future reader can't verify soundness | FALHOU |
| `let _ = some_result_call();` where `some_result_call` returns `Result` | Silently discards an error (`catch {}` equivalent); must be `.ok()` with explicit intent, logged, or propagated | FALHOU |
| `reqwest::Client::new()` or `Client::builder()` without `.timeout(...)` in the chain | Default reqwest client has no timeout; a hung upstream hangs the request indefinitely | ATENCAO |
| A `std::fs::`/`std::net::` blocking call (not behind `spawn_blocking`) textually inside an `async fn` body | Blocks the tokio worker thread, stalling unrelated tasks | FALHOU |
| `.await` directly inside the body of a `for`/`while` loop issuing one request per iteration, with no `join_all`/`buffer_unordered`/`FuturesUnordered` nearby | Sequential awaiting of independent operations — the N+1 / no-`Promise.all` anti-pattern in async Rust | ATENCAO |

---

## Sources

- [Rust API Guidelines — About](https://rust-lang.github.io/api-guidelines/)
- [Rust API Guidelines — Checklist](https://rust-lang.github.io/api-guidelines/checklist.html)
- [The Rust Programming Language (The Book)](https://doc.rust-lang.org/book/)
- [Tokio tutorial — select!](https://tokio.rs/tokio/tutorial/select)
- [tokio::task::spawn_blocking docs](https://docs.rs/tokio/latest/tokio/task/fn.spawn_blocking.html)
- [tokio::task::JoinSet docs](https://docs.rs/tokio/latest/tokio/task/struct.JoinSet.html)
- [tokio_util::sync::CancellationToken docs](https://docs.rs/tokio-util/latest/tokio_util/sync/struct.CancellationToken.html)
- [tokio::sync::Mutex docs](https://docs.rs/tokio/latest/tokio/sync/struct.Mutex.html)
- [Clippy lints and lint groups](https://doc.rust-lang.org/clippy/lints.html)
- [thiserror crate docs](https://docs.rs/thiserror)
- [anyhow crate docs](https://docs.rs/anyhow) / [anyhow GitHub](https://github.com/dtolnay/anyhow)
- [tracing crate docs](https://docs.rs/tracing)
- [Effective Rust — Item 1: Use the type system to express your data structures](https://www.lurklurk.org/effective-rust/use-types.html)
- [Effective Rust — Item 6: Embrace the newtype pattern](https://lurklurk.org/effective-rust/newtype.html)
- [Rust Design Patterns book](https://rust-unofficial.github.io/patterns/)
- Luca Palmieri, *Zero To Production In Rust* — https://www.zero2prod.com/
- [reqwest crate docs](https://docs.rs/reqwest)
- [axum crate docs](https://docs.rs/axum)
- [proptest crate docs](https://docs.rs/proptest)
- [insta crate docs](https://docs.rs/insta)
- [RustSec / cargo-audit](https://rustsec.org/)
- [cargo-deny docs](https://embarkstudios.github.io/cargo-deny/)
