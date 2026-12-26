const { test } = require('node:test');
const assert = require('node:assert/strict');
const { acha, veredito } = require('./merge-verde.js');

const pega = [
  ['gh pr merge 85 --merge 2>&1 | tail -1; sleep 6', '85', null],
  ['cd /c/Users/x/repo && gh pr merge 85 --merge', '85', 'c:/Users/x/repo'],
  ['GH_TOKEN="$(gh auth token -u Felipeness)" gh pr merge --squash 12', '12', null],
  ['gh pr merge -R dono/repo 7 --merge --delete-branch', '7', null],
  ['rtk gh pr merge --merge', null, null],
  ['gh pr checks 3 --watch | tail -5 && gh pr merge 3', '3', null],
];
const ignora = [
  "echo '{\"command\":\"gh pr merge 12 --squash\"}' | node hook.js",
  "cat > t.py <<'PY'\ngh pr merge 12\nPY",
  'grep -rn "gh pr merge" hooks',
  'gh pr view 12 --json mergeable',
  'gh pr checks 85 --watch --fail-fast && gh pr merge 85 --merge',
];

test('acha o merge e o alvo', () => {
  for (const [cmd, seletor, cwd] of pega) {
    const r = acha(cmd, 'C:/base');
    assert.ok(r, cmd);
    assert.equal(r.seletor, seletor, cmd);
    assert.equal(r.cwd, cwd ?? 'C:/base', cmd);
  }
  assert.equal(acha(pega[3][0]).repo, 'dono/repo');
});

test('ignora texto que so cita o merge e a espera encadeada', () => {
  for (const cmd of ignora) assert.equal(acha(cmd, 'C:/base'), null, cmd);
});

test('barra vermelho, pendente e PR recem aberto sem check', () => {
  const agora = Date.parse('2026-12-26T12:00:00Z');
  const pr = (checks, createdAt = '2026-12-26T11:00:00Z') => ({ createdAt, statusCheckRollup: checks });
  const run = (conclusion, status = 'COMPLETED') => ({ name: 'ci', status, conclusion });
  assert.equal(veredito(pr([run('SUCCESS'), run('SKIPPED'), { context: 'x', state: 'SUCCESS' }]), agora), null);
  assert.match(veredito(pr([run('FAILURE')]), agora), /FAILURE/);
  assert.match(veredito(pr([run('', 'IN_PROGRESS')]), agora), /rodando/);
  assert.match(veredito(pr([], '2026-12-26T11:59:05Z'), agora), /nao apareceram/);
  assert.equal(veredito(pr([]), agora), null);
});
