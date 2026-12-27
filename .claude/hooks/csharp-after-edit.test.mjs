// Rodar: node --test csharp-after-edit.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

const HOOK = join(import.meta.dirname, 'csharp-after-edit.js');
const LIMPO = 'public sealed class Saldo\n{\n    public int Total() => 1;\n}\n';
const ESPERA = 'public sealed class Saldo\n{\n    public int Total() => Busca().Result;\n}\n';
const CONFIG = '{\n  "Cobranca": { "LimiteDiario": 3 }\n}\n';
let repo;

const git = (...args) => assert.equal(spawnSync('git', ['-C', repo, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args]).status, 0, args.join(' '));

before(() => {
  repo = mkdtempSync(join(tmpdir(), 'csharp-'));
  git('init', '-q', '-b', 'main');
  for (const [chave, valor] of [['user.name', 'Teste'], ['user.email', 'teste@local'], ['core.autocrlf', 'false'], ['core.fsmonitor', 'false']]) git('config', chave, valor);
  writeFileSync(join(repo, 'Saldo.cs'), LIMPO);
  writeFileSync(join(repo, 'appsettings.json'), CONFIG);
  writeFileSync(join(repo, 'CobrancaSettings.cs'), 'public sealed class CobrancaSettings\n{\n    public int LimiteDiario { get; set; }\n}\n');
  writeFileSync(join(repo, 'Teto.cs'), 'public sealed class Teto(CobrancaSettings cobranca)\n{\n    public int Diario() => cobranca.LimiteDiario;\n}\n');
  git('add', '-A');
  git('commit', '-qm', 'chore: base');
});
after(() => rmSync(repo, { recursive: true, force: true }));

function roda(evento) {
  const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ cwd: repo, ...evento }), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : '';
}
const trecho = (antes, agora) => ({ lines: [...antes.split('\n').map((l) => `-${l}`), ...agora.split('\n').map((l) => `+${l}`)] });
const edita = (nome, antes, agora) => {
  const filePath = join(repo, nome);
  writeFileSync(filePath, agora);
  return roda({ tool_name: 'Edit', tool_input: { file_path: filePath, old_string: antes, new_string: agora }, tool_response: { filePath, structuredPatch: [trecho(antes, agora)] } });
};
const pelaLinha = (nome, antes, agora, command = 'python muda.py') => {
  const filePath = join(repo, nome);
  writeFileSync(filePath, agora);
  return roda({ tool_name: 'Bash', tool_input: { command }, tool_response: { bashEditDiff: { files: [{ filePath, hunks: [trecho(antes, agora)] }], changedFiles: [filePath] } } });
};

describe('regras de C# depois da edicao', () => {
  it('acusa a espera sincrona escrita pela ferramenta Edit', () => assert.match(edita('Saldo.cs', LIMPO, ESPERA), /depois de editar Saldo\.cs:[^]*(?:FALHOU|ATENCAO)/));
  it('acusa a mesma linha escrita pelo shell', () => assert.match(pelaLinha('Saldo.cs', LIMPO, ESPERA), /depois de editar Saldo\.cs:[^]*(?:FALHOU|ATENCAO)/));
  it('acusa a chave que o shell criou e nenhum codigo le', () => {
    const agora = CONFIG.replace('3 }', '3, "LimiteSemLeitor": 5 }');
    assert.match(pelaLinha('appsettings.json', CONFIG, agora), /nenhum codigo le[^]*LimiteSemLeitor/);
  });
  it('cala com codigo limpo, com outra linguagem e com o que veio de outra branch', () => {
    assert.equal(pelaLinha('Saldo.cs', ESPERA, LIMPO), '');
    assert.equal(pelaLinha('LEIA.md', '', '.Result'), '');
    writeFileSync(join(repo, 'Saldo.cs'), ESPERA);
    git('commit', '-qam', 'feat: veio pronto');
    assert.equal(pelaLinha('Saldo.cs', LIMPO, ESPERA, 'git switch main'), '');
  });
});
