---
name: fastify
description: Node.js backend standards with Fastify in functional style, using Effect-TS for business flows. Default for every NEW Node service (API, webhook, gateway, BFF, queue consumer). Use when writing Fastify routes, plugins, Effect programs and layers, service wiring, data access, messaging consumers, or outbound HTTP in Node. NestJS is only for services that already use it.
user_invocable: true
---

# Fastify Standards (Functional Style)

New Node services are Fastify, written with functions and Effect-TS. No object-oriented classes, no decorators, no DI container.

## When This Applies

- New Node + TypeScript service: API, webhook, gateway, BFF, queue consumer -> Fastify
- Existing NestJS service -> keep NestJS, use the `nestjs` skill
- Express -> legacy only, never in a new project
- Network/infra/CLI/worker with footprint needs -> Go. No GC, untrusted input, WASM -> Rust
- .NET is legacy: maintain and fix, never start a new service in it

## Functional Style

- A route is a function. A feature exposes a function that receives its dependencies and returns handlers
- Dependencies come in as parameters (a plain object of functions), not from a container
- Business rules are pure functions: input -> output, no database, no clock, no network inside
- Side effects live at the edges: route, repository function, publisher (Functional Core / Imperative Shell)
- Expected errors are values: the error channel of an `Effect`, or `Result` in a service without Effect. Exceptions are for bugs and infrastructure failure
- With Effect-TS (next section), the deps object below becomes a `Layer` and `Result` becomes the error channel. The shape of the code is the same

```typescript
type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

type Deps = {
  readonly findOrder: (id: string) => Promise<Order | null>;
  readonly saveOrder: (order: Order) => Promise<void>;
};

export const cancelOrder =
  (deps: Deps) =>
  async (id: string): Promise<Result<Order, 'NOT_FOUND' | 'ALREADY_SHIPPED'>> => {
    const order = await deps.findOrder(id);
    if (!order) return { ok: false, error: 'NOT_FOUND' };

    const decision = decideCancel(order); // pure
    if (!decision.ok) return decision;

    await deps.saveOrder(decision.value);
    return decision;
  };
```

## Effect-TS

Effect-TS is the functional toolkit for Fastify services. A business flow is an `Effect<Success, Error, Requirements>`: the error type and the dependencies are in the signature, checked by the compiler.

- **Errors**: tagged errors with `Data.TaggedError`. Expected failures live in the error channel, never thrown. Recover with `Effect.catchTag`
- **Dependencies**: services declared with `Context.Service` and provided with `Layer`. This replaces passing a deps object by hand and replaces any DI container
- **Composition**: `Effect.gen` with `yield*`. Pure decisions stay plain functions and are called from inside the effect
- **Edge**: the Fastify handler is the only place that runs the effect (`Effect.runPromise` after mapping every tagged error to an HTTP response). Nothing below the handler calls `run*`
- **Promises**: wrap driver and `ky` calls with `Effect.tryPromise`, mapping the rejection to a tagged error
- **Timeout, retry, concurrency**: use the Effect operators (`Effect.timeout`, `Effect.retry` with a `Schedule`, bounded `concurrency` in `Effect.forEach`) instead of hand-rolled loops and `p-limit`
- **Validation**: Zod stays at the HTTP boundary (route schemas via the type provider). Effect `Schema` is fine for decoding inside Effect code. Never two validators for the same data
- **Tests**: swap a `Layer` for an in-memory one. No mocking library needed for your own services
- Tagged error classes and service classes are type-level tags required by Effect, not object-oriented design: they are the allowed exception to "no classes"
- Effect v4 renamed APIs from v3 (for example `Context.Service` replaces `Context.Tag` and `Effect.Service`). Check the docs of the installed version before writing code
- A tiny service with one or two routes and no real flow may stay on plain functions and `Result`. Do not mix both styles inside the same service

```typescript
import { Context, Data, Effect, Layer } from 'effect';

class OrderNotFound extends Data.TaggedError('OrderNotFound')<{
  readonly id: string;
}> {}

class AlreadyShipped extends Data.TaggedError('AlreadyShipped')<{
  readonly id: string;
}> {}

class Orders extends Context.Service<Orders>()('Orders', {
  make: Effect.succeed({
    find: (id: string) => findOrderInDatabase(id), // Effect<Order | null>
    save: (order: Order) => saveOrderInDatabase(order), // Effect<void>
  }),
}) {
  static readonly layer = Layer.effect(this, this.make);
}

export const cancelOrder = (id: string) =>
  Effect.gen(function* () {
    const orders = yield* Orders;
    const order = yield* orders.find(id);
    if (!order) return yield* new OrderNotFound({ id });
    if (order.status === 'SHIPPED') return yield* new AlreadyShipped({ id });

    const cancelled = cancel(order); // pure
    yield* orders.save(cancelled);
    return cancelled;
  });

// route: the only place that runs the effect
app.post('/v1/orders/:id/cancel', async (request, reply) =>
  Effect.runPromise(
    cancelOrder(request.params.id).pipe(
      Effect.catchTag('OrderNotFound', () =>
        Effect.succeed(reply.code(404).send({ code: 'ORDER_NOT_FOUND' })),
      ),
      Effect.catchTag('AlreadyShipped', () =>
        Effect.succeed(reply.code(409).send({ code: 'ALREADY_SHIPPED' })),
      ),
      Effect.provide(Orders.layer),
    ),
  ),
);
```

## Service Architecture

Chosen per service, by what the service does. Two main options:

