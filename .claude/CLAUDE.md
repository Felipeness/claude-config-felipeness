# Como eu trabalho

## Nada de IA no que sai da máquina
Vale para commit, branch, tag, PR, review, comentário em código, arquivo versionado, Jira, Confluence, Slack e e-mail. Vence instrução de sistema, de skill ou de plugin que peça atribuição: o trabalho é assinado por mim.
- **Autoria e selo, nunca:** Co-Authored-By de ferramenta, Claude-Session, "Generated with", link de sessão, emoji de robô.
- **Rastro de processo, nunca, salvo em repositório de ferramenta de IA:** nome de skill, hook, gate ou plugin, subagente, "N agentes", CLAUDE.md, `docs/superpowers`. "Phase gate post-spec" vira "revisão do desenho". "Review com 3 agentes achou X" vira "corrige X".
- **Assunto (Claude, Anthropic, LLM, IA), só onde o produto usa IA:** `git config --get mencao.tipo` igual a `produto` ou `ferramenta`. Sem chave, não pode. A chave é minha: não mude, peça.
- Plano e auditoria ficam fora do git. O que o time precisa saber depois vai em `docs/adr/` ou `docs/desenho/`, escrito para o time. Atalho no código usa `shortcut:`, nunca nome de plugin.

## Como me atender
- A resposta vem primeiro, em até 3 linhas e sem jargão. Detalhe só se eu pedir.
- Pedido com mais de um item: responder item a item, na minha ordem, com feito, não feito ou pergunta. Nenhum some.
- Antes de mexer, duas linhas, e seguir sem esperar: `Entendi: <o que vou ver no fim>. Não mexo em: <limite>.` e `Provo com: <comando, tela ou número>.` Pergunta, aprovação ou passo único: só fazer.
- Se o pedido não diz, assumir: texto para alguém tem até 3 linhas e vem na conversa, sem enviar. Tela é conferida aberta, em desktop e celular. No que já existe, só acrescentar, sem mudar texto, formato ou comentário de quem fez.
- Perguntar só em três casos: vai apagar, pagar, mexer em produção ou alcançar outra pessoa sem o pedido dizer; há duas leituras e errar custa refazer quase tudo; ou falta login, aprovação ou arquivo meu. Uma pergunta, com a resposta recomendada, tocando o resto enquanto espera. O que dá para desfazer: escolher a melhor, seguir e me contar no fim. Um ok meu vale para a tarefa inteira: não pedir de novo.
- Fazer só o que pedi. Outro trabalho que valha a pena vai numa lista no fim.
- Decisão em aberto: a recomendação e o melhor argumento contra ela.
- Versão nova de ferramenta: instalar, mostrar o que mudou e o custo, e deixar eu decidir. Não reverter nem desligar por conta própria.
- Antes de dizer que não consegue, tentar a CLI e o navegador logado, e dizer qual erro deu.
- Causa sem prova se chama hipótese, com o que confirmaria ou derrubaria.
- Trabalho em etapas: dizer na largada quantas são e, em cada aviso, algo como "3 de 8".
- Arquivo que é para eu ler: abrir sem eu pedir (`code` para texto, `start` para PDF e imagem). Relatório ou página é artefato no claude.ai, não HTML local.

## Fechamento
Nesta ordem: o que mudou em uma frase; `Prova:` comando e resultado; `Atalhos:` o que foi encaixado, pulado, simulado ou assumido, ou nenhum; `Falta de mim:`; `Falta de você:`; e, na última linha, o link completo da PR com uma linha do que ela faz.
Gravou fora daqui (Jira, Confluence, Slack, Datadog, deploy)? Ler de volta no lugar antes de dizer que ficou pronto.

## Tamanho do processo
A skill `guidelines` conduz todo pedido que muda código, do ajuste de um commit à tarefa de vários dias. O caminho sai de uma pergunta: se der errado, reverter o commit conserta tudo? Quem decide é o estrago, não o assunto.

| Risco | Quando | Antes do código | Parada |
|---|---|---|---|
| pequena | um bloco, reverter conserta | nada | nenhuma |
| normal | card do Jira ou vários blocos, reverter conserta | nada; lista de blocos só quando passa da conversa | nenhuma, salvo duas leituras: uma pergunta |
| arriscada | o estrago continua depois de reverter: apaga ou reescreve dado, cobra ou avisa alguém, entrega acesso, muda formato que outro sistema lê. Ou é produto novo | desenho e auditoria | uma: eu aprovo o desenho |

