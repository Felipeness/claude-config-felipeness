---
name: verificar-entrega-dotnet
description: Módulo .NET (C#) do gate verificar-entrega. Checa TargetFramework contra a imagem do Dockerfile e o runtime local, sintaxe C# e API acima do alvo, teste desligado em MSTest/xUnit/NUnit, chave de appsettings que nenhum código lê, e desenho de C# (sync-over-async, async void, catch vazio, CQS, HttpClient, static mutável, JWT sem validar). Não se chama sozinho; use a skill verificar-entrega, que roteia para este módulo quando o diff tem .cs. Leia quando um achado de C# precisar de explicação ou quando for criar ou ajustar uma regra de .NET.
---

# Verificar entrega: .NET

Módulo carregado pelo roteador `verificar-entrega`. Boas práticas da linguagem, com o porquê de cada regra, estão na skill `csharp`. Rodar o gate é sempre pelo roteador:

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh [base]
```

Arquivos deste módulo: `.cs`. Teste é o que está em `test/`, `tests/`, num projeto
`*.Tests` ou num arquivo `*Test.cs`/`*Tests.cs`.

## RUNTIME

| Checagem | Nível | Por quê |
|---|---|---|
| `TargetFramework` dos `.csproj` diferente da imagem do **estágio final** do Dockerfile (`dotnet/aspnet:X`) | FALHOU | app framework-dependent não sobe num major diferente sem `RollForward` |
| runtime do alvo não instalado na máquina | ATENÇÃO | o teste local só roda com `DOTNET_ROLL_FORWARD=Major`, então prova o runtime errado |
| sintaxe C# acima da versão do alvo | FALHOU | não compila no pipeline |
| API acima do .NET do alvo | FALHOU | idem |

Versão de C# por alvo, quando o `.csproj` não fixa `LangVersion`: net6 → 10, net7 → 11,
net8 → 12, net9 → 13, net10 → 14.

| Recurso | Exige |
|---|---|
| raw string `"""`, `required`, tipo `file` | C# 11 |
| primary constructor em classe, collection expression `[1, 2]` | C# 12 |
| `params ReadOnlySpan<T>` e outras coleções em `params` | C# 13 |
| bloco `extension(...)` | C# 14 |
| `TimeProvider`, `FrozenDictionary`, `SearchValues`, `CompositeFormat` | .NET 8 |
| `Lock`, `Task.WhenEach`, `Base64Url`, `OrderedDictionary<T>` | .NET 9 |

O aviso de runtime local veio de um caso real: o `bff_login` é net8, a máquina só tinha
runtimes mais novos, e os testes só rodaram com roll-forward. "Testes passaram" naquela
máquina não dizia nada sobre o .NET 8 de produção.

## TESTE

| Achado | Nível | Por quê |
|---|---|---|
| `[Ignore]`, `[Explicit]`, `Skip = "..."` em qualquer posição do atributo | FALHOU | teste desligado passa no CI e cria confiança falsa |
| `// Assert.`, `// x.Should()`, `// mock.Verify(` | FALHOU | idem |
| arquivo com `[TestMethod]`/`[Fact]`/`[Theory]`/`[Test]` sem nenhuma asserção | FALHOU | teste que não afirma nada |
| `Thread.Sleep`, `await Task.Delay` | ATENÇÃO | instável sob carga; espere a condição ou use `FakeTimeProvider` |
| `Environment.SetEnvironmentVariable` sem `[TestCleanup]`/`Dispose` | ATENÇÃO | vaza entre testes |
| código no diff sem nenhum teste tocado | ATENÇÃO | |

## CONFIG: chave que nenhum código lê

Roda quando o diff toca `appsettings*.json` ou uma classe `*Settings.cs`/`*Options.cs`
(`scripts/config_orfa.py`). Uma chave é órfã quando:

1. a seção de topo é **nossa**: declarada como propriedade (`public LoginRiskSettings LoginRisk { get; set; }`)
   ou classe (`LoginRiskSettings`) em código de produção. Seção só citada por nome, ou
   obtida crua (`GetRequiredSection("VertemLogs")` sem `Configure<>`/`Bind`/`Get<>`) e
   entregue a um pacote, fica de fora: quem lê pode ser o pacote;
2. a seção mãe é **consumida**: alguma chave irmã é lida, ou a própria seção é acessada
   (`LoginRisk.HonestNotFound.RedisTimeoutMs` prova que `HonestNotFound` é lida, mesmo
   sem essa chave no appsettings);
3. e a chave não aparece em nenhum `.cs` de produção **fora da própria declaração**.
   Declaração sozinha não é leitura, e teste também não conta.

**Nome repetido:** quando a mesma chave é declarada em mais de uma classe (`PerIpPerHour`
no `HonestNotFound` e no `ReviewerLogin`), a leitura só conta num arquivo que também cite a
seção mãe. Sem isso, a leitura do `ReviewerLogin` mantinha viva a chave morta do `HonestNotFound`.

A mesma chave repetida nos `appsettings.<Ambiente>.json` sai numa linha só, com a contagem
de arquivos.

Por que existe: `LoginRisk:HonestNotFound:GlobalPerMinuteSunday` e companhia ficaram no
`appsettings.json` e no Parameter Store de produção depois que o código que lia saiu. Um
teste de configuração ainda conferia `Conversion.Mode`, o que mantinha a seção parecendo
viva, e gente experiente gastou tempo ajustando no pico de domingo um valor que não fazia
nada. Rodado contra a `main` do `bff_login` daquele dia, o detector aponta exatamente as 6
chaves mortas. Nos outros repos, os achados foram reais: `RetryPolicyAttempt: 2` configurado
em 6 serviços do `bff_onboarding` e nunca lido. O retry existe, mas vem do `common_core`
(`AddFamilhaoHttpClient`, seção `Resilience`, só GET) desde abril de 2026; quem muda
`RetryPolicyAttempt` achando que ajusta o retry não muda nada.

Seção que morreu inteira sai como uma linha só (`LoginRisk:HonestNotFound`): a checagem
desce do topo até a chave e aponta o primeiro nível que ninguém lê.

**Parameter Store (opcional).** Com `VE_PARAMETER_STORE=<perfil AWS>` no ambiente, o gate
lista **só os nomes** das chaves do serviço (`aws ssm describe-parameters`, que não devolve
valor) em `/familhao/<Projeto Web ou Worker>/...` e aplica a mesma regra. Sem sessão AWS ou
passando de 10 s, avisa e segue só com o repo. Depois da PR que limpou o `bff_login`, é
ele que lembra: `Parameter Store .../LoginRisk/HonestNotFound/GlobalPerMinuteSunday: LoginRisk:HonestNotFound`.

```bash
VE_PARAMETER_STORE=familhao-prd bash ~/.claude/skills/verificar-entrega/scripts/check.sh origin/main
```

Limites: é busca por texto, sem tipo. Key Vault ainda não é lido.

## SOBRAS

| Achado | Nível |
|---|---|
| `Console.WriteLine`, `Debug.WriteLine` novo | ATENÇÃO, use `ILogger` estruturado |
| `throw ex;` | ATENÇÃO, zera o stack; use `throw;` |
| `throw new XException(ex.Message)` | ATENÇÃO, perde o stack; passe a original como inner |
| `#pragma warning disable` novo | ATENÇÃO, diga na PR por que o aviso não vale |

## DESENHO

O `desenho.py` compartilhado mede forma (função acima de 20 linhas, aninhamento de bloco de
controle ≥ 3, mais de 3 parâmetros) e duplicação entre arquivos. O `desenho_dotnet.py`
traz as regras de C#, sempre só em linha que o diff adicionou:

| Regra | Nível | Por quê |
|---|---|---|
| `async void` fora de event handler | FALHOU | exceção derruba o processo e ninguém espera a task |
| `.GetAwaiter().GetResult()`, `.Wait()` | FALHOU | sync-over-async prende thread do pool; no pico, o serviço trava inteiro |
| `catch { }` vazio | FALHOU | erro engolido |
| método `Get*`/`Find*`/`Is*`... gravando em banco, cache, fila ou campo | FALHOU | CQS: quem chama uma consulta não espera efeito colateral |
| `.Result` | ATENÇÃO | bloqueia se for `Task` |
| `new HttpClient()` | ATENÇÃO | esgota socket sob carga; use `IHttpClientFactory` |
| `x!` (null-forgiving) | ATENÇÃO | esconde o null em vez de tratar |
| `dynamic` | ATENÇÃO | perde o tipo |
| `DateTime.Now` | ATENÇÃO | depende do fuso do pod; use `TimeProvider` |
| campo `static` mutável | ATENÇÃO | estado global entre requisições |
| `ReadJwtToken`/`new JwtSecurityToken(token)` sem `ValidateToken` no arquivo | ATENÇÃO | só vale para token que acabou de vir do IAM na mesma chamada |
| `await`, `Execute*` ou `Query*` dentro de laço tocado pelo diff | ATENÇÃO | N+1; busque em lote ou `Task.WhenAll` com limite |
| `throw new` novo em `Domain/`, `Handlers/`, `Usecases/`, `Services/`, `Application/` que não seja guarda de programação | ATENÇÃO | erro de negócio esperado vira exceção e, num `catch` genérico, 500 (OD-252). Devolva `ErrorOr` |
| a mesma `X(...) ?? throw` duas ou mais vezes no arquivo | ATENÇÃO | validação copiada diverge; extraia um tipo com `Parse` (smart constructor) |
| três ou mais `if (...) lista.Add(...)` na mesma lista | ATENÇÃO | estratégia disfarçada; vire tabela `(nome, predicado)` + LINQ |

Guarda de programação, que continua exceção: `ArgumentException` e derivadas,
`NotImplementedException`, `NotSupportedException`, `UnreachableException`,
`ObjectDisposedException`, `OperationCanceledException`. Os exemplos de como fica o código
certo estão nas skills `csharp` (seções de erros, smart constructor e tabela de regras) e
`functional-programming` (`references/csharp.md`).

`Try*` fica fora do CQS: `TryGetValue` e afins escrevem no `out` por contrato. `lista.Add(`
em variável local é acumulador, não comando; só conta escrita em `_campo` ou `this.campo`.

O parser lê a assinatura inteira, mesmo quebrada em várias linhas. Construtor fica fora do
limite de 3 parâmetros: com injeção de dependência ele recebe tudo que a classe usa, e 5
dependências ali é o normal.

## Hook depois de editar

`~/.claude/hooks/csharp-after-edit.js` (PostToolUse em Edit/Write) roda as regras de
desenho acima no `.cs` que acabou de ser salvo, e a config órfã quando a edição toca
`*Settings.cs`/`*Options.cs`/`appsettings*.json` ou apaga código. O achado volta como
contexto na mesma rodada, sem esperar o gate. Só aparece chave órfã que o trecho editado
cita: órfã antiga do repo não é desta edição. O Parameter Store fica de fora do hook
(chamar a AWS a cada save deixaria o editor lento); ele roda no gate. Nunca bloqueia.

## Regra nova

1. Verificação no `scripts/modulo.sh`; desenho no `scripts/desenho_dotnet.py`, como uma
   função `regra(arq, achados)` acrescentada à lista do `rodar(...)` no fim do arquivo.
2. Acrescente o defeito em `verificar-entrega/scripts/bateria/fixture_dotnet.sh` e a frase
   esperada no bloco `dotnet` do `rodar.sh`, junto com um caso negativo.
3. `bash ~/.claude/skills/verificar-entrega/scripts/bateria/rodar.sh dotnet`
