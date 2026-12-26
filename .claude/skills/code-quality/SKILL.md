---
name: code-quality
description: Comprehensive code quality principles — CUPID, SOLID, DRY, KISS, YAGNI, Defensive Programming, Early Return, Short-Circuit Evaluation, cognitive load reduction, and modern design patterns. Use when writing, reviewing, or refactoring any code. Prioritizes readability, clarity, and expressiveness.
---

# Code Quality

Code that fits in your head. Language-agnostic rules live here; syntax lives in the language skill.

## CUPID (properties to move toward, not rules to pass)

- **Composable**: small, opinionated surface; intention-revealing; every dependency earns its place
- **Unix**: one comprehensive purpose seen from outside; split by purpose, never by technical layer
- **Predictable**: deterministic, robust on edge cases, limits obvious, observability designed in
- **Idiomatic**: language and community conventions; no consensus, the team decides and writes an ADR; optimize for the reader
- **Domain-based**: domain types (`Money`, not `float`); a domain expert follows it without knowing the framework

## SOLID, DRY, KISS, YAGNI

- **S**: describable without "and". **O**: add behavior by adding code. **L**: subtypes honor the parent contract. **I**: no client depends on what it does not use. **D**: invert only when several implementations genuinely exist
- No SOLID dogma: no one-interface-per-class for testability, no splitting what belongs together. A split must improve CUPID
- Abstract at the **3rd** occurrence. Duplicated logic is bad; similar code with different intent is fine. A wrong abstraction costs more than duplication
- Three similar lines > premature abstraction. A new teammate understands it in 5 minutes
- Build what is needed now. No future-proofing without a concrete use case

## Cognitive load

| Metric | Target | Smell |
|---|---|---|
| Function length | 5-20 lines | > 50 |
| Nesting | 0-1 levels, max 2 | 3+ |
| Parameters | 0-3 | 4+ (use an object) |
| Cognitive complexity | < 10 | > 15 |
| Boolean operands | up to 3 | 4+ (extract named predicate) |
| File length | 200-400 lines | > 500 |

Heuristics, not law: strategy maps, state machines and test setup may exceed them when the abstraction level stays uniform.

- Reads top-down: headlines first, details below. One abstraction level per function
- Functions are verb phrases; booleans are questions (`isActive`, `canRetry`); variables are specific (`userPayments`, `retryAfterMs`); constants state intent (`MAX_RETRY_ATTEMPTS`). Only universal abbreviations (`id`, `url`, `api`)
- Positive conditions over double negation. Declare variables next to use
- Comments only for WHY. No commented-out code
- Tell, don't ask: `order.shippingCity()`, not `order.getCustomer().getAddress().getCity()`

## Control flow

- Guard clauses at the top, no `else` after `return`, happy path last and leftmost
- Strategy map over switch/if-else chains
- Cheap checks first, expensive last
- `??` for null/undefined defaults, `||` only when every falsy value should default

## State, types, errors

- Immutable by default. No global mutable state
- Functional core, imperative shell: business rules are pure, side effects at the edges
- CQS: query or command, never both (exception: atomic `pop`, `getOrCreate`, `compareAndSwap`)
- Validate at system boundaries (API, forms, env, URL) and parse into typed values; trust them inside
- Make impossible states unrepresentable: discriminated unions over boolean flags, newtypes for ids and money, exhaustive matching so a new variant fails the build
- State machines list valid transitions; an invalid one returns an error, never a silent no-op
- Expected business errors are return values; exceptions are for system failures
- Never swallow an error. Handle specific errors at boundaries, not try/catch everywhere. Context without stacking: `create user: <cause>`
- Fail-safe defaults: explicit default values, overrides on top

## Concurrency, I/O, data

- Independent operations run in parallel; parallelism over N items is always bounded
- Every external call has an explicit timeout; long operations accept a cancellation signal
- Retry only idempotent, transient failures, with backoff and jitter
- Writes are idempotent (SET over INCREMENT, idempotency keys)
- No N+1. No list query without limit/pagination
- Cache keys named by the query they replace; TTL short for volatile, long for reference, explicit invalidation for aggregates

## Observability

- ERROR pages someone, WARN is investigated eventually, INFO is a business event, DEBUG is dev context
- Structured JSON with `requestId`, `userId`, `operation`, `durationMs`. Never log PII, tokens or passwords

## Structure and patterns

- Screaming architecture: top-level directories are domain concepts, one use case per file (`orders/cancel-order.ts`), infrastructure depends on domain, tests beside the source
- Composition over inheritance (except genuine Liskov or a framework requirement)
- Use only when the problem is there: higher-order function for a cross-cutting concern; middleware/pipeline for ordered steps; interceptor for request and response hooks; specification for combinable business rules; anti-corruption layer (adapter, translator, facade) so external types never reach the domain

## Tests

- Names are 3rd-person verbs without "should": `rejectsInvalidPayment`
- Table-driven for input/output variations; property-based for invariants
- Integration over unit for services; unit for pure business logic
- Fake what you control, mock what you don't, never mock the thing under test

## Review checklist

- **Blocks merge**: injection, XSS, exposed secret; `any`, unsafe cast, unvalidated input; missing error handling at a boundary; breaking change without migration
- **Fix before merge**: function > 50 lines or > 3 params; nesting > 2; logic repeated 3x; non-exhaustive union; shared mutable state
- **Should fix**: vague names (`data`, `handler`, `res`, `cb`); missing guard clause; chain that should be a map; boolean flag parameter; commented-out code
- **Nice**: non-idiomatic code; framework-centric folders; primitive obsession
