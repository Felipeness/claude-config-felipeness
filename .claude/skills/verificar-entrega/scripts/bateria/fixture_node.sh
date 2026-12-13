#!/usr/bin/env bash
# Fixture Node: base limpa + diff com defeitos conhecidos. Imprime o diretorio.
set -e
R=$(mktemp -d "${TMPDIR:-/tmp}/ve-node.XXXX")
cd "$R" && git init -q -b main && git config user.email t@t && git config user.name t
printf '{ "name": "x", "engines": { "node": "12" } }\n' > package.json
mkdir -p src && printf 'export const ok = () => 1\n' > src/ok.ts
git add -A && git commit -qm "chore: base" && git update-ref refs/remotes/origin/main HEAD
cat > src/user.ts <<'TS'
export async function getUser(id: string, a: any, b: number, c: number) {
  const u = await repo.find(id) ?? null
  console.log(u?.name)
  cache.set(id, u)
  window.__flag = true
  for (const x of ids) { await fetch(x) }
  return u as User
}
TS
cat > src/user.test.ts <<'TS'
it.skip('works', () => {
  // expect(1).toBe(1)
})
TS
git add -A
echo "$R"