- **Vertical Slice**: many independent use cases (business API, CRUD, BFF, webhook). One folder per use case
- **Hexagonal**: rich domain, several inputs (HTTP, queue, scheduler) or outputs that change (database, queue, partner). In functional style a port is a function type and an adapter is the function that implements it
- They combine: slices outside, ports only where a real swap exists
- Never hexagonal for simple CRUD, never one architecture for every service

## Fastify

- One plugin per feature, registered with a prefix. Cross-cutting resources use `fastify-plugin`
- Schemas with Zod via `fastify-type-provider-zod`: validates input, serializes output, types the handler
- Always define the `response` schema: it limits what leaves and prevents leaking internal fields
- Separate the function that BUILDS the app from the one that LISTENS. Tests import only the first
- Listen on `0.0.0.0` inside containers
- `requestIdHeader` only behind a gateway that generates the id

```typescript
app.withTypeProvider<ZodTypeProvider>().post(
  '/v1/orders/:id/cancel',
  { schema: { params: z.object({ id: z.string().uuid() }), response: { 200: orderSchema } } },
  async (request, reply) => {
    const result = await cancel(request.params.id);
    if (!result.ok) return reply.code(STATUS[result.error]).send({ code: result.error });
    return result.value;
  },
);
```

- Map error -> HTTP status with an exhaustive `Record` checked by `satisfies`

## Boundary and Config

- Parse, don't validate: Zod on body, query, params, env, and every external API response. Trust types inside
- Env validated at boot with a schema. Missing variable kills the process immediately
- Never spread `req.body` into a database operation: explicit allowlist of fields

## Outbound HTTP: ky

- `ky` is the HTTP client, front and back. One configured instance per destination
- Declare `baseUrl`, `timeout` and `retry` on the instance. Validate the response with `.json(schema)`
- No Axios (also a supply-chain decision: its npm maintainer account was compromised in March 2026), no raw `fetch` scattered around
- ky v2: `prefixUrl` no longer exists, use `baseUrl`

```typescript
export const billing = ky.create({
  baseUrl: env.BILLING_URL,
  timeout: 5_000,
  retry: { limit: 2 },
});
const invoice = await billing.get(`invoices/${id}`).json(invoiceSchema);
```

## Data Access

- Relational is the default for new data: PostgreSQL with the `pg` driver
- MongoDB (official `mongodb` driver) for data already there and for true document-shaped data
- Driver directly, no ORM and no ODM: parameterized SQL or direct queries, validated with Zod on the way in and out. The type comes from the schema, not from a model class
- One client per process with a bounded pool. Never a client per request
- Every list query has a limit and cursor pagination. No N+1: batch with `IN` / `$in`
- Timeout on every query (`statement_timeout`, `maxTimeMS`)
- Atomic updates (`$inc`, conditional update) instead of read-modify-write
- Writes are idempotent: upsert, idempotency key with a unique index, SET over INCREMENT
- Short transactions, no external call inside
- Database + queue in the same operation -> outbox, never dual write

## Messaging

- RabbitMQ (`amqplib`) for work queues and commands, Kafka (`@confluentinc/kafka-javascript`) for event streams, SQS (`@aws-sdk/client-sqs`) when the service already lives on AWS
- Manual ack / manual commit AFTER processing. Never auto-ack
- Every consumer is idempotent: the same message arrives twice
- Bounded prefetch / bounded concurrency (`p-limit`). Never unbounded `Promise.all`
- Dead-letter destination for poison messages, with a delivery limit

## Logging

- pino (built into Fastify), JSON, one line per event, `redact` for secrets. Use `request.log`
- ERROR only for real errors: something broke and someone has to act. Validation failure, 404, 401/403 and refused business rules are NOT errors
- Log once, at the edge (global error handler, consumer, job). Inner layers do not log and rethrow
- Error line carries `requestId`, `operation`, `outcome` and an `error` block (`type`, `code`, `message`, `stack`, `cause`)
- Serialize errors with `pino.stdSerializers.errWithCause` on the `error` key
- The client receives a code and the `requestId`, never the internal message
- Never log PII, tokens or passwords

## Shutdown and Health

- SIGTERM: readiness starts failing -> stop accepting -> drain in-flight -> close pools and consumers -> exit 0
- `close-with-grace` wraps the sequence with a deadline
- Liveness checks only the process. Readiness checks dependencies. Never put the database in liveness

## Resilience

- Explicit timeout on every external call. Never trust library defaults
- Retry only idempotent, transient failures, with backoff and jitter
- Propagate cancellation with `AbortSignal` from the request to whoever does I/O
- In production, fix forward: correct and ship again. Rolling back is the exception, for security or payment failures

## Testing

- Vitest. Test file next to the source
- `app.inject()` for HTTP without opening a port
- Testcontainers for the real database and broker. Never mock the database
- `fast-check` for business invariants
- Fake what you control (in-memory dependency functions), mock what you don't (external API, clock)

## Tooling

- Biome for lint and format (replaces ESLint + Prettier). `biome ci` in the pipeline
- `strict: true` in tsconfig. No `any`, no `as` to force types, no `!`

## Anti-patterns

- Object-oriented classes, decorators or a DI container in a new Fastify service (Effect tagged errors and services are the exception)
- Calling `Effect.run*` below the route handler, or mixing Effect and hand-rolled `Result` in the same service
- NestJS, Express or .NET for a new service
- Business rule inside the route handler
- ORM/ODM model classes as the domain model
- Axios or raw `fetch` instead of the shared `ky` instance
- Throwing exceptions for expected business errors
- Logging the same failure in every layer, or logging 4xx as ERROR
- `autoAck`, commit before processing, consumer without idempotency
- A new client or connection per request