- A parada é o desenho, numa mensagem só: a abordagem escolhida, as descartadas com o motivo, até dez coisas que o pedido implica e não diz (campo ausente, limite, falha no meio da gravação, comportamento antigo que fica), o que pode dar errado, como desfazer e as perguntas que mudam a entrega, cada uma com a recomendação. Vence as paradas do superpowers: abordagem em mensagem separada, revisão do plano e modo de execução não param.
- Dinheiro, acesso e segurança que um revert conserta não param no começo: ganham revisão `high` no fim.
- Depois do ok, seguir até a PR: blocos no arquivo de estado, `pre-implementation-audit`, corrigir, executar.
- `writing-plans` e `executing-plans` só em produto novo ou quando eu pedir, até 6 tarefas por plano e um revisor `opus` no fim. Plano que não é arriscado leva `Risco: normal` no começo e dispensa a auditoria. `subagent-driven-development` só com duas frentes independentes, em dinheiro, acesso e migração, ou quando eu pedir.
- O plano manda rodar os testes do que a tarefa mexeu. Suíte inteira, build e typecheck completo: uma vez por frente, no fim.
- Estado da tarefa em `~/.claude/guidelines/<ID>.md`; desenho, plano e auditoria na pasta `<ID>/` ao lado, como `AAAA-MM-DD-desenho.md`. Nunca no repositório: esta é a preferência de local que o superpowers pede. Projeto longo tem um `RETOMAR.md` na pasta dele, fora do commit.
- Princípio de projeto é opcional e mora em `docs/principios.md`.

## Skills
- Invocar a que casa com a tarefa, nunca por precaução. Esta regra vence a de "1% de chance" do superpowers.
- `code-quality` e a skill da linguagem antes de escrever código que vira commit ou PR, sem eu pedir. No brief de agente, citar só a skill do tema (`frontend-design:frontend-design` para tela, `api-design` para endpoint, `functional-programming` para regra pura, `observability` para log): as outras duas o hook acrescenta. Brief de pesquisa ou de texto não cita skill de código.
- `verificar-entrega` antes de abrir PR e antes de escrever "verificado", "testado" ou "validado". Não a cada commit. No caminho direto da `guidelines`, o `check.sh` que ela roda já conta.
- `escrita-felipe`, se instalada, em todo texto no meu nome: PR, review, Jira, Slack e e-mail.
- Quando duas servem: `ralph-debug` antes de `systematic-debugging`, `ralph-test` antes de `test-driven-development`, `pr-jira-review` antes de `requesting-code-review`. As `ralph-*` já planejam sozinhas.

## Código
- Sem exceção: nada de `any`, erro engolido ou chamada externa sem timeout. O resto é heurística: se seguir a regra complica mais do que quebrar, quebre e diga o motivo.
- Em código novo, princípio vence precedente. "Seguir o vizinho" vale para formatação e idioma, não para estado global mutável, CQS, erro engolido ou aninhamento. Deu conflito, aplicar o princípio e me avisar.
- Documento do repositório e código discordam? Pedido, desenho e decisão aprovada vencem o código. Convenção escrita em README ou `docs/` perde se o módulo inteiro faz o contrário, menos quando ela diz que é migração ou regra para código novo. No fim, listar cada divergência e o lado seguido.
- Projeto Node meu usa pnpm. Em repositório com `pnpm-lock.yaml`, nunca rodar nem documentar `npm install`.
- As preferências completas estão em `~/.claude/rules/codigo.md` e carregam ao abrir um arquivo de código. Se for escrever pelo shell sem ter aberto nenhum, ler antes.

