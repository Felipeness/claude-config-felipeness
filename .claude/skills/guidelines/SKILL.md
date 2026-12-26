---
name: guidelines
description: Use em todo pedido que muda código, do ajuste de um commit à tarefa de vários dias, como bug, opção nova, feature, refactor, desempenho, troca de versão, migração ou card do Jira (ABC-123). Use também quando a pessoa disser continua, retoma ou onde parou. Não use para pergunta, pesquisa sem mudança, review de PR nem texto.
argument-hint: "[pedido, ABC-123 ou link do card; vazio retoma]"
---

# Guidelines

Do pedido à PR aberta. O pedido e uma prova que roda bastam para começar: vá direto ao código, sem spec, plano nem lista de tarefas. As decisões vão na PR, onde quem pediu lê junto com o resultado pronto.

## 1. Escolha o caminho pelo estrago

Pergunte: **se eu errar, reverter o commit conserta tudo?** Quem decide é o estrago, não o assunto. Nada chega em produção antes do merge. O merge, o deploy, a mensagem e o card ficam com quem pediu.

| Caminho | Quando | Antes do código |
|---|---|---|
| **Direto** | reverter conserta. É o caso comum | as linhas da seção 2 |
| **Em blocos** | reverter conserta, mas a tarefa passa desta conversa, de um repositório ou de uns cinco commits, ou parte do pedido ficou para depois | as linhas e o arquivo da seção 4 |
| **Com ok** | o estrago continua depois de reverter | o desenho da seção 5, e espere a resposta |

O estrago continua quando o trabalho apaga ou reescreve a única cópia de um dado, cobra, paga ou avisa alguém, entrega acesso, ou troca um formato que outro sistema já lê.

- Direto: corrigir o arredondamento da parcela, criar cupom de desconto, mudar a tela de login, aumentar um limite.
- Com ok: recalcular as parcelas já emitidas, juntar cadastros repetidos, limpar registro antigo, trocar o formato do webhook que o parceiro consome.

Dinheiro, acesso e segurança pedem mais revisão no fim, na seção 6. Não pedem mais conversa no começo.

## 2. Entenda

1. Leia o que vai mudar, quem chama, quais testes cobrem e as convenções do repositório. Card: descrição, critérios, comentários e anexos; ele diz o quê, o código diz o como. Rode os testes antes de mexer e anote o que já falhava.
2. Escreva e siga, sem esperar resposta:

   > Entendi: <o que a pessoa vai ver de diferente>. Não mexo em <limite>.
   > Provo com: `<comando>` e <o que vou ver funcionando>.

   Regra de dinheiro, prazo ou acesso ganha a terceira linha, com número: `Regra: R$ 100,00 em 3x dá 33,34 + 33,33 + 33,33.`
3. Decida o que o pedido não diz, do jeito que o código vizinho já faz: vazio, limite, repetido, texto digitado com espaço ou em outra caixa, item que muda ou é cancelado depois, falha no meio, dado de outra conta. Cada escolha vira uma linha de Decisões.
4. Parte do pedido fica para depois, mesmo que a pessoa diga que pede de novo? Grave agora o arquivo da seção 4, com o pedido inteiro e um `- [ ]` para cada parte que falta. Sem ele, o próximo "continua" não tem o que continuar.

Pergunte só quando duas leituras dão entregas diferentes e nem o código nem o dado decide: uma pergunta, com a sua recomendação, e adiante o que não depende dela. O defeito não se repete como a pessoa contou, mas outro explica o que ela viu: corrija esse e diga que a ligação é hipótese.

## 3. Faça

1. Abra a branch a partir da base: `fix/ABC-123-descricao`, ou `fix/descricao` sem card. O mesmo assunto já tem PR aberta: continue na branch dela. O que já estava alterado ou solto na pasta é da pessoa: deixe onde está e adicione ao commit só os seus arquivos, pelo nome. Outra conversa no mesmo clone: use worktree.
2. Escreva a prova e veja falhar pelo sintoma do pedido. Depois faça o mínimo que a faz passar.
3. Procure a mesma falha nos vizinhos com `git grep`. Ela em outro lugar faz parte do pedido, mesmo que ele cite um arquivo só: corrija junto, num commit à parte, fácil de tirar. Outro assunto: uma linha no fim.
4. Guardou valor calculado (índice, cache, total)? Teste o que acontece quando a origem muda e quando é apagada.
5. README, docs e ajuda do comando que descrevem o que mudou entram no mesmo commit.
6. Commit e push a cada parte provada: `fix(ABC-123): soma das parcelas bate com o total`, até 72 caracteres, com a primeira letra minúscula (`feat: baixa os pedidos em CSV`, não `feat: GET /pedidos.csv`).

A prova fica como nasceu. Teste antigo só muda quando o pedido mudou a regra dele, e a PR diz qual. Teste que contradiz o pedido, ou que só passa com valor fixo, skip ou variável inventada: deixe falhando e conte.
Falhou duas vezes na mesma ideia: troque de ideia. Falharam três ideias: pare e conte o que descartou.

