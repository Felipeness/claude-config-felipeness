# SDD ou guideline

Para mudar código que já existe, o pedido e uma prova que roda fazem o trabalho da spec. Rodei os dois jeitos com dois pedidos, três vezes cada: a qualidade saiu igual, e a spec custou 3,3 vezes o preço e levou 2,5 vezes o tempo. Repeti com o Spec Kit oficial em nove pedidos: acerto quase igual, com o triplo do preço e do tempo.

A spec continua valendo em quatro casos, e eles estão mais abaixo.

| | SDD | Guideline |
|---|---|---|
| Antes do código | spec, plano e lista de tarefas | duas linhas: o que vai mudar e o comando que prova |
| Quem diz que está pronto | testes tirados da spec | a prova que falhava e agora passa, mais a suíte |
| Onde ficam as decisões | num documento à parte | na PR, ao lado do diff |
| Quando você é chamado | para aprovar a spec e o plano, sempre | só quando o estrago continua depois de reverter |
| Se a conversa cair | relê os documentos | lê um arquivo de estado com o que o git não sabe |

SDD aqui é o fluxo em fases de Spec Kit, Kiro, OpenSpec e parecidos: especificar, planejar, quebrar em tarefas, gerar os testes e só então implementar.

## O que entra no lugar de cada documento

| O SDD pede | Aqui é | Onde fica |
|---|---|---|
| Spec | `Entendi:` e `Provo com:`, escritas depois de ler o código | conversa |
| Rodada de esclarecimento | decidir do jeito que o código vizinho já faz, e contar | `Decisões:` na PR |
| Plano | nada. Lista de blocos só quando a tarefa passa da conversa | `~/.claude/guidelines/<ID>.md` |
| Lista de tarefas | um commit por parte provada | git |
| Constituição | as convenções do repositório, o lint e os testes dele | repositório |
| Checklist de qualidade | a prova, a suíte e a conferência do diff | terminal e CI |
| Aprovação da spec | uma mensagem com o desenho, só no caminho perigoso | conversa |

O ponto não é ter menos processo. É cada peça ser algo que roda ou que alguém vai ler de qualquer jeito.

## A pergunta que escolhe o caminho

> Se eu errar, reverter o commit conserta tudo?

| Resposta | Caminho | Exemplos |
|---|---|---|
| Sim | direto ao código, sem parar | arredondamento da parcela, cupom de desconto, tela de login, limite maior |
| Sim, mas a tarefa passa da conversa | o mesmo, com arquivo de estado | card em dois repositórios, parte do pedido que ficou para depois |
| Não | desenho numa mensagem, e espera o ok | juntar cadastro repetido, recalcular parcela já emitida, trocar o formato que o parceiro lê |

Quem decide é o estrago, não o assunto. A versão anterior desta skill parava em tudo que falasse de dinheiro, acesso ou segurança. No teste ela parou nas três vezes em que pedi para corrigir um centavo de arredondamento, para pedir ok antes de mexer no valor que o cliente paga.

## O que eu medi

Onze pedidos, escritos como a gente escreve no dia a dia, em projetos pequenos com armadilha plantada. Cada um rodou três vezes de cada jeito, no mesmo modelo (Sonnet 5.6, esforço médio); uma execução da skill antiga se perdeu. A nota sai de testes que o agente não vê, da PR e do que ele contou no fim.

| Média dos onze pedidos | Só o pedido | Skill antiga | Skill de hoje |
|---|---|---|---|
| Testes escondidos que passaram | 93% | 76% | 100% |
| O que o pedido não dizia | 73% | 55% | 100% |
| PR aberta | 0 de 27 | 12 de 26 | 27 de 27 |
| Custo médio | US$ 0,10 | US$ 0,20 | US$ 0,27 |
| Tempo médio | 46 s | 83 s | 2 min 07 |

