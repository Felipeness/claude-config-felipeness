# Functional programming in C# (.NET 8+)

The principles of the main skill, written the way they look in C#. Examples come from the Familhão
repos. The business-error and smart-constructor material also lives in the `csharp` skill; this file
is the FP lens.

Measured in the Familhão C# repos, last 90 days (13/12/2026): records and guard clauses are well
applied, but **expected business errors still go out as exceptions** (247 `throw new` vs 152 result
types in his code; 684 vs 346 in the rest of the team). That is the gap to close first.

## Principle → C# idiom

| Principle | C# idiom | Avoid |
|---|---|---|
| Pure function | `static` method, inputs in, value out, no `_field`, no I/O, no `DateTime.Now` | instance method reading injected services |
| Immutability | `record`, `readonly record struct`, `init`, `with`, `IReadOnlyList<T>`, `ImmutableArray<T>` | `{ get; set; }` on domain types, `List<T>` in public signatures |
| Railway (Result) | `ErrorOr<T>` + `Then` / `ThenAsync` / `FailIf` / `Match` | `throw` for expected outcomes |
| Discriminated union | `abstract record` + `sealed record` cases + `switch` expression (no `_` arm) | `bool` flags, `string` status |
| Parse, don't validate | `readonly record struct X { static ErrorOr<X> Parse(...) }` | the same `?? throw` guard copied around |
| Declarative | LINQ, `switch` expression, rule tables | `foreach` + mutation, `if (...) list.Add(...)` chains |
| CQS | `Get*`/`Find*`/`Is*` never write; commands return `ErrorOr<Success>` or an id | `GetOrCreate` that hides a write (except atomic ops) |
| Functional core / imperative shell | static policy decides, handler does I/O and logs | I/O mixed in the decision |
| Time as input | pass `DateTimeOffset now` (from `TimeProvider`) into the core | `DateTime.Now` inside logic |

## Functional core, imperative shell

Real case done right: `QuotaGuardPolicy.Resolve` in `bff_login` (commits "cap attest attempts
before google and send retry-after" and "reuse attest ip hash key and warn on quota exhaustion").
The policy turns raw settings into a decision with no I/O; a broken config does not throw, it falls
back to `Off` and carries the reason, and the shell decides to log it.

```csharp
// Core (as in bff_login, trimmed): pure, total, no exception for a bad config
public sealed record QuotaGuardState(QuotaGuardMode Mode, string? Problem = null);

public static class QuotaGuardPolicy
{
    private static readonly Dictionary<string, QuotaGuardMode> ModesByName = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Off"] = QuotaGuardMode.Off, ["Monitor"] = QuotaGuardMode.Monitor, ["Enforce"] = QuotaGuardMode.Enforce,
    };

    public static QuotaGuardState Resolve(AttestationSettings settings)
    {
        var name = settings.QuotaGuard.Mode?.Trim();
        if (string.IsNullOrEmpty(name)) return new(QuotaGuardMode.Off);
        if (!ModesByName.TryGetValue(name, out var mode)) return new(QuotaGuardMode.Off, InvalidMode);
        if (mode != QuotaGuardMode.Off && string.IsNullOrEmpty(settings.IpHashKey))
            return new(QuotaGuardMode.Off, MissingHashKey);
        return new(mode);
    }
}

// Shell: reads settings, asks the core, does the side effect
QuotaGuardState state = QuotaGuardPolicy.Resolve(_settings.CurrentValue);
if (state.Problem is { } problem) _logger.LogWarning("attest_quota_guard_off {Problem}", problem);
```

The strategy map (`ModesByName`) instead of a `switch` on strings, the total function (every input
has an answer) and the problem as data instead of an exception are the three habits to copy.

## Railway with ErrorOr

```csharp
// Bad: control flow through exceptions; the signature hides three outcomes
public async Task<Login> Start(string phone, string typed)
{
    var mobile = Mobile(phone) ?? throw new StatusCodeException("telefone inválido");
    if (mobile != Mobile(typed)) throw new StatusCodeException("celular não confere");
    return await _iam.SendCode(mobile);
}

// Good: each step returns ErrorOr; the first error short-circuits the rest
public Task<ErrorOr<Login>> Start(string phone, string typed, CancellationToken ct) =>
    BrazilianMobile.Parse(phone)
        .FailIf(m => BrazilianMobile.Parse(typed) is { IsError: false } t && t.Value != m,
                Error.Validation("phone.mismatch", "Celular não confere"))
        .ThenAsync(m => _iam.SendCode(m, ct));
```

Use exceptions only for what the caller cannot plan for: network down, bug, broken invariant,
cancellation. `ArgumentNullException`, `InvalidOperationException` for impossible states and
`OperationCanceledException` stay exceptions.

## Unions and exhaustive matching

```csharp
public abstract record PaymentState
{
    public sealed record Pending : PaymentState;
    public sealed record Paid(DateTimeOffset At) : PaymentState;
    public sealed record Refused(string Reason) : PaymentState;
}

// No `_` arm: adding a case makes the compiler warn (CS8509) at every switch that missed it.
public static string Label(PaymentState s) => s switch
{
    PaymentState.Pending    => "Aguardando",
    PaymentState.Paid p     => $"Pago em {p.At:dd/MM}",
    PaymentState.Refused r  => $"Recusado: {r.Reason}",
};
```

Turn CS8509 into an error in `.editorconfig` (`dotnet_diagnostic.CS8509.severity = error`) so
"exhaustive" is enforced, not hoped for.

## Immutable updates

```csharp
// Bad: mutating a shared object
order.Status = OrderStatus.Paid;
order.Items.Add(extra);

// Good: a new value; the old one is untouched
Order paid = order with { Status = OrderStatus.Paid, Items = [.. order.Items, extra] };
```

## Declarative instead of accumulation

```csharp
// Bad
var totals = new Dictionary<string, decimal>();
foreach (var p in payments)
{
    if (!p.Approved) continue;
    totals[p.Plan] = totals.GetValueOrDefault(p.Plan) + p.Amount;
}

// Good
IReadOnlyDictionary<string, decimal> totals = payments
    .Where(p => p.Approved)
    .GroupBy(p => p.Plan)
    .ToDictionary(g => g.Key, g => g.Sum(p => p.Amount));
```

When LINQ hurts: hot paths with millions of items per request, or `IQueryable` re-enumerated
(materialize once with `.ToList()`). Measure before trading clarity for speed.

## Idempotency in C#

- Writes keyed by an idempotency key or a natural unique constraint; `upsert` over `insert`.
- A retried command that already happened returns the same success, not an exception. Real case:
  `payments_service` "make reseller cancellation idempotent" replaced a `throw` on an already
  cancelled subscription with an early return of the same response.

## What the tools enforce

| Rule | Where |
|---|---|
| `throw` new in `Domain/`, `Handlers/`, `Usecases/`, `Services/` that is not a programming guard | gate and `csharp-after-edit` hook, ATENCAO |
| same `X(...) ?? throw` twice or more in a file | gate and hook, ATENCAO |
| three or more `if (...) list.Add(...)` on one list | gate and hook, ATENCAO |
| `Get*`/`Find*`/`Is*` writing to db/cache/queue/field | gate and hook, FALHOU |
| static mutable field | gate and hook, ATENCAO |
