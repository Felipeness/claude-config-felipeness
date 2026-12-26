---
name: go
description: Go standards for idiomatic, type-safe, production-grade backend services (Go 1.22-1.25). Use when writing Go APIs, CLIs, or microservices, or reviewing Go code. Covers error handling, context, concurrency (errgroup, loopvar), HTTP timeouts/shutdown, generics, slog, testing, and tooling. Written for engineers coming from Node/TypeScript.
---

# Go Standards

Write idiomatic Go. Simple, explicit, no magic. Go has no exceptions, no `Promise`, no decorators, no implicit anything — the language is small on purpose. Fighting that (generic soup, inheritance-shaped composition, hidden `init()` side effects) produces code every other Go dev has to decode.

## Coming from Node/TypeScript

| TS/Node concept | Go equivalent | Notes |
|---|---|---|
| `Promise` / `async-await` | goroutine + channel, or `errgroup.Group` | No event loop; goroutines are real (green) threads scheduled by the runtime |
| `AbortController` / signal | `context.Context` with `WithCancel`/`WithTimeout` | Passed explicitly as first arg, not ambient |
| `try/catch` | returned `error` value, checked with `if err != nil` | No stack unwinding; every call site decides |
| `throw` for business errors | `return err` | `panic` is reserved for programmer bugs only |
| Result/Either type | `(T, error)` return tuple | The language's native two-value return is your `Result` |
| Discriminated union | sealed interface + type switch, or tagged struct | See "Domain modeling" below |
| Zod `.parse()` at boundary | manual validation in `UnmarshalJSON`/handler, or a validator lib | No built-in schema validation; validate once at the edge |
| `p-limit(n)` | `errgroup.Group.SetLimit(n)` or buffered semaphore channel | Go 1.22+ `errgroup` ships `SetLimit` |
| Jest `describe/it` + table tests | `testing` package + table-driven `t.Run` subtests | `go-cmp` or `testify/assert` replace Jest matchers |
| ESLint + Prettier | `gofmt`/`goimports` (format, non-negotiable) + `go vet` + `staticcheck`/`golangci-lint` | `gofmt` has no config — that's the point |
| classes + inheritance | composition via struct embedding + small interfaces | No `extends`; embedding promotes methods, doesn't override them politically |
| `null` / `undefined` | zero values (`""`, `0`, `false`, `nil`) | Every type has a usable zero value — no "uninitialized" state |
| `value === null` | `value == nil` — but beware typed nil in interfaces | See "nil interface vs nil pointer" below |
| npm package | Go module (`go.mod`), imported by full import path (often a URL) | No `node_modules`; modules are content-addressed and verified (`go.sum`) |
| `index.ts` barrel | no barrels — import the package, use its exported names directly | Package IS the module boundary; no re-export convention |
| decorators (NestJS `@Injectable`) | no decorators; wire dependencies explicitly via constructor functions | DI is manual (`NewUserService(repo, logger)`), no reflection-based container by default |
| `unknown` + type guard | `any`/`interface{}` + type switch, or generics | Prefer generics over `any` wherever the shape is known at compile time |

```go
// Bad: TS habit — "throw" business errors, defer validation deep in the stack
func CreateUser(input CreateUserInput) *User {
    if input.Email == "" {
        panic("email required") // this is not what panic is for
    }
    return &User{Email: input.Email}
}

// Good: error as value, validated at the boundary, zero ambiguity for the caller
func CreateUser(input CreateUserInput) (*User, error) {
    if input.Email == "" {
        return nil, fmt.Errorf("create user: email required")
    }
    return &User{Email: input.Email}, nil
}
```

## Error handling

