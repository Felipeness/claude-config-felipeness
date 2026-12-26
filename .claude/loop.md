Cuide da PR aberta da branch atual até ela ficar verde. Nunca faça merge, nunca aprove, nunca feche.

1. Estado: `gh pr view --json number,url,state,isDraft,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup`. Se der 404 em repositório pessoal, repita com `GH_TOKEN="$(gh auth token -u Felipeness)"` na frente. Sem PR aberta, ou PR mesclada ou fechada: pare o loop e diga em uma linha.
2. Conflito com a base: traga a base para a branch com merge, sem rebase e sem force push. Resolva lendo os dois lados e rode o check do repositório antes do push.
3. Check vermelho: leia só o log do passo que falhou (`gh run view <id> --log-failed`), ache a causa, reproduza aqui com o mesmo comando, corrija, faça commit e push. Falha sem relação com a mudança (rede, runner, teste que oscila): `gh run rerun <id> --failed` uma vez. Se repetir, avise em vez de mexer.
4. Comentário novo de pessoa: não responda por mim. Resuma o pedido e a correção que você faria.
5. Três correções no total. Passou disso, pare e entregue o que falhou, o que tentou e a decisão que falta.
6. Tudo verde e sem conflito: pare e entregue uma linha com o resultado e o link da PR.

Nada mudou desde a última volta: não escreva relatório, só agende a próxima no tempo que o CI costuma levar.
