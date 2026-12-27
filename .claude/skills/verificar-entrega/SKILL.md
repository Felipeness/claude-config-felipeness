---
name: verificar-entrega
description: Verificação final, do "terminei" até a PR verde. Mede o risco do diff, diz o que rodar em cada nível, junta a prova que entra na PR e procura os padrões que já causaram incidente (token devolvido por endpoint, postMessage sem origin, echo PHP em literal JS, jwt sem assinatura). Use antes de abrir PR, antes de escrever "verificado", "testado" ou "validado", e ao decidir se um trabalho grande precisa ser fatiado.
---

# Verificar entrega

**Regra dura: só escreva "verificado", "testado" ou "validado" sobre algo que você rodou depois da última edição, com o resultado na mão.** Editou de novo? A prova caiu. Mudou só documento? A dos testes continua valendo.

**O resto se ajusta ao diff.** Fixo é só isto: a regra acima, o `check.sh` e o que o gate de PR cobra. O nível, a ordem e as perguntas são ponto de partida. Faça o que pode achar defeito nesta mudança e deixe de fora o que não pode. Deixou de fora algo que a tabela pede? Uma linha na conversa, com o motivo.

Esta skill substitui `verification-before-completion`, `requesting-code-review` e `finishing-a-development-branch`. Não carregue as três.

## 1. Rode o gate e veja o risco

```bash
bash ~/.claude/skills/verificar-entrega/scripts/check.sh <base>
```

`<base>` é a branch de destino da PR: `origin/main`, `origin/master` ou `origin/develop`. Ele leva poucos segundos e a linha `risco:` sugere o nível, por tamanho e caminho. É um palpite, porque ele não entende o que o código faz. O nível final é seu:

- **Suba** se a mudança mexer em dinheiro, dado que não volta, contrato que outro sistema usa ou acesso, mesmo que ele diga `normal`.
- **Desça** se só o caminho assusta: texto da tela de login, nome de variável no pagamento, comentário na migração. O motivo vai em uma linha de Decisões.

| | pequena | normal | arriscada |
|---|---|---|---|
| O que é | até 30 linhas de código e 3 arquivos, sem contar teste e documento | o resto | acesso, dinheiro, migração, webhook, deploy |
| Revisão de bug | não | `/code-review medium` | `/code-review high` |
| Ver rodando | se mudou o que o usuário vê | se tem o que ver: tela, endpoint, comando, job | sempre; com flag, nos dois estados dela |
| Extra | nada | nada | as perguntas da seção 3 que o diff toca |

Hotfix com incidente aberto: faça o caminho da pequena e conte na conversa o que ficou sem conferir.
PR espelho: revise só o que mudou no conflito. O check roda de novo, porque a base é outra.

## 2. A ordem

O barato vem antes, e a suíte completa vem por último: qualquer correção derruba a prova dela. Passo que não se aplica, pule.

1. **Commit.**
2. **Revisão e tela ao mesmo tempo.** Chame a skill `code-review` com o nível da tabela e `<base>...HEAD`, como em `high origin/main...HEAD`: ela roda em contexto que não viu a conversa. Enquanto isso, suba o app com a skill `run` e use a mudança como o usuário usaria: o caminho principal, o vazio e o erro.
   - Tela portada de outra: compare lado a lado com a antiga.
   - Costura entre Angular e React: clique nos dois sentidos.
   - Login externo: force o retorno com erro.
3. **Achado de revisor só vira edição depois de falhar no código atual**, num teste ou comando. Não falhou? Não edite: responda ao achado com o comando e a saída, e isso conta como resolvido. Se a correção quebrar outro teste, descarte a correção, não o achado. Segunda rodada só se a correção passou de poucas linhas, e só no que mudou. No máximo três.
4. **Correção de bug:** o teste novo tem que falhar sem a correção. Rode só ele, com e sem.
5. **Refactor ou ganho de desempenho em função com lógica:** compare a saída antiga com a nova pelo `comparar.mjs` da skill `refactoring`.
6. **Atalhos.** Rode o comando como está no `package.json` ou no CI, sem variável na frente nem flag extra. Alguma checagem só passa por caso especial, valor fixo, mock, skip ou variável definida à mão? Então o estado é "bloqueado", e você conta.
7. **Check completo**, já no commit final: o `completo` do repositório em `~/.claude/checks.json`. O gate de PR roda o mesmo comando e aproveita o resultado enquanto o commit não mudar.

`FALHOU` bloqueia. `ATENCAO` você corrige quando é defeito do seu diff; o que ficar, conta na conversa, nunca na PR.
`ultrathink-review` é opcional: vale quando nasce contrato ou abstração que outros vão usar. `pr-jira-review` é para PR de colega.

## 3. Só na arriscada

Responda com arquivo e linha as que o diff toca. As outras cabem numa linha: `não se aplica: 2, 4, 8`. Todas já falharam aqui.

1. **Todo caminho de escrita filtra os mesmos campos privilegiados?** Liste os endpoints da entidade. `delete data.superUser` em dois de três deixa o `PUT` aberto.
2. **Todo caminho que aceita token confere a assinatura?** `jwt.decode()` não confere nada.
3. **Flag desligada mantém o comportamento antigo? Ligada, o legado continua atendido?** Teste os dois. Ela vai para produção desligada.
4. **O script de migração ou backfill passa pelas mesmas validações do runtime?** `email_verified: true` fixo fura a proteção.
5. **Quem mais escreve e quem mais lê o que mudou?** Formato, chave de cache, evento de socket e filtro: liste com `git grep`, inclusive no legado, e confira um dado real.
6. **Como desfaz?** Uma frase: reverter a PR, desligar a flag ou rodar a migração de volta.
7. **Os testes caem se a linha estiver errada?** Cobertura não responde isso: um arquivo com 100% de linhas cobertas tinha 8 linhas que dava para apagar sem nenhum teste cair. Com o commit feito:

   ```bash
   python ~/.claude/skills/verificar-entrega/scripts/quebra.py --repo . --base <base> --teste "<testes do que mudou>" --confirma "<suíte inteira>"
   ```

   Ele quebra uma linha por vez numa cópia. Cada item de PASSARAM DESPERCEBIDAS vira teste novo, ou uma frase na conversa dizendo por que não importa. Não segura a PR. Vale também para tabela de valores que alimenta decisão.
