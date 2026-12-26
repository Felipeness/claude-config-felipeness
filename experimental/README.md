# Skills em teste

Ideias de março de 2026 que ainda não entraram no pacote. Ficam fora do `.claude/` de propósito: skill instalada ocupa contexto em toda conversa, mesmo parada.

Para usar uma:

```bash
cp -r experimental/pr-hacker ~/.claude/skills/
```

| Skill | O que faz |
|---|---|
| [adr-from-conversation](adr-from-conversation/SKILL.md) | Transforma uma discussão técnica em ADR |
| [bus-factor-radar](bus-factor-radar/SKILL.md) | Mostra, pelo histórico do git, quais módulos só uma pessoa conhece |
| [chaos-pre-mortem](chaos-pre-mortem/SKILL.md) | Antes do merge, pergunta o que quebra se cada dependência falhar |
| [codebase-time-capsule](codebase-time-capsule/SKILL.md) | Escreve uma carta para quem vier depois: o que funciona, o que é frágil e as armadilhas |
| [deployment-risk-score](deployment-risk-score/SKILL.md) | Dá uma nota de risco ao diff antes do deploy |
| [git-archaeology](git-archaeology/SKILL.md) | Procura no histórico por que um código ficou como está |
| [incident-narrative](incident-narrative/SKILL.md) | Monta a linha do tempo de um incidente a partir de logs e alertas |
| [migration-flight-plan](migration-flight-plan/SKILL.md) | Plano de migração com checagens, critério de parar e volta |
| [multi-tenant-chaos-simulator](multi-tenant-chaos-simulator/SKILL.md) | Simula falhas típicas de sistema com vários clientes no mesmo banco |
| [oncall-academy](oncall-academy/SKILL.md) | Simulado de plantão a partir de incidentes reais |
| [pr-hacker](pr-hacker/SKILL.md) | Revisa o código como quem quer invadir |
| [sprint-archaeologist](sprint-archaeologist/SKILL.md) | Lê commits, PRs e cards de uma sprint e aponta padrões |