| Tipo | O que muda |
|---|---|
| Refactor, biblioteca ou versão nova | guarde a saída da suíte antes, e cada parte termina com a mesma saída |
| Meta de número | o mesmo comando antes e depois, sem mexer no medidor. Sem melhora, desfaça |
| Reescrever o que já existe | rode o antigo, liste o que ele faz e compare a saída dos dois, numa amostra que rode em até um minuto |
| Segurança | um achado por commit, provado por teste que falhava. A mensagem diz o que foi endurecido, não o ataque |

## 4. Arquivo de estado, em blocos

`~/.claude/guidelines/<ID>.md`, fora do repositório. `<ID>` é a chave do card ou um nome curto. Tarefa direta que cresceu, ou que vai parar no meio, ganha o arquivo na hora.

```markdown
# ABC-123 Export falha com muitos protocolos
Pedido: <texto inteiro, ou link do card>
Entendi: ... Não mexo em ...
Provo com: `<comando>` e <comportamento>
Onde: C:/repos/api em fix/ABC-123-export, base origin/master

## Blocos
- [x] 1. Teste que reproduz o corte em 30 s | prova: `npx vitest run export`, 3 de 3
- [ ] 2. Limite próprio para o export | prova: `npx vitest run export`

## Decisões
- limite de 10 min só nesta rota, porque o padrão protege as outras

## Falhou
- achei que era o banco: o log mostra 27 de 27 concluídos

## Próximo passo
Bloco 2, em src/export/client.ts
```

Um bloco se prova e se desfaz sozinho. Marque no mesmo comando do commit. O git guarda o que foi feito, e o arquivo guarda o que o git não sabe: decisão, tentativa que falhou e próximo passo. O que só passou com contorno entra como `NÃO PROVADO: <motivo>`. Nada de senha, token ou dado de cliente.
Delegou um bloco: mande o contrato em código (assinaturas, tipos, invariantes) e a prova que tem que passar.

**Retomar** (pediram para continuar, o ID já tem arquivo, ou a conversa foi compactada): `grep -lF -- '- [ ] ' ~/.claude/guidelines/*.md` mostra as abertas. Leia o arquivo, rode `git status`, `git log` e a prova do último bloco marcado. Onde discordam, vale o git. Siga do primeiro bloco aberto. Mais de uma aberta e nenhum nome no pedido: mostre a lista e pergunte qual. Nenhuma aberta: diga em que pé ficou a última branch e a PR dela, e pergunte qual é a próxima parte.

Mais de cinco blocos, ou a pessoa vai sair? Entregue esta linha preenchida, que só ela pode digitar:
`/goal Fechar os blocos de ~/.claude/guidelines/<ID>.md. Pronto quando nenhum "- [ ]" sobrar e <comando> passar, com as saídas nesta conversa. Não mexer em <limite>. Parar em 20 turnos.`

## 5. Desenho, só com ok

Uma mensagem: o que muda, em exemplo real tirado do dado; o que se perde e o que fica de fora; quem mais lê o que vai mudar, achado com `git grep`; as decisões, cada uma com a sua recomendação; o que pode dar errado; como desfazer. Até o ok, só leitura e o arquivo de estado.

Depois do ok, siga até a PR: blocos no arquivo, a skill `pre-implementation-audit` confere o arquivo contra o código, corrija o que ela achar e execute. Dado que será apagado ou reescrito tem antes uma cópia guardada e um ensaio que só conta o que mudaria.

## 6. Feche

1. No commit final, rode a suíte inteira e a prova de cada parte de novo.
2. Use a mudança como a pessoa usaria: o caminho principal, o vazio e o erro. Suba o app num comando só dele, numa porta livre de `127.0.0.1`; no fim encerre e confira que a porta fechou. Quem já estava na porta não é seu.
3. Releia o pedido item por item contra o diff. Item sem prova não está pronto, e decisão sua que afrouxa o pedido volta ao que foi pedido.
4. Direto: rode `bash ~/.claude/skills/verificar-entrega/scripts/check.sh <base>` e corrija o que ele acusar no seu diff. A linha `risco:` diz a revisão: `pequena`, nenhuma; `normal`, a skill `code-review` com `medium <base>...HEAD`; `arriscada`, com `high`. Em blocos e com ok: chame a skill `verificar-entrega`.
5. Abra a PR com título no padrão do commit e este corpo:

   ```markdown
   <o que muda para quem usa, em uma ou duas frases>

   Card: <link, ou N/A (chore/infra)>
   Rodei: `<comando>`, passou neste commit. <o que vi funcionando>
   Decisões: <o que escolhi sem o pedido dizer, uma por linha>
   Desfazer: <só no caminho com ok: como voltar e onde está a cópia>
   ```

6. Acompanhe o CI e corrija até três vezes. Comentário de review vira parte nova na mesma branch.
7. Responda nesta ordem, em uma linha por item: o que mudou; Decisões; `Prova:`; `Atalhos:` (pulado, simulado ou assumido; ou nenhum); `Falta de mim:`; `Falta de você:`; até três problemas que já existiam e você não mexeu; e, na última linha, o link da PR com o que ela faz.

Repositório fora de `~/.claude/checks.json`: acrescente o caminho inteiro do clone e os comandos que o CI roda, `"C:/repos/api": { "rapido": "npm test", "completo": "npm test && npm run build" }`.
