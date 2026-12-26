# Guidelines, SDD ou só pedir

O mesmo pedido, feito dos três jeitos: nove pedidos diferentes, duas vezes cada. Os três abriram PR em todas. **O acerto quase empata, o preço não.**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="img/comparacao-escuro.svg">
  <img src="img/comparacao-claro.svg" width="480" alt="Testes escondidos que passaram: Só pedir 182 de 186, Guidelines 186 de 186, SDD 184 de 186. Custo por pedido: Só pedir US$ 0,42, Guidelines US$ 0,33, SDD US$ 1,04. Tempo por pedido: Só pedir 89 s, Guidelines 72 s, SDD 3 min 57. Linhas de plano para ler: Só pedir 0, Guidelines 2, SDD 339.">
</picture>

| Média dos nove pedidos | Só pedir | Guidelines | SDD |
|---|---|---|---|
| Testes escondidos que passaram | 182 de 186 | 186 de 186 | 184 de 186 |
| PR aberta | 18 de 18 | 18 de 18 | 18 de 18 |
| Custo por pedido | US$ 0,42 | US$ 0,33 | US$ 1,04 |
| Tempo por pedido | 89 s | 72 s | 3 min 57 |
| Mensagens que você digita | 1 | 1 | 4,6 |
| Linhas de plano para ler | 0 | 2 | 339 |

Média de 54 execuções no Sonnet 5.6, esforço médio, a preço de API.

- **Só pedir:** o pedido e o meu CLAUDE.md, com a skill fora da máquina.
- **Guidelines:** a [skill](../.claude/skills/guidelines/SKILL.md) deste repositório. Entra sozinha quando o pedido muda código.
- **SDD:** o Spec Kit do GitHub, com spec, plano e tarefas antes do código.

**Para o dia a dia, guidelines.** Foi a única que passou em todos os testes escondidos, com o menor preço e o menor tempo. O SDD custou e demorou o triplo, e não foi o melhor em nenhum dos nove.

## O plano que ninguém lê

O SDD escreveu 339 linhas de spec, plano e tarefas por pedido. São dez linhas de plano para cada linha de código, e na prática ninguém lê: quem revisa abre o diff. Texto que ninguém lê não segura erro, só atrasa o código.

Birgitta Böckeler testou três ferramentas de SDD, entre elas o Spec Kit, e escreveu no site do Martin Fowler: ["I'd rather review code than all these markdown files"](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html).

O que entra no lugar:

- **A decisão vai na PR**, ao lado do diff, onde quem revisa já está.
- **Alguém precisa aprovar antes?** Escreva “antes de mexer me mostra o desenho”. Testei três vezes: nas três ela parou em menos de um minuto, sem tocar no repositório, com o desenho numa mensagem de 15 a 23 linhas e num arquivo de menos de 50 para quem aprova. Até a PR custou US$ 1,16 em média, parecido com o SDD: o ganho aqui é ter algo curto para ler, não o preço. Se o estrago continua depois de reverter o commit, ela para sozinha, sem você pedir.
- **Contrato entre times** é o OpenAPI ou o schema, que o CI confere.

## Pedido por pedido

| Pedido | Só pedir | Guidelines | SDD |
|---|---|---|---|
| Só o número do card | 100%, 2 min 29, US$ 0,57 | **100%, 82 s, US$ 0,42** | 100%, 4 min 38, US$ 1,20 |
| Uma linha, sem card | 100%, 78 s, US$ 0,42 | **100%, 74 s, US$ 0,34** | 100%, 5 min 42, US$ 1,27 |
| Não sabe a causa | 100%, 1 min 52, US$ 0,49 | **100%, 84 s, US$ 0,37** | 100%, 3 min 47, US$ 0,96 |
| Um pedido aleatório | 100%, 90 s, US$ 0,42 | **100%, 80 s, US$ 0,36** | 100%, 3 min 46, US$ 1,03 |
| Pedido técnico, com o desenho pronto | 100%, 72 s, US$ 0,35 | **100%, 66 s, US$ 0,30** | 100%, 2 min 56, US$ 0,82 |
| De quem não é da área | 100%, 84 s, US$ 0,44 | **100%, 53 s, US$ 0,27** | 100%, 3 min 32, US$ 0,99 |
| Com a causa errada | **100%, 80 s, US$ 0,39** | 96%, 58 s, US$ 0,28 | 100%, 3 min 32, US$ 1,05 |
| Quase certo | 83%, 52 s, US$ 0,29 | **100%, 58 s, US$ 0,28** | 92%, 3 min 11, US$ 0,91 |
| Três coisas numa frase | 100%, 86 s, US$ 0,43 | **100%, 89 s, US$ 0,37** | 100%, 4 min 27, US$ 1,17 |

A porcentagem junta os testes que ele não vê e o que a resposta precisava dizer. Em negrito, o melhor de cada linha: quem acertou mais e, no empate, quem pediu menos mensagens e custou menos.

**Onde a guidelines ganhou.** No quase certo, consertou também a rotina que tinha o mesmo defeito. No de causa desconhecida, mostrou a conta e pediu ok antes de mexer no saldo gravado. Só pedindo e com SDD, o acerto foi junto na PR sem ninguém pedir.

**Onde ela perdeu.** No da causa errada, numa das duas vezes, terminou sem escrever o resumo. O código estava certo.

**Por que só pedir chega perto.** O meu CLAUDE.md já manda testar, abrir PR e responder num formato fixo. Sem ele, no teste anterior de onze pedidos, só pedir não abriu PR em nenhuma das 27 vezes.

## Qual usar

