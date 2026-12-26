---
name: csharp
description: Padrões de C# 14 e .NET 10 para APIs, serviços e testes. Use ao escrever, revisar ou corrigir arquivo .cs, .csproj, .slnx, .editorconfig ou Directory.Build.props, e ao rodar dotnet build, dotnet test, dotnet format ou dotnet ef. Cobre analisadores que viram erro de compilação, var e tipos, Result fechado, switch exaustivo, Minimal API, EF Core, relógio, testes com xUnit e como rodar o check sem verde falso.
---

# C# e .NET

Vale junto com `code-quality`. O `.editorconfig` e o `Directory.Build.props` do repositório mandam sobre esta página.
Regra marcada com um código (CA, CS, MA, RS, IDE) é erro de build com a configuração do fim da página: conserte, não discuta.

## Provar que funciona

```bash
export DOTNET_CLI_UI_LANGUAGE=en
dotnet test <solução> --nologo -v q && dotnet format whitespace . --folder --verify-no-changes
```

- `dotnet test` já compila, roda os analisadores e testa. Build quebrado devolve saída 1.
- Nunca `dotnet build | grep ...; dotnet test --no-build`. O pipe perde o código de saída e o `--no-build` testa a DLL antiga: sai verde com erro de compilação na mesma tela.
- Precisa filtrar? `set -o pipefail` antes. Saída vazia não é sucesso: a máquina está em português e `grep "Passed!"` não acha nada sem a variável acima.
- `format whitespace` basta: o estilo já é cobrado no build.
- `NU1901` a `NU1904` é vulnerabilidade em pacote, não é seu código. `dotnet nuget why <solução> <pacote>` mostra quem trouxe. Suba o pacote; se vier de dependência, referencie direto a versão corrigida. Nunca desligue o NuGetAudit.

## Versões

- `net10.0` com C# 14: LTS até 14/11/2028. O .NET 11 é STS e acaba no mesmo dia, então não há pressa.
- `union` e `closed` são C# 15, só com SDK 11. Não escreva em projeto `net10.0`.
- Do C# 14, use `field` em propriedade com validação e `x?.Prop = valor`. Bloco `extension` só para propriedade de extensão; para método, o `this` de sempre.

## Erros que mais se repetiram

| Código | Causa | Escreva assim |
|---|---|---|
| IDE0008 | `var` com tipo embutido | `int total = Sum();` `string body = await ...;` |
| IDE0007 | tipo explícito com o tipo já visível à direita | `var clock = new FakeTimeProvider();` |
| CS0246, CS1061 | falta `using` | biblioteca de classes não tem os usings implícitos do ASP.NET |
| CS9176 | `[a, b]` sem tipo de destino | `new[] { a, b }` ou declare o tipo |
| CS8506 | ramos do `switch` com tipos diferentes | `IResult result = x switch { ... };` |
| CS8604 | nulo possível em parâmetro não nulo | trate o nulo antes; nunca `!` |

## Tipos

- Nunca `!`, `dynamic` ou `#pragma warning disable` para passar. O build pega `null!` e `default!` (MA0191); `valor!` ele não pega, é com você.
- Id e valor de domínio são `readonly record struct` com construtor privado e fábrica que valida. Cuidado: `default` pula a fábrica.
- Dado pessoal mascara no `ToString()`, porque interpolação em log chama ele.
- Dinheiro em centavos `long`, soma em `checked`, `MidpointRounding` explícito. O padrão é o bancário e muda centavo no meio.
- Classe `sealed`, construtor primário para dependência, coleção de saída `IReadOnlyList<T>`.
- `ToString` e `Parse` de número ou data levam `CultureInfo.InvariantCulture` (CA1305): aqui a cultura é pt-BR e no contêiner não.

## Switch que quebra quando nasce um caso novo

```csharp
// Ruim: membro novo no enum compila e estoura em produção
_ => throw new UnreachableException(),

// Bom: todos os nomes, sem `_`. Membro novo vira CS8509 no build
private static int StatusCodeFor(ErrorKind kind) => kind switch
{
    ErrorKind.Validation => StatusCodes.Status400BadRequest,
    ErrorKind.NotFound => StatusCodes.Status404NotFound,
    // e assim até o último nome do enum
};
```

Em hierarquia de `record` o compilador não sabe que a lista fechou: ali o `_ => throw` fica, com um teste que percorre os subtipos.

## Erros

