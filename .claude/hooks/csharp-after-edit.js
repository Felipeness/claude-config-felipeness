#!/usr/bin/env node
// PostToolUse (Edit|Write): regras de desenho de C# no arquivo que acabou de ser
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

const HOME = process.env.HOME || process.env.USERPROFILE
const SCRIPTS = path.join(HOME, '.claude', 'skills', 'verificar-entrega-dotnet', 'scripts')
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

// Edicao que tira mais do que poe pode ter apagado o ultimo leitor de uma chave.
function apagouCodigo(entrada) {
  const antes = entrada?.old_string ?? ''
  const depois = entrada?.new_string ?? ''
  return antes.length > depois.length
}

let bruto = ''
process.stdin.on('data', (c) => (bruto += c))
process.stdin.on('end', () => {
  let evento
  try { evento = JSON.parse(bruto) } catch { process.exit(0) }
  const arquivo = evento?.tool_input?.file_path
  if (!arquivo || !/\.(cs|json)$/.test(arquivo)) process.exit(0)
  if (arquivo.endsWith('.json') && !ehConfiguracao(arquivo)) process.exit(0)
  if (!fs.existsSync(DESENHO)) process.exit(0)

  const raiz = raizDoRepo(path.dirname(arquivo))
  if (!raiz) process.exit(0)

  const achados = []

  if (arquivo.endsWith('.cs')) {
    const saida = rodar(PYTHON, [DESENHO, arquivo], raiz, { DESENHO_BASE: base(raiz) })
    const linhas = (saida || '').split('\n').filter((l) => /FALHOU|ATENCAO|^\s{6,}\S/.test(l))
    if (linhas.some((l) => /FALHOU|ATENCAO/.test(l))) achados.push(linhas.join('\n'))
  }

  if (ehConfiguracao(arquivo) || apagouCodigo(evento.tool_input)) {
    // So o que a edicao tocou: orfa antiga do repo nao e desta edicao, e repetir
    // a lista inteira a cada save viraria ruido que ninguem le.
    const t = evento.tool_input || {}
    const tocados = new Set(`${t.old_string ?? ''} ${t.new_string ?? ''} ${t.content ?? ''}`.match(/\w+/g) || [])
    const orfas = (rodar(PYTHON, [CONFIG_ORFA], raiz) || '')
      .split('\n').filter((l) => l && !l.startsWith('!'))
      .filter((l) => tocados.has(l.replace(/ \(\+.*$/, '').split(':').pop().trim()))
    if (orfas.length) {
      achados.push(
        'config que nenhum codigo le neste repo (apague aqui e no Parameter Store, ou diga por que fica):\n' +
        orfas.map((l) => '  ' + l).join('\n'),
      )
    }
  }

  if (!achados.length) process.exit(0)
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      additionalContext:
        `Regras de C# do gate verificar-entrega depois de editar ${path.basename(arquivo)}:\n\n` +
        achados.join('\n\n') +
        '\n\nCorrija agora o que for FALHOU. ATENCAO pede correcao ou uma frase na PR dizendo por que ali e assim ' +
        '(skills csharp e functional-programming).',
    },
  }))
  process.exit(0)
})
