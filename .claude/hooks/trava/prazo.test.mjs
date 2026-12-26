// Rodar: node --test prazo.test.mjs
// O corte por tempo precisa derrubar os filhos, com o `timeout` do coreutils e sem ele (macOS).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

const { BASH, COM_PRAZO, PRAZO_PERL } = createRequire(import.meta.url)('./comum.js');
let pasta;
before(() => { pasta = mkdtempSync(join(tmpdir(), 'prazo-')); });
after(() => rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

for (const [nome, script] of Object.entries({ 'com o que a maquina tiver': COM_PRAZO, 'so com perl': PRAZO_PERL })) {
  const roda = (segundos, comando, ...args) => spawnSync(BASH, ['-c', script, String(segundos), '-c', comando, ...args], { cwd: pasta, encoding: 'utf8' });

  describe(nome, () => {
    it('devolve a saida e o codigo do comando', () => {
      const r = roda(20, 'echo "$0 $1"; exit 7', 'um', 'dois tres');
      assert.deepEqual([r.status, r.stdout.trim()], [7, 'um dois tres']);
    });
    it('corta no prazo e nao deixa filho vivo', () => {
      const arquivo = `${nome.replaceAll(' ', '-')}.txt`;
      const inicio = Date.now();
      const r = roda(1, `(while :; do echo x >> ${arquivo}; sleep 0.2; done) & wait`);
      assert.equal(r.status, 124, r.stderr);
      assert.ok(Date.now() - inicio < 8000);
      const logo = readFileSync(join(pasta, arquivo), 'utf8').length;
      spawnSync(BASH, ['-c', 'sleep 1']);
      assert.equal(readFileSync(join(pasta, arquivo), 'utf8').length, logo);
    });
  });
}
