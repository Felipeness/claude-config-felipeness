---
name: verificar-entrega
description: Gate antes de abrir PR, em duas camadas, roteado por linguagem. Verificação (runtime de destino, teste desligado, config órfã ou com drift, tamanho, sobras, segredo) e desenho (CQS, Big-O, estado mutável, tipos, nomeação, e padrões que já causaram incidente). O roteador roda os blocos comuns e chama o módulo de cada linguagem do diff: verificar-entrega-node (JS/TS/PHP), verificar-entrega-dotnet (C#), verificar-entrega-go, verificar-entrega-python, verificar-entrega-rust. Use sempre antes de abrir PR, antes de escrever "verificado/testado/validado" em qualquer descrição, ao decidir como fatiar um trabalho grande, e na higiene semanal de PRs abertas.
---

# Verificar entrega

Escrever "verificado" antes de rodar é o defeito mais caro de quem trabalha em greenfield.
Esta skill existe para tornar mecânico o que hoje depende de lembrar.

**Regra dura: nenhuma descrição de PR pode conter "verificado", "testado", "validado" ou
"guardrails" sem que a Fase 1 tenha rodado e passado.** Se um detector falhou, a palavra
não entra.

---

## Quando usar

- Antes de abrir qualquer PR.
- Antes de escrever "verificado/testado/validado" em descrição, comentário ou resposta de review.
- Ao começar um trabalho que você já sabe que passa de 400 linhas (Fase 3).
- Semanalmente, para a higiene de backlog (Fase 5).

Não usar em: hotfix de uma linha com incidente aberto. Nesse caso roda só a Fase 1.

---

## Fase 1 — Detectores mecânicos (obrigatória)

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh          # diff vs origin/master
bash ~/.claude/skills/verificar-entrega/scripts/check.sh develop  # outra base
```

O script é o gate, e é um roteador. Ele olha as extensões do diff, descobre quais
linguagens estão presentes e chama o módulo de cada uma. Um diff que mexe em C# e em
TypeScript roda os dois módulos, cada um sobre os arquivos dele.

| Linguagem | Skill do módulo | Extensões |
|---|---|---|
| Node (JS/TS) e PHP do front legado | `verificar-entrega-node` | `.js .jsx .ts .tsx .mjs .cjs .php .phtml` |
| .NET (C#) | `verificar-entrega-dotnet` | `.cs` |
| Go | `verificar-entrega-go` | `.go` |
| Python | `verificar-entrega-python` | `.py .pyi` |
| Rust | `verificar-entrega-rust` | `.rs` |

Antes deste roteador, o gate só conhecia Node: num diff de C# ele dizia "sem código, sem
teste esperado" e "nenhum arquivo de código no diff", e passava limpo sem ter olhado nada.
Gate cego que diz "ok" é pior que gate nenhum.

Os blocos são sempre os mesmos sete. Os comuns rodam no roteador; os outros vêm do módulo:

| Bloco | Onde roda | O que pega |
|---|---|---|
| RUNTIME | módulo | sintaxe/API acima da versão do destino, imagem do Dockerfile diferente do alvo, runtime local diferente do de produção |
| TESTE | módulo | teste desligado, assert comentado, espera fixa, arquivo de teste sem asserção, estado global sem limpeza |
| CONFIG | roteador + módulo | drift entre `values/*.yaml`, flag nascendo ligada em produção; no .NET, chave de `appsettings` que nenhum código lê |
| TAMANHO | roteador | diff acima de 400 linhas ou 20 arquivos, branch com mais de 50 commits |
| SOBRAS | roteador + módulo | `debug: true`, `TODO`, plano commitado; log de depuração e stack perdido de cada linguagem |
| SEGREDO | roteador | credencial aparente em arquivo de produção |
| DESENHO | módulo | `desenho.py` compartilhado (forma, duplicação) mais as regras da linguagem; ver Fase 1.1 |

Saída `FALHOU` bloqueia a PR. Saída `ATENÇÃO` exige uma frase na descrição explicando por
que está ok. O que cada módulo checa, e por quê, está na skill dele.

### Contrato de um módulo

Cada módulo é `~/.claude/skills/verificar-entrega-<linguagem>/scripts/modulo.sh`, carregado
pelo roteador. Funções com o prefixo da linguagem:

| Função | Obrigatória | Papel |
|---|---|---|
| `<l>_extensoes`, `<l>_teste` | sim | regex das extensões e do que é arquivo de teste |
| `<l>_runtime`, `<l>_testes`, `<l>_sobras`, `<l>_desenho` | sim | blocos 1, 2, 5 e 7 |
| `<l>_config` | não | bloco 3, quando a linguagem tem config própria |

O roteador dá aos módulos `fail`, `warn`, `ok`, `mostra`, `no_diff` (só linha adicionada),
`no_arquivo` (arquivo inteiro), `abre`/`fecha` (escopo de uma fase) e `roda_py` (roda um
script de desenho e repassa FALHOU/ATENÇÃO). Linguagem nova é uma skill nova com esse
arquivo, e o roteador a acha sozinho.

## Fase 1.1 — O bloco DESENHO

O motor compartilhado é `scripts/desenho.py` com `scripts/lang.py`, chamado pelo módulo de
cada linguagem. Só olha o diff, não o legado.

Em JS, TS e Python ele roda todos os eixos abaixo. Em C#, Go e Rust roda só forma (tamanho,
aninhamento, parâmetros) e duplicação entre arquivos: os outros eixos foram escritos para
JS/TS/Python (CQS em minúscula, `push`, `window`, `export`) e dariam falso positivo. As regras
dessas linguagens moram no `desenho_<linguagem>.py` da skill de cada uma, sobre a base
comum `scripts/regras.py` (leitura, máscara, linhas do diff e saída no formato do gate).

### Como ele lê o código: linguagem primeiro, parser depois

`scripts/lang.py` segue sempre a mesma ordem:

1. **Detecta a linguagem.** Extensão, depois shebang, depois conteúdo. `.phtml` sem `<?`
   é HTML, não PHP, e sai da análise.
2. **Escolhe o motor mais preciso que existir**, e registra qual usou:

| Linguagem | Motor | Disponibilidade |
|---|---|---|
| Python | `ast` da stdlib | sempre |
| C#, Go, Rust | tokenizador com máscara de literais (verbatim e raw string do C#, string crua do Go, raw string e lifetime do Rust) | sempre |
| TypeScript, JavaScript | compilador do TypeScript **do projeto analisado** | quando há `node_modules/typescript` subindo a partir do arquivo |
| resto, e TS sem a lib | tokenizador com máscara de literais | sempre |

3. **Mascara os literais** antes de qualquer contagem. Uma máquina de estados por
   caractere apaga comentário de linha e de bloco, string com escape, template literal
   com `${}` aninhado, regex de JS e heredoc de PHP, preservando linhas e colunas.

Sem isso, chave dentro de string conta igual a chave de bloco. Num teste, um trecho com
5 `{` no fonte tinha só 1 real; os outros 4 estavam em regex, string, template e
comentário.

**A máscara também serve de filtro de comentário.** Linha cujo conteúdo sumiu na máscara
era comentário ou literal, e os detectores que precisam do fonte cru (os que procuram
texto dentro de string) a ignoram. É isso que impede o gate de reprovar a própria
documentação.

### Por que não medir aninhamento por indentação

Indentação conta continuação de linha, dict multilinha e chamada encadeada como se fossem
aninhamento. Medindo um `auth/policies.py` real:

| Método | Funções | > 20 linhas | nesting ≥ 3 |
|---|---|---|---|
| indentação | 45 | 22 | **34** |
| `python-ast` | 45 | 20 | **7** |

O 34 era artefato. O número real de funções com aninhamento de controle de fluxo ≥ 3 é 7.
Qualquer relatório que tenha usado o primeiro número está errado nesse ponto.

Em C#, Go e Rust o aninhamento sai da profundidade de bloco no fonte mascarado, e só conta
chave de bloco de controle ou lambda (`if`, `for`, `try`, `=> {`, `go func`...). Chave de
inicializador de objeto não conta: no `OnboardingHandler.cs` do bff_onboarding, contar toda
`{` dava aninhamento 3 a um método com um único `if`, por causa do
`new StatusCodeException(...) { Errors = ... new Error { ... } }` dentro dele.

**Forma.** Função acima de 20 linhas, aninhamento ≥ 3, mais de 3 parâmetros.

**Tipos.** `any`, `!` non-null, `as X` forçado (`as const`, `as unknown` e `as Error` passam).

**Imutabilidade.** Mutação de parâmetro recebido (`param.push`, `param.campo =`), e
reatribuição no-op depois de mutar in place (`perm["apps"] = apps` logo após um `append`).

**Estado.** `global` e estado mutável de módulo. Em JS/TS, linha adicionada que atribui
propriedade custom em `window` (`window.__flag = true`, `window['flag'] = 1`, incluindo
`+=` e afins) sai como ATENÇÃO — escrita nativa passa (`location`, `name`, `status`,
`opener` e handlers `on*`), e só o primeiro nível acusa, porque o `window.x` de um
`window.x.y =` já foi acusado onde nasceu. Veio do cloud `63a475c`, a flag
`__gerarremessaPjbankHandlersRegistrados` que o gate deixou passar.

**Big-O.** `await` dentro de laço, e três ou mais `await` independentes em sequência que
caberiam num `Promise.all`. Awaits encadeados, em que um usa o resultado do anterior, são
ignorados de propósito.

**Idempotência.** Handler `POST`/`PUT` que insere sem nenhuma guarda contra reenvio: sem
chave de idempotência, sem constraint única, sem `ON CONFLICT`, sem lock. Sai como aviso e
não como falha, porque nem toda escrita precisa, mas quem decide isso é uma pessoa.

**Nomeação e organização.** Variável de 1 ou 2 caracteres fora de laço, número mágico,
`export default` e import de barrel file.

**CQS.** Função com nome de query (`get`, `list`, `find`, `fetch`, `is`, `has`, `resolve`)
executando escrita. Isso é `FALHOU`, não aviso: `get_permissions` fazendo cinco escritas de
cache é o motivo de ninguém conseguir prever o efeito colateral de uma função chamada "get".

**Sete padrões locais.** Cada um custou um incidente real, e é isso que separa este gate de
um linter genérico:

| Padrão | De onde veio |
|---|---|
| Listener de `message` sem checar `event.origin` | front web, mergeado com o buraco aberto |
| `postMessage` com `targetOrigin: '*'` | mesma família |
| Endpoint devolvendo o bearer do próprio chamador | `GET /token`, ficou em produção |
| Literal sensível montado por `join` | `['Bearer',' '].join('')`, evasão de detector |
| Valor PHP em literal JS por `echo` cru | template PHP legado |
| `jwt.decode` sem verificar assinatura | token revogado seguia válido |
| Allowlist hardcoded | a mesma allowlist divergiu entre dois serviços |

Mais dois estruturais: **flag escrita e nunca lida** no repositório (uma
flag que prometia uma garantia que o código não implementava) e
**arquivos irmãos com 60%+ de linhas idênticas no mesmo diff, quando o diff introduz ou
aumenta essa semelhança** (duas páginas de um front, editadas em paralelo com patch
idêntico em 8 PRs seguidas sem ninguém apontar). O par também é medido na base do diff:
gêmeos que já nasceram assim, como dois módulos irmãos por arquitetura, recebendo patch paralelo com
similaridade estável não reportam nada — a folga é o maior entre 2 pontos percentuais e
2 linhas comuns líquidas no lado menor do par.

### Calibração

A regra de token exige registro de rota **mais** leitura de `authorization` **mais** corpo
de resposta carregando o token, e ignora respostas com `error`/`message`. Sem isso todo
middleware de auth que devolve `401 {error: 'No token'}` viraria falso positivo.

`!` só é checado em `.ts`/`.tsx`, e comentários são ignorados em todos os eixos de linha.
JavaScript não tem non-null assertion, e `// janela baixa!)` não é código.

Os eixos por linha distinguem diff vazio de contexto ausente: arquivo tocado só com
remoção fica em silêncio (o legado não é do diff), enquanto arquivo novo, untracked ou
fora de repo é analisado inteiro. Sem essa distinção, a remoção de uma lib
acusava uma flag de `window` que estava no arquivo legado desde sempre.

**Um gate que grita errado é um gate que ninguém lê.** Se aparecer falso positivo, aperte a
regra no `desenho.py` e rode a bateria antes de commitar. Ela vive no fim deste arquivo.

---

## Fase 2 — Checklist de auth, permissão e migração de identidade

Só quando o diff toca autenticação, autorização, sessão, token, cookie ou tabela de
permissão. São quatro perguntas, e cada uma corresponde a um defeito real que já passou
por aqui.

1. **Todos os caminhos de escrita filtram os mesmos campos privilegiados?**
   Liste os endpoints de escrita da entidade e confira um a um. O defeito clássico é
   aplicar `delete data.superUser` em dois de três endpoints e deixar o `PUT` aberto para
   auto-promoção.
   ```bash
   grep -rn "delete .*\.\(superUser\|role\|isAdmin\|tenant\|permissions\)" src/ | sort
   ```
   Se o número de ocorrências for menor que o número de endpoints de escrita, tem buraco.

2. **Todo caminho que aceita token valida assinatura, não só `exp`?**
   `jwt.decode()` não valida nada. Se algum caminho decodifica localmente e confia,
   token revogado continua valendo até expirar sozinho. Procure:
   ```bash
   grep -rn "jwt.decode\|decode(token" src/ | grep -v verify
   ```

3. **Com a flag DESLIGADA, o comportamento antigo é 100% preservado? E com ela LIGADA, o
   caminho legado continua atendido?**
   Feature toggle que derruba o legado quando ligado não é toggle, é big bang com
   cerimônia. Teste os dois estados de verdade, não só o novo.
   E: a flag vai para produção **desligada**. Flag que nasce ligada em `prd.yaml` não tem
   rollback sem novo deploy, que é exatamente o que ela existia para evitar.

4. **O script de migração/backfill respeita os mesmos gates do runtime?**
   `email_verified: true` hardcoded num bulk import fura o gate anti-takeover que a mesma
   PR implementa. Todo script que escreve no mesmo dado que o runtime protege precisa
   passar pelas mesmas validações, ou documentar por escrito por que não precisa.

Extra, quando o dado é MongoDB: **campo ausente ≠ `null`.** `{ campo: { $eq: null } }` não
casa documento que não tem o campo. Se você adicionou campo novo num schema e vai consultar
por `null`, precisa de `default: null` no model ou `$exists: false` na query.

---

## Fase 3 — Fatiamento: como entregar trabalho grande sem churn

O contexto que torna isso difícil é legítimo: quem faz migração de sistema em greenfield
desenha, testa, refaz e testa de novo. O erro não é refazer. O erro é **refazer dentro da
mesma PR aberta** até ela ficar grande demais para revisar e morrer.

Refazer é do trabalho. Refazer em público, numa PR de 33 mil linhas, é o que gera o churn.

### A regra

Trabalho exploratório vive em branch local ou draft. **PR só nasce quando a fatia está
fechada.** E a fatia tem teto de 400 linhas.

### Como fatiar uma migração (a ordem importa)

Cada fatia tem que ser mergeável sozinha, sem quebrar nada, e sem depender da próxima.

1. **Fundação aditiva.** Tipos, portas, DTOs, tabelas novas, config. Nada usa ainda.
   Merge sozinho, risco zero.
2. **Implementação atrás de flag desligada.** O código novo existe e não roda.
   Merge sozinho.
3. **Primeiro consumidor ligado em dev/hml.** Um caminho só, com a flag.
4. **Expansão, um consumidor por PR.**
5. **Kill switch.** Remoção do caminho antigo, em PR separada, depois da flag estar ligada
   em produção por tempo suficiente.

Se você não consegue descrever a fatia numa frase sem "e", ela ainda não é uma fatia.

### Antes de abrir a segunda fatia

**Mergeia a primeira.** Fatia empilhada em fatia não mergeada é a mesma PR gigante com
nomes diferentes: quando a base muda, todas conflitam ao mesmo tempo.

### Sinal de que a PR já morreu

Aberta há mais de 10 dias, ou com conflito de merge, ou com mais de 50 commits. Nesse
ponto rebase não salva: refatia a partir do master atual e fecha a antiga referenciando a
nova. Reabrir a mesma coisa com título igual pela terceira vez é o sintoma, não a solução.

---

## Fase 4 — Descrição da PR

O corpo já é bom por padrão. O que falta é a seção de verificação ser verdadeira.

```markdown
## Verificação
- [ ] `check.sh` passou (ou: falhou em X, ok porque Y)
- [ ] Rodou no runtime de destino: Node <versão>, via <docker|nvm|CI>
- [ ] Testes: <n> novos, happy path coberto, nenhum `.skip`
- [ ] Flag DESLIGADA preserva comportamento antigo: testado
- [ ] Config presente em todos os `values/*.yaml`
```

Se um item não foi feito, apaga a linha. Não marca. Checkbox marcado sem execução é o
mesmo defeito de escrever "guardrails verificados" num guard que lê o objeto errado.

---

## Fase 5 — Higiene de backlog

Semanal, 5 minutos:

```bash
gh search prs --owner <org> --author <você> --state open --limit 300 \
  --json number,repository,title,createdAt,updatedAt \
  --jq '.[]|select(.updatedAt < (now-60*86400|todate))|"\(.updatedAt[0:10]) \(.repository.nameWithOwner)#\(.number) :: \(.title)"'
```

Para cada uma: mergeia, refatia ou fecha. Não existe quarta opção.

Ao fechar, comenta o motivo. A branch continua no remoto e reabrir é um clique, então
fechar não perde nada — mas fechar em silêncio confunde quem acompanhava.

Duplicatas do mesmo trabalho (mesmo título, PRs diferentes) fecham todas menos a mais
recente, e a que fica referencia as outras.

---

## Bateria de regressão dos detectores

Por linguagem, a bateria roda sozinha: `bash scripts/bateria/rodar.sh` (ou
`rodar.sh dotnet go` para algumas). Cada fixture monta um repo com base limpa e um diff com
defeitos conhecidos, e a bateria confere que cada defeito aparece e que os casos negativos
(comentário, string, `unwrap` dentro de teste, sintaxe permitida pelo alvo) não aparecem.
Regra nova numa linguagem entra com o defeito no fixture e a frase esperada no `rodar.sh`.

Antes de mexer no `desenho.py`, garanta que estes sete continuam com o resultado esperado.
Os casos de irmãos (7, 7b e 7c) rodam
sozinhos: `bash scripts/bateria_irmaos.sh`. O caso 15 também: `bash scripts/bateria_estado_window.sh`.

| # | Caso | Esperado |
|---|---|---|
| 1 | handler `GET /token` devolvendo `c.json({ jwt })` | 1 FALHOU |
| 2 | middleware de auth devolvendo `401 {error:'No token'}` | 0 (falso positivo) |
| 3 | comentário JS com `janela baixa!)` | 0 (falso positivo) |
| 4 | `['Bearer',' '].join('')` | 1 FALHOU |
| 5 | `addEventListener('message')` sem `event.origin` | 1 FALHOU |
| 6 | `var L = '<?php echo ... ?>'` | 1 FALHOU |
| 7 | dois arquivos NOVOS com 90%+ de linhas iguais | 1 FALHOU |
| 7b | gêmeos pré-existentes na base recebendo patch paralelo idêntico | 0 (falso positivo) |
| 7c | par a 50% na base que o diff eleva acima do limiar | 1 FALHOU |
| 8 | `as Usuario` | 1 ATENÇÃO |
| 9 | `as const`, `as Error`, `as unknown` | 0 (falso positivo) |
| 10 | 3 awaits independentes seguidos | 1 ATENÇÃO |
| 11 | 3 awaits encadeados (um usa o anterior) | 0 (falso positivo) |
| 12 | `param.push(...)` e `param.campo = ...` | 1 ATENÇÃO cada |
| 13 | `POST` que insere sem guarda de reenvio | 1 ATENÇÃO |
| 14 | arquivo limpo do `src/features` | 0 FALHOU |
| 15 | `window.__flag = true` adicionado (negativos: `location`, `on*`, método, leitura, comentário, diff só de remoção) | 1 ATENÇÃO |

Os casos 2, 3, 7b, 9, 11 e 14 são negativos, e existem porque eu já quebrei cada um deles. A
primeira regra de token casava com qualquer middleware que lesse `authorization`; a de `!`
casava com prosa em português; e uma versão dos eixos por linha ficava muda quando não havia
contexto git, porque `adds` vinha vazio e eu pulava tudo. **Toda regra nova precisa de um
caso negativo junto.**

## O que esta skill NÃO faz

Não substitui review humano e não tenta. O objetivo é que o revisor gaste o tempo dele em
regra de negócio e arquitetura, não em achar `??` num Node 12, `expect` comentado ou uma
função de 107 linhas.

E ela não decide arquitetura. Nenhum script detecta que existem dois `auth/policies.py` com
semânticas divergentes, ou que um mecanismo inteiro de JWT não precisava existir. Isso sai
com alguém decidindo, e é exatamente o tempo que este gate libera.

Se o `check.sh` está limpo e o checklist da Fase 2 foi respondido, a PR está pronta para
alguém pensar em cima dela. Antes disso, não está.
