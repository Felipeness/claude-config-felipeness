#!/usr/bin/env node
// PreToolUse (Bash|PowerShell): barra comando destrutivo, credencial na tela, commit e branch fora do
// padrão e menção proibida em texto que vai para fora. Sai 0 para liberar e 2 para barrar.
// Pedido ilegível ou erro interno também barra: trava que falha aberta não é trava.
const { Bloqueio } = require('./trava/comum.js');
const { checaBash } = require('./trava/bash.js');
const { checaPowerShell, checaPowerShellNoBash } = require('./trava/powershell.js');
const { checaBranch, checaCommit } = require('./trava/git.js');
const { checaMencao } = require('./trava/mencao.js');
const { comoOShellLe, soComandos } = require('./trava/sintaxe.js');

function checa(entrada) {
  const comando = entrada?.tool_input?.command;
  if (typeof comando !== 'string') throw new Bloqueio('BLOCKED: pedido sem o texto do comando.', 'Repita a chamada com o campo command.');
  const texto = comando.replaceAll('\0', '');
  const cwd = entrada.cwd || process.cwd();
  const checaTexto = (lido, publicado) => checaMencao(lido, publicado, cwd);

  if (entrada.tool_name === 'PowerShell') return checaPowerShell(texto, cwd, checaTexto);
  checaBash(texto, cwd);
  checaPowerShellNoBash(texto, cwd, checaTexto);
  const shell = soComandos(texto);
  checaTexto(shell, texto);
  checaCommit(texto, shell, cwd);
  checaBranch(comoOShellLe(shell));
}

// Devolve o motivo do bloqueio, ou null para liberar.
function avalia(bruto) {
  try {
    checa(JSON.parse(bruto));
    return null;
  } catch (erro) {
    if (erro instanceof Bloqueio) return erro.message;
    return `BLOCKED: a trava não conseguiu avaliar o comando (${erro.message}).\nRode de novo; se repetir, avise o usuário: o erro está em ~/.claude/hooks/trava.`;
  }
}

module.exports = { avalia };

if (require.main === module) {
  let bruto = '';
  process.stdin.on('data', (parte) => (bruto += parte));
  process.stdin.on('end', () => {
    const motivo = avalia(bruto);
    if (!motivo) return;
    process.stderr.write(`${motivo}\n`);
    process.exitCode = 2;
  });
}