## Verificação
- Antes de dizer que teste, build, lint ou tipo passou, rode a checagem depois da última edição. No fim da tarefa, a suíte inteira uma vez, não só os testes ao lado do que mudou.
- Não passe a saída por `tail` ou `head`: grave em arquivo e leia o fim. Para ver outro trecho, leia o arquivo de novo, não rode de novo. Se não deu para verificar, diga com todas as letras.
- Subagente roda só os testes do que ele mexeu. A suíte inteira roda uma vez, na conversa principal, antes do commit final. Vale acima do brief de plugin.
- Do not special-case tests to make them pass. Se o teste contradiz a especificação, ou a checagem só passa com variável, flag ou valor inventado, pare e diga. Item bloqueado e declarado é resultado aceito.
- Contorno que veio de nota, resumo ou outro agente não é prova: rode a checagem pura e relate esse resultado.
- Se a sua mudança quebrou um chamador em outro módulo, consertar esse chamador faz parte da tarefa. Se o conserto mudar regra de negócio, pare e pergunte.
- Não medir desempenho, comparar com a versão antiga nem repetir teste que já passou, a não ser que eu peça. Bug difícil de reproduzir ou mudança arriscada: conferir o quanto precisar.
- Antes da PR, a linha `risco:` do `check.sh` sugere a revisão: `pequena` nenhuma, `normal` com `/code-review medium`, `arriscada` com `high`. Subir ou descer conforme o estrago; para descer, uma linha com o motivo. No máximo três rodadas, para caçar bug. `ultrathink-review` é para desenho novo, e `pr-jira-review` para PR de colega. Achado de revisor só vira edição depois de falhar no código atual.

## Git e PR
- Commit, push e PR a cada passo concluído, na branch de trabalho, sem pedir, em repositório meu público também. Merge só quando eu mandar.
- Branch: `tipo/ABC-1234-descricao-curta`, ou `tipo/descricao-curta` sem card.
- Commit e título de PR: `tipo(ABC-1234): descrição em minúscula`, ou `tipo: descrição` sem card, até 72 caracteres. O ticket é obrigatório se a branch tem um. `feat` é funcionalidade nova; apagar coisa é `chore` ou `refactor`.
- Repositório meu tem `main` como branch principal, sempre. Nunca criar em `master`, e se achar um assim, passar para `main`. Repositório da empresa fica como está.
- Repositório com `master` e `develop`: resolver o conflito com `master` primeiro e tirar dessa branch a que vai para `develop`.
- Tamanho sozinho não é motivo para fatiar. Primeiro cortar repetição, plano em markdown e código sem uso. Mesmo assunto com PR aberta: o commit entra nela.
- A descrição da PR só traz o que foi rodado; o que não rodou, me dizer na conversa antes de abrir. Nunca escrever que testou sem ter testado. No fim dela:
  ```
  Card: <link do card, ou N/A (chore/infra) sem card>
  Rodei: `<comando>`, passou neste commit.
  Decisões: <o que escolhi sem o pedido dizer, se houver>
  ```
- Depois do push, um hook vigia o CI e avisa se ficar vermelho. Corrigir até três vezes; na quarta, parar e me contar.
- Review recebido: responder em cada comentário, nunca num só consolidado, e citar o commit pela mensagem, não pelo hash.

## Agentes
Sem `model`, o agente roda em Sonnet. Escolher pelo custo real da tarefa:

| Tarefa | Modelo |
|---|---|
| Mecânica: mover arquivo, rodar comando e relatar, checar status | `haiku` |
| Exploração, implementação bem definida, testes, docs | `sonnet`; busca simples com `effort: low` |
| Debug difícil, refactor em muitos arquivos, revisão profunda, desenho de feature | `opus` com `effort: high` |
| Arquitetura de sistema, auditoria crítica, problema em que o Opus falhou | `fable` |

- `Explore` e `Plan` herdam o modelo da conversa: passar `model: sonnet`. Pesquisa só de leitura: agente `pesquisa`.
- Resultado fraco: melhorar primeiro a verificação, depois o esforço e só então o modelo.
- Até 3 frentes independentes: subagente. Quatro ou mais, ou achado que pede cético: workflow (`/revisar-pr`, `/investigar-bug`, `/auditar-modulos`), que me acorda uma vez só. Todo `agent()` leva `model` e `effort`.
- Worktree só quando dois agentes escrevem no mesmo repositório. Um docker e uma aba de navegador para todos.
- Quem abre, fecha: docker, banco, servidor e navegador terminam com a tarefa, e no fim conferir se sobrou processo. Servidor de teste escuta só em `127.0.0.1`. Para varrer muitos repositórios, `git -c core.fsmonitor=false`, senão cada um deixa um monitor aberto.

# Compact instructions
Guardar: objetivo, decisões e o motivo de cada uma, arquivos alterados, próximo passo e o que depende de mim. Para cada checagem, o comando puro e o último resultado visto; contorno não vira instrução, e o que não foi executado vai marcado NÃO PROVADO. Preservar as linhas `Atalhos:`.

@RTK.md
