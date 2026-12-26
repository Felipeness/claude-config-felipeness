#!/usr/bin/env node
/**
 * Garante as skills obrigatórias antes de mexer em código. Um arquivo, quatro papéis:
 *   - PreToolUse Skill: anota a skill que o agente invocou
 *   - UserPromptExpansion: anota a skill que ele digitou (/code-quality não passa pela ferramenta Skill)
 *   - PreToolUse Edit|Write: nega a edição enquanto faltar skill
 *   - PostToolUse Bash: avisa, uma vez, quando o comando mudou código sem skill
 *
 * O registro é por agente, porque o contexto também é: skill carregada por um não
 * chega aos outros. Cada marca é um arquivo vazio, então duas skills invocadas ao
 * mesmo tempo não apagam uma à outra.
 */
const fs = require('fs')
const path = require('path')
const os = require('os')

const PASTA_CLAUDE = path.join(os.homedir(), '.claude')
const RAIZ_ESTADO = path.join(PASTA_CLAUDE, '.state', 'skills-por-sessao')
const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000
const AVISO_DADO = '_avisado'

/** Além de code-quality, basta uma destas. Sem skill instalada, a linguagem não é cobrada. */
const SKILLS_DA_LINGUAGEM = {
  '.ts': ['typescript'], '.mts': ['typescript'], '.cts': ['typescript'],
  '.js': ['typescript'], '.mjs': ['typescript'], '.cjs': ['typescript'],
  '.tsx': ['typescript', 'react'], '.jsx': ['typescript', 'react'],
  '.go': ['go'], '.rs': ['rust'], '.py': ['python'], '.java': ['java'],
  '.cs': ['csharp'], '.csproj': ['csharp'], '.slnx': ['csharp'], '.props': ['csharp'],
}

const normaliza = (arquivo) => path.resolve(arquivo).replace(/\\/g, '/').toLowerCase()
const semSimbolos = (texto) => String(texto).replace(/[^\w-]/g, '')

/** Ferramental próprio e rascunho não viram PR. Worktree dentro de .claude vira. */
function foraDoGate(arquivo) {
  const alvo = normaliza(arquivo)
  if (alvo.includes('/.claude/worktrees/')) return false
  return alvo.startsWith(`${normaliza(PASTA_CLAUDE)}/`) || alvo.startsWith(`${normaliza(os.tmpdir())}/`)
}

function existeSkill(nome) {
  return fs.existsSync(path.join(PASTA_CLAUDE, 'skills', nome, 'SKILL.md'))
}

/** README escrito inteiro pede o comando /readme. Ajuste com Edit não. */
function reescreveReadme(evento, arquivo) {
  const temComando = fs.existsSync(path.join(PASTA_CLAUDE, 'commands', 'readme.md')) || existeSkill('readme')
  return evento.tool_name === 'Write' && temComando && path.basename(arquivo).toLowerCase() === 'readme.md' && !foraDoGate(arquivo)
}

const pastaDaSessao = (evento) => path.join(RAIZ_ESTADO, semSimbolos(evento.session_id || 'sem-sessao'))
const pastaDoAgente = (evento) => path.join(pastaDaSessao(evento), semSimbolos(evento.agent_id || 'principal'))

function marcasEm(pasta) {
  return fs.existsSync(pasta) ? fs.readdirSync(pasta) : []
}

/** Fork nasce com a conversa inteira, então as skills da principal valem para ele. */
function marcasDoAgente(evento) {
  const herdadas = evento.agent_type === 'fork' ? marcasEm(path.join(pastaDaSessao(evento), 'principal')) : []
  return new Set([...marcasEm(pastaDoAgente(evento)), ...herdadas])
}

function marca(evento, nome) {
  const pasta = pastaDoAgente(evento)
  fs.mkdirSync(pasta, { recursive: true })
  fs.writeFileSync(path.join(pasta, semSimbolos(nome)), '')
}

function apagaSessoesAntigas() {
  const limite = Date.now() - VALIDADE_MS
  marcasEm(RAIZ_ESTADO)
    .map((nome) => path.join(RAIZ_ESTADO, nome))
    .filter((alvo) => fs.statSync(alvo).mtimeMs < limite)
    .forEach((alvo) => fs.rmSync(alvo, { recursive: true, force: true }))
}

function skillsFaltando(arquivos, marcas) {
  const exigidas = arquivos
    .filter((arquivo) => !foraDoGate(arquivo))
    .map((arquivo) => SKILLS_DA_LINGUAGEM[path.extname(arquivo).toLowerCase()])
    .filter(Boolean)
    .flatMap((daLinguagem) => [['code-quality'], daLinguagem.filter(existeSkill)])
    .filter((grupo) => grupo.length > 0 && !grupo.some((nome) => marcas.has(nome)))
  return [...new Set(exigidas.map((grupo) => grupo.join(' ou ')))]
}

function responde(hookEventName, resto) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName, ...resto } }))
}

function anotaSkill(evento, skill) {
  // Plugin vem como `plugin:skill`; interessa o nome final.
  const nome = String(skill || '').split(':').pop()
  if (!nome) return
  marca(evento, nome)
  apagaSessoesAntigas()
}

function confereEdicao(evento) {
  const arquivo = evento.tool_input?.file_path
  if (!arquivo) return
  const marcas = marcasDoAgente(evento)
  const faltando = skillsFaltando([arquivo], marcas)
  if (reescreveReadme(evento, arquivo) && !marcas.has('readme')) faltando.push('readme')
  if (faltando.length === 0) return
  responde('PreToolUse', {
    permissionDecision: 'deny',
    permissionDecisionReason:
      `Falta invocar com a ferramenta Skill: ${faltando.join(', ')}. ` +
      `Depois repita a edição de ${path.basename(arquivo)}. É uma vez por agente.`,
  })
}

function confereComando(evento) {
  const diff = evento.tool_response?.bashEditDiff
  // `shared`: outro comando rodava no mesmo repositório, a mudança pode não ser deste agente.
  if (!diff?.changedFiles?.length || diff.shared) return
  const marcas = marcasDoAgente(evento)
  if (marcas.has(AVISO_DADO)) return
  const faltando = skillsFaltando(diff.changedFiles, marcas)
  if (faltando.length === 0) return
  marca(evento, AVISO_DADO)
  responde('PostToolUse', {
    additionalContext:
      `O comando mudou código sem estas skills carregadas: ${faltando.join(', ')}. ` +
      'Invoque com a ferramenta Skill e confira o que acabou de escrever.',
  })
}

const PAPEIS = {
  'PreToolUse:Skill': (evento) => anotaSkill(evento, evento.tool_input?.skill),
  'PreToolUse:Edit': confereEdicao,
  'PreToolUse:Write': confereEdicao,
  'PostToolUse:Bash': confereComando,
  'UserPromptExpansion:': (evento) => anotaSkill(evento, evento.command_name),
}

let bruto = ''
process.stdin.on('data', (parte) => (bruto += parte))
process.stdin.on('end', () => {
  try {
    const evento = JSON.parse(bruto)
    PAPEIS[`${evento.hook_event_name}:${evento.tool_name || ''}`]?.(evento)
  } catch (erro) {
    // Falha do hook não derruba a sessão, mas aparece no log de debug.
    process.stderr.write(`skills-gate.js: ${erro.message}\n`)
  }
})
