---
description: Create and open a pull request with a short summary and the proof that it works
argument-hint: [pr title]
allowed-tools: Bash(git:*), Bash(gh:*)
---

# Open Pull Request

Create PR: $ARGUMENTS

## Process

### 1. Pre-flight
```bash
git status
BASE=$(gh repo view --json defaultBranchRef --jq .defaultBranchRef.name)
git log --oneline "origin/$BASE..HEAD"
git diff "origin/$BASE...HEAD" --stat
```
The PR goes to another branch, such as `develop`? Use it as the base here and pass `--base develop` in step 4.

### 2. Commit Changes
If there are uncommitted changes from this task, add those files by name. Whatever else is in the folder stays out.
```bash
git add <files of this task>
git commit -m "<type>(<TICKET>): <description in lowercase>"
```

Commit types: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`. No ticket: `<type>: <description in lowercase>`.

### 3. Check and Push
Run the check of the repository on this commit, the same command the CI runs. Then:
```bash
git push -u origin HEAD
```

### 4. Create PR
```bash
gh pr create --title "<type>(<TICKET>): <description in lowercase>" --body-file - <<'EOF'
<what changes for whoever uses it, in one or two sentences>

Card: <card link, or N/A (chore/infra)>
Rodei: `<command>`, passou neste commit. <what you saw working>
Decisões: <what you chose without being asked, one per line; no choice, no line>
EOF
```
`Rodei:` lists only what passed. What did not run goes in your reply to the user, before opening, never in the PR.

## Output
Return the PR URL, with one line of what the PR does.
