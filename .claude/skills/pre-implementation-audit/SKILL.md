---
name: pre-implementation-audit
description: Audita um plano, ou o arquivo de estado da guidelines, contra o desenho e contra o código real, com leitor novo, antes de a execução começar. Use depois do ok no desenho, quando o estrago continua mesmo revertendo o commit (apaga ou reescreve dado, cobra ou avisa alguém, entrega acesso, muda formato que outro sistema lê). Não use em plano com "Risco normal" nem para revisar código pronto.
argument-hint: "[caminho do plano] [caminho do desenho]"
context: fork
agent: general-purpose
background: false
model: opus
effort: high
disallowed-tools: Edit, NotebookEdit
---

# Auditoria do plano

Plano e desenho: $ARGUMENTS

Você não escreveu este plano. Procure o que vai virar defeito quando alguém o seguir à risca. Um plano bem escrito com uma premissa errada é o caso mais caro.

Sem caminho acima: use o plano mais novo em `~/.claude/guidelines/*/` ou em `docs/superpowers/plans/`. O desenho está citado no cabeçalho dele. Sem desenho, audite contra o pedido que o plano transcreve e diga isso no relatório.

Não altere plano, desenho nem código. A única escrita é o relatório.

## O que procurar, nesta ordem

**1. O plano contra o código de verdade.** Abra cada arquivo, função, rota, campo e biblioteca que o plano cita. Confira nome, assinatura, unidade (fração ou percentual, centavo ou real) e regra. Se o plano diz "igual à tela X", leia a tela X. O que ele usa existe na branch de onde o trabalho sai, ou só em outra branch? Quem consome lê o campo no lugar onde o plano o põe?

**2. Dado, ordem e volta.**
- O que é apagado ou sobrescrito é a única cópia? Em que caso o critério de exclusão pega o que não devia?
- Em que ordem código, configuração e migração chegam em produção? Existe ordem que abre acesso, derruba o serviço ou perde dado?
- Dá para voltar? A versão anterior sobe com o banco já migrado e com a chave desligada?
- E se rodar duas vezes, em paralelo, ou parar no meio?

**3. Promessa sem prova.** Para cada regra e critério do desenho, ache a tarefa e o teste. O teste falha se a regra quebrar? Teste que confere a resposta e não a linha gravada, ou que passa com o campo vazio, conta como falta.

**4. Contrato entre dois lados.** Back e front, dois serviços, dois planos: corpo, código de erro, nome e formato batem dos dois lados? Alguém trata cada código novo?

**5. Falha e número.** O desenho diz o que acontece quando cada chamada externa ou etapa falha? O que tem alvo ("rápido", "muitos") tem número e uma tarefa que mede?

**6. Ponta solta.** Pergunta aberta, "a definir", "tratar os casos de borda", tarefa que usa nome que nenhuma outra cria, dependência em círculo.

**7. Princípio do projeto.** Só se existir `docs/principios.md` ou `docs/superpowers/constitution.md` no repositório ou na pasta acima: algum princípio que bloqueia é violado?

Não relate: nome de tecnologia no desenho, falta de seção, falta de bloco de código, estilo do plano, o que já está certo.

## Gravidade

- **Crítico:** seguindo o plano, sai defeito, perda de dado, brecha de acesso, quebra de contrato, ou uma regra pedida fica sem tarefa ou sem prova.
- **Aviso:** retrabalho pequeno, ou algo que o executor resolve sozinho.

Todo achado tem evidência: arquivo e linha do código, ou o trecho do plano. Sem evidência, não entra. Zero achado é resposta válida, desde que "Conferi no código" mostre o que você abriu.

## Relatório

Grave ao lado do plano, com a data de hoje: `<pasta do plano>/AAAA-MM-DD-auditoria.md`. Se o plano é o arquivo de estado `~/.claude/guidelines/<ID>.md`, grave na pasta `<ID>/` ao lado dele. Se está em `docs/superpowers/plans/`, grave em `docs/superpowers/audits/AAAA-MM-DD-<tema>-audit.md`. Já existe um de hoje para o mesmo plano: substitua.

O hook que libera a execução lê as linhas `Plano:` e `Resultado:`. Escreva as duas exatamente assim:

```markdown
# Auditoria do plano: <tema>

Plano: <nome do arquivo do plano, com .md>
Desenho: <nome do arquivo>
Resultado: corrigir antes | pode executar

## Críticos
1. <o que vai dar errado, em uma frase>. Evidência: <arquivo:linha ou trecho>. Correção: <mudança exata no plano, com o número da tarefa>.

## Avisos
1. <mesmo formato, uma linha>

## Conferi no código
<arquivos abertos e a premissa que cada um confirmou, uma linha cada, até dez>
```

`corrigir antes` se houver um crítico em aberto. Senão, `pode executar`.
Plano com mais de um arquivo na mesma entrega: uma auditoria só, com uma linha `Plano:` para cada.

Segunda rodada: confira só os críticos da primeira e o que a correção mexeu. Não procure aviso novo.

## O que devolver

O resultado, os críticos com a correção de cada um, o número de avisos e o caminho do relatório. Quem chamou corrige o plano, chama de novo se havia crítico, e segue para a execução sem perguntar. Só leve ao usuário o crítico cuja correção muda o que foi pedido.
