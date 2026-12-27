#!/usr/bin/env node
// PostToolUse (Edit|Write|Bash): regras de desenho de C# no arquivo que acabou de ser
// editado, e config orfa quando a edicao mexe em Settings/appsettings ou apaga
// codigo. Devolve o achado como additionalContext para a correcao acontecer na
// mesma rodada, em vez de so aparecer no gate antes da PR.
//
// Nunca bloqueia (exit 0 sempre). Limite de tempo por etapa, e qualquer falha
// (fora de repo, sem python, sem origin) vira silencio.
//
// O Parameter Store fica de fora daqui: chamar a AWS a cada edicao deixaria o
// editor lento. Ele roda no gate antes da PR, com VE_PARAMETER_STORE=<perfil>.

const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')
const { arquivosMudados } = require('./trava/comum.js')

const SCRIPTS = path.join(__dirname, '..', 'skills', 'verificar-entrega-dotnet', 'scripts')
const DESENHO = path.join(SCRIPTS, 'desenho_dotnet.py')
const CONFIG_ORFA = path.join(SCRIPTS, 'config_orfa.py')
const LIMITE_MS = 6000
const PYTHON = process.platform === 'win32' ? 'python' : 'python3'

const ehConfiguracao = (arquivo) => /appsettings[^/\\]*\.json$|(Settings|Options)\.cs$/.test(arquivo)

function rodar(cmd, args, cwd, env = {}) {
  const r = spawnSync(cmd, args, {
    cwd, encoding: 'utf8', timeout: LIMITE_MS, env: { ...process.env, ...env },
  })
  if (r.error || r.signal) return null
  return (r.stdout || '').trim()
}

function raizDoRepo(dir) {
  return rodar('git', ['-C', dir, 'rev-parse', '--show-toplevel'], dir)
}

// Base para saber o que e linha nova: merge-base com a main/master remota.
function base(raiz) {
  for (const ref of ['origin/main', 'origin/master']) {
    const mb = rodar('git', ['merge-base', ref, 'HEAD'], raiz)
    if (mb) return mb
  }
  return 'HEAD'
}

const linhasMudadas = (hunks = []) => hunks.flatMap(({ lines }) => lines).filter((l) => /^[+-]/.test(l))

// Edicao que tira mais do que poe pode ter apagado o ultimo leitor de uma chave.
function apagouCodigo({ hunks }) {
  const linhas = linhasMudadas(hunks)
  return linhas.filter((l) => l[0] === '-').length > linhas.length / 2
}

function regrasDeDesenho(arquivos, raiz) {
  if (!arquivos.length) return null
  const saida = rodar(PYTHON, [DESENHO, ...arquivos], raiz, { DESENHO_BASE: base(raiz) })
  const linhas = (saida || '').split('\n').filter((l) => /FALHOU|ATENCAO|^\s{6,}\S/.test(l))
  return linhas.some((l) => /FALHOU|ATENCAO/.test(l)) ? linhas.join('\n') : null
}

// So o que a edicao tocou: orfa antiga do repo nao e desta edicao, e repetir a lista
// inteira a cada save viraria ruido que ninguem le.
function configOrfa(mudados, raiz) {
  if (!mudados.some((m) => ehConfiguracao(m.filePath) || apagouCodigo(m))) return null
  const tocados = new Set(mudados.flatMap(({ hunks }) => linhasMudadas(hunks)).join(' ').match(/\w+/g))
  const orfas = (rodar(PYTHON, [CONFIG_ORFA], raiz) || '')
    .split('\n').filter((l) => l && !l.startsWith('!'))
    .filter((l) => tocados.has(l.replace(/ \(\+.*$/, '').split(':').pop().trim()))
  return orfas.length
    ? 'config que nenhum codigo le neste repo (apague aqui e no Parameter Store, ou diga por que fica):\n' + orfas.map((l) => '  ' + l).join('\n')
    : null
}

let bruto = ''
process.stdin.on('data', (c) => (bruto += c))
process.stdin.on('end', () => {
  const mudados = arquivosMudados(JSON.parse(bruto))
    .filter(({ filePath }) => (/\.cs$/.test(filePath) || ehConfiguracao(filePath)) && fs.existsSync(filePath))
  if (!mudados.length || !fs.existsSync(DESENHO)) return

  // shortcut: um repositorio por comando, o do primeiro arquivo; quem mexe em dois de uma vez cai no gate da PR.
  const raiz = raizDoRepo(path.dirname(mudados[0].filePath))
  if (!raiz) return

  const arquivos = mudados.map(({ filePath }) => filePath)
  const achados = [regrasDeDesenho(arquivos.filter((a) => a.endsWith('.cs')), raiz), configOrfa(mudados, raiz)].filter(Boolean)
  if (!achados.length) return
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext:
        `Regras de C# do gate verificar-entrega depois de editar ${arquivos.map((a) => path.basename(a)).join(', ')}:\n\n` +
        achados.join('\n\n') +
        '\n\nCorrija agora o que for FALHOU. ATENCAO pede correcao ou uma frase na PR dizendo por que ali e assim ' +
        '(skills csharp e functional-programming).',
    },
  }))
})