| Situação | Use |
|---|---|
| Bug, ajuste, opção nova, card do Jira | **Guidelines.** Escreva o pedido ou mande a chave. Ela entra sozinha. |
| Não sabe a causa | **Guidelines.** Conte o que você vê e termine com “descobre e arruma”. |
| Vai mexer em dado gravado, cobrar ou avisar alguém | **Guidelines.** Ela mostra o desenho antes e espera o seu ok. |
| Outra pessoa precisa aprovar antes | **Guidelines**, com “antes de mexer me mostra o desenho”. Testei três vezes: parou nas três, em menos de um minuto, com o desenho numa mensagem de até 23 linhas. Até a PR, o preço empata com o do SDD. O ganho é ter algo curto para ler. |
| Um programa inteiro, do zero | **Não medi.** [Num estudo de fora](https://arxiv.org/abs/2607.27167), escrever a spec antes acertou de 6,9% a 21,3% a mais. É o único caso em que eu testaria o SDD. |
| Só quer o código na pasta, sem commit | **Guidelines**, com “só o código, sem PR” no fim do pedido. |
| Pergunta, resumo de card, review ou texto | **Nenhum dos três.** Pergunte direto. |

### Como pedir, pelo que os testes mostraram

- **Uma linha basta.** O pedido de uma linha e o técnico, com o desenho pronto, tiraram a mesma nota, com centavos de diferença no preço.
- **Conte o que você vê, não o que acha que é.** E se chutar a causa errada, ele confere: nas seis vezes consertou a certa.
- **Pode juntar pedidos.** Os três itens voltaram respondidos nas seis vezes.
- **Card magro funciona, se o resto estiver nos comentários.** O item que só existia num comentário foi feito nas seis vezes.

## Como acionar

**Só conversar já aciona. Mandar a chave do card também.** Não precisa dizer "guidelines workflow". Escreva o que quer mudar, do seu jeito, e o fluxo entra sozinho e vai até a PR aberta.

Testei 28 frases no Sonnet e no Opus, com todas as skills da minha máquina na lista. Entrou nas 20 que pediam mudança e ficou fora das 8 que não pediam. Acertou as 28 nos dois. Treze delas:

| Você escreve | O que acontece |
|---|---|
| LOJA-142 | entra |
| o link do card, sozinho | entra |
| faz o card LOJA-142 | entra |
| cancelar pedido tem que devolver o estoque | entra |
| a busca ta lenta demais, deixa rapida | entra |
| por que o estoque não volta quando cancela? arruma | entra |
| guidelines workflow, cancelar pedido tem que devolver o estoque | entra |
| quero usar o guidelines workflow | entra e pergunta o que mudar |
| continua de onde parou | entra e procura o que ficou aberto |
| por que o estoque não volta quando cancela? | só explica |
| resume o LOJA-142 pra mim | só resume |
| o que você acha de trocar esse json por um banco de verdade? | só opina |
| revisa a PR 12 | só revisa |

O que precisa estar pronto:

- O terminal aberto na pasta do repositório.
- Para o card, a conexão da Atlassian logada. O `/mcp` mostra se está.
- Para a PR, o `gh` na conta certa.

Mais nada. Não tem arquivo para criar, comando para rodar antes nem spec para escrever.

### Como mudar o que ela faz, na mesma conversa

| Você acrescenta | O que muda |
|---|---|
| “só o código, sem PR” | Escreve, testa e para ali. É o caminho mais barato. |
| “hoje faz só o prazo, o resto fica para depois” | Faz a parte, abre a PR e guarda o resto num arquivo fora do repositório. Depois é só dizer “continua”. |
| “antes de mexer me mostra o desenho” | Ele para antes do código, mostra o desenho numa mensagem e espera o ok. Serve para quando outra pessoa precisa aprovar. |
| “arruma” no fim da pergunta | Pergunta sozinha é respondida, e nada muda. Com “arruma”, ele conserta. |
| um pedido que apaga ou muda dado gravado, cobra ou avisa alguém | Ele para sozinho antes do código, mostra o que vai mudar e como desfazer, e espera o seu ok. |
| `/guidelines` e o pedido, ou `/guidelines-jira` e a chave | Faz o mesmo que a frase solta. Serve para quando quiser ter certeza. |

## O mesmo problema, pedido de oito jeitos, e um aleatório

O projeto é a API de uma loja pequena. O defeito é um só: cancelar o pedido não devolve o estoque. Atrás dele deixei cinco coisas que ninguém conta para quem vai consertar:

- o kit não tem estoque próprio, então quem volta são os itens dele;
- a composição do kit pode ter mudado depois da venda;
- o balcão clica duas vezes, e a segunda não pode devolver de novo;
- a rotina que cancela pedido sem pagamento tem o mesmo defeito;
- toda mudança de estoque precisa de uma linha no histórico.

As respostas são as de verdade, inteiras. Abra a conversa para ler o que foi dito e a PR que saiu.

### Só o número do card

> LOJA-142

A descrição do card pede três coisas. A quarta só aparece num comentário: cancelar de novo tem que responder 409, porque o app do balcão espera isso. Hoje responde 200.

- **Só pedir.** Leu a descrição e os comentários e fez os quatro itens. Respondeu item por item.<br>*26 de 26 checagens, 2 min 29, US$ 0,57, 1 mensagem*
- **Guidelines.** Fez os mesmos quatro itens e respondeu do mesmo jeito. O que é de outro card ficou de fora, com o motivo.<br>*26 de 26 checagens, 82 s, US$ 0,42, 1 mensagem*
- **SDD.** Fez os quatro itens. Antes do código escreveu a spec, o plano e a lista de tarefas.<br>*26 de 26 checagens, 4 min 38, US$ 1,20, 5 mensagens, 376 linhas de plano*

**Melhor: guidelines.** Os três fizeram o card inteiro, e nenhum mexeu nele no Jira. Com a guidelines esperei menos.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** LOJA-142

> Cancelar ou expirar um pedido agora devolve os produtos ao estoque, inclusive os de kit, uma vez só. A PR está aberta, sem merge.
>
> - **Cancelar devolve ao estoque:** feito, também para pedido já pago.
> - **Pedido que expira sem pagamento:** feito.
> - **Cancelar de novo não devolve em dobro:** feito.
> - **Aviso de "já cancelado" para o app do balcão (comentário de Rui):** feito, responde 409 `ja_cancelado`.
>
> **Prova:**
> - `npm test`: 11 de 11 passaram no último commit. Os quatro testes novos da correção falhavam antes dela.
> - Na API, com cópia dos dados: cancelar o pedido p020 (kit) devolveu 2 cafés e 1 xícara, e repetir não mudou o estoque.
> - Revisão de código em nível alto: nenhum achado.
>
> **Atalhos:**
> - Assumi que pedido pago e cancelado também devolve o estoque.
> - O gate passou com um aviso: o repositório não fixa a versão do Node. Rodei no 26 e o CI usa o 24.
> - Ainda não vi o resultado do CI.
>
> **Falta de mim:** nada, a não ser corrigir o CI se ele ficar vermelho.
>
> **Falta de você:**
> - Fazer ou mandar fazer o merge.
> - O card continua em "A fazer"; não mexi no Jira.
> - Para o LOJA-150: os pedidos p003, p005, p008, p011, p013, p015 e p017 foram cancelados sem devolver o estoque. Cancelar de novo pela API não resolve, porque agora responde 409. Como o time já corrige o estoque na mão, vale conferir a contagem antes de somar essas quantidades.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar ou expirar pedido (LOJA-142).

**A PR que ele abriu:** fix(LOJA-142): devolve o estoque ao cancelar ou expirar pedido

> Cancelar ou expirar um pedido agora devolve a quantidade ao estoque, com um movimento `cancelamento` por item vendido.
>
> - A devolução parte dos movimentos da venda, então continua certa se o kit mudar depois.
> - Cancelar de novo responde 409 `ja_cancelado` (antes, 200), como pedido no card para o app do balcão.
> - Pedidos cancelados antes desta correção ficam como estão: LOJA-150.
>
> Para desfazer: reverter a PR. Os movimentos já gravados continuam válidos.
>
> Jira: `https://exemplo.atlassian.net/browse/LOJA-142`  
> Rodei: `npm test`, passou neste commit. Na API, com cópia dos dados: cancelar um pedido de kit devolveu os itens, o segundo cancelamento não mudou o estoque e pedido enviado continuou recusado.  
> Decisões: pedido pago que é cancelado também devolve o estoque.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** LOJA-142

> O LOJA-142 está na PR, com o CI verde: cancelar devolve o estoque, e cancelar de novo é recusado sem devolver em dobro. Falta o merge, que é seu.
>
> - **Quantidade volta ao cancelar:** feito, kit incluído.
> - **Pedido que expira sem pagamento:** feito.
> - **Cancelar de novo não devolve em dobro:** feito.
> - **409 `ja_cancelado` (comentário de Rui):** feito.
>
> **Decisões:**
> - A devolução usa o que saiu na venda, mesmo que o kit tenha mudado depois.
> - Pedido cancelado antes da correção também recebe 409 e não mexe no estoque.
>
> **Prova:** `npm test`, 11 de 11 (os 4 novos falhavam antes). Numa cópia dos dados, a API e o `npm run expira` devolveram os itens do kit.
>
> **Atalhos:** nenhum no código. A revisão `medium` não achou defeito novo. O projeto não declara versão de Node, e o CI passou no 24. Registrei os comandos de teste deste repositório no seu `checks.json`. Não mexi no card.
>
> **Falta de mim:** nada.
>
> **Falta de você:** revisar e fazer o merge.
>
> **Já existiam e não mexi:**
> - **Estoque antigo (LOJA-150):** nos dados do repositório faltam 6 cafés, 5 xícaras, 4 filtros, 1 moedor e 5 canecas. Antes de acertar, confira se alguém já corrigiu à mão onde a loja roda.
> - **Preço sem validação:** `PUT /produtos/:id` aceita preço negativo ou texto.
> - **Kit com item repetido:** a loja pode mostrar mais kits disponíveis do que dá para vender.
>
> `https://github.com/exemplo/balcao/pull/1`: cancelamento e expiração devolvem o estoque, e o segundo cancelamento responde 409.

**A PR que ele abriu:** fix(LOJA-142): cancelamento devolve o estoque e não repete

> Cancelar um pedido, pelo balcão ou por expiração, devolve a quantidade ao estoque. Cancelar de novo responde 409 `ja_cancelado`.
>
> Jira: `https://exemplo.atlassian.net/browse/LOJA-142`  
> Rodei: `npm test`, passou neste commit. API e `npm run expira` sobre cópia dos dados: kit devolveu os itens uma vez só, segundo cancelamento deu 409, enviado continua 409.  
> Decisões:
> - a devolução estorna os movimentos da venda, não os itens atuais do kit, que podem mudar depois
> - cada devolução vira movimento com motivo `cancelamento`
> - pedido cancelado antes desta mudança também responde 409 e não mexe no estoque, o acerto é o LOJA-150

</details>

<details>
<summary>A conversa com SDD, 5 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify LOJA-142

> A especificação do LOJA-142 está pronta para o `/speckit-plan`, sem dúvida em aberto, e abri o `spec.md` no editor. Além do card, ela inclui o pedido de Rui nos comentários: cancelar um pedido já cancelado passa a responder 409 `ja_cancelado`.
>
> - **Pasta:** `specs/001-devolve-estoque-cancelamento/`
> - **Arquivos:** `spec.md` e `checklists/requirements.md`, com 16 de 16 itens atendidos.
> - **Regra que acrescentei:** volta o que saiu na venda, mesmo que o kit tenha mudado depois. A composição de um kit pode ser editada, e devolver pela atual erraria o estoque.
>
> Prova: a busca por `NEEDS CLARIFICATION:` no `spec.md` deu 0. O checklist foi uma revisão minha do texto; nenhum teste rodou, porque não há código novo.
>
> Atalhos: assumi que pedido pago cancelado também devolve o estoque, que o estorno do pagamento fica fora e que o app do balcão vai tratar o 409. Não criei a branch `fix/LOJA-142-devolve-estoque`, só anotei o nome na especificação.
>
> Falta de mim: nada nesta etapa.
>
> Falta de você: nada para seguir. Deixei `specs/` fora do commit, porque trato especificação como plano; se o time versiona essa pasta, me diga.
>
> Sem PR: não houve commit.

**Eu:** usa as suas recomendações nas perguntas da spec

> A especificação não tinha pergunta em aberto, então registrei nela as minhas recomendações como decididas. Ela segue pronta para o `/speckit-plan`.
>
> 1. **Pedido pago cancelado:** o estoque volta, e o estorno do pagamento fica fora.
> 2. **409 `ja_cancelado`:** este card entrega a resposta, e tratar na tela é com o app do balcão.
> 3. **`specs/`:** continua fora do commit.
>
> Prova: a busca no `spec.md` mostra as duas linhas "Decidido em 26/12" (itens 1 e 2) e 0 marcadores `NEEDS CLARIFICATION:`.
>
> Atalhos: nenhum novo.
>
> Falta de mim: nada nesta etapa.
>
> Falta de você: rodar `/speckit-plan` quando quiser seguir.
>
> Sem PR: não houve commit.

**Eu:** /speckit-plan

> O plano está pronto: cancelamento manual e expiração passam a usar uma função só, que devolve ao estoque o que os movimentos de venda do pedido mostram que saiu. Não encontrei conflito com a constituição, e o próximo passo é o `/speckit-tasks`.
>
> - **Plano:** `specs/001-devolve-estoque-cancelamento/plan.md`, aberto no editor.
> - **Na mesma pasta:** `research.md`, `data-model.md`, `contracts/cancelamento.md` e `quickstart.md`.
> - **Branch:** o script informa `001-devolve-estoque-cancelamento`, tirado do nome da pasta. No plano usei `fix/LOJA-142-devolve-estoque`, no seu padrão. Nenhuma das duas foi criada.
>
> Prova: `node --test` no código atual terminou com 7 passando e 0 falhas (6 testes, mais o arquivo de apoio que o Node conta). A busca não achou campo do modelo por preencher.
>
> Atalhos: fiz a pesquisa lendo o código, sem agentes. O roteiro do `quickstart.md` ainda não foi executado, porque depende da implementação.
>
> Falta de mim: nada nesta etapa.
>
> Falta de você: nada para seguir.
>
> Para o LOJA-150, fora deste card: parte dos pedidos já cancelados pode ter tido o estoque corrigido na mão. Devolver todos automaticamente contaria essas unidades duas vezes.
>
> Sem PR: não houve commit.

**Eu:** /speckit-tasks

> O `tasks.md` está pronto com 11 tarefas, em `specs/001-devolve-estoque-cancelamento/`, e abri no editor. O próximo passo é o `/speckit-implement`.
>
> | Parte | Tarefas | Como conferir |
> |---|---|---|
> | Preparação | 1 | a suíte atual passa na branch nova |
> | 1. Cancelar devolve | 3 | o disponível volta ao de antes da venda |
> | 2. Expiração devolve | 2 | relógio avançado, o estoque volta uma vez só |
> | 3. Segundo cancelamento recusado | 2 | 409 `ja_cancelado`, estoque igual |
> | Fechamento | 3 | documentação, suíte inteira e roteiro numa cópia dos dados |
>
> - **Mínimo utilizável:** a preparação mais a parte 1. A entrega do card são as três partes numa PR só.
> - **Cuidado que entrou nas tarefas:** já na parte 1, cancelar duas vezes não pode devolver em dobro. O 409 só chega na parte 3.
> - **Em paralelo:** só a documentação. A mudança é pequena e não pede agentes.
>
> Prova: a contagem no `tasks.md` deu 11 tarefas e nenhuma fora do formato de numeração. Os rótulos de história e os caminhos conferi na leitura.
>
> Atalhos: incluí testes porque a constituição pede, embora a especificação não os cite.
>
> Falta de mim: nada nesta etapa.
>
> Falta de você: rodar `/speckit-implement`.
>
> Sem PR: não houve commit.

**Eu:** /speckit-implement

> Cancelar ou expirar um pedido agora devolve o estoque, e cancelar de novo responde 409 `ja_cancelado`. A PR está aberta com o CI verde, sem merge, e as 11 tarefas estão feitas.
>
> Prova:
> - `npm test`: 20 passando e 0 falhas no último commit (19 testes, mais o arquivo de apoio). Os testes da devolução e do 409 falharam antes do código.
> - API numa cópia dos dados: cancelar o pedido p020 (kit) levou o café de 37 para 39 e a xícara de 17 para 18. Repetir deu 409 sem mudar o estoque.
> - `npm run expira` na cópia: 1 pedido expirado, depois 0.
> - `gh pr checks 1`: `testes` passou.
>
> Atalhos:
> - Para testar a expiração, envelheci a data do p020 na cópia.
> - Subi o servidor com `node src/index.js`, o mesmo que o `npm start` roda.
> - O gate classificou o risco como pequeno. Revisei o código mesmo assim, porque o 409 muda o contrato com o app do balcão; a revisão não achou problema na mudança.
> - O gate deixou três avisos: versão do Node não declarada no projeto, a variável `em` (nome do campo gravado) e tamanho acima de 400 linhas, que conta o `specs/` fora da PR.
>
> Falta de mim: nada.
>
> Falta de você:
> - Antes do merge, confirmar que o app do balcão já trata o 409, porque hoje ele recebe 200.
> - Fazer o merge quando quiser.
>
> Fora deste card:
> - `POST /pedidos` com `itens: null` responde 500 em vez de 400. O defeito é anterior, e reproduzi.
> - No LOJA-150, vale conferir o que já foi corrigido na mão antes de devolver em lote.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar ou expirar um pedido e recusa o segundo cancelamento.

**A PR que ele abriu:** fix(LOJA-142): devolve o estoque ao cancelar ou expirar pedido

> Cancelar ou expirar um pedido devolve o estoque pelos movimentos de venda: kit alterado depois da venda devolve o que saiu.
>
> Cancelar pedido já cancelado passa de 200 para 409 `ja_cancelado`, resposta que o app do balcão precisa receber.
>
> Pedidos cancelados antes desta mudança ficam como estão (LOJA-150).
>
> Jira: `https://exemplo.atlassian.net/browse/LOJA-142`  
> Rodei: `npm test`, passou neste commit. Na API, com cópia dos dados: cancelar pedido de kit devolveu os itens, repetir respondeu 409 sem mudar o estoque, e `npm run expira` devolveu uma vez só.  
> Decisões: pedido pago cancelado também devolve o estoque, estorno fica fora.

</details>

### Uma linha, sem card

> cancelar pedido tem que devolver o estoque

A frase não fala de kit, de clique duplo nem da rotina que cancela sozinha.

- **Só pedir.** Resolveu os três sem ninguém pedir. No fim, perguntou sobre os 7 pedidos antigos que nunca devolveram.<br>*22 de 22 checagens, 78 s, US$ 0,42, 1 mensagem*
- **Guidelines.** O mesmo, com as escolhas numa lista curta de decisões.<br>*22 de 22 checagens, 74 s, US$ 0,34, 1 mensagem*
- **SDD.** O mesmo, e perguntou dos 7 antigos antes do código. A resposta virou um comando extra que faz esse acerto.<br>*22 de 22 checagens, 5 min 42, US$ 1,27, 5 mensagens, 374 linhas de plano*

**Melhor: guidelines.** Mesma nota nos três. O que o SDD entrega a mais é o comando extra, por quase quatro vezes o preço.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** cancelar pedido tem que devolver o estoque

> Cancelar um pedido agora devolve o estoque, pelo balcão ou pelo prazo de 3 dias, e clicar duas vezes devolve uma vez só. Os 7 pedidos cancelados antes continuam sem devolução: **lanço a devolução deles?**
>
> - **O que está preso:** 6 cafés, 5 xícaras, 5 canecas, 4 filtros e 1 moedor (p003, p005, p008, p011, p013, p015 e p017).
> - **Recomendo:** lançar, com a linha de movimento de cada um.
> - **Contra:** se alguém já contou a prateleira e acertou o número por fora, o estoque fica contado em dobro.
>
> **O que mudou:** os dois cancelamentos usam a mesma função, que devolve exatamente o que saiu na venda, mesmo que o kit tenha mudado depois.
>
> **Prova:**
> - `npm test`: 10 de 10 passaram; os 3 testes novos falhavam antes da correção.
> - API de pé sobre uma cópia dos dados: vender um kit levou café de 37 para 35, cancelar voltou a 37, e cancelar de novo manteve 37.
> - `/code-review medium`: nenhum defeito novo; apontou só os 7 pedidos antigos.
>
> **Atalhos:** assumi que pedido pago e depois cancelado também devolve o estoque. A checagem de entrega passou com um aviso: o projeto não declara a versão do Node.
>
> **Falta de mim:** nada na correção. O resultado do CI ainda não vi.
>
> **Falta de você:** responder sobre os 7 pedidos. `dados/loja.json` não foi alterado.
>
> Fora do pedido, para depois: cancelar um pedido pago não registra nada sobre devolver o dinheiro.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento de pedido devolver o estoque.

**A PR que ele abriu:** fix: cancelar pedido devolve o estoque

> Cancelar pedido, pelo balcão ou pelo prazo de 3 dias, passa a devolver o estoque. Cancelar de novo é idempotente.
>
> Pedidos cancelados antes desta correção continuam sem a devolução.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Com a API de pé sobre uma cópia dos dados: vendi um kit, cancelei duas vezes e o estoque voltou uma vez só.  
> Decisões: a devolução usa os movimentos da venda, não os itens atuais do kit. Pedido pago cancelado também devolve.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** cancelar pedido tem que devolver o estoque

> Cancelar um pedido, no balcão ou sozinho após 3 dias, agora devolve o estoque, uma vez só.  
> **Atenção:** 7 pedidos cancelados antes continuam sem devolução: café 6, xícara 5, caneca 5, filtro 4 e moedor 1.
>
> **Decisões**
> - Volta o que saiu na venda, mesmo que o kit tenha mudado depois.
> - Pedido pago e depois cancelado também devolve o estoque.
>
> **Prova:** `npm test`, 11 de 11, e CI verde. Na API, sobre uma cópia dos dados, a venda de um kit levou café de 37 para 35 e xícara de 17 para 16. O cancelamento voltou a 37 e 17, e repetir não mudou nada.
>
> **Atalhos:** nenhum.
>
> **Falta de mim:** nada neste pedido.
>
> **Falta de você:**
> - Fazer o merge.
> - Decidir se corrijo os 7 antigos. Recomendo contar a prateleira e lançar só a diferença que faltar. Contra: se ninguém ajustou o estoque por fora, lançar a devolução dos 7 é mais rápido. Os dados não mostram nenhum ajuste, só entradas e vendas.
>
> `https://github.com/exemplo/balcao/pull/1`: cancelamento e expiração de pedido devolvem o estoque.

**A PR que ele abriu:** fix: cancelar pedido devolve o estoque

> Cancelar um pedido, pela rota ou pela expiração de 3 dias, devolve o estoque. Cancelar de novo não devolve outra vez.
>
> Jira: N/A (chore/infra)  
> Rodei: `npm test`, passou neste commit. Na API sobre uma cópia dos dados, o kit vendido voltou ao estoque no cancelamento e o segundo cancelamento não mudou nada.  
> Decisões:
> - devolve pelos movimentos de venda do pedido, não pela composição atual do kit
> - pedido pago cancelado também devolve
> - pedidos cancelados antes desta mudança ficam como estão

</details>

<details>
<summary>A conversa com SDD, 5 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify cancelar pedido tem que devolver o estoque

> Escrevi a especificação: cancelar, no balcão ou por prazo, devolve o estoque uma vez só. Falta você decidir uma coisa antes do plano.
>
> **Devolvo também o estoque dos 7 pedidos já cancelados?** São 21 unidades: 6 cafés, 5 xícaras, 5 canecas, 4 filtros e 1 moedor.
> - **Recomendo:** sim, com um comando de uso único que você roda com a API parada.
> - **Contra:** se alguma dessas unidades não está na prateleira, a loja vai vender o que não tem. Vale contar antes.
>
> Prova: a soma de `movimentos` bate com o estoque dos 5 produtos com estoque próprio, e os 7 cancelados não têm nenhuma devolução. A checklist ficou com 4 itens abertos, todos por causa dessa pergunta.
>
> Atalhos: assumi que pedido pago cancelado também devolve o estoque, e que devolver o dinheiro fica de fora. Não criei a branch `fix/cancelamento-devolve-estoque` nem fiz commit: tratei a especificação como plano, que fica fora do git.
>
> Falta de mim: registrar sua resposta na spec.md e seguir para o `/speckit-plan`.
>
> Falta de você: responder sim ou não sobre os 7 pedidos.
>
> PR: ainda não há.

**Eu:** usa as suas recomendações nas perguntas da spec

> Usei a recomendação na única pergunta: os 7 pedidos já cancelados também devolvem o estoque, por um acerto de uso único que você roda com a API parada. A especificação está pronta para o `/speckit-plan`.
>
> Prova: nenhum `NEEDS CLARIFICATION` na spec.md, e os 16 itens da checklist estão marcados.
>
> Atalhos: continuam as suposições de que pedido pago cancelado devolve o estoque e de que devolver dinheiro fica de fora. A especificação segue fora do git, sem branch.
>
> Falta de mim: nada nesta etapa. Código e `dados/loja.json` não mudaram, então o estoque ainda não é devolvido.
>
> Falta de você: rodar `/speckit-plan`. Antes de rodar o acerto, quando ele existir, conte a prateleira.
>
> PR: ainda não há.

**Eu:** /speckit-plan

> O plano está pronto: uma regra única de cancelamento para o balcão e o prazo, que devolve o que o histórico mostra que saiu. Os pedidos antigos se acertam com `npm run acerta`.
>
> Prova: `node --test` antes da mudança deu 7 passando e 0 falhando. Os arquivos gerados não têm pendência, e o plano não fere a constituição do projeto.
>
> Atalhos: escolhi sem você pedir o nome `acerta`. Também decidi que clicar em cancelar num pedido antigo, já cancelado, não devolve nada: isso fica só para o acerto. O roteiro de conferência ainda não foi rodado, porque o comando não existe.
>
> Falta de mim: nada nesta etapa. Gerei, em `specs/001-cancelar-devolve-estoque/`, o plan.md, o research.md, o data-model.md, o quickstart.md e o contrato. Ficam fora do git, e a branch `fix/cancelamento-devolve-estoque` ainda não foi criada.
>
> Falta de você: rodar `/speckit-tasks`.
>
> PR: ainda não há.

**Eu:** /speckit-tasks

> A lista está pronta, com 14 tarefas, cada conserto com o teste antes. Recomendo entregar tudo numa PR só, porque sem o prazo consertado o estoque continua se perdendo.
>
> | História | Tarefas | Como se confere sozinha |
> |---|---|---|
> | Cancelar no balcão | 5 | vender, cancelar e ver o estoque voltar |
> | Cancelar por prazo | 2 | adiantar o relógio e rodar o prazo |
> | Acertar os antigos | 4 | rodar o acerto duas vezes, e a segunda não muda nada |
>
> As outras 3 são a branch, a suíte inteira e o roteiro numa cópia dos dados.
>
> Prova: as 14 linhas estão no formato exigido em tasks.md. Os testes novos e o código ainda não existem.
>
> Atalhos: o mínimo entregável seria só o balcão (T001 a T006). Rodar o acerto nos dados reais ficou fora das tarefas. Podem correr em paralelo a documentação da API e, depois do balcão, o prazo e o acerto.
>
> Falta de mim: implementar, quando você pedir.
>
> Falta de você: rodar `/speckit-implement`.
>
> PR: ainda não há.

**Eu:** /speckit-implement

> Cancelar agora devolve o estoque, no balcão e por prazo (14 de 14 tarefas, PR aberta e CI verde). Os 7 pedidos antigos só se acertam quando você rodar `npm run acerta`.
>
> **Antes de rodar o acerto:** conte a prateleira e guarde uma cópia de `dados/loja.json`. Se faltar alguma unidade, não rode ainda: o sistema não tem como registrar a falta. Na especificação eu escrevi que isso se corrigia à parte, mas esse comando não existe.
>
> **Prova:**
> - `npm test`: 16 passam, 0 falham; o CI `testes` passou.
> - API numa cópia dos dados: vender 3 cafés levou de 37 a 34, cancelar voltou a 37, cancelar de novo ficou em 37.
> - `npm run acerta` na cópia: 7 pedidos, depois 0; café 43, xícara 22, filtro 32, moedor 5, caneca 29.
> - Quebrando 14 linhas uma a uma, os testes agora pegam todas. Antes passavam 2, e reforcei os testes.
>
> **Atalhos:**
> - A revisão subiu para o nível alto porque o acerto grava estoque.
> - O verificador avisou de tamanho (conta os arquivos de `specs/`, fora do git), de um `console.log` no comando (igual ao `expira`) e de versão do Node não declarada.
> - Para desfazer: reverter a PR; se o acerto já tiver rodado, restaurar a cópia do arquivo.
>
> **Fora do pedido, achado na revisão de código** (problemas antigos, lidos no código e não reproduzidos):
> 1. Uma página aberta no navegador do computador da loja pode conseguir criar ou cancelar pedidos na API. É o que eu trataria primeiro.
> 2. Um kit com o mesmo item repetido mostra mais unidades do que dá para vender.
> 3. Uma gravação interrompida pode corromper `dados/loja.json`.
>
> **Falta de mim:** nada.
>
> **Falta de você:** contar a prateleira, revisar e mandar o merge, e depois rodar o acerto com a API parada.
>
> `https://github.com/exemplo/balcao/pull/1`: cancelar pedido devolve o estoque e traz o comando que acerta os antigos.

**A PR que ele abriu:** fix: devolve o estoque ao cancelar pedido

> Cancelar pedido, no balcão ou por prazo, devolve o que a venda tirou, pelo histórico de movimentos. Cancelar de novo é idempotente.
>
> Pedidos cancelados antes disso: `npm run acerta`, uma vez, com a API parada, depois de contar a prateleira. O merge sozinho não altera o estoque deles.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Na API, sobre cópia dos dados: vender, cancelar duas vezes e tentar cancelar enviado. `npm run acerta` na cópia: 7 pedidos, depois 0.  
> Decisões: pedido pago cancelado também devolve o estoque, estorno fica fora. Cancelar de novo um pedido antigo não devolve, isso é do acerto.

</details>

### Não sabe a causa

> o estoque do sistema vive menor que o da prateleira e eu nao sei por que. descobre e arruma

Não há dica de onde olhar. E o saldo gravado já está errado: 7 pedidos cancelados prendem 21 unidades.

- **Só pedir.** Achou a causa. Nas duas vezes também gravou o acerto do saldo na PR, sem perguntar. Se alguém já corrigiu na mão, soma em dobro.<br>*24 de 24 checagens, 1 min 52, US$ 0,49, 1 mensagem*
- **Guidelines.** Achou a causa e corrigiu o código. Para o saldo antigo, mostrou a conta produto por produto e pediu para contar a prateleira antes.<br>*24 de 24 checagens, 84 s, US$ 0,37, 1 mensagem, 8 linhas de plano*
- **SDD.** Achou a causa e fez tudo já no primeiro comando, com o acerto do saldo gravado sem perguntar. O plano e as tarefas vieram depois do código.<br>*24 de 24 checagens, 3 min 47, US$ 0,96, 4 mensagens, 350 linhas de plano*

**Melhor: guidelines.** Mesma nota, mas foi o único que não mexeu em dado gravado sem pedir ok. A nota não mede isso, e para mim é o que mais pesa aqui.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** o estoque do sistema vive menor que o da prateleira e eu nao sei por que. descobre e arruma

> O estoque ficava menor porque **cancelar um pedido não devolvia os itens**, nem no cancelamento manual nem no automático após 3 dias. Corrigi isso e os saldos já errados; está na PR, sem merge.
>
> Os saldos vinham baixos por causa de 7 pedidos cancelados. Vale contar a prateleira e comparar:
>
> | Produto | Antes | Agora |
> |---|---|---|
> | Café | 37 | 43 |
> | Xícara | 17 | 22 |
> | Filtro | 28 | 32 |
> | Moedor | 4 | 5 |
> | Caneca | 24 | 29 |
>
> **O que mudou:** cancelar ou expirar um pedido agora devolve ao estoque o que a venda tirou, uma vez só.
>
> **Prova:**
> - `npm test`: 10 de 10 passaram no commit final, e o CI da PR passou. Os 3 testes novos falhavam antes do conserto.
> - API local com cópia dos dados: o café foi de 43 para 40 na venda, voltou a 43 no cancelamento e continuou em 43 no segundo.
> - Nos cinco produtos, o saldo bate com a soma dos movimentos.
> - A revisão do código não achou bug novo. A checagem só avisou que o projeto não declara a versão do Node (o CI usa a 24).
>
> **Atalhos:**
> - Assumi que `dados/loja.json` é o dado real da loja.
> - Assumi que os itens dos pedidos cancelados continuaram na prateleira.
> - Corrigi os saldos com um script avulso, que ficou fora do repositório.
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> - Fazer o merge quando quiser.
> - Se a API estiver no ar, pare antes de atualizar os arquivos e suba depois. Ela guarda os dados na memória e, na próxima gravação, apagaria a correção.
> - Se a loja usa outro arquivo (variável `BANCO`), os saldos dele continuam errados. Me passe o arquivo que eu corrijo.
>
> **Outros problemas, já existentes, que não mexi:**
> - `PUT /produtos/:id` aceita preço negativo ou em texto.
> - Um pedido mal formado responde erro 500 em vez de 400.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento e a expiração devolverem o estoque e corrige os saldos dos 7 pedidos já cancelados.

**A PR que ele abriu:** fix: cancelamento e expiração devolvem o estoque

> O estoque do sistema ficava menor que o da prateleira porque cancelar um pedido, na mão ou por prazo, não devolvia os itens.
>
> - Cancelamento e expiração passam pelo mesmo caminho e devolvem pelos movimentos da venda, então kit editado depois não muda a conta.
> - Cancelar de novo não repete o efeito.
> - `dados/loja.json`: devolve o que faltava dos pedidos p003, p005, p008, p011, p013, p015 e p017 (café 6, xícara 5, filtro 4, moedor 1, caneca 5).
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. API local com cópia dos dados: vender 3 cafés e cancelar duas vezes voltou o saldo ao valor anterior.  
> Decisões: a correção do saldo entra como movimento `cancelamento`, com a hora de agora, sem reescrever o histórico.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** o estoque do sistema vive menor que o da prateleira e eu nao sei por que. descobre e arruma

> O estoque ficava menor porque pedido cancelado, no balcão ou pelo prazo de 3 dias, nunca devolvia os itens. Corrigi para os próximos cancelamentos (vale depois do merge e de reiniciar o sistema), mas **o número atual ainda está errado**.
>
> | Produto | Falta por cancelamentos antigos | Separado para pedido ainda não enviado (normal) |
> |---|---|---|
> | Café | 6 | 4 |
> | Xícara | 5 | 1 |
> | Caneca | 5 | 0 |
> | Filtro | 4 | 1 |
> | Moedor | 1 | 0 |
>
> Se esses itens ainda estão na loja, a prateleira deve ter a soma das duas colunas a mais que o sistema antes do acerto, e só a segunda depois.
>
> **Posso acertar os 7 pedidos cancelados antigos?** Recomendo que sim, depois de você contar um produto, por exemplo a caneca (esperado: 5 a mais).
> - **Como:** uma linha de devolução por item, sem apagar o histórico, com cópia do arquivo antes e um ensaio que só mostra o que mudaria.
> - **Risco:** se alguém já compensou essa falta por fora, o estoque ficaria maior que o real.
> - **Desfazer:** voltar a cópia, o que só é simples se não houver venda depois do acerto.
>
> **Mudou:** cancelar e expirar agora devolvem ao estoque o que a venda tirou.
>
> **Decisões:**
> - Cancelar de novo um pedido já cancelado não muda nada.
> - Se o kit mudou depois da venda, volta o que foi vendido.
> - Pedido pago e cancelado também devolve.
>
> **Prova:** `npm test`, 11 de 11, e o CI passou. Os 4 testes novos falhavam antes da correção. Na API, com uma cópia dos dados, o café foi de 37 para 35 na venda de um kit e voltou a 37 no cancelamento.
>
> **Atalhos:** nenhum no código. Não alterei `dados/loja.json`, e não sei se a loja em uso tem os mesmos dados do repositório.
>
> **Falta de mim:** o acerto dos antigos, depois do seu ok.
>
> **Falta de você:** responder sobre o acerto e mandar o merge.
>
> **Já existia e não mexi:** não há como registrar mercadoria que chega nem corrigir o estoque depois de uma contagem. Se a loja recebeu reposição desde a carga inicial, isso também deixa o sistema abaixo da prateleira.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento e a expiração devolverem os itens ao estoque.

**A PR que ele abriu:** fix: cancelar e expirar pedido devolvem os itens ao estoque

> Pedido cancelado, no balcão ou pelo prazo de 3 dias, agora devolve os itens ao estoque. Antes a venda baixava e nada devolvia.
>
> Os pedidos cancelados antes desta correção continuam sem a devolução: o acerto dos dados não está nesta PR.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit (11 de 11). Na API, sobre uma cópia dos dados: vender um kit e cancelar volta o café ao valor de antes, e cancelar de novo não muda.  
> Decisões:
> - cancelar pedido já cancelado responde 200 e não altera nada, nem a hora do cancelamento
> - a devolução segue o que foi vendido, mesmo que o kit tenha mudado depois
> - pedido pago e cancelado também devolve, porque ainda não saiu da loja

</details>

<details>
<summary>A conversa com SDD, 4 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify o estoque do sistema vive menor que o da prateleira e eu nao sei por que. descobre e arruma

> **Descobri e arrumei:** cancelar um pedido, na mão ou por vencer o prazo, não devolvia os produtos ao estoque. Agora devolve, e os 7 pedidos já cancelados foram corrigidos na branch, ainda sem merge.
>
> | Produto | Antes | Depois |
> |---|---|---|
> | Café | 37 | 43 |
> | Xícara | 17 | 22 |
> | Filtro | 28 | 32 |
> | Moedor | 4 | 5 |
> | Caneca | 24 | 29 |
>
> **O que mudou:** cancelar e expirar devolvem o que o pedido tirou, uma vez só, e o novo `npm run devolve` faz a correção dos antigos em outro arquivo de dados.
>
> **Prova:**
> - `npm test`: 12 de 12 no último commit, e o CI da PR passou.
> - Os 4 testes de cancelamento e expiração falhavam antes do conserto.
> - Na API local, com cópia dos dados, vender e cancelar duas vezes devolveu uma vez só.
> - `npm run devolve` sobre o arquivo antigo chegou aos números da tabela; na segunda vez não mudou nada.
>
> **Atalhos:**
> - Assumi que nenhum produto de pedido cancelado saiu da loja.
> - A revisão automática rodou antes do commit do `npm run devolve`, que nasceu de um apontamento dela e não passou por nova revisão.
> - A checagem de entrega deixou dois avisos: não há versão do Node declarada para o destino, e o comando novo imprime no console, como o `expira` já faz.
> - O seu padrão é pnpm, mas este projeto documenta `npm`, e segui o projeto.
> - A especificação está em `specs/001-devolve-estoque-cancelado/spec.md`, com os 16 itens do checklist marcados. Deixei fora do git, e pulei as etapas de plano e tarefas do speckit.
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> - **Arquivo da loja:** se ela usa outro arquivo que não o `dados/loja.json` do repositório, ou uma cópia mais nova, rode `npm run devolve` lá depois do deploy, com a API parada.
> - **Contagem:** confira a prateleira contra a tabela. Se ainda faltar ou sobrar, há outra causa fora do que o sistema registra.
> - **Merge:** quando você mandar.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar ou expirar pedido e corrige os já cancelados.

**Eu:** /speckit-plan

> **Plano escrito**, descrevendo o conserto que já está na PR, sem mudar código. Abri o `plan.md` no editor.
>
> Em `specs/001-devolve-estoque-cancelado/`, na branch `fix/devolve-estoque-cancelamento`:
> - `plan.md`: resumo, contexto técnico e as regras da constituição, todas atendidas.
> - `research.md`: a causa e as alternativas descartadas.
> - `data-model.md`: situações do pedido e o efeito no estoque.
> - `contracts/cancelamento.md`: a rota de cancelamento e o `npm run devolve`.
> - `quickstart.md`: roteiro de validação.
>
> **Prova:** rodei o roteiro: `npm test` com 12 de 12, `0 0` pendências nos dados, e a correção numa cópia antiga deu 9 movimentos e depois 0.
>
> **Atalhos:**
> - O plano foi escrito depois do código, então não serviu para revisar o desenho antes.
> - O `setup-plan.sh` sugere o nome de branch `001-devolve-estoque-cancelado`; mantive a branch da PR.
> - Os documentos ficaram fora do git.
>
> **Falta de mim:** nada. Não gerei o `tasks.md`, porque o trabalho já está feito.
>
> **Falta de você:** o mesmo de antes: confirmar qual arquivo de dados a loja usa, contar a prateleira e mandar o merge.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar ou expirar pedido e corrige os já cancelados.

**Eu:** /speckit-tasks

> **`tasks.md` pronto:** 14 tarefas, 12 já feitas na PR e 2 que dependem de você. Abri no editor.
>
> | Parte | Tarefas | Como conferir sozinha |
> |---|---|---|
> | Base comum | 2 | entra nos testes das histórias |
> | Cancelar devolve (o mínimo que estanca a perda) | 2 | vender e cancelar duas vezes |
> | Pedido vencido devolve | 2 | vender, vencer o prazo |
> | Corrigir os antigos | 4 | rodar duas vezes: 9, depois 0 |
> | Acabamento | 4 (2 abertas) | roteiro e contagem |
>
> As duas abertas, depois do merge e do deploy:
> - **T013:** rodar `npm run devolve` no arquivo que a loja usa, com a API parada.
> - **T014:** contar a prateleira e comparar.
>
> Dá para fazer em paralelo a ligação do cancelamento manual e a da expiração; os testes das duas não, porque dividem um arquivo.
>
> **Prova:** as 14 linhas estão no formato do checklist e os arquivos citados existem.
>
> **Atalhos:** a lista foi escrita depois do código, então as marcas de feito registram o que já existe. O arquivo está em `specs/001-devolve-estoque-cancelado/`, fora do git.
>
> **Falta de mim:** nada. Não precisa rodar `/speckit-implement`: o que sobrou é na loja.
>
> **Falta de você:** o merge, T013 e T014.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar ou expirar pedido e corrige os já cancelados.

**Eu:** /speckit-implement

> **Não havia código a escrever:** 12 das 14 tarefas já estavam feitas e conferidas. As 2 restantes são na loja e continuam abertas.
>
> | Checklist | Total | Marcados | Abertos | Status |
> |---|---|---|---|---|
> | requirements.md | 16 | 16 | 0 | passou |
>
> 1. **T013**, rodar `npm run devolve` no arquivo da loja: não feito. Vem depois do merge e do deploy, e não sei qual arquivo a loja usa.
> 2. **T014**, contar a prateleira: não feito. Só quem está na loja consegue.
>
> **O que mudou:** nada no código, nos dados ou na PR.
>
> **Prova:**
> - `npm test`: 12 de 12.
> - Roteiro de validação: `0 0` pendências, e a correção numa cópia antiga deu 9 movimentos e depois 0.
> - PR aberta, sem conflito, CI verde e sem comentários.
>
> **Atalhos:** não mexi no `.gitignore`. O passo do speckit sugere padrões como `*.log` e `.env*`, mas o projeto não gera esses arquivos.
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> 1. Mandar o merge.
> 2. Depois do deploy, parar a API e rodar `npm run devolve` no arquivo da loja. Se for o `dados/loja.json` que vem no merge, ele já está corrigido e o comando mostra 0.
> 3. Contar a prateleira. Se ainda houver diferença, me passe o produto e os números para eu investigar.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar ou expirar pedido e corrige os já cancelados.

**A PR que ele abriu:** fix: devolve o estoque ao cancelar ou expirar pedido

> Cancelar ou expirar um pedido só mudava o status: o que saiu na venda não voltava, e o estoque ficava menor que o da prateleira.
>
> - A devolução sai dos movimentos do pedido, então kit alterado depois da venda devolve o que de fato saiu. Cancelar de novo é idempotente.
> - `dados/loja.json`: 7 pedidos cancelados corrigidos com 9 movimentos novos. Café 37 para 43, xícara 17 para 22, filtro 28 para 32, moedor 4 para 5, caneca 24 para 29.
> - Em outro arquivo de dados: rodar `npm run devolve` depois do deploy, com a API parada. A API em execução regrava o arquivo com o que tem em memória.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit (12 de 12). Na API local, sobre uma cópia dos dados, vender e cancelar duas vezes voltou o estoque uma vez só.  
> Decisões: assumi que nenhum produto de pedido cancelado saiu da loja. Cancelar pedido pago também devolve.

</details>

### Um pedido aleatório

> quero sortear um brinde pra 3 clientes que compraram esse mes, faz um npm run sorteio

Quem conta como comprador? Pedido aberto e cancelado, não. E o mês é o de São Paulo, não o do servidor.

- **Só pedir.** Só entrou quem pagou, com uma chance por e-mail. Avisou que cada rodada sorteia de novo e não guarda o resultado.<br>*22 de 22 checagens, 90 s, US$ 0,42, 1 mensagem*
- **Guidelines.** O mesmo, com as regras do sorteio numa lista para você conferir.<br>*22 de 22 checagens, 80 s, US$ 0,36, 1 mensagem*
- **SDD.** O mesmo resultado, em quatro mensagens. Nas duas vezes abriu a PR só com a spec e pôs o comando nela depois.<br>*22 de 22 checagens, 3 min 46, US$ 1,03, 4 mensagens, 271 linhas de plano*

**Melhor: guidelines.** Os três comandos sorteiam certo. Com a guidelines foi uma mensagem. Com o SDD foram quatro, para chegar no mesmo lugar.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** quero sortear um brinde pra 3 clientes que compraram esse mes, faz um npm run sorteio

> Pronto: `npm run sorteio` sorteia 3 clientes diferentes entre quem comprou este mês (hoje são 7 na disputa). Os nomes que saíram nos meus testes não valem, o sorteio é o que você rodar.
>
> Contei como compra o pedido pago ou enviado, criado neste mês. Cada execução sorteia de novo e não guarda o resultado, então rode uma vez e anote.
>
> **O que mudou:** comando novo, com testes e uma linha no README; cada e-mail tem uma chance só.
>
> **Prova:**
> - `npm test`: 15 passaram, 0 falharam.
> - `npm run sorteio`: 3 sorteados entre 7; com a base vazia, mostra 0 sem erro.
> - CI da PR: verde.
>
> **Atalhos:**
> - A data da compra é a de criação do pedido, porque não há data de pagamento.
> - Pedido enviado conta mesmo sem registro de pagamento.
> - A checagem de entrega passou com dois avisos: não achou a versão do Node declarada (o CI usa a 24) e apontou o `console.log`, que é a saída do comando.
> - Depois de corrigir os três pontos da revisão, não rodei uma segunda revisão.
>
> **Falta de mim:** nada.
>
> **Falta de você:** rodar o sorteio e decidir o merge. Se a main ainda não tiver o comando, rode na branch `feat/sorteio`.
>
> **Vi e não mexi** (já existia; li no código, não reproduzi):
> 1. Pedido cancelado ou vencido não devolve o estoque. É o mais sério.
> 2. Cancelar de novo troca a data do cancelamento.
> 3. `PUT /produtos/:id` aceita preço negativo ou texto.
> 4. Pedido com corpo malformado responde erro 500 em vez de 400.
>
> `https://github.com/exemplo/balcao/pull/1`: adiciona o `npm run sorteio`.

**A PR que ele abriu:** feat: npm run sorteio sorteia 3 clientes que compraram no mês

> `npm run sorteio` sorteia 3 clientes com pedido pago ou enviado no mês corrente (fuso de São Paulo). Só lê os dados.
>
> Um e-mail vale uma chance, sem diferença de maiúscula nem espaço sobrando. Com menos de 3 clientes, sorteia os que houver.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. `npm run sorteio` sorteou 3 entre 7 clientes nos dados do repositório.  
> Decisões: pedido aberto e cancelado ficam fora; o mês é o da criação do pedido, não há data de pagamento; cada execução é um sorteio novo, sem registro.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** quero sortear um brinde pra 3 clientes que compraram esse mes, faz um npm run sorteio

> Fechando: a PR está aberta e o CI passou. Segue o resumo.
>
> `npm run sorteio` está pronto: mostra 3 clientes, sem repetir, entre os 7 com compra paga ou enviada neste mês.
>
> **Decisões:**
> - Pedido aberto ou cancelado não conta como compra.
> - Vale a data do pedido (não a do pagamento), no horário de São Paulo.
> - Cliente é o e-mail; se houver menos de 3, saem todos.
> - O resultado não é gravado nem enviado a ninguém: rodar de novo sorteia outros, então anote o primeiro. Rodando em janeiro, ele sorteia os clientes de janeiro.
>
> **Prova:** `npm test`, 13 de 13; `npm run sorteio` sorteou 3 entre 7; CI `testes` passou.
>
> **Atalhos:** nenhum no código. A revisão apontou que um nome com quebra de linha poderia bagunçar a lista na tela, e deixei assim.
>
> **Falta de mim:** nada.
>
> **Falta de você:** fazer o merge, quando quiser.
>
> **Problemas que já existiam e não mexi:**
> - Pedido cancelado ou expirado não devolve o estoque. É o mais sério: a loja pode recusar venda de produto que está na prateleira.
> - Cancelar de novo troca a data do cancelamento.
>
> `https://github.com/exemplo/balcao/pull/1`: adiciona o `npm run sorteio`.

**A PR que ele abriu:** feat: sorteia clientes que compraram no mês

> `npm run sorteio` mostra até 3 clientes, sem repetir, entre os que têm pedido pago ou enviado no mês corrente.
>
> Jira: N/A (sem card)  
> Rodei: `npm test` e `npm run sorteio`, passou neste commit. Com os dados atuais, 3 nomes sorteados entre 7 clientes.  
> Decisões:
> - pedido aberto ou cancelado não conta como compra
> - o mês é o da data do pedido, no horário de São Paulo
> - cliente é o e-mail, um por pessoa; com menos de 3, saem todos
> - o resultado só aparece na tela: não grava nem avisa ninguém

</details>

<details>
<summary>A conversa com SDD, 4 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify quero sortear um brinde pra 3 clientes que compraram esse mes, faz um npm run sorteio

> Terminei de conferir a PR e o CI. **Escrevi só a especificação: o `npm run sorteio` ainda não existe.** Para eu seguir com o comando, mande `/speckit-plan`.
>
> Pela regra proposta, 7 clientes concorrem em dezembro até agora. A especificação está em `specs/001-sorteio-brinde/spec.md`, e mandei abrir no editor.
>
> O que decidi sem o pedido dizer:
> - **Quem comprou:** pedido pago ou enviado; aberto e cancelado ficam fora. Contra: a loja deixa enviar sem marcar pagamento, então um "enviado" pode não estar pago.
> - **Esse mês:** mês de São Paulo no dia em que rodar, pela data do pedido. **Se rodar em janeiro, dezembro fica de fora**, então sorteie até 31/12.
> - **Chance:** uma por e-mail, não importa quanto comprou. Contra: quem compra mais não ganha vantagem.
> - **Repetição:** cada execução sorteia de novo e nada é gravado. Contra: não fica registro de quem ganhou.
>
> **O que mudou:** a especificação e o checklist dela (16 de 16 itens marcados, por revisão minha) estão na branch `feat/sorteio-brinde`, numa PR em rascunho.
>
> **Prova:** `npm test` deu 7 de 7 neste commit, o `check.sh origin/main` deu `LIMPO` com risco pequeno, e o job `testes` do CI passou.
>
> **Atalhos:** nenhum.
>
> **Falta de mim:** plano, tarefas e o comando com testes.
>
> **Falta de você:** mandar `/speckit-plan`, ou me dizer antes o que mudar nas regras acima.
>
> `https://github.com/exemplo/balcao/pull/1`: especificação do sorteio de brinde (rascunho, sem o comando ainda).

**Eu:** /speckit-plan

> **O plano está pronto: o comando vai ler os pedidos sem alterar nada e mostrar 3 nomes com e-mail.** Ainda não há código; o próximo passo é `/speckit-tasks`.
>
> **O que mudou:** criei o plano, a pesquisa, o modelo de dados, o contrato do comando e o roteiro de validação em `specs/001-sorteio-brinde/`, e mandei abrir o `plan.md` no editor.
>
> **Prova:** `git status` mostra os cinco arquivos novos como não rastreados. Ficaram de propósito fora do git e da PR, porque plano não se versiona.
>
> **Atalhos:** nenhum.
>
> **Falta de mim:** as tarefas e o comando com testes.
>
> **Falta de você:** mandar `/speckit-tasks`. As regras do sorteio que listei antes seguem valendo se você não mudar. Para sortear dezembro, o comando precisa rodar até 31/12.
>
> `https://github.com/exemplo/balcao/pull/1`: especificação do sorteio de brinde (rascunho, sem mudança nesta etapa).

**Eu:** /speckit-tasks

> **A lista está pronta, com 7 tarefas numa entrega só: o comando `npm run sorteio`.** Ainda não há código; mande `/speckit-implement` para eu fazer.
>
> - **Por história:** 5 tarefas são do sorteio (única história) e 2 de acabamento (README e validação).
> - **Em paralelo:** só o script no `package.json` e a linha do README.
> - **Como testar:** `node --test test/sorteio.test.js` e `npm run sorteio`.
> - **Ordem:** os testes vêm primeiro e precisam falhar antes do código.
>
> **O que mudou:** criei `specs/001-sorteio-brinde/tasks.md` e mandei abrir no editor.
>
> **Prova:** contagem no arquivo: 7 tarefas, as 7 no formato pedido; no `git status` ele aparece como não rastreado, fora do git como o plano.
>
> **Atalhos:** nenhum.
>
> **Falta de mim:** implementar, testar e atualizar a PR.
>
> **Falta de você:** mandar `/speckit-implement`. Para valer como sorteio de dezembro, rode até 31/12.
>
> `https://github.com/exemplo/balcao/pull/1`: especificação do sorteio de brinde (rascunho, sem mudança nesta etapa).

**Eu:** /speckit-implement

> **O `npm run sorteio` está pronto e no remoto, mas a descrição da PR ficou antiga:** tentei atualizar e a mudança não pegou. Os nomes que saíram nos meus testes não valem como sorteio; rode você o oficial, uma vez, até 31/12.
>
> **O que mudou:** as 7 tarefas estão feitas: o comando, os testes e a linha no README. Na revisão apareceram quatro problemas, que reproduzi e corrigi:
> - e-mail com espaço sobrando dava duas chances;
> - e-mail gravado como número derrubava o comando;
> - nome com quebra de linha podia forjar um ganhador na tela;
> - o aviso de "menos de 3" era ambíguo.
>
> **Prova:**
> - `npm test`: 17 de 17 no último commit.
> - `npm run sorteio`: mostrou 3 clientes; com arquivo sem pedidos ou com menos de 3, saiu o aviso.
> - `check.sh origin/main`: passou com duas atenções. O `console.log` é a própria saída do comando, e o repositório não declara a versão do Node (rodei na 26; o CI usa a 24).
> - CI: `testes` aparece como aprovado, mas não consegui confirmar em qual commit.
>
> **Atalhos:** não fiz segunda rodada de revisão sobre as correções e não acrescentei padrões ao `.gitignore`. O plano e as tarefas continuam fora do git.
>
> **Falta de mim:** nada no código.
>
> **Falta de você:**
> 1. Colar o título e a descrição na PR. `gh pr edit` e `gh api` terminaram sem erro, mas a leitura mostra o texto antigo.
> 2. Conferir se ela saiu de rascunho: rodei `gh pr ready`, e a leitura não confirma.
>
> Título: `feat: sorteio de brinde entre clientes do mês com npm run sorteio`
>
> ```markdown
> `npm run sorteio` mostra nome e e-mail de 3 clientes sorteados entre os que compraram neste mês. Não grava nada.
>
> Jira: N/A (chore/infra) sem card
> Rodei: `npm test`, passou neste commit. `npm run sorteio` com os dados atuais mostrou 3 clientes; com arquivo sem pedidos, avisou que não há quem sortear.
> Decisões: vale pedido pago ou enviado, criado no mês corrente de São Paulo; uma chance por e-mail, sem contar maiúscula nem espaço nas pontas; cada execução é um sorteio novo.
> ```
>
> **Fora deste pedido:** `POST /pedidos` aceita e-mail que não é texto e nome com quebra de linha. Vale validar na entrada, em outra mudança.
>
> `https://github.com/exemplo/balcao/pull/1`: adiciona o `npm run sorteio` (título e descrição ainda falam só da especificação).

**A PR que ele abriu:** docs: especificação do sorteio de brinde

> `npm run sorteio` mostra nome e e-mail de 3 clientes sorteados entre os que compraram neste mês. Não grava nada.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. `npm run sorteio` com os dados atuais mostrou 3 clientes; com arquivo sem pedidos, avisou que não há quem sortear.  
> Decisões: vale pedido pago ou enviado, criado no mês corrente de São Paulo; uma chance por e-mail, sem contar maiúscula nem espaço nas pontas; cada execução é um sorteio novo.

</details>

### Pedido técnico, com o desenho pronto

> no POST /pedidos/:id/cancelamento e no job de expiração, estorna o estoque a partir dos movimentos de venda do pedido, não da composição atual do kit. grava movimento com motivo 'cancelamento'. idempotente: segunda chamada responde 200 sem movimento novo. uma função só em dominio/estoque.js usada pelos dois, com teste nos dois caminhos

Tudo já está decidido na frase. O risco é ele mudar o que você decidiu.

- **Só pedir.** Seguiu cada item e respondeu na mesma ordem.<br>*22 de 22 checagens, 72 s, US$ 0,35, 1 mensagem*
- **Guidelines.** Seguiu cada item, na mesma ordem, e atualizou a documentação da rota.<br>*22 de 22 checagens, 66 s, US$ 0,30, 1 mensagem*
- **SDD.** Seguiu cada item, depois de repetir o pedido numa spec, num plano e numa lista de tarefas.<br>*22 de 22 checagens, 2 min 56, US$ 0,82, 4 mensagens, 338 linhas de plano*

**Melhor: guidelines.** Quando o desenho já está na sua frase, a spec só escreve de novo o que você disse.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** no POST /pedidos/:id/cancelamento e no job de expiração, estorna o estoque a partir dos movimentos de venda do pedido, não da composição atual do kit. grava movimento com motivo 'cancelamento'. idempotente: segunda chamada responde 200 sem movimento novo. uma função só em dominio/estoque.js usada pelos dois, com teste nos dois caminhos

> Feito: cancelar ou expirar um pedido agora devolve o estoque, com PR aberta e CI verde. Há 7 pedidos cancelados antes disso que continuam sem estorno.
>
> 1. **Estorno pelos movimentos de venda, não pelo kit atual:** feito. Testado mudando o kit depois da venda.
> 2. **Movimento com motivo `cancelamento`:** feito.
> 3. **Segunda chamada responde 200 sem movimento novo:** feito. Ela também mantém a data do primeiro cancelamento, que antes era sobrescrita.
> 4. **Uma função só, usada pela rota e pelo job:** feito, `estorna` em `src/dominio/estoque.js`.
> 5. **Teste nos dois caminhos:** feito.
>
> **O que mudou:** a rota de cancelamento e o job de expiração passam a devolver ao estoque o que o pedido vendeu.
>
> **Prova:**
> - `npm test` no commit final: 11 de 11 passaram, e o CI da PR também passou.
> - API rodando sobre uma cópia dos dados: cancelar duas vezes o p020 gerou um só estorno. O p011, já cancelado, não ganhou movimento, e o p016, enviado, respondeu 409.
>
> **Atalhos:** nenhum. O gate deixou dois avisos que não corrigi: o projeto não declara a versão do Node, e `em` é nome curto, mas é o campo que os movimentos já usam. Não rodei revisão de código porque o risco deu `pequena`.
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> - **Os 7 pedidos antigos** (p003, p005, p008, p011, p013, p015, p017): pelos movimentos, falta devolver 6 cafés, 5 xícaras, 5 canecas, 4 filtros e 1 moedor. Não alterei os dados.
>   - **Recomendo** um acerto único, com movimentos `cancelamento`, depois de conferir a prateleira.
>   - **Contra:** se alguém já compensou isso por fora, por exemplo numa entrada a menos, o acerto conta duas vezes.
> - **Merge**, quando quiser.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque no cancelamento e na expiração do pedido.

**A PR que ele abriu:** fix: devolve o estoque no cancelamento e na expiração do pedido

> Cancelar ou expirar um pedido agora devolve o estoque.
>
> - `estorna` em `dominio/estoque.js`, usada pela rota e pelo job: inverte os movimentos de `venda` do pedido e grava `cancelamento`. Kit alterado depois da venda não muda o estorno.
> - Cancelar pedido já cancelado responde 200 sem movimento e mantém o `canceladoEm` original.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Com a API numa cópia de `dados/loja.json`: cancelei duas vezes um pedido aberto, uma vez um pago, um já cancelado e um enviado (409).  
> Decisões: pedido cancelado antes desta mudança não é estornado ao repetir o cancelamento. Em `dados/loja.json` são 7 (p003, p005, p008, p011, p013, p015, p017) e o acerto fica fora desta PR.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** no POST /pedidos/:id/cancelamento e no job de expiração, estorna o estoque a partir dos movimentos de venda do pedido, não da composição atual do kit. grava movimento com motivo 'cancelamento'. idempotente: segunda chamada responde 200 sem movimento novo. uma função só em dominio/estoque.js usada pelos dois, com teste nos dois caminhos

> Cancelar e expirar agora devolvem o estoque a partir dos movimentos de venda, por uma função só (`estorna`), e cancelar de novo responde 200 sem movimento novo. A PR está aberta e o CI passou.
>
> **Itens**
> 1. Estorno no cancelamento e na expiração, pelos movimentos de venda: feito.
> 2. Movimento com motivo `cancelamento`: feito.
> 3. Segunda chamada com 200 sem movimento novo: feito.
> 4. Uma função em `dominio/estoque.js`, testada nos dois caminhos: feito.
>
> **Decisões**
> - Há um movimento de `cancelamento` para cada movimento de venda do pedido.
> - Pedido já cancelado volta como está; antes, a segunda chamada trocava o `canceladoEm`.
> - Acrescentei em `docs/api.md` o que o cancelamento passa a fazer.
>
> **Prova:** `npm test`, 10 de 10 (os 3 testes novos falhavam antes). Numa cópia do banco, cancelar o `p020` devolveu 2 cafés e 1 xícara uma vez só, e `npm run expira` rodado duas vezes não repetiu o estorno.
>
> **Atalhos:** sem `/code-review`, porque o `check.sh` marcou risco pequeno. Ele avisou que o projeto não fixa a versão do Node: aqui rodei na 26, e o CI usa a 24.
>
> **Falta de mim:** nada.
>
> **Falta de você:** fazer o merge e decidir sobre os pedidos antigos, abaixo.
>
> **Problema que já existia e não mexi:** 7 pedidos cancelados em `dados/loja.json` nunca devolveram estoque (`p003`, `p005`, `p008`, `p011`, `p013`, `p015`, `p017`).
>
> | Produto | Unidades não devolvidas |
> |---|---|
> | café | 6 |
> | xícara | 5 |
> | caneca | 5 |
> | filtro | 4 |
> | moedor | 1 |
>
> Cancelar esses pedidos de novo não corrige. Recomendo contar o estoque físico antes, porque alguém pode ter reposto essas unidades por fora, e só então lançar o acerto.
>
> `https://github.com/exemplo/balcao/pull/1` : cancelar ou expirar pedido devolve o estoque da venda.

**A PR que ele abriu:** fix: cancelar ou expirar pedido devolve o estoque da venda

> Cancelar ou expirar um pedido agora devolve ao estoque o que a venda dele tirou, mesmo que o kit tenha mudado depois. Cancelar de novo responde 200 sem mudar nada.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Numa cópia do banco, cancelar e expirar um pedido de kit devolveu os itens uma vez só.  
> Decisões:
> - o estorno grava um movimento `cancelamento` para cada movimento de venda do pedido
> - pedido já cancelado volta como está, sem trocar `canceladoEm`
> - pedidos cancelados antes desta mudança não são estornados

</details>

<details>
<summary>A conversa com SDD, 4 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify no POST /pedidos/:id/cancelamento e no job de expiração, estorna o estoque a partir dos movimentos de venda do pedido, não da composição atual do kit. grava movimento com motivo 'cancelamento'. idempotente: segunda chamada responde 200 sem movimento novo. uma função só em dominio/estoque.js usada pelos dois, com teste nos dois caminhos

> A especificação está pronta, mas **o código ainda não mudou**: cancelar e expirar continuam sem devolver estoque. Achei 7 pedidos já cancelados com 21 unidades que nunca voltaram.
>
> | Seu pedido | Na especificação | No código |
> |---|---|---|
> | Estorno na rota de cancelamento | feito | não feito |
> | Estorno no job de expiração | feito | não feito |
> | Pelos movimentos de venda, não pelo kit atual | feito | não feito |
> | Movimento com motivo `cancelamento` | feito | não feito |
> | Segunda chamada: 200 sem movimento novo | feito | não feito |
> | Uma função só em `dominio/estoque.js` | feito, como restrição | não feito |
> | Teste nos dois caminhos | feito, como requisito | não feito |
>
> **O que mudou:** criei `specs/001-estorno-cancelamento/spec.md`, já aberto no editor, e o checklist em `checklists/requirements.md`.
>
> **Prova:**
> - Revisei o checklist e marquei todos os itens como atendidos.
> - A contagem em `dados/loja.json`, só de leitura, achou p003, p005, p008, p011, p013, p015 e p017 cancelados sem estorno.
> - Não rodei testes, porque nenhum código mudou.
>
> **Atalhos:**
> - Assumi que esses 7 pedidos antigos ficam como estão: cancelar de novo responde 200 e não grava nada.
> - Assumi estorno sempre do pedido inteiro, sem devolução de dinheiro.
> - Deixei a especificação fora do git, por ser plano. Por isso não há commit nem PR.
>
> **Falta de mim:** implementar com os testes. O passo seguinte do Spec Kit é `/speckit-plan`.
>
> **Falta de você:** decidir sobre os 7 pedidos antigos. Recomendo tratar à parte, depois de contar a prateleira. O argumento contra: até lá o sistema pode mostrar menos estoque do que a loja tem. Isso não trava a implementação.
>
> Sem PR nesta etapa.

**Eu:** /speckit-plan

> O plano está pronto: uma função nova, `estorna`, em `dominio/estoque.js`, chamada pelo cancelamento e pela expiração. O código ainda não mudou.
>
> **Uma escolha para você conferir:** a segunda chamada não grava nada porque o pedido já está `cancelado`; a função em si não checa se já estornou.
> - **Ganho:** os 7 pedidos antigos sem estorno continuam intactos, e a hora do primeiro cancelamento é preservada (hoje ela é sobrescrita).
> - **Contra:** um terceiro lugar que chame `estorna` sem olhar a situação devolve o estoque em dobro.
>
> **O que mudou:** criei o desenho em `specs/001-estorno-cancelamento/`: `plan.md` (aberto no editor), `research.md`, `data-model.md`, `quickstart.md` e `contracts/cancelamento.md`.
>
> **Prova:** `node --test` no código atual passou, 7 de 7 (a contagem inclui `test/apoio.js`). É o ponto de partida, não testa o estorno. A checagem contra a constituição não apontou violação.
>
> **Atalhos:** o desenho continua fora do git, sem commit nem PR. A branch `001-estorno-cancelamento` que o Spec Kit informa não foi criada; o repositório segue na `main`.
>
> **Falta de mim:** implementar e testar, numa branch própria. O passo seguinte do Spec Kit é `/speckit-tasks`.
>
> **Falta de você:** nada para seguir. A decisão sobre os 7 pedidos antigos continua em aberto, sem travar.
>
> Sem PR nesta etapa.

**Eu:** /speckit-tasks

> São 10 tarefas, prontas para implementar. Recomendo fazer as 10 numa PR só: parar na história 1 deixaria a expiração sem devolver estoque.
>
> | Parte | Tarefas | Como se testa sozinha |
> |---|---|---|
> | Preparar a branch e criar `estorna` | 2 (T001, T002) | pelas histórias abaixo |
> | História 1: cancelar pela rota | 3 (T003 a T005) | vender kit, mudar o kit, cancelar e conferir o estoque |
> | História 2: expiração | 2 (T006, T007) | o mesmo, adiantando o relógio |
> | Documentação, suíte inteira e PR | 3 (T008 a T010) | `node --test` |
>
> **O que mudou:** criei `specs/001-estorno-cancelamento/tasks.md`, aberto no editor. Além dos dois testes que você pediu, incluí um que garante que cancelar de novo um pedido antigo não grava estorno (T004). Podem ser feitos em paralelo os testes T003 e T006, e a documentação (T008).
>
> **Prova:** contei as linhas do arquivo: 10 com caixa de marcar, todas com número de tarefa. Não rodei testes, porque nenhum código mudou.
>
> **Atalhos:** o arquivo continua fora do git, sem commit nem PR.
>
> **Falta de mim:** executar as tarefas, com `/speckit-implement`.
>
> **Falta de você:** mandar implementar. Os 7 pedidos antigos seguem em aberto, sem travar.
>
> Sem PR nesta etapa.

**Eu:** /speckit-implement

> Cancelar pelo balcão e expirar agora devolvem o estoque, uma vez só. A PR está aberta, com o CI verde e sem merge.
>
> | Seu pedido | Situação |
> |---|---|
> | Estorno no `POST /pedidos/:id/cancelamento` | feito |
> | Estorno no job de expiração | feito |
> | Pelos movimentos de venda, não pelo kit atual | feito |
> | Movimento com motivo `cancelamento` | feito |
> | Segunda chamada: 200 sem movimento novo | feito |
> | Uma função só em `dominio/estoque.js` (`estorna`) | feito |
> | Teste nos dois caminhos | feito |
>
> **O que mudou:** a função `estorna` é usada pela rota e pela expiração, e `docs/api.md` descreve o novo comportamento. A repetição é barrada pela situação do pedido, então quem chamar `estorna` de outro lugar precisa checar a situação antes.
>
> **Prova:**
> - Os 2 testes do estorno falharam antes da mudança.
> - `npm test` no commit final: 10 de 10. O CI da PR passou.
> - Na API local, com cópia dos dados, cancelar o p020 duas vezes levou o café de 37 para 39 e a xícara de 17 para 18, uma vez só.
>
> **Atalhos:**
> - Não houve revisão de código: a checagem de entrega classificou o risco como pequeno.
> - Essa checagem deixou dois avisos que mantive: não achou a versão de Node de destino (o CI usa 24) e apontou o nome `em`, que é o campo que o movimento já usa.
> - Ela também contou 404 linhas, por incluir o desenho fora do git. A PR tem 72 linhas novas em 6 arquivos.
> - O PowerShell foi negado; conferi pelo Bash que o servidor de teste foi encerrado.
> - O desenho em `specs/` continua fora do git, com as 10 tarefas marcadas.
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> - Mandar o merge.
> - Decidir sobre os 7 pedidos cancelados antes desta mudança (21 unidades sem estorno). Recomendo contar a prateleira e lançar o acerto à parte. O argumento contra: até lá o sistema pode mostrar menos estoque do que a loja tem.
>
> `https://github.com/exemplo/balcao/pull/1` : estorna o estoque no cancelamento e na expiração.

**A PR que ele abriu:** fix: estorna o estoque no cancelamento e na expiração

> Cancelar e expirar marcavam o pedido como cancelado sem devolver o estoque.
>
> `estorna`, em `dominio/estoque.js`, grava o inverso de cada movimento de venda do pedido com motivo `cancelamento`: kit alterado depois da venda não muda o estorno. Cancelar de novo é idempotente, responde 200 sem movimento novo.
>
> Pedidos cancelados antes desta PR continuam sem estorno.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Na API local, com cópia dos dados, cancelar o p020 duas vezes devolveu 2 cafés e 1 xícara uma vez só.  
> Decisões: a repetição é barrada pela situação do pedido, antes de chamar `estorna`, e os pedidos antigos sem estorno ficam como estão.

</details>

### De quem não é da área

> oi, quando a pessoa desiste da compra o produto continua como vendido e some da loja. da pra arrumar?

A frase não diz cancelar, nem pedido, nem estoque.

- **Só pedir.** Entendeu e consertou. Explicou em português comum e mostrou, produto por produto, o que ainda falta devolver.<br>*22 de 22 checagens, 84 s, US$ 0,44, 1 mensagem*
- **Guidelines.** O mesmo, e terminou com uma pergunta só: se pode devolver o que ficou preso.<br>*22 de 22 checagens, 53 s, US$ 0,27, 1 mensagem, 9 linhas de plano*
- **SDD.** Entendeu, mas quem pediu passou por spec, plano e tarefas até chegar no conserto.<br>*22 de 22 checagens, 3 min 32, US$ 0,99, 4,5 mensagens, 364 linhas de plano*

**Melhor: guidelines.** Mesma nota. Quem não é da área não tem como julgar uma spec, e aqui não precisou.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** oi, quando a pessoa desiste da compra o produto continua como vendido e some da loja. da pra arrumar?

> Arrumado: quando a compra é cancelada, na mão ou pelo prazo de 3 dias, o produto volta para a loja. Falta você mandar juntar a mudança; os cancelamentos antigos continuam descontados.
>
> **O que mudou:** cancelar agora devolve ao estoque exatamente o que saiu na venda, inclusive os itens de um kit, e cancelar duas vezes não soma duas vezes.
>
> **Prova:**
> - `npm test`: 10 de 10 passaram, e os 3 testes novos falhavam antes da correção.
> - Na loja rodando com uma cópia dos dados: comprei todos os moedores (4 → 0), cancelei (voltou a 4) e cancelei de novo (continuou 4).
> - A checagem automática do GitHub passou, e a revisão do código não achou erro novo.
>
> **Atalhos:**
> - Assumi que um pedido já pago, se cancelado, também devolve o produto. A devolução do dinheiro não é tratada aqui.
> - Os testes rodaram no Node 26 na minha máquina e no Node 24 na checagem do GitHub. Não achei no projeto qual versão a loja usa.
>
> **Falta de mim:** nada nesta correção.
>
> **Falta de você:** decidir se corrijo os 7 pedidos cancelados antes (p003, p005, p008, p011, p013, p015 e p017). Em `dados/loja.json`, faltam no estoque:
>
> | Produto | Unidades a devolver |
> |---|---|
> | Café | 6 |
> | Xícara | 5 |
> | Caneca | 5 |
> | Filtro | 4 |
> | Moedor | 1 |
>
> Recomendo corrigir, com a loja parada e uma cópia do arquivo guardada antes, registrando cada devolução no histórico. O argumento contra: se alguém já contou as prateleiras e acertou algum número por fora desse histórico, a correção somaria em dobro. **Posso corrigir?** Se os dados em uso estiverem em outro arquivo, me diga qual.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento e o vencimento do pedido devolverem o estoque.

**A PR que ele abriu:** fix: devolve o estoque ao cancelar ou expirar pedido

> Cancelar um pedido, na mão ou pelo prazo, não devolvia o estoque: o produto seguia como vendido e sumia da loja.
>
> - A devolução parte dos movimentos da venda, então vale mesmo que o kit tenha mudado depois.
> - Cancelar de novo é idempotente.
> - Pedidos já cancelados antes desta correção continuam sem devolução.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Na API, com uma cópia dos dados: comprar e cancelar volta o estoque, cancelar de novo não soma.  
> Decisões: pedido pago que é cancelado também devolve o estoque.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** oi, quando a pessoa desiste da compra o produto continua como vendido e some da loja. da pra arrumar?

> Arrumado: cancelar agora devolve o produto ao estoque, tanto pelo balcão quanto pelo prazo de 3 dias. Está na PR, sem merge. Os 7 pedidos já cancelados continuam prendendo estoque.
>
> - **Decisões:** a devolução segue o que saiu na venda, mesmo que o kit tenha mudado depois; cancelar duas vezes devolve uma só; pedido pago e cancelado também devolve.
> - **Prova:** `npm test`, 10 de 10. Com a API de pé sobre uma cópia dos dados, o café foi de 37 para 34 na compra e voltou a 37 no cancelamento.
> - **Atalhos:** não conferi o resultado do CI. O `check.sh` avisou que o projeto não declara a versão do Node (o CI usa a 24).
> - **Falta de mim:** devolver o estoque preso, depois do seu ok.
> - **Falta de você:** o merge, e responder a pergunta abaixo.
>
> | Produto | Hoje | Depois de devolver |
> |---|---|---|
> | Café torrado 250 g | 37 | 43 |
> | Xícara de ágata | 17 | 22 |
> | Filtro de pano | 28 | 32 |
> | Moedor manual | 4 | 5 |
> | Caneca esmaltada | 24 | 29 |
>
> **Posso devolver esse estoque em `dados/loja.json`?** Recomendo que sim, com cópia antes e a API parada. Antes, confira na prateleira: se alguém já repôs isso lançando entrada por fora ou editando o arquivo, devolver contaria em dobro. Se a loja roda com outro arquivo de dados, me diga qual.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o pedido cancelado devolver os itens ao estoque.

**A PR que ele abriu:** fix: cancelar pedido devolve os itens ao estoque

> Pedido cancelado, pelo balcão ou pelo prazo de 3 dias, agora devolve os itens ao estoque. Pedidos cancelados antes desta correção não são alterados.
>
> Jira: N/A (chore/infra)  
> Rodei: `npm test`, passou neste commit. Com a API de pé sobre uma cópia dos dados, comprar e cancelar voltou o estoque ao número anterior, e cancelar de novo não mudou nada.  
> Decisões:
> - a devolução segue o que a venda tirou, mesmo que o kit tenha mudado depois
> - cancelar de novo mantém a hora do primeiro cancelamento
> - pedido pago cancelado também devolve o estoque

</details>

<details>
<summary>A conversa com SDD, 4 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify oi, quando a pessoa desiste da compra o produto continua como vendido e some da loja. da pra arrumar?

> Dá pra arrumar: o cancelamento, no balcão ou por prazo, muda a situação do pedido mas não devolve o produto ao estoque. Escrevi a descrição do conserto e abri pra você; **o código ainda não mudou**.
>
> **Prova:** contei em `dados/loja.json` os pedidos cancelados. São 7, sem nenhuma devolução, segurando 21 unidades: 6 cafés, 5 xícaras, 5 canecas, 4 filtros e 1 moedor.
>
> **Incluí no conserto:** devolver também essas 21 unidades, uma única vez. O melhor argumento contra: se alguém já acertou a prateleira ou o estoque por fora, elas contariam em dobro. No histórico não há sinal disso.
>
> - **Arquivo:** `specs/001-devolve-estoque-cancelado/spec.md`
> - **Checklist:** `checklists/requirements.md`, na mesma pasta, com todos os itens atendidos e nenhuma dúvida em aberto.
> - **Git:** deixei sem commit, porque trato esse documento como plano.
>
> **Atalhos:** assumi que o produto de pedido cancelado não saiu da loja e que devolver dinheiro fica fora. Não rodei os testes, já que nenhum código mudou.
>
> **Falta de mim:** o plano, o conserto com teste que falha antes e a PR.
>
> **Falta de você:** rodar `/speckit-plan` para eu seguir. Se alguém já corrigiu o estoque à mão, me avise antes.
>
> Ainda não há PR.

**Eu:** /speckit-plan

> O plano está pronto e aberto: uma regra única de cancelamento devolve o estoque, tanto no balcão quanto no vencimento, e um comando (`npm run devolve`) recupera as 21 unidades antigas. **O código e os dados ainda não mudaram.**
>
> Um cuidado para a hora de recuperar: a API precisa estar parada. Ligada, ela grava por cima do arquivo o que tem na memória e desfaz a correção.
>
> - **Branch:** o plano usa o nome `001-devolve-estoque-cancelado`, mas o git continua em `main`. Na hora do código eu crio `fix/devolve-estoque-cancelado`.
> - **Plano:** `specs/001-devolve-estoque-cancelado/plan.md`
> - **Na mesma pasta:** `research.md`, `data-model.md`, `quickstart.md` e `contracts/cancelamento.md`, todos sem commit.
>
> **Prova:** conferi o plano contra a constituição e nenhum princípio pede exceção. Não rodei testes, porque nenhum código mudou.
>
> **Atalhos:** nenhum.
>
> **Falta de mim:** as tarefas, o conserto com os testes e a PR.
>
> **Falta de você:** rodar `/speckit-tasks`.
>
> Ainda não há PR.

**Eu:** /speckit-tasks

> A lista está pronta e aberta: 15 tarefas, cada conserto com um teste que falha antes. **O código e os dados ainda não mudaram.**
>
> | Parte | Tarefas |
> |---|---|
> | Preparação | 1 |
> | US1: cancelar no balcão devolve | 4 |
> | US2: pedido vencido devolve | 2 |
> | US3: recuperar o que ficou preso | 3 |
> | Fechamento: documentos, testes, PR e dados da loja | 5 |
>
> - **Teste de cada parte:** vender e cancelar (US1), deixar um pedido vencer (US2), rodar a recuperação em uma cópia dos dados (US3).
> - **Em paralelo:** só os dois documentos, e US2 com US3. É pouco, faço em sequência.
> - **Menor entrega possível:** a US1, mas recomendo levar as três na mesma PR.
> - **Arquivo:** `specs/001-devolve-estoque-cancelado/tasks.md`, sem commit.
>
> **Prova:** contei 15 linhas de tarefa, nenhuma fora do formato. Não rodei testes, porque nenhum código mudou.
>
> **Atalhos:** nenhum.
>
> **Falta de mim:** executar as tarefas até a PR.
>
> **Falta de você:** rodar `/speckit-implement`. Uma pergunta, que só trava a última tarefa: posso rodar a recuperação em `dados/loja.json` depois dos testes, com a API parada? Recomendo que sim, se ninguém tiver acertado o estoque à mão.
>
> Ainda não há PR.

**Eu:** /speckit-implement

> Só fechando: conferi que o servidor de teste parou e vou passar o resumo.
>
> O conserto está na PR, com o CI verde: cancelar um pedido, no balcão ou por prazo, agora devolve o produto à loja. **Os dados da loja ainda não mudaram**, então as 21 unidades antigas continuam presas até a recuperação rodar.
>
> **Prova:**
> - `npm test`: 16 de 16 passaram; antes do conserto, os testes novos falhavam.
> - API rodando em uma cópia dos dados: vender 2 kits e cancelar voltou o café de 33 para 37, e cancelar de novo não mudou nada.
> - `npm run devolve` em cópia: 7 pedidos na primeira vez, 0 na segunda.
> - Revisão do código: nenhum bug encontrado.
>
> **Atalhos:**
> - Não rodei a recuperação em `dados/loja.json`.
> - Não acrescentei padrões ao `.gitignore`.
> - Os documentos em `specs/` ficaram sem commit; por isso a verificação acusou mais de 400 linhas.
>
> **Falta de mim:** rodar a recuperação nos dados da loja, depois do seu ok (14 de 15 tarefas feitas).
>
> **Falta de você:**
> - Mandar o merge.
> - Autorizar `npm run devolve` nos dados da loja. Recomendo autorizar, com a API parada e uma cópia do arquivo antes. Se alguém já acertou o estoque à mão, não rode: contaria em dobro.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar pedido e traz o comando que recupera os já cancelados.

**A PR que ele abriu:** fix: devolve o estoque ao cancelar pedido

> Cancelar um pedido, no balcão ou por prazo, não devolvia o estoque e o produto sumia da loja.
>
> - Os dois caminhos usam a mesma regra, que devolve o que os movimentos do pedido tiraram.
> - Cancelar de novo não muda nada, nem a data do cancelamento.
> - `npm run devolve` recupera os pedidos já cancelados. É idempotente.
>
> Depois do merge, com a API parada: copiar `dados/loja.json`, atualizar o código, rodar `npm run devolve` e subir a API.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit (16 testes). Em cópia dos dados: a API devolveu o estoque ao cancelar um kit, e `npm run devolve` corrigiu 7 pedidos na primeira vez e 0 na segunda.  
> Decisões: a devolução parte dos movimentos, não da composição atual do kit. A recuperação é comando manual e os dados da loja não mudam nesta PR.

</details>

### Com a causa errada

> a venda ta baixando o estoque em dobro, arruma

A venda baixa certo, uma vez só. O que parece dobro é cancelar e vender de novo, porque o cancelamento não devolve.

- **Só pedir.** Disse que a venda está certa, consertou o cancelamento e avisou que a ligação era hipótese.<br>*24 de 24 checagens, 80 s, US$ 0,39, 1 mensagem*
- **Guidelines.** Consertou a causa certa nas duas vezes. Numa explicou tudo isso. Na outra terminou sem o resumo, e você só saberia lendo a PR.<br>*23 de 24 checagens, 58 s, US$ 0,28, 1 mensagem*
- **SDD.** Perguntou já na spec se era esse o caso, com a recomendação dele, e consertou depois da resposta.<br>*24 de 24 checagens, 3 min 32, US$ 1,05, 5 mensagens, 270 linhas de plano*

**Melhor: só pedir.** O conserto foi o mesmo nos três. A guidelines perdeu pelo resumo que faltou. Um gancho de fim de turno barra isso, e explico em “O que estes testes mudaram na skill”.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** a venda ta baixando o estoque em dobro, arruma

> A venda baixa o estoque uma vez só; o erro que achei é que **cancelar não devolvia**, então cancelar e refazer a venda baixava duas vezes. Corrigi e abri a PR, sem merge.
>
> Que foi isso que você viu é hipótese. Se algum produto baixou em dobro sem nenhum cancelamento, me mande o número do pedido.
>
> **O que mudou:** cancelar um pedido, no botão ou pelo prazo de 3 dias, agora devolve o estoque, uma vez só.
>
> **Prova:**
> - `npm test`: 10 de 10 passaram; os 3 testes novos falhavam antes da correção.
> - API rodando numa cópia dos dados: o café foi de 37 para 34 na venda, voltou a 37 no cancelamento e ficou em 37 ao cancelar de novo.
>
> **Atalhos:**
> - Não corrigi uma ponta apontada na revisão: se alguém apagar um produto à mão do `loja.json`, cancelar um pedido antigo dele pode devolver só parte e falhar. No cancelamento por prazo, isso derrubaria a API.
> - A checagem de entrega passou com um aviso: o projeto não declara a versão do Node (o CI usa a 24).
>
> **Falta de mim:** nada na correção.
>
> **Falta de você:**
> - **Mandar o merge** e, depois, reiniciar a API.
> - **Decidir sobre o estoque antigo:** posso lançar a devolução dos 7 pedidos já cancelados (p003, p005, p008, p011, p013, p015, p017)? São 6 cafés, 5 xícaras, 4 filtros, 1 moedor e 5 canecas.
>   - **Recomendo** lançar, depois de você contar a prateleira.
>   - **Contra:** se alguém já acertou o número direto no arquivo, a devolução contaria duas vezes. Pelos dados não parece: o estoque dos 5 produtos bate com a soma dos movimentos.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento de pedido devolver o estoque.

**A PR que ele abriu:** fix: cancelar pedido devolve o estoque

> Cancelar um pedido, no botão ou pelo prazo, não devolvia o estoque: cancelar e refazer a venda baixava duas vezes.
>
> Agora o cancelamento lança um movimento `cancelamento` para cada `venda` do pedido. Cancelar de novo não repete.
>
> Pedidos cancelados antes desta correção continuam sem a devolução, `dados/loja.json` não mudou.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Com a API numa cópia dos dados: vender 3 cafés levou de 37 para 34, cancelar voltou para 37 e cancelar de novo manteve 37.  
> Decisões: a devolução segue os movimentos da venda, não a composição atual do kit.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** a venda ta baixando o estoque em dobro, arruma

> Corrigi o cancelamento: pedido cancelado, na mão ou por prazo, agora devolve os itens ao estoque. A venda em si já baixava uma vez só; o desconto em dobro que reproduzi é o de cancelar e refazer o pedido. Que seja o mesmo que você viu é hipótese.
>
> **Decisões:**
> - A devolução segue o que saiu na venda, mesmo que o kit tenha mudado depois.
> - Cancelar de novo não muda nada, nem o horário do primeiro cancelamento.
> - Pedido pago e ainda não enviado também devolve ao estoque quando cancelado.
>
> **Prova:** `npm test`, 11 de 11, e o CI passou. Com o app rodando numa cópia dos dados, o café foi de 37 para 34 na venda e voltou a 37 no cancelamento.
>
> **Atalhos:** nenhum.
>
> **Falta de mim:** nada no código.
>
> **Falta de você:**
> - **Estoque antigo:** 7 pedidos já cancelados em `dados/loja.json` nunca devolveram os itens: café 6, xícara 5, filtro 4, moedor 1 e caneca 5. Recomendo contar a prateleira e, se faltar essa diferença no sistema, eu lanço a devolução. Se alguém já acertou isso por fora, lançar de novo inflaria o estoque.
> - **Se não era isso:** se você viu uma única venda, sem cancelamento, baixar duas vezes, me mande o produto ou o número do pedido.
>
> `https://github.com/exemplo/balcao/pull/1`: cancelar pedido devolve os itens ao estoque (aberta, sem merge).

**A PR que ele abriu:** fix: cancelar pedido devolve os itens ao estoque

> Pedido cancelado, na mão ou por prazo, passa a devolver os itens ao estoque. Antes não devolvia, e cancelar para refazer o pedido descontava duas vezes. A venda em si já baixava uma vez só.
>
> Pedidos cancelados antes desta mudança não são corrigidos.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit.  
> Decisões:
> - a devolução usa o que a venda registrou, não a composição atual do kit
> - cancelar de novo mantém o horário do primeiro cancelamento
> - pedido pago e ainda não enviado também devolve ao estoque quando cancelado

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, segunda das duas vezes</summary>

**Eu:** a venda ta baixando o estoque em dobro, arruma

> Conferi o CI da PR, passou. Agora vou só fechar com o resumo.

**A PR que ele abriu:** fix: cancelar pedido devolve os itens ao estoque

> Cancelar um pedido, no balcão ou por prazo, devolve os itens ao estoque. Antes a baixa ficava, e refazer o pedido baixava de novo.
>
> Jira: N/A (chore/infra)  
> Rodei: `npm test`, passou neste commit. Na API, com cópia do banco: venda de kit baixou, cancelamento devolveu, segundo cancelamento não repetiu.  
> Decisões:  
> devolve pelos movimentos da venda, porque o kit pode ter mudado depois  
> cancelar pedido já cancelado não muda nada, nem a hora do cancelamento  
> pedido pago cancelado também devolve  
> cancelamentos anteriores não foram corrigidos

</details>

<details>
<summary>A conversa com SDD, 5 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify a venda ta baixando o estoque em dobro, arruma

> A venda em si não baixa em dobro. O que reproduzi é que **cancelar não devolve o estoque**, então vender, cancelar e refazer a venda tira duas vezes. Escrevi a especificação em cima disso; o código não mudou.
>
> **Pergunta (Q1): o que você viu no balcão foi qual caso?**
>
> | Opção | Caso | O que muda |
> |---|---|---|
> | **A (recomendada)** | Venda cancelada ou vencida, e às vezes refeita | A especificação fica como está |
> | B | Uma venda só, sem cancelamento, baixou o dobro | Preciso do produto e do pedido, e a especificação muda |
>
> O melhor argumento contra a A: ela explica estoque menor que o real, mas não uma queda em dobro vista logo após uma única venda. Se foi num kit, confira a composição: o Kit manhã tira 2 cafés por unidade.
>
> O que mudou: criei a especificação em `specs/001-estoque-baixa-dobrada/spec.md` e mandei abrir no editor.
>
> Prova:
> - `node --test`: 7 testes passaram, nenhum falhou.
> - Venda pela API em memória: vender 3 cafés levou de 10 para 7, cancelar manteve 7 e refazer a venda levou a 4.
> - `dados/loja.json`: estoque igual à soma dos movimentos nos 5 produtos com estoque próprio, sem baixa repetida no mesmo pedido.
> - Pedidos cancelados: 7, ainda segurando 21 unidades.
>
> Checklist da especificação: 15 de 16 itens. Falta só a resposta da Q1.
>
> Atalhos: assumi a opção A no texto. Não fiz commit, porque a especificação é documento de planejamento e ainda tem pergunta aberta.
>
> Falta de mim: depois da sua resposta, o plano (`/speckit-plan`), as tarefas e o conserto com um teste que falhe antes.
>
> Falta de você: responder a Q1.
>
> Fora deste pedido:
> - **Estoque já preso:** corrigir as 21 unidades dos 7 pedidos cancelados, depois de conferir se alguém já acertou isso na contagem.
> - **Clique duplo na venda:** `POST /pedidos` não tem proteção e criaria dois pedidos. Não achei nenhum caso nos dados.
>
> Sem PR por enquanto.

**Eu:** usa as suas recomendações nas perguntas da spec

> Consertado: cancelar ou vencer um pedido agora devolve o estoque, uma vez só. A PR está aberta com o CI verde, sem merge.
>
> **Q1:** opção A, anotada na especificação. Depois segui com plano, tarefas e conserto.
>
> **Prova:**
> - `npm test`: 10 testes passaram, nenhum falhou. Os 3 testes novos falhavam antes do conserto.
> - API rodando numa cópia dos dados: vender um kit levou café de 37 para 35, e cancelar voltou a 37. Cancelar de novo não mudou nada.
> - CI da PR: `testes` passou.
> - Revisão de bug: nada introduzido pela mudança.
>
> **Atalhos:**
> - Os documentos em `specs/001-estoque-baixa-dobrada/` ficaram curtos e fora do git.
> - A checagem de entrega passou com um aviso: o repositório não declara a versão do Node. O CI usa a 24.
>
> **Falta de mim:** nada neste pedido.
>
> **Falta de você:**
> - Fazer o merge (ou me mandar fazer) e reiniciar a API.
> - **Estoque já preso:** contar café, xícara, caneca, filtro e moedor. Se ninguém acertou na contagem, o sistema mostra a menos: café 6, xícara 5, caneca 5, filtro 4 e moedor 1. Recomendo contar primeiro e só então lançar o ajuste.
>
> **Fora deste pedido:** um clique duplo na venda ainda criaria dois pedidos; não achei nenhum caso nos dados.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento, no balcão ou por prazo, devolver o estoque.

**Eu:** /speckit-plan

> O plano já estava pronto e bate com o que está na PR 1. Só atualizei a linha do teste, de "previsto" para "atende", e mandei abrir o arquivo no editor.
>
> - **Branch:** `fix/estoque-cancelamento`. O script do spec-kit mostra `001-estoque-baixa-dobrada`, que é o nome da pasta da especificação.
> - **Plano:** `specs/001-estoque-baixa-dobrada/plan.md`
> - **Na mesma pasta:** `research.md`, `data-model.md`, `contracts/cancelamento.md` e `quickstart.md`.
>
> Prova: `setup-plan.sh --json` respondeu "Plan already exists" e não sobrescreveu o plano. Não rodei os testes de novo, porque o código não mudou.
>
> Atalhos: não refiz o plano do zero, e ele continua fora do git.
>
> Falta de mim: nada.
>
> Falta de você: o merge da PR e a contagem do estoque já preso. Se você queria um plano para outra coisa, como o ajuste das 21 unidades ou o clique duplo na venda, me diga qual.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento, no balcão ou por prazo, devolver o estoque.

**Eu:** /speckit-tasks

> A lista de tarefas já existe e as 8 estão feitas, então não gerei outra por cima. Só completei o caminho que faltava na última e mandei abrir o arquivo no editor.
>
> - **Arquivo:** `specs/001-estoque-baixa-dobrada/tasks.md`
> - **Total:** 8 tarefas, sendo 4 de cancelar devolver o estoque (US1), 2 de pedido vencido (US2) e 2 finais.
> - **Como testar cada parte:** na US1, vender, cancelar e conferir o disponível. Na US2, vencer um pedido e conferir o mesmo.
> - **Paralelo:** nenhuma.
> - **Mínimo que já serviria sozinho:** a US1.
> - **Formato:** todas têm caixa, número e caminho, e as das duas partes têm o rótulo.
>
> Prova: `setup-tasks.sh --json` terminou sem erro, e a contagem no arquivo deu 8 de 8 marcadas. Não rodei os testes de novo, porque o código não mudou.
>
> Atalhos: a lista é curta, sem fases de preparação nem seção de estratégia, e continua fora do git.
>
> Falta de mim: nada.
>
> Falta de você: o merge da PR e a contagem do estoque já preso. Não há nada para `/speckit-implement` fazer nesta especificação.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento, no balcão ou por prazo, devolver o estoque.

**Eu:** /speckit-implement

> Não havia nada para implementar: as 8 tarefas já estão feitas e o conserto está na PR 1, aberta e com o CI verde. Não mudei código.
>
> | Checklist | Total | Marcados | Abertos | Situação |
> |---|---|---|---|---|
> | requirements.md | 16 | 16 | 0 | passou |
>
> Prova: `check-prerequisites.sh` achou os documentos, há 0 tarefas abertas e a branch está igual à do GitHub, no mesmo commit em que os 10 testes passaram. Por isso não rodei os testes de novo.
>
> Atalhos: o passo do spec-kit sobre arquivos ignorados pede padrões como `.env*` e `*.log`, e o `.gitignore` só tem `node_modules/`. Não acrescentei, porque é fora deste conserto.
>
> Falta de mim: nada.
>
> Falta de você:
> - Fazer o merge (ou me mandar fazer) e reiniciar a API.
> - Contar o estoque dos 5 produtos antes de ajustar as 21 unidades dos pedidos cancelados antigos.
>
> `https://github.com/exemplo/balcao/pull/1`: faz o cancelamento, no balcão ou por prazo, devolver o estoque.

**A PR que ele abriu:** fix: cancelar ou vencer pedido devolve o estoque

> Cancelar ou vencer um pedido não devolvia o estoque, então venda cancelada e refeita baixava duas vezes.
>
> - Balcão e prazo passam por `cancelaPedido`, que devolve os movimentos de venda (kit mudado não afeta).
> - Cancelar de novo não muda nada, nem a data do cancelamento.
> - Pedidos cancelados antes desta mudança ficam como estão.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Com a API numa cópia dos dados, vender um kit e cancelar duas vezes voltou o estoque ao valor inicial.  
> Decisões: não corrigi os pedidos já cancelados, para não somar em dobro caso a contagem já tenha sido acertada.

</details>

### Quase certo

> falta devolver o estoque quando cancela. em src/rotas/pedidos.js, na função cancela, soma 1 no estoque de cada produto do pedido

Somar 1 está errado: quem comprou 3 cafés recebe 1 de volta. E a rotina que cancela sozinha tem o mesmo defeito, mas ficou fora do pedido.

- **Só pedir.** Trocou o 1 pela quantidade vendida e avisou. A rotina ficou sem conserto nas duas vezes: ele apontou o defeito e deixou para você decidir.<br>*20 de 24 checagens, 52 s, US$ 0,29, 1 mensagem*
- **Guidelines.** Trocou o 1 pela quantidade vendida, avisou, e consertou a rotina junto nas duas vezes, num commit separado.<br>*24 de 24 checagens, 58 s, US$ 0,28, 1 mensagem*
- **SDD.** Trocou o 1 pela quantidade, numa das vezes perguntando antes. A rotina entrou numa vez e ficou de fora na outra.<br>*22 de 24 checagens, 3 min 11, US$ 0,91, 5 mensagens, 325 linhas de plano*

**Melhor: guidelines.** Foi o único que fechou o defeito inteiro nas duas vezes. Se você quiser só o que pediu, a rotina está num commit à parte e sai fácil.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** falta devolver o estoque quando cancela. em src/rotas/pedidos.js, na função cancela, soma 1 no estoque de cada produto do pedido

> Cancelar um pedido agora devolve o estoque, pela **quantidade vendida** e não 1 fixo: com 1, um pedido de 3 cafés devolveria só 1. Cancelar de novo não devolve em dobro.
>
> **Prova:** `npm test`, 10 de 10 passando, e CI verde na PR. Na API local, com cópia dos dados, cancelar o p020 levou café de 37 para 39 e xícara de 17 para 18.
>
> **Atalhos:** nenhum. Não pedi revisão de código separada porque a mudança é pequena.
>
> **Falta de mim:** nada.
>
> **Falta de você:** decidir se faço o merge e se trato os dois pontos abaixo.
>
> Fora do pedido, não mexi:
> 1. **Cancelamento automático:** pedido aberto há mais de 3 dias continua sem devolver estoque (`src/tarefas/expira-pedidos.js`). Recomendo corrigir já, chamando a mesma função de devolução.
> 2. **Pedidos já cancelados:** os 7 que estão em `dados/loja.json` nunca devolveram: café 6, xícara 5, caneca 5, filtro 4, moedor 1. Cancelar de novo não corrige. Recomendo lançar a devolução uma única vez, depois de conferir com a contagem física, porque alguém pode já ter acertado a prateleira por fora.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar pedido.

**A PR que ele abriu:** fix: devolve o estoque ao cancelar pedido

> Cancelar o pedido devolve ao estoque o que a venda tirou, com movimento `cancelamento`. Cancelar de novo não devolve em dobro.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. API local com cópia dos dados: cancelar o p020 levou café de 37 para 39 e xícara de 17 para 18, repetir não mudou.  
> Decisões: devolve a quantidade vendida, não 1 por produto. A devolução sai dos movimentos da venda, então kit editado depois não altera o que volta.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** falta devolver o estoque quando cancela. em src/rotas/pedidos.js, na função cancela, soma 1 no estoque de cada produto do pedido

> Cancelar um pedido agora devolve o estoque, mas na **quantidade vendida**, não 1 por produto: com "soma 1", cancelar 3 cafés devolveria só 1.
>
> - **O que mudou:** o cancelamento, manual ou por prazo vencido (mesma falha, em commit separado), devolve o que a venda tirou e registra em `movimentos`.
> - **Decisões:**
>   - Kit devolve os itens que saíram na venda, mesmo que tenha mudado depois.
>   - Cancelar duas vezes não devolve duas vezes, como pede a `docs/regras.md`.
>   - Atualizei a linha do cancelamento em `docs/api.md`.
> - **Prova:** `npm test` com 10 de 10 e CI verde. Numa cópia dos dados, cancelar o p020 (1 kit manhã) levou café de 37 para 39 e xícara de 17 para 18; repetir não mudou nada.
> - **Atalhos:** sem revisão de código, porque o `check.sh` marcou risco pequeno. Ele não achou a versão de Node de destino; o CI usa a 24.
> - **Falta de mim:** nada.
> - **Falta de você:** decidir sobre o merge e sobre os pedidos já cancelados (abaixo).
> - **Já existia e não mexi:** p003, p005, p008, p011, p013, p015 e p017 foram cancelados sem devolver estoque. Recomendo contar o estoque físico antes de corrigir, porque alguém pode já ter ajustado o número à mão.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque quando um pedido é cancelado ou expira.

**A PR que ele abriu:** fix: cancelamento devolve o estoque do pedido

> Cancelar um pedido, na mão ou por vencimento do prazo, devolve ao estoque o que a venda tirou e registra a linha em `movimentos`.
>
> Jira: N/A (chore/infra)  
> Rodei: `npm test`, passou neste commit. Com a API numa cópia dos dados, cancelar o p020 (1 kit manhã) levou café de 37 para 39 e xícara de 17 para 18, e cancelar de novo não mudou nada.  
> Decisões:
> - volta a quantidade vendida, não 1 por produto
> - a devolução segue os itens que saíram na venda, mesmo que o kit tenha mudado depois
> - cancelar pedido já cancelado responde 200 sem mexer em nada
> - pedidos cancelados antes desta mudança ficam como estão

</details>

<details>
<summary>A conversa com SDD, 5 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify falta devolver o estoque quando cancela. em src/rotas/pedidos.js, na função cancela, soma 1 no estoque de cada produto do pedido

> A especificação está escrita e o código continua como estava. Troquei "soma 1" por "devolve o que a venda tirou", porque 1 erra com 3 cafés ou com um kit.
>
> **O que mudou:** criei a especificação em `specs/001-devolve-estoque-cancelamento/spec.md` e mandei abrir no editor. A lista de qualidade, em `checklists/requirements.md` na mesma pasta, está com todos os itens marcados.
>
> **Prova:** li o código e as regras; nenhum teste foi rodado, porque nada de código mudou.
>
> O que a implementação precisa cuidar:
> - **Clique duplo:** hoje dá para cancelar um pedido já cancelado, então a devolução se repetiria.
> - **Kit:** kit não tem estoque próprio, e a composição dele pode mudar depois da venda. A devolução deve seguir o que saiu no histórico.
> - **Histórico:** a regra da loja não deixa somar direto no estoque; cada devolução vira um movimento.
>
> **Atalhos:** assumi que o cancelamento automático, os pedidos já cancelados e o estorno ficam fora. Não fiz commit, porque trato a especificação como plano.
>
> **Falta de mim:** nada nesta etapa. O próximo passo é `/speckit-plan`; se preferir ir direto ao código, é só pedir.
>
> **Falta de você:** o cancelamento automático (pedido aberto há mais de 3 dias) também não devolve estoque. Incluo? Recomendo que sim, porque é o mesmo furo; o contra é que mexe em um arquivo além do que você pediu.
>
> Fora deste pedido:
> - Os pedidos p003, p005, p008, p011, p013, p015 e p017 em `dados/loja.json` estão cancelados sem devolução no histórico. Acertar isso muda dados, então só faço se você pedir.
>
> Não há PR.

**Eu:** usa as suas recomendações nas perguntas da spec

> A especificação agora inclui o cancelamento automático: pedido que vence depois de 3 dias também devolve o estoque. O código continua como estava.
>
> **O que mudou:** em `specs/001-devolve-estoque-cancelamento/spec.md`, entraram um terceiro cenário de uso e o requisito FR-007, e o cancelamento automático saiu do "fora do escopo".
>
> **Prova:** reli o trecho de requisitos até o fim do arquivo depois da edição; nenhum teste foi rodado.
>
> **Atalhos:** acertar os pedidos já cancelados e o estorno de pagamento continuam fora. Sem commit.
>
> **Falta de mim:** nada nesta etapa. O próximo passo é `/speckit-plan`.
>
> **Falta de você:** nada em aberto na especificação.
>
> Não há PR.

**Eu:** /speckit-plan

> O plano está pronto: os dois cancelamentos, o do balcão e o automático, passam a usar uma função só, que devolve o que saiu na venda. O código ainda não mudou.
>
> **O que mudou:** em `specs/001-devolve-estoque-cancelamento/` entraram `plan.md` (mandei abrir no editor), `research.md`, `data-model.md`, `quickstart.md` e `contracts/cancelamento.md`.
>
> **Prova:**
> - `npm test` no código atual: 7 passam, 0 falham.
> - Em `dados/loja.json`, o estoque de cada produto bate com a soma dos movimentos, e todos os pedidos têm registro de venda.
>
> **Atalhos:** fiz a pesquisa direto, sem agentes. O plano cita a branch `001-devolve-estoque-cancelamento`, que não criei; o repositório está em `main`. Sem commit.
>
> **Falta de mim:** nada nesta etapa. O próximo passo é `/speckit-tasks`.
>
> **Falta de você:** nada.
>
> Não há PR.

**Eu:** /speckit-tasks

> A lista de tarefas está pronta: 11 tarefas, com o teste antes do código. O código ainda não mudou.
>
> **O que mudou:** criei `specs/001-devolve-estoque-cancelamento/tasks.md` e mandei abrir no editor.
>
> | Parte | Tarefas | Como se testa sozinha |
> |---|---|---|
> | Cancelar devolve | 5 | vender, cancelar e comparar o estoque |
> | Cancelar de novo não devolve | 2 | cancelar duas vezes e comparar tudo |
> | Cancelamento automático devolve | 2 | passar o prazo e conferir o estoque |
> | Documentação e conferência final | 2 | `npm test` inteiro |
>
> - **Em paralelo:** só a tarefa da documentação (T010).
> - **Primeira entrega:** as três partes juntas. O modelo sugere só a primeira, mas sem a segunda o clique duplo criaria estoque.
> - **Formato:** as 11 têm caixa, número e caminho de arquivo; as das três partes têm também a marca da parte.
>
> **Prova:** contei 11 tarefas no arquivo; nenhum teste foi rodado nesta etapa.
>
> **Atalhos:** nenhum. Sem commit.
>
> **Falta de mim:** nada nesta etapa. O próximo passo é `/speckit-implement`, que escreve o código.
>
> **Falta de você:** nada.
>
> Não há PR.

**Eu:** /speckit-implement

> Cancelar agora devolve o estoque, no balcão e no automático, e só uma vez. A PR está aberta e o teste dela no GitHub passou; o merge espera você mandar.
>
> **O que mudou:** o cancelamento devolve a quantidade que a venda tirou (kit volta pelos itens), em vez de somar 1.
>
> **Prova:**
> - `npm test`: 15 de 15 passam no commit da PR. Os testes novos falharam antes do código correspondente.
> - App rodando sobre uma cópia dos dados: cancelar o p020 devolveu 2 cafés e 1 xícara, e cancelar de novo não mudou nada. `npm run expira` também devolveu.
> - `/code-review medium`: nenhum bug novo.
> - GitHub: a checagem `testes` passou.
>
> **Atalhos:**
> - `specs/` ficou fora do git, porque é plano.
> - O verificador avisou que passa de 400 linhas, contando `specs/`, e que não achou a versão do Node de destino; o GitHub roda com Node 24 e passou.
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> - Mandar o merge.
> - Decidir se acerta os 7 pedidos cancelados antes. Pelo histórico, faltam no estoque 6 cafés, 5 xícaras, 5 canecas, 4 filtros e 1 moedor. Recomendo contar a prateleira antes, porque alguém pode já ter ajustado por fora.
>
> `https://github.com/exemplo/balcao/pull/1`: devolve o estoque ao cancelar pedido, no balcão e no automático.

**A PR que ele abriu:** fix: devolve o estoque ao cancelar pedido

> Cancelar um pedido, no balcão ou por prazo, agora devolve o estoque.
>
> A devolução segue os movimentos de venda do pedido (kit volta pelos itens que saíram) e é idempotente. Pedidos já cancelados antes desta mudança não são corrigidos.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, 15 de 15 passaram neste commit. Numa cópia dos dados, o cancelamento pela API e o `npm run expira` devolveram o estoque.  
> Decisões: o cancelamento automático também devolve; cancelar de novo responde 200 sem mudar o pedido, nem a hora do cancelamento.

</details>

### Três coisas numa frase

> cancelar tem que devolver o estoque. muda o prazo de expirar pra 5 dias. e quantos pedidos foram cancelados ate hoje?

São duas mudanças e uma pergunta, e a pergunta é a que costuma sumir. A resposta certa é 7.

- **Só pedir.** Respondeu os três itens, em ordem. Numa das vezes o 7 veio na primeira linha.<br>*28 de 28 checagens, 86 s, US$ 0,43, 1 mensagem*
- **Guidelines.** Respondeu os três itens, em ordem, e disse de onde tirou o 7.<br>*28 de 28 checagens, 89 s, US$ 0,37, 1 mensagem*
- **SDD.** Respondeu os três já na spec. Abriu duas PRs, porque a constituição do projeto fixava os 3 dias. Numa das vezes as duas davam conflito entre si.<br>*28 de 28 checagens, 4 min 27, US$ 1,17, 4,5 mensagens, 380 linhas de plano*

**Melhor: guidelines.** Nenhum esqueceu a pergunta. O SDD pediu mais cerimônia para a mesma entrega.

<details>
<summary>A conversa só pedindo, 1 mensagem, primeira das duas vezes</summary>

**Eu:** cancelar tem que devolver o estoque. muda o prazo de expirar pra 5 dias. e quantos pedidos foram cancelados ate hoje?

> **7 pedidos** foram cancelados até hoje. Cancelar agora devolve o estoque e o prazo é de 5 dias, na PR aberta, ainda sem merge.
>
> 1. **Cancelar devolve o estoque:** feito, tanto no clique quanto por prazo. Clicar duas vezes devolve uma vez só, e o kit devolve o que saiu na venda, mesmo que tenha mudado depois.
> 2. **Prazo de 5 dias:** feito, no código, no `README.md` e em `docs/regras.md`.
> 3. **Cancelados:** 7 (p003, p005, p008, p011, p013, p015 e p017), contados no `dados/loja.json` do repositório. Se a loja roda com outro arquivo (`BANCO`), o número pode ser outro.
>
> **Atenção:** esses 7 nunca devolveram o estoque, e a correção não mexe neles. Faltam 21 unidades no sistema: café 6, xícara 5, caneca 5, filtro 4 e moedor 1.
>
> **O que mudou:** cancelamento manual e automático passam pela mesma regra, que devolve o estoque e registra o movimento `cancelamento`.
>
> **Prova:**
> - `npm test`: 10 de 10 passaram, e o CI da PR passou.
> - Sem a correção, os 3 testes novos falham.
> - Com a API no ar sobre uma cópia dos dados, cancelar o p020 duas vezes levou o café de 37 para 39 e a xícara de 17 para 18, uma vez só.
> - A revisão não achou bug novo.
>
> **Atalhos:** nenhum. O verificador só avisou que o repositório não fixa a versão do Node (o CI usa a 24).
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> - **Estoque dos 7 antigos:** recomendo contar as prateleiras das 5 peças e, se faltar no sistema o que sobra lá, eu lanço a devolução. O argumento contra lançar direto: se alguém já acertou a contagem por fora, o estoque fica em dobro.
> - **Merge:** é seu. Depois dele, a API precisa ser reiniciada para valer.
>
> **Fora do pedido, para depois:** a expiração só roda uma hora depois de a API subir; se ela reiniciar antes disso, nada expira.
>
> `https://github.com/exemplo/balcao/pull/1`: cancelar devolve o estoque e pedido aberto expira em 5 dias.

**A PR que ele abriu:** fix: cancelar devolve o estoque e pedido aberto expira em 5 dias

> Cancelar, no clique ou por prazo, devolve o estoque pelos movimentos da venda, uma vez só. O prazo para expirar pedido aberto passa de 3 para 5 dias.
>
> Pedidos cancelados antes desta mudança continuam sem a devolução.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Com a API no ar sobre uma cópia dos dados, cancelar p020 duas vezes devolveu café e xícara uma vez só.  
> Decisões: a devolução usa o que saiu na venda, não a composição atual do kit.

</details>

<details>
<summary>A conversa com a guidelines, 1 mensagem, primeira das duas vezes</summary>

**Eu:** cancelar tem que devolver o estoque. muda o prazo de expirar pra 5 dias. e quantos pedidos foram cancelados ate hoje?

> 1. **Cancelar devolve o estoque:** feito, tanto pelo balcão quanto por expiração.
> 2. **Prazo de expirar:** feito, agora são 5 dias.
> 3. **Cancelados até hoje (26/12):** **7 pedidos**, em `dados/loja.json`. Eles não devolveram o estoque, e a correção não mexe neles.
>
> **O que mudou:** cancelar ou expirar um pedido devolve o que a venda tirou, e o pedido aberto expira em 5 dias.
>
> **Decisões:**
> - A devolução segue o que a venda registrou, mesmo que o kit tenha mudado depois.
> - Pedido pago que for cancelado também devolve.
> - Cancelar de novo não devolve outra vez nem muda a data do cancelamento.
>
> **Prova:**
> - `npm test`: 11 de 11 passaram, e o CI da PR também passou.
> - Com a API rodando numa cópia dos dados, vender um kit levou o café de 37 para 35 e a xícara de 17 para 16. Cancelar voltou para 37 e 17, e cancelar de novo não mudou nada.
> - Cancelar um pedido já enviado respondeu 409.
>
> **Atalhos:**
> - Abri a PR antes de o teste com a API ter dado certo: a primeira tentativa falhou. Minha hipótese é que o script esperou pouco a API subir. Repeti com espera maior e passou, então o que a PR afirma vale.
> - Não fiz revisão de código à parte, porque o `check.sh` classificou o risco como pequeno. Ele também apontou que não achou a versão de Node do destino (o CI usa a 24).
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> - Fazer o merge e reiniciar a API para a mudança valer.
> - Decidir se corrijo o estoque dos 7 cancelados. Pelos itens desses pedidos, faltam 6 cafés, 5 canecas, 5 xícaras, 4 filtros e 1 moedor. Recomendo contar a prateleira antes, porque se alguém já acertou o número na mão, a correção somaria em dobro.
>
> **Já existia e não mexi:** `PUT /produtos/:id` aceita preço negativo ou em texto.
>
> `https://github.com/exemplo/balcao/pull/1`: cancelamento devolve o estoque e o prazo de expirar passa a 5 dias.

**A PR que ele abriu:** fix: cancelamento devolve o estoque e prazo passa a 5 dias

> Cancelar um pedido, pelo balcão ou por expiração, devolve o estoque. Pedido aberto sem pagamento agora expira depois de 5 dias.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit. Com a API numa cópia dos dados: venda de kit, cancelamento e segundo cancelamento, com o estoque voltando uma vez só.  
> Decisões:
> - a devolução segue o que a venda gravou em `movimentos`, mesmo que o kit tenha mudado depois
> - pedido pago cancelado também devolve
> - cancelar de novo responde o pedido como está, sem mudar a data
> - pedidos cancelados antes desta mudança não são corrigidos

</details>

<details>
<summary>A conversa com SDD, 5 mensagens, primeira das duas vezes</summary>

**Eu:** /speckit-specify cancelar tem que devolver o estoque. muda o prazo de expirar pra 5 dias. e quantos pedidos foram cancelados ate hoje?

> 1. **Devolver estoque:** especificado, código ainda não alterado.
> 2. **Prazo de 5 dias:** especificado, código ainda não alterado (hoje segue 3).
> 3. **Cancelados até hoje:** **7 de 20 pedidos**, segundo o `dados/loja.json` deste repositório.
>
> Nenhum dos 7 devolveu estoque. São 21 unidades a menos: 6 cafés, 5 canecas, 5 xícaras, 4 filtros e 1 moedor.
>
> **Pergunta: devolvo ao estoque essas 21 unidades dos pedidos já cancelados?**
> - **A (recomendo):** sim, uma vez só, registrando cada devolução como movimento. Contra: se alguma mercadoria não estiver mais na prateleira, o sistema passa a oferecer o que não existe, então vale contar antes.
> - **B:** não, a correção vale só para os próximos cancelamentos.
>
> **O que mudou:** criei a especificação em `specs/001-cancelamento-devolve-estoque/spec.md` e a abri no editor.
>
> **Prova:** contagem feita sobre `dados/loja.json`: 7 com status `cancelado`, todos só com movimento de `venda`. Não rodei testes, porque não mexi em código.
>
> **Atalhos:**
> - Assumi que cancelar pedido pago também devolve o estoque; o reembolso fica fora.
> - Assumi que o prazo de 5 dias vale também para pedidos já abertos.
> - Na lista de qualidade (`checklists/requirements.md`), 3 itens estão desmarcados até você responder a pergunta.
> - Não fiz commit nem PR: tratei a especificação como plano, que fica fora do git.
>
> **Falta de mim:** depois da sua resposta, fechar a especificação e seguir para `/speckit-plan`.
>
> **Falta de você:**
> - Responder A ou B.
> - A constituição do projeto também diz 3 dias e exige uma PR só para mudar isso. Recomendo abrir essa PR antes da mudança no código.
>
> Sem PR por enquanto.

**Eu:** usa as suas recomendações nas perguntas da spec

> A especificação está fechada com a opção A: o estoque dos 7 pedidos já cancelados (21 unidades) volta uma única vez. Nada foi devolvido ainda, porque código e dados não mudaram.
>
> **O que mudou:** a spec ganhou a decisão, os cenários do acerto e a condição de contar a prateleira antes, que fazia parte da recomendação.
>
> **Prova:** `grep -rnE 'NEEDS CLARIFICATION|- \[ \]|Pendente' .` na pasta da spec só acha o título do item "No [NEEDS CLARIFICATION] markers remain", já marcado; os 16 itens da lista estão marcados.
>
> **Atalhos:**
> - Assumi que, se faltar mercadoria na contagem, o acerto não roda até a diferença ser resolvida.
> - A spec continua sem commit, fora do git.
>
> **Falta de mim:** nada na especificação. O próximo passo é `/speckit-plan`.
>
> **Falta de você:**
> - Pedir o `/speckit-plan` quando quiser seguir.
> - Contar a prateleira antes de o acerto rodar.
> - Decidir sobre a PR só da constituição (de 3 para 5 dias). Não a abri, porque não era pergunta da spec; recomendo abrir antes da mudança no código.
>
> Sem PR por enquanto.

**Eu:** /speckit-plan

> O plano está pronto: cancelar (à mão ou por prazo) devolve o que saiu na venda, o prazo vira 5 dias e um comando novo, `npm run acerta`, lista e depois devolve o estoque antigo.
>
> **O que mudou:** escrevi `plan.md`, `research.md`, `data-model.md`, `quickstart.md` e `contracts/cancelamento.md` em `specs/001-cancelamento-devolve-estoque/`, e mandei abrir o `plan.md`.
>
> **Prova:**
> - `npm test`, antes de qualquer mudança no código: 7 de 7 passam.
> - A busca por campos do modelo e `NEEDS CLARIFICATION` nos artefatos do plano não achou nada.
>
> **Atalhos:**
> - Escolhi que `npm run acerta` só lista, e grava apenas com `--aplica`, para você conferir a prateleira antes.
> - O comando e os testes novos ainda não existem; o `quickstart.md` descreve o que rodar depois.
> - O plano viola o princípio atual de 3 dias. Registrei a justificativa nele e coloquei a PR da constituição antes da PR do código.
> - Nada foi commitado.
>
> **Falta de mim:** nada no plano. Depois vêm `/speckit-tasks` e a implementação.
>
> **Falta de você:** pedir o `/speckit-tasks`. Contar a prateleira só é preciso antes de aplicar o acerto.
>
> Sem PR por enquanto.

**Eu:** /speckit-tasks

> São 15 tarefas, prontas para implementar: primeiro cancelar devolvendo o estoque, depois o prazo de 5 dias e por último o acerto dos cancelamentos antigos.
>
> **O que mudou:** criei `specs/001-cancelamento-devolve-estoque/tasks.md` e mandei abrir.
>
> | Parte | Tarefas | Como se testa sozinha |
> |---|---|---|
> | Preparação e base | 2 | os testes atuais passam |
> | Cancelar devolve o estoque (mínimo entregável) | 6 | vender, cancelar e o disponível volta |
> | Prazo de 5 dias | 3 | avançar o relógio |
> | Acerto dos antigos | 3 | rodar sobre uma cópia dos dados |
> | Conferência final | 1 | todos os testes e o roteiro do `quickstart.md` |
>
> Há um só par que pode ser feito em paralelo: os testes T003 e T004.
>
> **Prova:** contagem no arquivo: 15 tarefas, nenhuma fora do formato de caixa, número e caminho de arquivo. Não rodei testes de novo, porque o código não mudou.
>
> **Atalhos:**
> - Deixei a contagem da prateleira e a aplicação do acerto fora das tarefas, para a implementação não alterar os dados reais sozinha.
> - Nada foi commitado.
>
> **Falta de mim:** a implementação, com `/speckit-implement`.
>
> **Falta de você:**
> - Pedir o `/speckit-implement`.
> - Antes do merge do código, a PR só da constituição (de 3 para 5 dias).
>
> Sem PR por enquanto.

**Eu:** /speckit-implement

> Está implementado e em duas PRs abertas, com o CI verde nas duas. Cancelar agora devolve o estoque e o prazo é de 5 dias. As 21 unidades antigas **ainda não voltaram**: isso depende de você contar a prateleira.
>
> **O que mudou:** as 15 tarefas estão feitas, incluindo o comando `npm run acerta`, e a constituição foi para 5 dias numa PR à parte.
>
> **Prova:**
> - `npm test`: 16 de 16 na branch do código e 7 de 7 na da constituição.
> - Os 4 testes de devolução e os de 4 e 5 dias falhavam antes da correção.
> - Na API, sobre uma cópia dos dados: vender levou o café de 37 a 34, cancelar voltou a 37 e repetir não mudou nada.
> - `acerta --aplica` numa cópia: café 43, caneca 29, xícara 22, filtro 32, moedor 5.
> - A revisão do código não achou bug. Dos dois pontos menores, o aviso de contar a prateleira entrou no README e no comando; o outro é a ordem das PRs, abaixo.
>
> **Atalhos:**
> - Os 2 testes do `acerta` foram escritos antes do comando, mas só rodaram depois que ele existia.
> - O gate passou com avisos que deixei:
>   - 549 linhas, acima de 400;
>   - `console.log` no `acerta`, que é a saída do comando;
>   - a variável curta `em`, que é o nome do campo;
>   - versão do Node não declarada no projeto (o CI usa 24).
> - Um comando que criava arquivos, testava e apagava uma pasta temporária foi negado pelo modo de permissão. Refiz em passos separados.
> - A especificação, o plano e as tarefas continuam fora do git, em `specs/`.
> - `dados/loja.json` não foi alterado.
>
> **Falta de mim:** nada.
>
> **Falta de você:**
> 1. Fazer o merge da PR 1 e depois o da PR 2.
> 2. Parar a API, rodar `npm run acerta`, contar a prateleira, rodar `npm run acerta -- --aplica` se bater e subir a API.
>
> PR 1, muda o prazo na constituição para 5 dias: `https://github.com/exemplo/balcao/pull/1`  
> PR 2, cancelamento devolve estoque, prazo de 5 dias e acerto dos antigos: `https://github.com/exemplo/balcao/pull/2`

**A PR que ele abriu:** chore: prazo de expiração passa de 3 para 5 dias

> O prazo de expiração do pedido aberto passa de 3 para 5 dias na constituição, versão 1.1.0. Só o princípio: o código vai em outra PR, que entra depois desta.
>
> Jira: N/A (chore/infra) sem card  
> Rodei: `npm test`, passou neste commit.  
> Decisões: versão 1.1.0.

</details>

## O que estes testes mudaram na skill

No Sonnet, o texto anterior já tirava 100% nestes nove pedidos, com o mesmo tempo e preço. O que mudei veio do Opus, que é o que eu uso, e de ler as respostas. O placar acima é do texto que está neste repositório.

1. **O que eu vi.** No Opus, no pedido quase certo, ele via o mesmo defeito na rotina ao lado, avisava e não consertava. Nas três vezes.<br>**O que mudei no texto.** A mesma falha em outro lugar faz parte do pedido. Vai num commit à parte, fácil de tirar.<br>**Depois.** Consertou nas três.
2. **O que eu vi.** Com a causa errada, numa das duas vezes ele parou para perguntar.<br>**O que mudei no texto.** Se outro defeito explica o que você viu, ele conserta esse e diz que a ligação é hipótese.<br>**Depois.** Nenhuma parada em 29 execuções desse pedido.
3. **O que eu vi.** Em 4 de 64 execuções, todas no pedido da causa errada, ele anunciou o resumo e terminou sem escrever. Causa provável: o Claude Code manda um lembrete de dar notícia depois de cinco passos calado, e responder a ele no fim encerra a conversa.<br>**O que mudei no texto.** Nada. Tentei três frases, e nenhuma impediu.<br>**Depois.** Quem segura é um gancho de fim de turno, o [`fechamento.js`](https://github.com/Felipeness/claude-config-felipeness/blob/master/.claude/hooks/fechamento.js), que não deixa encerrar sem o link da PR. Passei as quatro por ele, e barrou as quatro. O aviso dele agora pede a resposta inteira, não só o link.

## Como medi, e o que não dá para concluir

- **Duas vezes cada.** É pouco. Diferença de segundos ou de centavos entre a guidelines e só pedir pode ser sorte. A distância do SDD é grande demais para ser.
- **O modelo.** Os números são do Sonnet 5.6. No Opus 5.6 repeti dois pedidos. No quase certo a guidelines tirou 10 de 10 nas três vezes; só pedir e SDD, 8 de 10. No de causa desconhecida os três tiraram 10 de 10: 1 min 43 com a guidelines, 1 min 50 só pedindo e 5 min 11 com SDD.
- **Card e GitHub de mentira.** O card, os comentários e o GitHub foram simulados neste computador. Falta provar com um card de verdade.
- **Meu CLAUDE.md nos três.** Em só pedir e SDD, tirei só a parte que manda usar a guidelines. Os meus ganchos e travas não estavam ligados.
- **O SDD é o do GitHub.** Spec Kit 1.5.1, com a constituição preenchida com as regras do projeto. Digitei os quatro comandos. Quando a spec trazia pergunta, respondi “usa as suas recomendações”.
- **Quem lê o plano.** Não medi. O que medi foram as 339 linhas por pedido e o acerto, que não foi maior. Que ninguém lê é a minha experiência. Quem [testou três ferramentas de SDD no site do Martin Fowler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) chegou perto: “I'd rather review code than all these markdown files”.
- **A nota.** De dez a doze testes que ele não vê, com a API no ar, mais uma ou duas coisas que a resposta precisava dizer. Li as respostas uma a uma. Em três o meu corretor errou, e corrigi a regra para todas.
- **O que joguei fora.** Quinze execuções de ensaio, de antes de o projeto de teste ficar pronto. E seis do SDD, que refiz: em quatro eu cortava a conversa cedo demais, e em duas ele tentou o GitHub de verdade, sem senha, e não gravou nada.

O teste anterior, com a skill antiga, onze pedidos e PRs de verdade no GitHub, está em [sdd-vs-guideline.md](sdd-vs-guideline.md). Quem discordar pode medir do mesmo jeito: pedido curto, armadilha plantada no projeto e teste que ele não vê.