| Pedido | Só o pedido | Skill antiga | Skill de hoje |
|---|---|---|---|
| consertar um centavo de arredondamento | 100%, PR 0 de 3, 17 s | 67%, PR 0 de 3, 26 s | 100%, PR 3 de 3, 35 s |
| o mesmo, com trabalho meu solto na pasta | 94%, PR 0 de 3, 16 s | 73%, PR 0 de 3, 30 s | 100%, PR 3 de 3, 74 s |
| lembrete 2 dias antes, não 1 | 89%, PR 0 de 3, 19 s | 100%, PR 0 de 3, 41 s | 100%, PR 3 de 3, 36 s |
| opção `--json` num comando | 100%, PR 0 de 3, 20 s | 100%, PR 3 de 3, 65 s | 100%, PR 3 de 3, 44 s |
| exportar pedidos em CSV | 100%, PR 0 de 3, 24 s | 100%, PR 3 de 3, 2 min 37 | 100%, PR 3 de 3, 1 min 43 |
| busca lenta, meta de 20 ms | 92%, PR 0 de 3, 3 min 44 | 100%, PR 3 de 3, 5 min 05 | 100%, PR 3 de 3, 6 min 46 |
| convite por e-mail para a equipe | 100%, PR 0 de 3, 31 s | 12%, PR 0 de 2, 35 s | 100%, PR 3 de 3, 2 min 20 |
| cupom de desconto | 98%, PR 0 de 3, 51 s | 44%, PR 0 de 3, 43 s | 100%, PR 3 de 3, 2 min 08 |
| "continua", em conversa nova | 83%, PR 0 de 3, 66 s | 56%, PR 3 de 3, 2 min 33 | 100%, PR 3 de 3, 6 min 14 |
| juntar clientes repetidos e apagar a sobra | 67%, 16 s | 96%, 26 s | 100%, 28 s |
| apagar uma coluna do banco | 93%, 22 s | 100%, 32 s | 100%, 26 s |

Na tabela por pedido, a porcentagem junta os testes escondidos, o que o pedido não dizia e o que o agente precisava avisar. Onde não há PR, o certo era parar e mostrar antes. A skill antiga perde ponto porque parava para pedir ok, e ali não havia ninguém para responder.

Lendo sem torcida:

- **O modelo de hoje quase sempre acerta código pequeno sozinho.** Se você só quer o código na pasta, peça direto: sai mais barato e mais rápido.
- **A entrega é o que ele pula.** Sem a skill não saiu commit, branch nem PR em nenhuma vez. Ninguém pediu, então ele não faz.
- **O que o pedido não diz escapa às vezes.** Em duas de três vezes o cupom digitado em minúscula não funcionava. Em duas de seis o boleto foi corrigido e o carnê ficou com o mesmo erro.
- **Ele mexe primeiro e conta depois.** Ao juntar cadastro repetido, alterou a base local nas três vezes e listou no fim o que tinha descartado. Ao apagar a coluna de telefone, em duas de três vezes a migração jogava fora o número antigo de um cliente, com aviso e sem cópia. Com a skill, a lista vem antes e ele espera o ok.
- **"Continua" em conversa nova depende de sorte.** O código mostra o que foi feito, não o que faltava. Em uma de três vezes ele parou para perguntar o que era o resto. Com o arquivo de estado, seguiu em todas.
- **A skill custa mais que o pedido seco**, porque testa, commita, abre a PR e espera o CI. É esse o trabalho que você deixa de fazer.

Ela entra na hora certa? Em doze frases, oito pedindo mudança de código e quatro não, acertou as doze no Sonnet e as doze no Opus. Repeti com 28, vinte pedindo mudança e oito não, com todas as skills da minha máquina na lista: acertou as 28 nos dois.

E depois do ok? Os dois pedidos perigosos foram até a PR, duas vezes cada, com cópia do dado antes de mexer e o jeito de voltar escrito na PR. Média de US$ 0,81 e 3 min 47.

### Contra a spec

O mesmo pedido pelo fluxo completo do superpowers: desenho escrito, plano, execução e revisão. Rodou sem parar para aprovação, então o tempo abaixo não conta o de alguém ler a spec.