- Erro de negócio é valor: `Result<T>` fechado (construtor privado, `TryGetValue` com `NotNullWhen`). Exceção é para defeito.
- `Error` tem código estável, mensagem e tipo. O adaptador HTTP traduz o tipo em status num lugar só.
- `catch (Exception)` só na borda de laço de trabalho, com filtro que deixa o desligamento passar, e sempre com log (CA1031):

```csharp
catch (Exception failure) when (!ct.IsCancellationRequested)
{
    LogBatchFailed(failure);
}
```

- `throw;`, nunca `throw ex;` (CA2200): o segundo apaga a pilha.

## Tempo e async

- `TimeProvider` injetado. `DateTime.Now` e `UtcNow` não compilam (RS0030). No teste, `FakeTimeProvider`.
- `.Result`, `.Wait()`, `GetAwaiter().GetResult()` e `Thread.Sleep` não compilam (RS0030). `async void` também não (MA0155).
- Tarefa disparada e esquecida não compila (CS4014, MA0134). Trabalho de fundo é `BackgroundService`, com um escopo por lote.
- `CancellationToken ct` é o último parâmetro e vai em toda chamada (CA2016).
- Sem `ConfigureAwait(false)` em aplicação ASP.NET. É regra de biblioteca publicada.

## HTTP

- Minimal API com `TypedResults` e retorno `Results<Ok<T>, ProblemHttpResult>`. `ProblemHttpResult` não leva status para o OpenAPI: declare cada erro com `ProducesProblem`.
- O endpoint traduz e chama. Regra fica no núcleo, que não referencia pacote nenhum; um teste sobre `GetReferencedAssemblies()` segura isso.
- Opção obrigatória com `ValidateOnStart`: deploy sem segredo cai na hora. Teste a forma singular e a plural da chave (`ValidIssuer` e `ValidIssuers`).
- Saída por `IHttpClientFactory` com `AddStandardResilienceHandler` (10 s por tentativa, 30 s no total). Ele repete POST por padrão: chame `options.Retry.DisableForUnsafeHttpMethods()` se o destino não for idempotente.

## Dados (EF Core)

- Leitura com projeção e `Take`; entidade lida só para mostrar vai com `AsNoTracking`. Página por chave, não por offset.
- SQL cru só com interpolação (`SqlQuery<T>($"...")`), que vira parâmetro. Nunca as versões `Raw` com texto montado.
- Mudou entidade ou mapeamento: migration no mesmo commit, e um teste com `HasPendingModelChanges()`.
- Concorrência por token de versão. Teste a colisão montada à mão, sem threads.
- Escrita idempotente: mesma chave e mesmo corpo devolve o estado atual; mesma chave e corpo diferente é conflito. Os dois testes vêm antes do código.

## Log

- `[LoggerMessage]` em classe `partial`, com ids e nunca dado pessoal. Loga depois do commit, para não afirmar o que não aconteceu.

## Testes

- Núcleo com armazenamento em memória; ponta a ponta com `WebApplicationFactory` e SQLite em memória por fábrica. Nada de mock do próprio código.
- Trabalho de fundo sai da fábrica de teste e é disparado pelo teste.
- Regra com janela de datas: teste antes, na borda inicial, na borda final e depois.
- Regra de dinheiro ganha teste de propriedade com `CsCheck`.
- Id aleatório na asserção: compare como conjunto (`Assert.Equivalent(..., strict: true)`).
- `Assert.True(cond)` leva mensagem com os valores. Prefira `Assert.Equal` e `Assert.InRange`.
- Nome é verbo na terceira pessoa: `RejectsReusedKeyForADifferentReward`.
- Conserto sem teste que falha antes não está pronto.
- Repositório em xUnit v2 fica em v2. Projeto novo usa `xunit.v3`.

## Guia longo

Dúvida de idioma, exemplo antes e depois, ou fonte de uma regra: `references/guia.md`. Onde ele discordar desta página, vale esta.

## Configuração que cobra isso

Copie de `config/`, ao lado desta página, para a raiz da solução:

- `Directory.Build.props`: avisos como erro, `AnalysisLevel` `10.0-Recommended`, estilo no build, dois pacotes de analisador.
- `BannedSymbols.txt`: relógio e espera síncrona.
- `editorconfig.txt`: cole no fim do `.editorconfig`.
- `.gitattributes` com `* text=auto eol=lf`. Sem ele o Windows baixa CRLF e o `dotnet format` reprova arquivo intocado.

Regra nova que apite no repositório inteiro entra em commit próprio, separada da tarefa.
