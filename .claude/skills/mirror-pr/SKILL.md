---
name: mirror-pr
description: Cria PR espelho para develop a partir de uma PR em master (cherry-pick). Usa em repos projeto-x que requerem PRs em ambas as branches. Input — número da PR ou URL.
---

# Mirror PR — Cherry-pick master → develop

Cria automaticamente a PR espelho para `develop` a partir de uma PR que já existe em `master`.

## Input

O argumento pode ser:
- Número da PR: `215`
- URL da PR: `https://github.com/empresa/projeto-x-frontend/pull/215`
- Vazio: usa a PR mais recente da branch atual

## Passos (executar em ordem)

1. **Identificar a PR master**: extrair repo, branch, commits e título
   ```bash
   gh pr view <PR> --repo <REPO> --json headRefName,baseRefName,title,body,commits
   ```

2. **Validar**: a PR deve ter `baseRefName: master`. Se for develop, abortar.

3. **Preparar branch develop**: a partir do repo local
   ```bash
   git fetch origin develop
   git checkout -b <branch>-dev origin/develop
   ```

4. **Cherry-pick**: aplicar cada commit da PR master (na ordem)
   ```bash
   git cherry-pick <sha1> <sha2> ...
   ```
   Se conflitar, resolver e continuar. Se não resolver, avisar o usuário.

5. **Push**:
   ```bash
   git push -u origin <branch>-dev
   ```

6. **Criar PR**: com referência à PR master no body. Rode antes a checagem do repositório nesta branch: a base é outra, então a prova da PR master não vale aqui.
   ```bash
   gh pr create --base develop --title "<mesmo título>" --body-file - <<'EOF'
   <o que muda, em uma ou duas frases>

   Espelho da PR master: <url>

   Card: <link do card, ou N/A (motivo)>
   Rodei: `<comando>`, passou neste commit.
   EOF
   ```

7. **Reportar**: mostrar as duas URLs (master + develop)

## Regras

- A branch develop SEMPRE é criada fresh de `origin/develop` (nunca da master)
- SEMPRE cherry-pick, nunca merge
- Nome da branch: `<branch-original>-dev`
- O body da PR develop referencia a PR master
- Se o repo não for `projeto-x-*`, avisar que esse skill é para esses repos
