---
name: csharp
description: C#/.NET standards for type-safe, maintainable backend code (ASP.NET Core, workers). Use when writing or reviewing any C# code. Mirrors the typescript skill for someone fluent in Node.
user_invocable: true
---

# C#/.NET Standards

Targets .NET 8 LTS as the floor; notes where .NET 9/10 add something relevant. Written for someone fluent in NestJS/TypeScript who does not know C# idioms yet.

## Coming from Node/TS

| TS/Node concept | C#/.NET equivalent | Notes |
|---|---|---|
| `strict: true` + no `any` | `<Nullable>enable</Nullable>` + `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` in the `.csproj` | Nullable reference types (NRT) are opt-in per-project since C# 8; without warnings-as-errors they're just hints you can ignore |
| `any` | `dynamic` / `object` | Both bypass the type system; `dynamic` additionally resolves members at runtime (reflection cost, no compile-time check at all) |
| `as` cast | pattern matching (`is`, `switch` expression) | `as` in C# returns `null` on failure instead of throwing -- different failure mode than TS, still a smell |
| discriminated unions | `abstract record` + `sealed` subtypes + `switch` expression | C# has no built-in union type; closed hierarchies via `abstract record` + `sealed` subtypes are the common stand-in |
| Zod | FluentValidation or DataAnnotations + `IValidatableObject` | Neither "parses" into a new type the way Zod does -- you validate a DTO in place, then map |
| `Result<T, E>` | `ErrorOr<T>` (Familhão standard, already in 10 services) | No BCL Result type as of .NET 10; exceptions stay for the unexpected only |
| `Promise<T>` | `Task<T>` | Tasks are "hot" (already running) unlike cold Promises-as-executors; no direct TS analogue there |
| `AbortController` / `AbortSignal` | `CancellationTokenSource` / `CancellationToken` | Token is passed explicitly through every async call, not read off a shared context |
| `p-limit` | `SemaphoreSlim` or `Parallel.ForEachAsync` with `MaxDegreeOfParallelism` | `Parallel.ForEachAsync` (.NET 6+) defaults to `Environment.ProcessorCount`, not unbounded -- see [MS docs](https://learn.microsoft.com/dotnet/api/system.threading.tasks.parallel.foreachasync) |
| `process.env` / env schema | Options pattern (`IOptions<T>` / `IOptionsMonitor<T>`) bound from config + `ValidateOnStart()` | Binds to a typed class instead of reading strings ad hoc |
| Jest / Vitest | xUnit (or MSTest/NUnit) + FluentAssertions-alternative (Shouldly/AwesomeAssertions) | FluentAssertions v8+ went commercial/non-commercial-only in Jan 2025 -- see Gate-worthy/Sources |
| ESLint + Prettier | Roslyn analyzers (built-in `CAxxxx` rules) + `.editorconfig` + `dotnet format` | Analyzers run at compile time, not a separate lint pass |
| barrel files (`index.ts`) | namespaces / `global using` | C# has no file-based barrel re-export convention; namespaces group logically, not by re-export file |
| NestJS DI modules | built-in `IServiceCollection` DI container | No separate DI library needed; lifetimes (`Transient`/`Scoped`/`Singleton`) are the NestJS-provider-scope equivalent |
| `ts-pattern` `.exhaustive()` | `switch` expression with no `_` discard, or analyzer warning `CS8509`/`CS8524` | The compiler itself flags non-exhaustive switches over `enum`/sealed hierarchies when there's no default |

```csharp
// Bad: dynamic bypasses the type system entirely, worse than TS `any`
dynamic config = GetConfig();
var port = config.Port; // no compile-time check, breaks silently on typo

// Good: bind to a typed options class at the boundary
public sealed class ServerOptions
{
    public required int Port { get; init; }
    public required string Host { get; init; }
}
```

## Nullability and Type Safety

- **HARD**: Enable `<Nullable>enable</Nullable>` in every `.csproj` and `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` (or at minimum promote `CS8600`-`CS8629` nullable warnings to errors). Without this, NRT annotations are purely cosmetic. [MS Learn: nullable reference types](https://learn.microsoft.com/dotnet/csharp/nullable-references)
- **HARD**: Never use the null-forgiving operator `!` to silence a warning -- it is the exact analogue of TS's banned `!`. Handle the `null` case explicitly (`?.`, pattern match, guard clause, or throw with context).
- Mark non-nullable members `required` (C# 11+) instead of giving them a dummy default -- forces callers to set them, the NRT equivalent of a TS required field.
- Avoid `dynamic` outside of narrow interop scenarios (COM, reflection-heavy serialization). It disables the type checker entirely, worse than `any` because it also defers member resolution to runtime.
- Prefer pattern matching over `as`: `as` silently yields `null` on mismatch, which just relocates the null-check problem instead of removing it.
- Treat compiler nullable warnings as a type error, same severity as a TS `strict` violation -- don't `#pragma warning disable` them away (see Gate-worthy rules).

```csharp
// Bad: null-forgiving operator lies to the compiler, exactly like TS `!`
public string GetDisplayName(User? user)
{
    return user!.Name; // NullReferenceException waiting to happen
}

// Bad: `as` cast swallows the failure case
var admin = user as AdminUser;
Process(admin.Permissions); // admin may be null here, compiler won't warn without NRT discipline

// Good: pattern match handles both paths explicitly
public string GetDisplayName(User? user) =>
    user is { Name.Length: > 0 } u ? u.Name : "unknown";

if (user is AdminUser admin)
{
    Process(admin.Permissions);
}
```

## Records, Immutability, Strongly-Typed IDs

- Use `record` (not `class`) for DTOs, value objects, and events -- gives you value-based equality and a copy-with (`with`) expression for free, the C# equivalent of a TS `readonly` object literal.
- Use `record struct` for small, frequently-allocated value objects (money amounts, coordinates) to avoid heap allocation -- a struct-vs-class tradeoff that doesn't exist in TS.
- Model branded/newtype IDs as a `readonly record struct` wrapping the primitive, not a raw `Guid`/`int`. This is the direct equivalent of the TS branded-type pattern and prevents `UserId`/`OrderId` argument swaps at compile time.
- Default to `init`-only properties; only use mutable setters when a framework (EF Core change tracking, model binding) genuinely requires them.
- Favor immutable collections (`IReadOnlyList<T>`, `ImmutableArray<T>`) on public APIs; never expose a mutable `List<T>` field directly.

```csharp
// Bad: primitive obsession -- UserId and OrderId are both just Guid, swappable by mistake
public Order GetOrder(Guid userId, Guid orderId) { /* ... */ }
GetOrder(orderId, userId); // compiles, wrong at runtime

// Good: branded ID via record struct, equivalent to TS `type UserId = string & { __brand: "UserId" }`
public readonly record struct UserId(Guid Value);
public readonly record struct OrderId(Guid Value);

public Order GetOrder(UserId userId, OrderId orderId) { /* ... */ }
GetOrder(orderId, userId); // compile error -- types don't match

// Immutable DTO with copy-with semantics
public sealed record OrderSummary(OrderId Id, decimal Total, OrderStatus Status)
{
    public OrderSummary MarkPaid() => this with { Status = OrderStatus.Paid };
}
```

## Types Born Valid (Smart Constructors)

- The C# equivalent of a TS branded type: a `readonly record struct` with a private constructor and a static `Parse` that returns `ErrorOr<T>`. After `Parse`, the value is valid everywhere; nobody re-validates.
- Smell this replaces: the same `X(raw) ?? throw new ...` guard copied in several methods. The copies drift (one forgets a rule) and each throw is a business error disguised as an exception. The gate warns on two or more copies in a file.
- `Parse` is pure and total: every input maps to a value or a named error. No I/O inside.

```csharp
// Bad: the same guard copied, each throw is a business error disguised as exception
var mobile = NationalMobile(cmd.Phone) ?? throw new InvalidOperationException("telefone inválido");
// ... another method
var typed = NationalMobile(cmd.TypedPhone) ?? throw new InvalidOperationException("telefone inválido");

// Good: one type, validated once
public readonly record struct BrazilianMobile
{
    public string Digits { get; }
    private BrazilianMobile(string digits) => Digits = digits;

    public static ErrorOr<BrazilianMobile> Parse(string? raw) =>
        DigitsOf(raw) is { Length: 11 } d && d[2] == '9'
            ? new BrazilianMobile(d)
            : Error.Validation("phone.invalid", "Telefone inválido");

    private static string? DigitsOf(string? raw) =>
        raw is null ? null : new string(raw.Where(char.IsDigit).ToArray());
}

// Callers compose instead of re-checking
ErrorOr<LoginResult> result = BrazilianMobile.Parse(cmd.Phone).ThenAsync(phone => _login.Start(phone, ct));
```

## Errors: Exceptions vs Result, ProblemDetails

- Use exceptions for unexpected/system failures (DB unreachable, bug, violated invariant); use a result type for expected business outcomes (wrong OTP code, quota exceeded, subscription already cancelled) -- same split as the TS skill's Result/Either guidance.
- **Familhão standard: `ErrorOr`** ([github.com/error-or/error-or](https://github.com/error-or/error-or)). It is already the result type in 10 services (`accounts_service`, `payments_service`, `notifications_service`...). Don't introduce `OneOf`, `FluentResults` or a hand-rolled `Result` next to it. BFFs don't use it yet: new business flows there start with `ErrorOr`, legacy is not refactored in bulk.
- Business errors are named, static and typed (`Error.Validation`, `Error.NotFound`, `Error.Conflict`...), declared once per feature (`OtpErrors.Invalid`). The `ErrorType` decides the HTTP status in one mapping at the edge, so an expected error never becomes a 500. This is exactly the OD-252 bug: wrong SMS code with UTM answered 500.
- Keep the decision pure and the I/O at the edge: a static function returns `ErrorOr<T>` from plain inputs; the handler loads data, calls it, and chains the next step with `Then`/`ThenAsync`.
- **HARD**: Never write `throw ex;` inside a `catch` -- it resets the stack trace to the catch site. Use bare `throw;` to rethrow, preserving the original stack. [MS Learn: exception handling best practices](https://learn.microsoft.com/dotnet/standard/exceptions/best-practices-for-exceptions)
- **HARD**: Never leave a `catch` block empty -- same rule as the TS skill. Log or rethrow, no silent swallow.
- Don't wrap an inner exception's message string into a new exception (`new Exception(ex.Message)`) -- you lose the stack and type. Pass it as `innerException`: `throw new OrderProcessingException("process order 42", ex);`.
- Prefer exception filters (`catch (HttpRequestException ex) when (ex.StatusCode == HttpStatusCode.TooManyRequests)`) over catching broadly and re-branching inside the block -- filters don't unwind the stack if they don't match, which matters for debugging.
- At the API boundary, return RFC 9457 `ProblemDetails`. In .NET 8+, call `builder.Services.AddProblemDetails()` and `app.UseExceptionHandler()`, or implement `IExceptionHandler` for per-exception-type shaping. [MS Learn: handle errors in minimal APIs](https://learn.microsoft.com/aspnet/core/fundamentals/minimal-apis/handle-errors)
- Give errors operation context without "failed to" stacking, same rule as TS: `"create order {orderId}: {cause}"` not `"failed to create order: failed to insert: ..."`.

```csharp
// Bad: resets stack trace, hides where the error actually originated
try { await repository.SaveAsync(order); }
catch (DbException ex) { throw ex; }

// Bad: swallows the error type and inner exception
catch (DbException ex) { throw new Exception(ex.Message); }

// Good: bare throw preserves the stack; inner exception preserved
try { await repository.SaveAsync(order); }
catch (DbException ex)
{
    throw new OrderPersistenceException($"save order {order.Id}", ex);
}

// Expected business outcome with ErrorOr -- not an exception
public static class OtpErrors
{
    public static readonly Error NotFound = Error.NotFound("otp.not_found", "Código não encontrado");
    public static readonly Error Expired  = Error.Validation("otp.expired", "Código expirado");
    public static readonly Error Invalid  = Error.Validation("otp.invalid", "Código inválido");
}

// Pure core: decides from plain inputs, testable without mocks.
public static ErrorOr<Otp> Check(Otp? otp, string typed, DateTimeOffset now) => otp switch
{
    null                       => OtpErrors.NotFound,           // implicit Error -> ErrorOr<Otp>
    { } o when o.Expired(now)  => OtpErrors.Expired,
    { } o when o.Code != typed => OtpErrors.Invalid,
    { } o                      => o,                            // implicit Otp -> ErrorOr<Otp>
};

// Shell: I/O, then chain.
public async Task<ErrorOr<LoginResult>> Validate(OtpCommand cmd, CancellationToken ct)
{
    Otp? otp = await _repo.Find(cmd.Phone, ct);
    return await Check(otp, cmd.Code, _clock.GetUtcNow()).ThenAsync(valid => _iam.Login(valid, ct));
}

// Edge: one mapping from ErrorType to HTTP. ErrorOr has no built-in ProblemDetails helper.
public static IResult ToHttp(List<Error> errors) => errors[0].Type switch
{
    ErrorType.Validation   => Results.ValidationProblem(errors.ToDictionary(e => e.Code, e => new[] { e.Description })),
    ErrorType.NotFound     => Results.Problem(errors[0].Description, statusCode: 404),
    ErrorType.Conflict     => Results.Problem(errors[0].Description, statusCode: 409),
    ErrorType.Unauthorized => Results.Problem(errors[0].Description, statusCode: 401),
    ErrorType.Forbidden    => Results.Problem(errors[0].Description, statusCode: 403),
    _                      => Results.Problem(statusCode: 500),
};

// result.Match(Results.Ok, ToHttp)
```

## Async: All the Way, Cancellation, Starvation Under Spikes

- **HARD**: Never block on async code with `.Result`, `.Wait()`, or `.GetAwaiter().GetResult()` -- this is "sync over async" and is the single most common cause of ASP.NET Core thread-pool starvation under load. David Fowler's guidance: "doing so could cause a thread-pool starvation." [AsyncGuidance.md](https://github.com/davidfowl/AspNetCoreDiagnosticScenarios/blob/master/AsyncGuidance.md)
- **HARD**: Never use `async void`, except for event handlers. Fowler: "Use of async void in ASP.NET Core applications is ALWAYS bad. Avoid it, never do it." An exception thrown inside `async void` cannot be caught by the caller's `try/catch` and crashes the process. [AsyncGuidance.md](https://github.com/davidfowl/AspNetCoreDiagnosticScenarios/blob/master/AsyncGuidance.md)
- Once a call chain goes async, keep it async all the way up -- partial async ("async over sync" or vice versa) is often worse than fully synchronous code (same doc).
- `ConfigureAwait(false)`: in ASP.NET Core there is no `SynchronizationContext`, so it has no effect on deadlock avoidance there -- but keep using it in library/shared code (class libraries referenced by multiple hosts, including ones that do have a context, like WPF/WinForms) for portability. Skip it in top-level app/endpoint code where it adds noise with no benefit.
- Propagate `CancellationToken` through every async method signature, all the way to the DB/HTTP call, and honor the ASP.NET Core request-aborted token (`HttpContext.RequestAborted`) bound automatically to minimal-API/controller action parameters.
- `ValueTask<T>` caveat: only await it once, never store it to await twice or share it across concurrent awaits, and don't call `.Result`/`.GetAwaiter().GetResult()` on it either -- it can wrap a pooled backing object that gets reused after the first await completes. Default to `Task<T>` unless you've measured an allocation hot path.
- Under traffic spikes (this team's BFFs see up to 40x traffic in 5 minutes): the thread pool grows slowly (by design, to avoid oversubscription) -- a burst of blocking calls starves it before it can grow. Audit for sync-over-async anywhere in the hot path before a spike exposes it; `Environment.ProcessorCount`-scaled thread injection cannot keep up with a step function in load. Consider `ThreadPool.SetMinThreads` only as a stopgap, never as the fix -- the fix is removing blocking calls.
- Bounded parallelism: use `Parallel.ForEachAsync(items, options, body)` with an explicit `MaxDegreeOfParallelism`, or a `SemaphoreSlim` around `Task.WhenAll`. Never fire unbounded `Task.WhenAll` over an externally-sized collection -- the N-items-unbounded-parallelism trap is identical to TS's unbounded `Promise.all`.

```csharp
// Bad: sync-over-async, starves the thread pool under load
public OrderDto GetOrder(Guid id)
{
    var order = _repository.GetByIdAsync(id).GetAwaiter().GetResult();
    return Map(order);
}

// Bad: async void -- exception here crashes the process, not caught by caller
public async void OnOrderCreated(Order order)
{
    await _notifier.SendAsync(order);
}

// Good: async all the way, token propagated, bounded parallelism
public async Task<OrderDto> GetOrderAsync(Guid id, CancellationToken ct)
{
    var order = await _repository.GetByIdAsync(id, ct);
    return Map(order);
}

public async Task ProcessAllAsync(IReadOnlyList<Order> orders, CancellationToken ct)
{
    var options = new ParallelOptions { MaxDegreeOfParallelism = 8, CancellationToken = ct };
    await Parallel.ForEachAsync(orders, options, async (order, token) =>
    {
        await _processor.ProcessAsync(order, token);
    });
}
```

## HttpClient: Typed Clients and Resilience

- **HARD**: Never `new HttpClient()` per call/request -- it exhausts sockets under load (each instance holds its own connection pool, and disposing it doesn't release the TIME_WAIT sockets fast enough). Always go through `IHttpClientFactory`.
- Register typed clients (`AddHttpClient<TClient>()`) so each named client has its own configured `BaseAddress`, headers, and resilience pipeline, instead of configuring a shared ambient `HttpClient`.
- Set an explicit `Timeout` on every registration -- never trust the default (100s) under a BFF that must fail fast during a traffic spike.
- Use `Microsoft.Extensions.Http.Resilience` (built on Polly v8's `Polly.Core`), the .NET 8+ successor to the older `Microsoft.Extensions.Http.Polly`: call `AddStandardResilienceHandler()` on the `IHttpClientBuilder` for a sane default pipeline (retry, circuit breaker, timeout), or `AddResilienceHandler()` for a custom one. [MS Learn: Build resilient HTTP apps](https://learn.microsoft.com/dotnet/core/resilience/http-resilience)
- Under a sudden 40x spike, a naive retry policy amplifies load on an already-struggling downstream -- make sure the circuit breaker is configured (it is, by default, in `AddStandardResilienceHandler`) and don't raise retry counts as a reflex fix.

```csharp
// Bad: new HttpClient per call -- socket exhaustion under load
public async Task<Order> GetOrderAsync(Guid id)
{
    using var client = new HttpClient();
    return await client.GetFromJsonAsync<Order>($"/orders/{id}");
}

// Good: typed client via factory, explicit timeout, standard resilience pipeline
builder.Services.AddHttpClient<OrdersApiClient>(client =>
{
    client.BaseAddress = new Uri("https://orders.internal");
    client.Timeout = TimeSpan.FromSeconds(5);
})
.AddStandardResilienceHandler();

public sealed class OrdersApiClient(HttpClient httpClient)
{
    public Task<Order?> GetOrderAsync(Guid id, CancellationToken ct) =>
        httpClient.GetFromJsonAsync<Order>($"/orders/{id}", ct);
}
```

## Configuration: Options Pattern

- Bind configuration to a typed options class, never read `IConfiguration["Key"]` strings scattered through business code -- this is the Options pattern, the equivalent of a typed env schema.
- **`IOptions<T>`**: singleton, snapshot taken once at first access, never changes -- use for config that is truly static for the process lifetime.
- **`IOptionsSnapshot<T>`**: scoped, recomputed per scope (per HTTP request) -- do not inject it into a singleton/background service, it either throws or silently serves a stale value depending on setup.
- **`IOptionsMonitor<T>`**: singleton, exposes `.CurrentValue` and `.OnChange(...)` for live reload -- use in singletons/`BackgroundService`s that must react to config changes without a restart.
- **HARD**: Call `.ValidateDataAnnotations().ValidateOnStart()` (or an `IValidateOptions<T>`) on every options registration -- without `ValidateOnStart()`, a bad config value fails lazily on first access deep in a request instead of failing the boot. [MS Learn: options validation](https://learn.microsoft.com/dotnet/core/extensions/options)
- Audit for dead config keys periodically -- an unused `appsettings.json` key or env var is the config equivalent of dead code and silently rots.

```csharp
// Bad: stringly-typed config read scattered through business logic
var timeout = int.Parse(configuration["Orders:TimeoutSeconds"] ?? "30");

// Good: typed, validated-on-start options class
public sealed class OrdersOptions
{
    public const string SectionName = "Orders";

    [Range(1, 120)]
    public int TimeoutSeconds { get; init; } = 30;
}

builder.Services
    .AddOptions<OrdersOptions>()
    .Bind(builder.Configuration.GetSection(OrdersOptions.SectionName))
    .ValidateDataAnnotations()
    .ValidateOnStart();

public sealed class OrdersService(IOptionsMonitor<OrdersOptions> options)
{
    public TimeSpan Timeout => TimeSpan.FromSeconds(options.CurrentValue.TimeoutSeconds);
}
```

## DI Lifetimes and Captive Dependencies

- Three lifetimes: `Transient` (new instance every resolve), `Scoped` (one per request/scope), `Singleton` (one per app lifetime) -- there's no NestJS-style `REQUEST`-scope provider syntax, but `Scoped` is the same concept.
- **Captive dependency**: injecting a `Scoped` or `Transient` service into a `Singleton` captures it for the app's lifetime -- it silently stops being per-request (e.g., a `DbContext` captured into a singleton leaks connections and serves stale/shared state across requests). The DI container will throw at startup only if you call `ValidateScopes = true` on the host builder -- enable that in every environment, not just locally.
- If a singleton genuinely needs scoped data, inject `IServiceScopeFactory` and create an explicit scope per unit of work instead of injecting the scoped service directly.
- `IHttpClientFactory`-produced typed clients are themselves safe to inject at any lifetime; the factory manages the underlying handler pooling.

```csharp
// Bad: captive dependency -- DbContext (Scoped) injected into a Singleton
public sealed class OrderCache(AppDbContext dbContext) // Singleton registration
{
    // dbContext is captured forever -- first request's context serves every later caller
}

// Good: resolve scoped service per unit of work via a scope factory
public sealed class OrderCache(IServiceScopeFactory scopeFactory)
{
    public async Task RefreshAsync(CancellationToken ct)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        // use dbContext only within this scope's lifetime
    }
}
```

## LINQ and Functional Style

- Write pure static methods for business rules, same Functional Core / Imperative Shell split as the TS/FP skill -- LINQ's `.Select`/`.Where`/`.Aggregate` are the direct equivalents of `.map`/`.filter`/`.reduce`.
- **HARD**: Never enumerate an `IEnumerable<T>` built from a query/DB source twice without materializing it (`.ToList()`/`.ToArray()`) first -- each enumeration can re-run the underlying query (multiple-enumeration bug), the LINQ equivalent of accidentally re-fetching.
- Prefer `IReadOnlyList<T>`/`IReadOnlyCollection<T>` as return types once materialized, not a raw `IEnumerable<T>` that hides whether it's lazy or already in memory.
- Beware LINQ-to-Objects allocation overhead (iterator state machines, closures for captured variables) in hot paths processing large in-memory collections -- a plain `for` loop can be measurably faster there; profile before swapping, don't default to it.
- Avoid chaining many `.Where().Select()` calls that each allocate an iterator wrapper when a single loop body would be clearer and faster for a hot path; for everyday code the declarative chain is still the right default (same KISS tradeoff as TS).

```csharp
// Bad: query enumerated twice -- runs two round-trips against the DB
var query = dbContext.Orders.Where(o => o.Status == OrderStatus.Pending);
var count = query.Count();        // 1st execution
var first = query.FirstOrDefault(); // 2nd execution, possibly inconsistent with the count

// Good: materialize once, reuse the in-memory result
var pending = await dbContext.Orders
    .Where(o => o.Status == OrderStatus.Pending)
    .ToListAsync(ct);
var count = pending.Count;
var first = pending.FirstOrDefault();

// Pure static function for business logic, no I/O
public static decimal CalculateDiscount(IReadOnlyList<OrderLine> lines, CustomerTier tier) =>
    lines.Sum(line => line.UnitPrice * line.Quantity) * DiscountRate(tier);
```

## Rule Tables Instead of `if (...) list.Add(...)` Chains

- A list built by a chain of `if (cond) list.Add(name)` is a strategy map in disguise. Write it as data: a static table of `(Name, Predicate)` filtered with LINQ. A new rule is one line; each rule is testable alone; the function mutates nothing.
- The gate warns at three or more `if (...) x.Add(...)` on the same list (real case: request signals in `bff_onboarding`).

```csharp
// Bad: every new rule edits the middle of the function
var signals = new List<string>();
if (string.IsNullOrEmpty(h.SecFetchSite)) signals.Add("no_fetch_metadata");
if (h.UserAgent.Contains("iPhone OS 17_2")) signals.Add("known_bot_ua");
if (!h.AcceptLanguage.StartsWith("pt")) signals.Add("foreign_language");
return signals;

// Good: rules are data, the function is a pure query
private static readonly (string Name, Func<RequestHeaders, bool> Matches)[] Rules =
[
    ("no_fetch_metadata", h => string.IsNullOrEmpty(h.SecFetchSite)),
    ("known_bot_ua",      h => h.UserAgent.Contains("iPhone OS 17_2")),
    ("foreign_language",  h => !h.AcceptLanguage.StartsWith("pt")),
];

public static IReadOnlyList<string> SignalsOf(RequestHeaders h) =>
    Rules.Where(r => r.Matches(h)).Select(r => r.Name).ToList();
```

## Logging: Structured, No String Interpolation

- **HARD**: Never use string interpolation in a log call (`_logger.LogInformation($"Order {id} created")`) -- it defeats structured logging (the value becomes an unsearchable blob) and allocates the string even when the log level is disabled. Use message templates: `_logger.LogInformation("Order {OrderId} created", id)`.
- Placeholder names (`{OrderId}`) become structured property names in the log sink (same contract as the TS skill's `requestId`/`userId`/`operation` JSON fields) -- PascalCase them.
- For hot paths, use the `[LoggerMessage]` source generator (.NET 6+) instead of the `ILogger` extension methods -- it avoids boxing value-type arguments and parses the template once at compile time instead of per call. [MS Learn: compile-time logging source generation](https://learn.microsoft.com/dotnet/core/extensions/logger-message-generator)
- Same log-level contract as the TS skill: ERROR = pages someone, WARN = investigate eventually, INFO = business event, DEBUG = dev context. Never log PII, tokens, or passwords.

```csharp
// Bad: string interpolation -- unstructured, allocates even when disabled, unsearchable
_logger.LogInformation($"Order {order.Id} created for user {order.UserId}");

// Good: message template, structured properties
_logger.LogInformation("Order {OrderId} created for user {UserId}", order.Id, order.UserId);

// Good: source-generated logging for a hot path
public static partial class OrderLogs
{
    [LoggerMessage(Level = LogLevel.Information, Message = "Order {OrderId} created for user {UserId}")]
    public static partial void OrderCreated(this ILogger logger, Guid orderId, Guid userId);
}
// call site: logger.OrderCreated(order.Id, order.UserId);
```

## Testing

- xUnit is the de facto default for new .NET projects (MSTest/NUnit are valid alternatives, pick one per repo and stay consistent).
- FluentAssertions went to a non-commercial-only license starting v8 (Jan 2025, Xceed Community License) -- new projects should use Shouldly (BSD-3) or the Apache-2.0 fork AwesomeAssertions instead; don't add a new FluentAssertions dependency to a commercial codebase. [InfoQ: Fluent Assertions v8 license](https://www.infoq.com/news/2025/01/fluent-assertions-v8-license)
- `WebApplicationFactory<TEntryPoint>` for integration tests that spin up the real ASP.NET Core pipeline in-memory -- same spirit as NestJS's `Test.createTestingModule` but against the real HTTP pipeline.
- Testcontainers for a real database/broker in integration tests, zero shared state -- identical rationale to the TS skill.
- Use `TimeProvider` (built into the BCL since .NET 8) instead of calling `DateTime.Now`/`DateTime.UtcNow` directly in business logic; inject it and substitute `Microsoft.Extensions.TimeProvider.Testing`'s `FakeTimeProvider` in tests for deterministic time -- the C# equivalent of injecting a fake clock in the FP skill. [MS Learn: TimeProvider overview](https://learn.microsoft.com/dotnet/standard/datetime/timeprovider-overview)
- **HARD**: Never use `Thread.Sleep` in a test to wait for async work -- it's slow and flaky. Await the actual task, or advance a `FakeTimeProvider`.
- Test naming and location follow the same rules as the TS skill: 3rd-person verb describing behavior, no "should" (`CreatesOrderWithValidCart`, `RejectsExpiredCard`); colocate the test file next to the source it tests.
- Table-driven tests via xUnit's `[Theory]` + `[InlineData]`/`[MemberData]`, same purpose as `it.each`.

```csharp
// Bad: real clock makes the test flaky/non-deterministic
[Fact]
public void ExpiresAfter24Hours()
{
    var token = CreateToken();
    Thread.Sleep(TimeSpan.FromHours(24)); // never do this
    Assert.True(token.IsExpired);
}

// Good: injected TimeProvider, deterministic
[Fact]
public void ExpiresAfter24Hours()
{
    var timeProvider = new FakeTimeProvider(DateTimeOffset.Parse("2026-01-01T00:00:00Z"));
    var token = TokenFactory.Create(timeProvider);

    timeProvider.Advance(TimeSpan.FromHours(24));

    Assert.True(token.IsExpired);
}

// Table-driven test
[Theory]
[InlineData("valid@email.com", true)]
[InlineData("no-at-sign", false)]
[InlineData("", false)]
public void ValidatesEmail(string input, bool expected)
{
    Assert.Equal(expected, EmailValidator.IsValid(input));
}
```

## Performance Basics Under Load

- Avoid unnecessary allocations in hot paths: prefer `Span<T>`/`ReadOnlySpan<T>` for slicing strings/arrays without copying, but only once profiling shows the allocation matters -- premature `Span` use adds real complexity (ref structs can't be stored in fields, can't cross `await`) for no measured gain, same YAGNI tradeoff as everywhere else.
- Never do synchronous I/O (`File.ReadAllText`, a blocking DB call, `Console.ReadLine`) on a request-handling thread -- it ties up a thread-pool thread for the duration, compounding the starvation risk described in Async above.
- Avoid `string` concatenation in loops; use `StringBuilder` or `string.Join` -- `string`'s immutability means every `+=` allocates a new string.
- Avoid boxing value types (passing a `struct` where `object`/an interface is expected) in hot paths -- it allocates on the heap for something that should be stack-only.
- Prefer `IAsyncEnumerable<T>` with `await foreach` for streaming large result sets instead of materializing the whole collection, when the consumer can process incrementally.

## Tooling

- Enable the built-in Roslyn analyzers (`CAxxxx` rule set) and `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` in every `.csproj` -- these are the analyzer-level equivalent of ESLint, built into the compiler, no separate install.
- Commit a repo-root `.editorconfig` for formatting/style rules (`dotnet_diagnostic.*`, naming conventions, `csharp_*` style rules) -- the C# equivalent of `.prettierrc`/`eslintrc`.
- Run `dotnet format` in CI to fail the build on formatting drift, same role as a Prettier check.
- `dotnet build -warnaserror` (or the project-level setting above) as a CI gate -- don't let nullable/analyzer warnings merge silently.

## Gate-worthy rules

Mechanical, regex-detectable rules a diff-based gate can flag, beyond what's already covered above:

| Pattern | Why | Severity |
|---|---|---|
| `async void` (outside event handlers) | Exceptions escape unhandled, crashes the process | FALHOU |
| `.GetAwaiter().GetResult()` / `.Wait()` / `.Result` on a `Task` | Sync-over-async, thread-pool starvation under load | FALHOU |
| `catch` block with empty body (`catch { }` or `catch (Exception) { }` with no statements) | Silently swallows errors | FALHOU |
| Method name starting with `Get`/`Find`/`Is`/`Has` that also mutates state (CQS violation by name) | Query doing a command's job, surprising callers | ATENCAO |
| `new HttpClient()` inline (not via `IHttpClientFactory`/DI) | Socket exhaustion under load | FALHOU |
| Null-forgiving operator `!` | Silences a real nullable warning instead of handling it | ATENCAO |
| `dynamic` keyword | Disables the type system and member-resolution checks | ATENCAO |
| `DateTime.Now` / `DateTime.UtcNow` called directly in business logic (not via `TimeProvider`) | Untestable, non-deterministic | ATENCAO |
| `static` mutable field (non-`readonly`, non-const) | Hidden global state, race conditions | FALHOU |
| JWT decoded/read (e.g., `JwtSecurityTokenHandler().ReadJwtToken(...)`) without a corresponding `ValidateToken(...)` call | Reads claims from an unverified token -- forged-token risk | FALHOU |
| I/O call (DB query, HTTP call, file access) inside a `for`/`foreach` loop body | N+1 query pattern | ATENCAO |
| `Console.WriteLine` in non-CLI application code | Bypasses structured logging/observability pipeline | ATENCAO |
| `throw ex;` (rethrowing a caught exception by name instead of bare `throw;`) | Resets the stack trace, hides the real origin | FALHOU |
| `new SomeException(ex.Message)` (wrapping only the message string, dropping `ex` as inner exception) | Loses stack trace and original exception type | ATENCAO |
| `#pragma warning disable` without a matching `#pragma warning restore` and a comment explaining why | Silences warnings repo-wide instead of at the one justified call site | ATENCAO |

## Sources

- [AsyncGuidance.md -- davidfowl/AspNetCoreDiagnosticScenarios](https://github.com/davidfowl/AspNetCoreDiagnosticScenarios/blob/master/AsyncGuidance.md)
- [Nullable reference types -- Microsoft Learn](https://learn.microsoft.com/dotnet/csharp/nullable-references)
- [Best practices for exceptions -- Microsoft Learn](https://learn.microsoft.com/dotnet/standard/exceptions/best-practices-for-exceptions)
- [Handle errors in minimal API apps -- Microsoft Learn](https://learn.microsoft.com/aspnet/core/fundamentals/minimal-apis/handle-errors)
- [Build resilient HTTP apps: key development patterns -- Microsoft Learn](https://learn.microsoft.com/dotnet/core/resilience/http-resilience)
- [Building resilient cloud services with .NET 8 -- .NET Blog](https://devblogs.microsoft.com/dotnet/building-resilient-cloud-services-with-dotnet-8/)
- [Options pattern in .NET -- Microsoft Learn](https://learn.microsoft.com/dotnet/core/extensions/options)
- [Compile-time logging source generation -- Microsoft Learn](https://learn.microsoft.com/dotnet/core/extensions/logger-message-generator)
- [High-performance logging -- Microsoft Learn](https://learn.microsoft.com/dotnet/core/extensions/logging/high-performance-logging)
- [Parallel.ForEachAsync Method -- Microsoft Learn](https://learn.microsoft.com/dotnet/api/system.threading.tasks.parallel.foreachasync)
- [Parallel.ForEachAsync in .NET 6 -- Scott Hanselman](https://www.hanselman.com/blog/parallelforeachasync-in-net-6)
- [TimeProvider overview -- Microsoft Learn](https://learn.microsoft.com/dotnet/standard/datetime/timeprovider-overview)
- [Avoiding flaky tests with TimeProvider and ITimer -- Andrew Lock](https://andrewlock.net/exploring-the-dotnet-8-preview-avoiding-flaky-tests-with-timeprovider-and-itimer)
- [Fluent Assertions v8 license change -- InfoQ](https://www.infoq.com/news/2025/01/fluent-assertions-v8-license)