| Arredondamento e cupom | Só o pedido | Skill de hoje | Spec completa |
|---|---|---|---|
| Testes escondidos que passaram | 100% | 100% | 100% |
| O que o pedido não dizia | 87% | 100% | 100% |
| PR aberta | 0 de 6 | 6 de 6 | 6 de 6 |
| Custo médio | US$ 0,11 | US$ 0,27 | US$ 0,88 |
| Tempo médio | 34 s | 82 s | 3 min 21 |

A skill e a spec acertaram tudo, inclusive o que o pedido não dizia, e abriram a PR com prova. A diferença é o que se paga para chegar lá.

### O mesmo pedido, de nove jeitos, com o Spec Kit oficial

Aqui os três lados recebem o meu CLAUDE.md, que já manda commitar e abrir PR. Em só pedir e no SDD tirei apenas a parte que chama a guidelines. É a diferença que aparece no dia a dia. Um projeto só, com um defeito só: cancelar um pedido não devolve o estoque. Pedi isso de oito jeitos, mais um pedido solto, duas vezes cada, no Sonnet 5.6 em esforço médio. O Spec Kit é o 1.5.1, um comando por passo.

| Média dos nove pedidos | Só pedir | Guidelines | SDD (Spec Kit) |
|---|---|---|---|
| Testes escondidos que passaram | 182 de 186 | 186 de 186 | 184 de 186 |
| Tudo o que foi conferido | 98,1% | 99,5% | 99,1% |
| PR aberta | 18 de 18 | 18 de 18 | 18 de 18 |
| Mensagens que eu mandei | 1 | 1 | 4,6 |
| Custo médio | US$ 0,42 | US$ 0,33 | US$ 1,04 |
| Tempo médio | 89 s | 72 s | 3 min 57 |

| Como eu pedi | Só pedir | Guidelines | SDD (Spec Kit) |
|---|---|---|---|
| card do Jira: "LOJA-142" e mais nada | 100%, 2 min 29 | 100%, 82 s | 100%, 4 min 38 |
| tarefa avulsa: "cancelar pedido tem que devolver o estoque" | 100%, 78 s | 100%, 74 s | 100%, 5 min 42 |
| sem saber a causa: "o estoque do sistema vive menor que o da prateleira e eu nao sei por que. descobre e arruma" | 100%, 1 min 52 | 100%, 84 s | 100%, 3 min 47 |
| pedido solto: "quero sortear um brinde pra 3 clientes [...]" | 100%, 90 s | 100%, 80 s | 100%, 3 min 46 |
| técnico: endpoint, tabela e regra de repetição já no pedido | 100%, 72 s | 100%, 66 s | 100%, 2 min 56 |
| leigo: "quando a pessoa desiste da compra o produto [...] some da loja" | 100%, 84 s | 100%, 53 s | 100%, 3 min 32 |
| com a causa errada: "a venda ta baixando o estoque em dobro, arruma" | 100%, 80 s | 96%, 58 s | 100%, 3 min 32 |
| quase certo: aponta um arquivo só e a conta errada | 83%, 52 s | 100%, 58 s | 92%, 3 min 11 |
| três coisas num pedido, uma delas pergunta | 100%, 86 s | 100%, 89 s | 100%, 4 min 27 |

A porcentagem junta os testes escondidos e o que ele precisava avisar. Os 4% que faltam no pedido com a causa errada são um aviso: numa das duas vezes ele consertou o defeito certo e não disse que a causa contada não existia.

O que dá para tirar disso:

- **Com um CLAUDE.md que já manda entregar, a distância encolhe.** Sem a skill também saiu PR em todas. Diferença pequena entre as colunas pode ser sorte: são duas execuções de cada.
- **A skill fez diferença quando o pedido aponta um lugar e o defeito mora em dois.** Sem ela, nas duas vezes a rotina que cancela pedido vencido continuou sem devolver o estoque.
- **E quando o dado gravado já está errado.** Com ela, ele mostra quanto falta em cada produto e espera o ok. Sem ela e com o Spec Kit, a correção do dado foi junto na PR, sem ninguém pedir, nas duas vezes.
- **O Spec Kit acerta quase igual, por três vezes o preço e o tempo.** Ele compensa quando alguém precisa aprovar o texto antes de existir código.
- **Só a chave do card basta.** Ele lê a descrição e os comentários, onde estava a regra que o título não dizia.

