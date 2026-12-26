---
name: typescript
description: TypeScript/JavaScript standards for type-safe, maintainable code. Use when writing any TS/JS code including Node.js (Fastify), React, Next.js, and existing NestJS services.
---

# TypeScript/JavaScript Standards

TS-specific rules only. Naming, control flow, errors, concurrency, logging, cache and tests: `code-quality`.

## tsconfig

`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `erasableSyntaxOnly` always on. TS 6+ defaults `types` to `[]`: list what the project needs (`["node"]`).

## Type safety

- HARD: no `any` (use `unknown` + guard) and no `!`
- No `as`: write narrowing. Exceptions: brand constructors and test factories
- `satisfies` to validate and keep inference. `type` over `interface` (interface only for declaration merging)
- Filter nulls with a type predicate (`(x): x is NonNullable<T>`), not a cast
- Let the compiler infer response types. End-to-end type safety: database to API to UI

```typescript
const config = { port: 3000, host: 'localhost' } satisfies ServerConfig;

type UserId = string & { readonly __brand: 'UserId' };
const UserId = (id: string): UserId => {
  if (!isValidUuid(id)) throw new Error(`invalid user id: ${id}`);
  return id as UserId;
};
// Zod: z.uuid().brand<'UserId'>()   Effect: Schema.String.pipe(Schema.brand('UserId'))
```

## Unions, matching, results

- States that cannot coexist are separate union members, discriminated by `_tag` or `type`
- Exhaustive: ts-pattern `.exhaustive()` for nested patterns, `switch` + `assertNever` for simple unions. Never a `default` that swallows cases
- Business errors: `Result`, or `Effect<Success, Error, Requirements>` in Effect code

```typescript
type State =
  | { _tag: 'loading' }
  | { _tag: 'error'; error: AppError }
  | { _tag: 'success'; data: User };

type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

function assertNever(value: never): never {
  throw new Error(`unhandled case: ${JSON.stringify(value)}`);
}
```

## Boundaries (Zod 4 / Effect Schema)

- Parse, don't validate: API input, env, external responses. No re-validation deeper
- Zod 4: `z.email()`, `z.uuid()`, `z.url()` (the `z.string().email()` form is deprecated); format errors with `z.flattenError(error)`
- Effect Schema when you need encode and decode

## Language features

- `as const` objects, never `enum`: `type Status = (typeof Status)[keyof typeof Status]`
- `await using` for cleanup (calls `[Symbol.asyncDispose]`), `using` for sync (`Symbol.dispose`)
- `const` type parameters for literal inference, `NoInfer<T>` to block a site from inferring
- Template literal, mapped and conditional types to keep types DRY
- `Record<string, T>` for dynamic keys; `Map` for frequent adds and deletes
- `readonly` / `ReadonlyArray<T>` on exposed data. Unused vars start with `_` or go away
- `.map/.filter` over loops; `for...of` or generators for early break, accumulated state or large datasets. Profile before optimizing; on a hot path, do not chain `.filter().map()`

## Imports and naming

- Import from the source file. No barrels or re-export index files (except a published package's public API)
- Named exports (default only where the framework requires it: Next.js, Expo Router)
- Extensions under Node native TS execution: import `./file.ts` (`allowImportingTsExtensions` or `rewriteRelativeImportExtensions`). `.js` only when `tsc` output is what runs under `nodenext`
- `camelCase` values, `PascalCase` types, `SNAKE_CAPS` constants, `kebab-case` files
- `users`, not `userList`. No `Manager`/`Helper` suffix. No over-long names. Magic strings and numbers become constants

## Errors and async

- Custom errors extend `Error` with a typed `code`. No constructor parameter properties (`erasableSyntaxOnly` rejects them). Empty `catch` is forbidden (HARD)
- `Promise.all` for independent work, `allSettled` when partial failure is fine
- HARD: `p-limit` (or Effect `concurrency`) for N items; explicit timeout on every external call
- Cancellation: `AbortSignal`; `AbortSignal.timeout(ms)` instead of `setTimeout` + `clearTimeout`

```typescript
class AppError extends Error {
  readonly code: string;
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AppError';
    this.code = code;
  }
}
throw new AppError('USER_CREATE', `create user ${user.id}`, { cause });

const limit = pLimit(5);
await Promise.all(items.map((item) => limit(() => processItem(item))));
```

## Node backend defaults (details: `fastify` skill)

- New service: Fastify, functional, Effect-TS, `Layer`s, no OO classes, no DI container. NestJS only where it already exists (`nestjs` skill); Express only legacy
- Architecture per service: Vertical Slice for many use cases, Hexagonal for a rich domain with several inputs and outputs
- Driver directly, no ORM/ODM: parameterized `pg` or official `mongodb`, Zod in and out, never concatenate values. PostgreSQL by default
- HTTP with `ky` (one instance per destination, `timeout` + `retry`). No Axios, no scattered `fetch`
- `amqplib` for work queues, `@confluentinc/kafka-javascript` for streams, SQS on AWS. Idempotent consumers, ack after processing

## Tests and tooling

- Vitest, `.test.ts` beside the source. `it.each` for tables, `@fast-check/vitest` for invariants, Testcontainers for real databases, zero shared state
- Biome replaces ESLint + Prettier (`biome ci` in the pipeline). Pre-commit hooks for lint, format and dead code