- HARD: never discard an error with `_` — handle it, wrap it, or explicitly document why it's safe to ignore (`_ = w.Close() // best-effort cleanup`).
- HARD: never both log AND return the same error — the caller will log it again, duplicating the incident. Either handle it fully here, or wrap and propagate. [dave.cheney.net](https://dave.cheney.net/?p=2351)
- Wrap with `%w` (not `%v`) so callers can use `errors.Is`/`errors.As`; `%v` throws away the chain. [go.dev/blog/go1.13-errors](https://go.dev/blog/go1.13-errors)
- Error strings: lowercase, no trailing punctuation, no redundant "failed to" stacking — `"create user %s: %w"` not `"failed to create user: failed to insert: %w"`.
- Sentinel errors (`var ErrNotFound = errors.New(...)`) for simple identity checks via `errors.Is`. Typed errors (custom struct implementing `error`) when the caller needs structured data — extract with `errors.As`.
- `errors.Join` to combine multiple independent failures (e.g. validating several fields) into one error that `errors.Is`/`errors.As` can still inspect. [pkg.go.dev/errors](https://pkg.go.dev/errors)
- `panic` only for programmer errors (invariant violations, "this can never happen") — never for expected failure modes like a missing row or a bad request body.
- Prefer behavior assertions over type assertions when deciding how to react to an error (`errors.As` into an interface with a method), not string-matching `err.Error()`. [dave.cheney.net](https://dave.cheney.net/?p=2351)
- Don't wrap at every single layer — add context only where it helps diagnosis; a ten-layer "processing: processing: processing: not found" is noise.

```go
// Bad: swallowed error, no chain, log-and-return duplication
func (s *UserService) Create(ctx context.Context, in CreateUserInput) (*User, error) {
    u, err := s.repo.Insert(ctx, in)
    if err != nil {
        log.Printf("insert failed: %v", err) // logged here...
        return nil, err                       // ...and will be logged again by caller
    }
    _ = s.cache.Invalidate(ctx, in.Email) // silently ignored, no comment
    return u, nil
}

// Good: wrap with context, propagate once, document the deliberate ignore
func (s *UserService) Create(ctx context.Context, in CreateUserInput) (*User, error) {
    u, err := s.repo.Insert(ctx, in)
    if err != nil {
        return nil, fmt.Errorf("create user %s: %w", in.Email, err)
    }
    if err := s.cache.Invalidate(ctx, in.Email); err != nil {
        // cache invalidation is best-effort; a stale entry self-heals on TTL expiry
        s.log.WarnContext(ctx, "cache invalidate failed", "email", in.Email, "err", err)
    }
    return u, nil
}
```

## Naming, package design, project layout

- Package names: short, lowercase, no underscores, no `camelCase`. Never `util`, `common`, `misc`, `helpers`, `types` — these are camouflage for "I didn't find this thing's real home." [go.dev/wiki/CodeReviewComments](https://go.dev/wiki/CodeReviewComments)
- Don't stutter: inside package `user`, name the type `User` not `UserUser`; callers already write `user.User`.
- Exported names start uppercase; unexported (package-private) lowercase — this IS the visibility modifier, there's no `private` keyword.
- Single-method interfaces are named after the method + `-er`: `Reader`, `Writer`, `Closer`.
- Avoid a `Get` prefix: `user.Name()` not `user.GetName()`. [google.github.io/styleguide/go/best-practices](https://google.github.io/styleguide/go/best-practices)
- Accept interfaces, return concrete structs. Interfaces belong in the *consuming* package, not the implementing one — don't pre-declare an interface "for testability" before a second implementation exists. [go.dev/wiki/CodeReviewComments](https://go.dev/wiki/CodeReviewComments)
- Keep interfaces small (1-3 methods) — the standard library's `io.Reader`/`io.Writer` are the model.
- Layout: `cmd/<app>/main.go` is thin wiring only; `internal/<domain>/` holds business logic (compiler-enforced — nothing outside the module can import it); `pkg/` only for code genuinely meant to be imported by other modules.
- Organize by domain (`internal/billing`, `internal/user`), not by technical layer (`internal/controllers`, `internal/models`) — Screaming Architecture applies to Go exactly as it does to TS.

```go
// Bad: premature interface in the implementing package, framework-shaped layout
// internal/repository/user_repository.go
type UserRepository interface { // declared before any second impl exists
    Insert(ctx context.Context, u *User) error
}
type userRepositoryImpl struct{ db *sql.DB }

// Good: consumer declares the minimal interface it needs; implementer returns a struct
// internal/user/service.go
type userStore interface {
    Insert(ctx context.Context, u *User) error
}
type Service struct{ store userStore }

// internal/user/postgres.go
type PostgresStore struct{ db *sql.DB } // concrete type, no interface here
func (s *PostgresStore) Insert(ctx context.Context, u *User) error { /* ... */ }
```

## Context

- HARD: `context.Context` is always the first parameter, named `ctx`, never stored in a struct field. [go.dev/blog/context](https://go.dev/blog/context) / Google Go Style Guide
- HARD: never use `context.Background()`/`context.TODO()` deep inside business logic — only at the very top (`main`, a server's request entry point, a cron job's tick). Everywhere else, thread the caller's `ctx` through.
- Every outbound call that can block (DB query, HTTP call, queue publish) must respect `ctx` cancellation — pass it down, don't swallow it.
- Set explicit deadlines with `context.WithTimeout`, not just cancellation — never trust an external dependency's own timeout defaults.
- Always call the returned `cancel()` function (`defer cancel()`) to release resources, even when the context also has a deadline.

```go
// Bad: context stored on the struct, Background() used to "make the error go away"
type Fetcher struct {
    ctx context.Context // leaks the request lifetime into a long-lived object
}
func (f *Fetcher) Fetch(url string) (*Response, error) {
    req, _ := http.NewRequestWithContext(context.Background(), "GET", url, nil)
    return f.client.Do(req)
}

// Good: ctx flows as a parameter, deadline set at the call site
func (f *Fetcher) Fetch(ctx context.Context, url string) (*Response, error) {
    ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
    defer cancel()
    req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
    if err != nil {
        return nil, fmt.Errorf("build request for %s: %w", url, err)
    }
    return f.client.Do(req)
}
```

## Concurrency

- Every goroutine you start must have a clear owner and exit path — "fire and forget" `go func() {...}()` without a way to observe completion or errors is a leak waiting to happen.
- Prefer `errgroup.Group` over raw `sync.WaitGroup` + channel plumbing when goroutines can fail — it propagates the first error and cancels a shared `context` automatically.
- Bound parallelism explicitly with `errgroup.Group.SetLimit(n)` (Go 1.20+) instead of spawning one goroutine per item unboundedly — this is the direct equivalent of `p-limit`.
- Channel ownership: the goroutine that creates/writes to a channel is responsible for closing it; readers never close. Document direction with `chan<-`/`<-chan` in signatures.
- Every blocking channel op inside an `errgroup`-managed goroutine needs a `select` arm on `ctx.Done()`, or a group-context cancellation after one failure can leave siblings blocked forever. [Hyperledger Fabric-X concurrency guide]
- Go 1.22 changed `for`/`range` loop variables from per-loop to per-iteration scope — the classic "closure captures the last `i`" bug is gone for modules declaring `go 1.22+` in `go.mod`, but don't rely on it if you support older modules or vendor code. [go.dev/blog/loopvar-preview](https://go.dev/blog/loopvar-preview), [go.dev/wiki/LoopvarExperiment](https://go.dev/wiki/LoopvarExperiment)
- Run `go test -race` in CI, always — data races are undefined behavior, not "probably fine."
- Detect leaked goroutines with `go.uber.org/goleak` in test `TestMain`.

```go
// Bad: unbounded fan-out, no ownership, silent error loss
func ProcessAll(items []Item) {
    for _, item := range items {
        go func() {
            process(item) // pre-1.22: captures shared loop var; error goes nowhere
        }()
    }
}

// Good: errgroup, bounded, errors propagate, context cancels siblings on failure
func ProcessAll(ctx context.Context, items []Item) error {
    g, ctx := errgroup.WithContext(ctx)
    g.SetLimit(10)
    for _, item := range items {
        g.Go(func() error {
            return process(ctx, item)
        })
    }
    return g.Wait()
}
```

## HTTP clients and servers

- HARD: `http.DefaultClient` and the zero-value `http.Client{}` have no timeout — a stuck server hangs your goroutine forever. Always set `Client.Timeout` or derive the request's deadline from `ctx`. [Cloudflare: complete guide to net/http timeouts](https://blog.cloudflare.com/the-complete-guide-to-golang-net-http-timeouts)
- HARD: always close response bodies (`defer resp.Body.Close()`), even on non-2xx responses, or you leak connections and defeat keep-alive reuse.
- On `http.Server`, set `ReadHeaderTimeout` (and usually `ReadTimeout`/`WriteTimeout`/`IdleTimeout`) explicitly — the zero value means "no timeout," which is a slow-client DoS vector.
- Graceful shutdown: call `srv.Shutdown(ctx)` on SIGINT/SIGTERM (via `signal.NotifyContext`), with a bounded timeout, then force-close if it doesn't finish in time. Build the shutdown's own context from a fresh `context.Background()`, not from the cancelled signal context, or `Shutdown` returns immediately having already "expired."
- Read the full response body (or `io.Copy(io.Discard, resp.Body)`) before closing when reusing keep-alive connections, or the connection can't be returned to the pool.

```go
// Bad: no client timeout, server has no header/read timeouts, no graceful shutdown
func main() {
    resp, _ := http.Get("https://upstream.example.com/data") // can hang forever
    defer resp.Body.Close()

    http.ListenAndServe(":8080", handler) // no timeouts, no shutdown path
}

// Good: bounded client, hardened server, graceful shutdown
var client = &http.Client{Timeout: 10 * time.Second}

func main() {
    srv := &http.Server{
        Addr:              ":8080",
        Handler:           handler,
        ReadHeaderTimeout: 5 * time.Second,
        ReadTimeout:       10 * time.Second,
        WriteTimeout:      10 * time.Second,
        IdleTimeout:       90 * time.Second,
    }

    go func() {
        if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
            slog.Error("server failed", "err", err)
        }
    }()

    ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
    defer stop()
    <-ctx.Done()

    shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
    defer cancel()
    if err := srv.Shutdown(shutdownCtx); err != nil {
        srv.Close()
    }
}
```

## Generics

- Use generics for data structures (trees, stacks, sets, caches) and algorithms over collections (`Map`, `Filter`, `Reduce`-style helpers, min/max) where the logic is identical regardless of element type. [go.dev/blog/when-generics](https://go.dev/blog/when-generics)
- Don't use generics where an interface already solves the problem — if behavior diverges per type (not just the data layout), you want a method on an interface, not a type parameter.
- Don't reach for generics to avoid writing two or three concrete functions — duplication of a 10-line function is cheaper than an abstract one nobody can read at the call site (same DRY-at-3 heuristic as TS).
- The standard library's `slices` and `maps` packages (generic since 1.21) cover most collection needs already — check there before writing your own.

```go
// Bad: generic type parameter used to paper over genuinely different behavior
func Process[T Shape](s T) float64 {
    switch v := any(s).(type) {
    case Circle: return math.Pi * v.Radius * v.Radius
    case Square: return v.Side * v.Side
    }
    return 0
}

// Good: behavior differs per type → interface, not generics
type Shape interface{ Area() float64 }
type Circle struct{ Radius float64 }
func (c Circle) Area() float64 { return math.Pi * c.Radius * c.Radius }

// Good: generics where the logic is identical for any comparable type
func Unique[T comparable](items []T) []T {
    seen := make(map[T]struct{}, len(items))
    out := make([]T, 0, len(items))
    for _, item := range items {
        if _, ok := seen[item]; ok {
            continue
        }
        seen[item] = struct{}{}
        out = append(out, item)
    }
    return out
}
```

## Immutability, nil, slices/maps, and iterators

- Go has no `readonly`/`const` for structs or slices — immutability is a convention, not a compiler guarantee. Don't fight this with wrapper types everywhere; instead, don't mutate function arguments, and return new values from functions that look like queries.
- CQS still applies: a method that reads state shouldn't also mutate it (exception: atomic ops like a `Pop()` that legitimately does both by nature).
- Slices and maps passed to a function alias the caller's backing array/buckets — a function that appends or mutates elements can corrupt the caller's data invisibly. Copy before mutating if the function isn't documented as consuming its input.
- Zero values replace `null`/`undefined`: `""`, `0`, `false`, `nil` slice/map — design APIs so the zero value is usable (`var buf bytes.Buffer` works with no init) wherever feasible.
- Nil interface vs nil pointer: an interface value is only `== nil` when BOTH its type and value are nil. A function returning `error` that assigns a nil `*MyError` pointer into the `error` interface produces a non-nil interface — the classic "err != nil but err.Error() panics" bug. Return the bare `nil` literal, never a typed nil pointer, through an interface-typed return. [dave.cheney.net/typed-nils](https://dave.cheney.net/?p=2983)
- Go 1.23 added range-over-func iterators (`func(yield func(K, V) bool)`, types `iter.Seq`/`iter.Seq2`) — use them for lazy, composable traversal instead of building an intermediate slice just to range over it once. [go.dev/blog/range-functions](https://go.dev/blog/range-functions)

```go
// Bad: typed nil pointer returned as error interface — caller's nil check lies
type ValidationError struct{ Field string }
func (e *ValidationError) Error() string { return "invalid: " + e.Field }

func Validate(input Input) error {
    var verr *ValidationError
    if input.Email == "" {
        verr = &ValidationError{Field: "email"}
    }
    return verr // non-nil interface even when verr is nil!
}

// Good: only return nil through the bare interface
func Validate(input Input) error {
    if input.Email == "" {
        return &ValidationError{Field: "email"}
    }
    return nil
}

// Good: lazy iterator instead of materializing a slice first (Go 1.23+)
func Lines(r io.Reader) iter.Seq[string] {
    return func(yield func(string) bool) {
        sc := bufio.NewScanner(r)
        for sc.Scan() {
            if !yield(sc.Text()) {
                return
            }
        }
    }
}
```

## Logging with log/slog

- Use `log/slog` (standard library since Go 1.21) for all structured logging — no bespoke logger wrapper needed for most services. [go.dev/blog/slog](https://go.dev/blog/slog)
- Attach request-scoped fields (`requestId`, `userId`, `operation`) via `logger.With(...)` or context-carried attributes, not string concatenation.
- Log levels as a contract, same as TS: `Error` = pages someone, `Warn` = investigate eventually, `Info` = business event, `Debug` = dev-only context.
- Never log PII, tokens, passwords, or full request bodies — log identifiers, not payloads.
- Prefer `*Context` variants (`InfoContext`, `ErrorContext`) so trace IDs attached to `ctx` flow into log output automatically if your handler supports it.

```go
// Bad: unstructured, string-built, logs the token
log.Printf("user %s logged in with token %s", userID, token)

// Good: structured, no secrets, levels mean something
slog.InfoContext(ctx, "user logged in",
    "userId", userID,
    "durationMs", time.Since(start).Milliseconds(),
)
```

## Testing

- Table-driven tests for input/output variations — one `t.Run` subtest per case, same as a TS `it.each`.
- `t.Parallel()` on independent subtests to cut wall-clock CI time — but never on tests sharing mutable package state.
- `t.Setenv`/`t.Chdir` instead of raw `os.Setenv`/`os.Chdir` — they auto-restore and fail if called from a parallel test incorrectly.
- `t.Cleanup(func() {...})` instead of manual `defer` chains for teardown — composes correctly across helper functions.
- No `time.Sleep` in tests to "wait for" async work — use channels, polling with a timeout, or inject a fake clock.
- Fuzz tests (`func FuzzX(f *testing.F)`, Go 1.18+) for parsers and anything handling untrusted input.
- Run with `-race` in CI; it is not optional for anything touching goroutines.
- Golden files (`testdata/*.golden`, compared with `-update` flag) for large expected outputs instead of giant inline string literals.
- Mock what you don't own (external APIs, clocks); use a real in-memory fake for things you own (a repository backed by a map). Never mock the function under test.

```go
// Bad: no subtests, sleep instead of synchronization, raw env mutation
func TestParseAmount(t *testing.T) {
    os.Setenv("CURRENCY", "USD") // never restored
    got, _ := ParseAmount("100.50")
    time.Sleep(100 * time.Millisecond) // "wait" for something async
    if got != 10050 {
        t.Fail()
    }
}

// Good: table-driven, parallel, scoped env, named assertions
func TestParseAmount(t *testing.T) {
    tests := []struct {
        name    string
        input   string
        want    int
        wantErr bool
    }{
        {"valid amount", "100.50", 10050, false},
        {"zero", "0", 0, false},
        {"invalid", "abc", 0, true},
    }

    for _, tt := range tests {
        t.Run(tt.name, func(t *testing.T) {
            t.Parallel()
            t.Setenv("CURRENCY", "USD")

            got, err := ParseAmount(tt.input)
            if (err != nil) != tt.wantErr {
                t.Fatalf("ParseAmount(%q) error = %v, wantErr %v", tt.input, err, tt.wantErr)
            }
            if got != tt.want {
                t.Errorf("ParseAmount(%q) = %v, want %v", tt.input, got, tt.want)
            }
        })
    }
}
```

## Performance basics under load

- Preallocate slices with `make([]T, 0, n)` when the final length is known or estimable — avoids repeated reallocation/copy on `append`.
- Avoid unnecessary allocations in hot paths: reuse buffers, pass pointers to large structs, avoid `fmt.Sprintf` where `strconv` suffices.
- `sync.Pool` can reduce GC pressure for short-lived, frequently-allocated objects (buffers, codec scratch space) — but its contents can be evicted at any GC, so never store anything that must survive, and never use it as a correctness mechanism, only as a perf one.
- Profile before optimizing: `pprof` (`net/http/pprof` for a live service, or `go test -cpuprofile`/`-memprofile`) tells you where time and allocations actually go — guessing is how you optimize the wrong function.
- Avoid `interface{}`/`any` in hot paths — boxing a value into an interface allocates; concrete types and generics stay on the stack more often.

```go
// Bad: unknown-capacity slice grows by repeated reallocation; fmt in a hot loop
func BuildIDs(n int) []string {
    var ids []string
    for i := 0; i < n; i++ {
        ids = append(ids, fmt.Sprintf("id-%d", i))
    }
    return ids
}

// Good: preallocated, strconv instead of fmt
func BuildIDs(n int) []string {
    ids := make([]string, 0, n)
    for i := 0; i < n; i++ {
        ids = append(ids, "id-"+strconv.Itoa(i))
    }
    return ids
}
```

## When to Choose Go

- Network and infrastructure services, CLIs, workers, gateways, DevOps tooling: concurrency and a small footprint are requirements, shipped as a single binary
- Not for business CRUD consumed by a TypeScript frontend, unless the contract is generated from OpenAPI and the team already masters Go
- One service, one language

## Libraries

- HTTP with the standard library `net/http`. Add a router only when the standard library is not enough
- Logging with `log/slog`, JSON, one line per event
- PostgreSQL with `pgx`, MongoDB with the official `mongo-driver`, RabbitMQ with `amqp091-go`, Kafka with `franz-go`
- Testcontainers for database and broker in integration tests
- Service architecture is chosen per service: Vertical Slice (feature folders under `internal/`) or Hexagonal for a rich domain with several inputs and outputs

## Tooling

- `gofmt`/`goimports` on save, non-negotiable — there is no style debate to have, the formatter settles it.
- `go vet` catches real bugs (printf arg mismatches, lock copying, unreachable code) — run it in CI, always.
- `staticcheck` (standalone binary, not just golangci-lint's bundled reimplementation) for deeper static analysis — deprecated API usage, ineffective assignments, simplifications.
- `golangci-lint` v2 for lint and format (`golangci-lint fmt --diff` fails on drift), as the CI aggregator — start from `default: none` and enable a deliberate, small set (`govet`, `staticcheck`, `errcheck`, `gosimple`, `unused`, `ineffassign`) rather than "enable everything," which drowns real findings in noise.
- `govulncheck` in CI to scan for known vulnerabilities in the actual call graph, not just "a vulnerable package exists somewhere in go.sum."
- Pin the toolchain via the `go` directive in `go.mod` so CI, local dev, and the Dockerfile's base image agree on the minimum language version.

## Gate-worthy rules

Mechanical, regex/AST-detectable rules a diff-based gate could enforce — not already covered above.

| Pattern | Why | Severity |
|---|---|---|
| `t.Skip(...)` outside an `if testing.Short()` guard | Silently disables a test with no recovery path | ATENCAO |
| Commented-out `assert`/`require`/`if ... t.Error` | Dead check gives false confidence the behavior is verified | FALHOU |
| `time.Sleep(` inside `_test.go` | Flaky, slow; should synchronize on a channel or poll with timeout | ATENCAO |
| `os.Setenv(`/`os.Chdir(` inside `_test.go` (not `t.Setenv`/`t.Chdir`) | Leaks mutated global state into sibling tests | ATENCAO |
| Test function with no `assert`/`require`/`t.Error`/`t.Fatal` call | Test that cannot fail is not a test | FALHOU |
| `fmt.Print`/`fmt.Println` in non-`main`/non-`cmd` package code | Unstructured output bypasses `slog`, breaks log pipelines | ATENCAO |
| `panic(` outside `main`/init-time config validation | Crashes the process for a recoverable condition | FALHOU |
| `_ = err` or bare `_` assigned from a call returning `error` | Silently discarded failure | FALHOU |
| `if err != nil {\s*return nil\s*}` (error swallowed, zero value returned) | Caller can't distinguish "ok" from "failed silently" | FALHOU |
| `context.Background()` / `context.TODO()` outside `main`/top-level wiring | Breaks cancellation/deadline propagation through the call chain | ATENCAO |
| `http.Get(`/`http.Post(`/`http.DefaultClient` with no custom `Timeout` nearby | Unbounded hang on a stuck upstream | FALHOU |
| `go func(` not wrapped by `errgroup.Go`/no `recover()` and no join point (`Wait`, channel, `sync.WaitGroup`) | Goroutine leak or unhandled panic crashes the process | FALHOU |
| `interface{}` / `any` as a field or param type where a concrete/generic type is feasible | Loses compile-time safety, same as TS `any` | ATENCAO |
| `var` at package scope holding mutable state (not `const`, not a singleton explicitly justified) | Hidden global mutable state, same smell as TS module-level `let` | ATENCAO |
| DB/HTTP/file call inside a `for`/`range` loop body | N+1 pattern — should batch outside the loop | FALHOU |
| Method name starting with `Get`/`Fetch`/`List` that also mutates receiver state | CQS violation — name promises a query, body performs a command | ATENCAO |

## Sources

- [Go Blog — Fixing For Loops in Go 1.22 / loopvar preview](https://go.dev/blog/loopvar-preview)
- [Go Wiki — LoopvarExperiment](https://go.dev/wiki/LoopvarExperiment)
- [Go Blog — Error handling and Go (errors are values)](https://go.dev/blog/errors-are-values)
- [Go Blog — Working with Errors in Go 1.13](https://go.dev/blog/go1.13-errors)
- [Go Wiki — Error Values FAQ](https://go.dev/wiki/ErrorValueFAQ)
- [pkg.go.dev — errors package (Join, Is, As)](https://pkg.go.dev/errors)
- [Go Blog — Structured Logging with slog](https://go.dev/blog/slog)
- [Go Blog — Range Over Function Types](https://go.dev/blog/range-functions)
- [Go Blog — When To Use Generics](https://go.dev/blog/when-generics)
- [Go Blog — Contexts and structs](https://go.dev/blog/context-and-structs)
- [Go Wiki — Go Code Review Comments](https://go.dev/wiki/CodeReviewComments)
- [Google Go Style Guide — Decisions](https://google.github.io/styleguide/go/decisions)
- [Google Go Style Guide — Best Practices](https://google.github.io/styleguide/go/best-practices)
- [Uber Go Style Guide](https://github.com/uber-go/guide/blob/master/style.md)
- [Dave Cheney — Don't just check errors, handle them gracefully](https://dave.cheney.net/?p=2351)
- [Dave Cheney — The byte(s) of a typed nil](https://dave.cheney.net/?p=2983)
- [Cloudflare — The complete guide to Go net/http timeouts](https://blog.cloudflare.com/the-complete-guide-to-golang-net-http-timeouts)
- [golangci-lint — Configuration](https://golangci-lint.run/usage/configuration)
- [golangci-lint — Linters list](https://golangci-lint.run/usage/linters)
- [100 Go Mistakes (100go.co)](https://100go.co)