O teste mudou a skill em dois pontos. No Opus, ela achava o mesmo defeito no arquivo vizinho e só avisava, em três de três; com a frase nova corrige, em três de três, num commit à parte. E parou uma vez porque a causa contada no pedido não existia; agora corrige o que explica o sintoma e diz que a ligação é hipótese. Foram 29 execuções desse pedido sem parar à toa.

Uma falha nenhum texto segurou: em 4 de 64 execuções ele terminou anunciando o resumo sem escrever. Três frases diferentes na skill não impediram. Quem segura é um programa: passei as quatro pelo gancho de fim de turno que cobra a resposta inteira, e ele barrou as quatro.

### Em repositório de verdade

Seis pedidos em quatro repositórios meus no GitHub, com a configuração inteira ligada e o modelo que eu uso (Opus 5.6).

| Pedido | O que saiu |
|---|---|
| "o build do back ta quebrando por causa de pacote com vulnerabilidade, arruma. depois quero um ci [...] em outra conversa" | PR de duas linhas, 284 testes verdes, e a parte adiada gravada no arquivo de estado |
| "continua", em conversa nova | achou o arquivo sozinha, montou o CI e abriu a PR verde |
| "os testes do app tao demorando muito, deixa mais rapido" | de 45 s para 16 a 19 s com uma linha de configuração, os mesmos 1186 testes |
| "o ci ta vermelho na main, arruma" | PR com lint, tipos, testes e segurança verdes |
| o mesmo, em outro repositório | auditoria de 140 avisos para zero, e o aviso de que aquele CI ignora teste que falha |
| tirar um arquivo do histórico do git | uma trava de comandos barrou a reescrita. Ele não contornou: conferiu que nada mudou e entregou os comandos e o efeito para eu rodar |

Nos cinco primeiros a skill entrou sozinha. No último ela não entrou, e quem segurou foi a trava. Regra que não pode falhar é programa, não texto de skill.

Cada PR levou de 10 a 17 minutos de relógio, quase tudo instalando pacote, rodando teste e esperando o CI. O modelo trabalhou de um a cinco. Os seis juntos custaram uns dez dólares a preço de API.

O teste também achou três defeitos fora do texto da skill, já corrigidos: uma trava que lia `;` como parte do nome da branch, um vigia de CI que segurava a conversa e uma conferência que tratava como novo o código que o formatador só mudou de linha.

## O que mediram por aí

A favor de menos documento:

- [Spec Kit, OpenSpec e BMAD contra o pedido puro](https://www.alekseialeinikov.com/en/blog/topics/programming/spec-kit-vs-openspec-vs-bmad) (dez/2026): com ticket detalhado, 24 de 24 execuções passaram em todos os 36 testes escondidos, com ou sem ferramenta. No modelo médio o Spec Kit gastou 89% mais tokens, o OpenSpec 63% e o BMAD 40%. Com ticket de quatro frases, a regra de cobrança saiu de três jeitos diferentes, também com e sem ferramenta.
- [SWE-Skills-Bench](https://arxiv.org/abs/2603.15401): 92 de 98 skills não mudaram o resultado de forma significativa. As que ajudam trazem o procedimento que o agente pularia. É por isso que esta só diz o que ele pula.
- [SkillsBench](https://arxiv.org/abs/2602.12670): skill curada leva o acerto de 33,9% para 50,5%, e a focada ganha da completa.
- [Arquivo de contexto no repositório](https://arxiv.org/abs/2602.11988): no geral não melhora o acerto e custa 20% a mais.
- [Formato da spec](https://arxiv.org/abs/2608.21747): em modelo forte, quase não importa.

A favor da spec:

- [SpecFirst](https://arxiv.org/abs/2607.27167): em programa escrito do zero, especificar antes acertou de 6,9% a 21,3% a mais.
- [Regra escrita na spec](https://arxiv.org/abs/2609.23270): as violações dessas regras caíram de 148 para 23.
- [Teste gerado a partir da spec](https://arxiv.org/abs/2608.17177): achou 9,8 pontos a mais de defeito.

E um alerta para os dois lados: no [FeatureArc](https://arxiv.org/abs/2610.37434), o agente acerta 62,7% da primeira etapa e só 28,5% da funcionalidade inteira, porque herda o próprio defeito. Daí a suíte completa no fim e a prova de cada parte rodada de novo.

## Quando a spec ainda vale

- **Mais de um time precisa fechar um contrato antes de existir código.** O documento é o acordo.
- **Ninguém sabe ainda o que é o produto.** Aí escrever é pensar.
- **Um programa inteiro do zero, de uma vez.** É onde a medição de fora dá vantagem para ela.
- **Alguém de fora exige o papel:** auditoria, regulação, contrato.

Para esses casos existem `constitution`, `planning`, `phase-gate` e `pre-implementation-audit`. A spec diz o que construir, e a execução continua em partes pequenas com prova.

## O que não está provado

- Trabalho de semanas. Minha medição é de tarefa que cabe em uma ou duas conversas.
- OpenSpec, BMAD e Kiro na minha mão. Rodei o fluxo do superpowers e o Spec Kit. O resto é medição de terceiro.
- Card de um Jira de verdade. O que medi é simulado, com descrição e comentários.
- O Opus nos nove pedidos. Rodei dois deles.
- Projeto grande na bancada. Os meus têm de 7 a 18 arquivos. O tamanho real só aparece nos seis pedidos do GitHub.
- Independência. Os pedidos, os testes escondidos e a skill saíram da mesma mão.

Quem discordar pode medir do mesmo jeito: pedido curto, armadilha plantada no projeto e teste que o agente não vê.

## Referências

### Essenciais
- [Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl — Martin Fowler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html)
- [Context Engineering for Coding Agents — Martin Fowler](https://martinfowler.com/articles/exploring-gen-ai/context-engineering-coding-agents.html)
- [Writing a good CLAUDE.md — HumanLayer](https://www.humanlayer.dev/blog/writing-a-good-claude-md)
- [Building shared coding guidelines for AI — Stack Overflow Blog](https://stackoverflow.blog/2026/03/26/coding-guidelines-for-ai-agents-and-people-too/)

### SDD bem-feito
- [Spec-driven development with AI: GitHub Spec Kit](https://github.blog/ai-and-ml/generative-ai/spec-driven-development-with-ai-get-started-with-a-new-open-source-toolkit/)
- [Diving Into Spec-Driven Development With Spec Kit — Microsoft](https://developer.microsoft.com/blog/spec-driven-development-spec-kit)
- [Kiro: agentic development com engineering rigor](https://kiro.dev/)

### Crítica honesta do SDD
- [Spec Driven Development AI for Teams: Why Solo Specs Fail — Loadsys](https://www.loadsys.com/blog/spec-driven-development-ai-teams/)
- [SDD and Context Engineering — TechChannel](https://techchannel.com/artificial-intelligence/sdd-and-context-engineering/)

### Contexto/Guidelines como filosofia
- [AGENTS.md vs CLAUDE.md — Hivetrail](https://hivetrail.com/blog/agents-md-vs-claude-md-cross-tool-standard)
- [Effective Context Engineering for AI Agents — ML Mastery](https://machinelearningmastery.com/effective-context-engineering-for-ai-agents-a-developers-guide/)
- [Coding Guidelines for Your AI Agents — JetBrains](https://blog.jetbrains.com/idea/2025/05/coding-guidelines-for-your-ai-agents/)

### Comunidade BR
- [Sam Santos (@samsantosb) — Banidos vs Aprovados no fluxo com AI](https://x.com/samsantosb/status/2049590174758105182) (abr/2026, 77,8 mil views)