8. **Trocou a versão do Node, do Python ou do .NET?** O teste unitário passa e a produção muda. Confira nas duas versões:
   - Número, moeda e data: rode a função de formatar com valor real em cada uma e compare a saída.
   - Todo lugar que sobe o processo (web, cron, worker, script, Dockerfile) usa a mesma versão e as mesmas flags.
   - Padrão que mudou: timeout, keep-alive, promessa rejeitada sem tratamento, versão de TLS.
   - Função `async` que recebe `next` e chama ele: o erro pode ser tratado duas vezes.

MongoDB: campo ausente não é `null`. Use `default: null` no model ou `$exists: false` na consulta.

## 4. O que o gate procura

Ele julga só linha nova do diff.

| Bloco | O que pega |
|---|---|
| RUNTIME | sintaxe ou API mais nova que o destino, imagem do Dockerfile que não serve para o projeto |
| TESTE | teste desligado ou isolado, assert comentado, espera por tempo fixo, teste sem assert, teste apagado sozinho |
| CONFIG | chave de `.deploy/values` que falta em outro ambiente, flag que nasce ligada em produção, variável de ambiente fora do `.env.template`, chave de `appsettings` que nenhum código lê |
| TAMANHO | mais de 400 linhas, 20 arquivos ou 50 commits, sem contar lock e gerado |
| SOBRAS | `debug: true`, `debugger`, impressão no console, TODO, plano commitado, erro relançado sem a causa |
| SEGREDO | credencial no diff, em arquivo sem commit e no histórico da branch |
| DESENHO | função que ficou complexa demais ou trocou busca por laço, função "get" que escreve, estado global, `any`, cast e os sete padrões abaixo |
| MENCAO | citação de IA ou rastro de como o trabalho foi feito, na mesma regra da trava de comandos |

Os sete padrões que costumam virar incidente. Se um aparecer, corrija o código, não a regra:

| Padrão | O que acontece |
|---|---|
| Listener de `message` sem checar `event.origin` | qualquer página aberta conversa com a sua |
| `postMessage` com `targetOrigin: '*'` | mesma família, no envio |
| Endpoint devolvendo o bearer do próprio chamador | o token vai parar em log, cache e proxy |
| Literal sensível montado por `join` | `['Bearer',' '].join('')`, fuga de detector |
| Valor PHP em literal JS por `echo` cru | uma aspa no valor quebra a página ou roda script |
| `jwt.decode` sem verificar assinatura | token forjado ou revogado segue valendo |
| Allowlist fixa no código | duas cópias divergem e uma libera quem não devia |

Achado de C#, Go, Rust, Python ou Node que precise de explicação: leia `~/.claude/skills/verificar-entrega-<dotnet|go|rust|python|node>/SKILL.md`.
Falso positivo, ou regra nova: leia `REFERENCIA.md` antes de mexer.

## 5. A prova na PR

A descrição só traz o que foi rodado. No fim dela:

```markdown
Card: <link do card, ou N/A (chore/infra)>
Rodei: `pnpm test run && pnpm build`, passou neste commit. Na tela, o link de Parâmetros abre na aba certa.
Decisões: a lista sai em ordem de nome, porque o card não dizia.
```

- **Rodei** traz o comando do check, ou o texto do campo `prova` de `~/.claude/checks.json`, e o que você viu funcionando. O gate de PR nega se faltar e diz qual linha colar.
- **Decisões** é o que você escolheu sem o pedido dizer. Sem escolha, a linha não entra.
- **O que não rodou, ou só passou com atalho, conte na conversa antes de abrir**, com a linha `Atalhos:`. Nunca escreva que testou sem ter testado.

**Print** fica em `.prova/`, na raiz do repositório, que já está no gitignore global. Use caminho absoluto para ele não cair solto. Vídeo só quando o movimento importa. Dado de cliente não entra: use massa de teste.

```bash
gh pr create --base <base> --title "<título>" --body-file .prova/corpo.md --attach .prova/depois.png
```

O `--attach` precisa do gh 2.99 ou mais novo. Se o seu for mais antigo, diga na conversa o caminho completo do print.

## 6. Depois de abrir

O hook `vigia-ci` acompanha o CI e avisa se ficar vermelho. Corrija no máximo três vezes; na quarta, pare e conte. Nunca faça merge.
**PR verde não é prova quando o CI não roda teste.** Se ele só confere título ou lint, a prova é a sua.
Última linha da resposta: o link da PR, com uma linha do que ela faz.

## 7. Trabalho grande

Tamanho sozinho não é motivo para fatiar. Primeiro corte repetição, plano em markdown e código sem uso. Se o assunto já tem PR aberta, o commit entra nela.
Fatie só quando uma parte pode entrar sozinha e a outra é arriscada: tipos e tabelas, código atrás de flag desligada, primeiro consumidor, os outros consumidores, remoção do antigo. Mergeie a primeira antes de abrir a segunda.
PR velha, com conflito grande ou passando de 50 commits: compare o custo de resolver com o de refazer a partir da base atual. Refez? Feche a antiga citando a nova.
