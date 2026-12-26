#!/usr/bin/env node

// Ralph Runner v3: roda `claude -p` em loop, com contexto limpo a cada iteracao.
// Estado em arquivos: .claude/ralph-state/<task-id>/ (progress.md, journal.md, prompt.md).
// Com phases.json na pasta, executa as fases em sequencia, cada uma com seu prompt-<fase>.md.

const { spawn, execFileSync, execSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const readline = require('readline')

const IS_WINDOWS = process.platform === 'win32'

// Segunda camada. A primeira sao os hooks de Bash, que entendem encadeamento e git -C.
// O deny casa com o texto DEPOIS da reescrita de hook, por isso cada regra tem a versao com rtk.
const ALWAYS_DENIED = [
  'git push *--force*', 'git push -f*', 'git push * -f', 'git push * -f *',
  'git reset --hard*', 'rm -rf /*', 'rm -rf ~*'
].flatMap(rule => [`Bash(${rule})`, `Bash(rtk ${rule})`])

const TASK_TYPES = ['implement', 'review', 'refactor', 'test', 'debug', 'migrate', 'docs', 'perf', 'security']
const PERMISSION_MODES = ['bypassPermissions', 'acceptEdits', 'dontAsk', 'auto']
const MAX_CONSECUTIVE_FAILURES = 2
const JOURNAL_KEEP = 5
const CHECK_FAILURE_FILE = 'check-failure.txt'
const CHECK_TAIL_CHARS = 4000
const EXIT_CODE = { done: 0, incomplete: 1, stopped: 2 }

const DEFAULTS = {
  taskType: null,
  taskId: null,
  maxIterations: 10,
  completionPromise: 'DONE',
  check: null,
  cwd: process.cwd(),
  maxTurns: 50,
  timeoutMinutes: 30,
  model: null,
  permissionMode: 'bypassPermissions',
  mcp: false,
  stop: false,
  help: false
}

const OPTIONS = {
  '--task-type': (c, v) => ({ ...c, taskType: v }),
  '--task-id': (c, v) => ({ ...c, taskId: v }),
  '--max-iterations': (c, v) => ({ ...c, maxIterations: wholeNumber('--max-iterations', v, 0) }),
  '--completion-promise': (c, v) => ({ ...c, completionPromise: v }),
  '--check': (c, v) => ({ ...c, check: v }),
  '--cwd': (c, v) => ({ ...c, cwd: path.resolve(v) }),
  '--max-turns': (c, v) => ({ ...c, maxTurns: wholeNumber('--max-turns', v, 1) }),
  '--timeout': (c, v) => ({ ...c, timeoutMinutes: wholeNumber('--timeout', v, 1) }),
  '--model': (c, v) => ({ ...c, model: v }),
  '--permission-mode': (c, v) => ({ ...c, permissionMode: v })
}
const FLAGS = { '--mcp': 'mcp', '--stop': 'stop', '--help': 'help', '-h': 'help' }

const HELP = `
Ralph Runner v3

  node ralph-runner.js --task-type <tipo> --task-id <id> [opcoes]
  node ralph-runner.js --task-id <id> --stop        encerra o loop e tudo o que ele abriu

  --task-type <tipo>          ${TASK_TYPES.join('|')}
  --task-id <id>              pasta do estado em .claude/ralph-state/
  --max-iterations <n>        iteracoes nesta execucao (padrao 10, 0 = sem limite)
  --completion-promise <txt>  padrao DONE
  --check "<comando>"         so aceita a promise se este comando sair com 0 (ex: "npm test")
  --cwd <pasta>               padrao: pasta atual
  --max-turns <n>             turnos por iteracao (padrao 50)
  --timeout <min>             tempo por iteracao (padrao 30)
  --model <modelo>            haiku, sonnet, opus...
  --permission-mode <modo>    ${PERMISSION_MODES.join('|')}
  --mcp                       carrega os servidores MCP (padrao: nenhum)

Saida: 0 concluido, 1 acabaram as iteracoes, 2 parou por erro (login, cota, falha repetida) ou cancelamento.
Acompanhar: tail -f .claude/ralph-state/<task-id>/output.log
Retomar: rode o mesmo comando de novo.
`

if (require.main === module) {
  main().then(
    code => process.exit(code),
    err => {
      console.error(`Ralph Runner: ${err.message}`)
      process.exit(EXIT_CODE.stopped)
    }
  )
}

async function main() {
  const config = parseArgs(process.argv.slice(2))
  if (config.help) {
    console.log(HELP)
    return EXIT_CODE.done
  }

  const stateDir = stateDirFor(config)
  if (config.stop) return stopRunner(stateDir)

  validateConfig(config, stateDir)
  fs.writeFileSync(path.join(stateDir, 'config.json'), JSON.stringify({ ...config, startedAt: new Date().toISOString() }, null, 2))

  const cancel = new AbortController()
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(signal, () => cancel.abort())

  const pidFile = path.join(stateDir, 'runner.pid')
  fs.writeFileSync(pidFile, String(process.pid))
  const run = { config, stateDir, signal: cancel.signal, log: createLogger(stateDir) }
  try {
    run.log(`Inicio: ${config.taskType} ${config.taskId} em ${config.cwd}`)
    const outcome = await runTask(run)
    run.log(`Fim: ${outcome.message}`)
    notify(run, `${config.taskId}: ${outcome.message}`)
    return EXIT_CODE[outcome.status]
  } finally {
    fs.rmSync(pidFile, { force: true })
  }
}

// --- Loop ---

async function runTask(run) {
  const phases = readPhases(run.stateDir)
  if (phases.length === 0) return runLoop(run, simpleStep(run.config))

  for (const phase of phases) {
    if (phase.status === 'completed' || phase.status === 'skipped') continue
    if (isSkippable(phase.skipIf, run.stateDir)) {
      run.log(`Fase ${phase.name}: pulada (${phase.skipIf})`)
      updatePhaseStatus(run.stateDir, phase.name, 'skipped')
      continue
    }
    updatePhaseStatus(run.stateDir, phase.name, 'in_progress')
    const outcome = await runLoop(run, phaseStep(phase))
    if (outcome.status !== 'done') return outcome
    updatePhaseStatus(run.stateDir, phase.name, 'completed')
  }
  return { status: 'done', message: 'todas as fases concluidas' }
}

function simpleStep(config) {
  return {
    label: config.taskType,
    maxIterations: config.maxIterations,
    promise: config.completionPromise,
    promptFile: 'prompt.md',
    checksProgress: true
  }
}

function phaseStep(phase) {
  return {
    label: `fase ${phase.name}`,
    phaseName: phase.name,
    maxIterations: phase.maxIterations,
    promise: phase.completionPromise || 'PHASE_DONE',
    promptFile: `prompt-${phase.name}.md`,
    // progress.md junta os itens de todas as fases: item aberto aqui pode ser da proxima
    checksProgress: false
  }
}

async function runLoop(run, step) {
  const { stateDir, log } = run
  let failures = 0

  for (let turn = 1; step.maxIterations === 0 || turn <= step.maxIterations; turn++) {
    compactJournalIfNeeded(run)
    const number = readIteration(stateDir)
    log(`=== ${step.label}, iteracao ${turn}/${step.maxIterations || 'sem limite'} (log: iteration-${number}.log) ===`)

    const result = await runClaude(run, buildPrompt(run, step, turn))
    fs.writeFileSync(path.join(stateDir, `iteration-${number}.log`), `${result.text}\n`)
    log(`--- ${result.kind}: ${result.detail}`)

    if (result.kind === 'blocked' || result.kind === 'cancelled') {
      return { status: 'stopped', message: `${result.kind === 'blocked' ? 'parou por erro' : 'cancelado'}: ${result.detail}. Para retomar, rode o mesmo comando` }
    }
    writeIteration(stateDir, number + 1)

    failures = result.kind === 'failed' ? failures + 1 : 0
    if (failures >= MAX_CONSECUTIVE_FAILURES) {
      return { status: 'stopped', message: `${failures} falhas seguidas, a ultima: ${result.detail}` }
    }
    if (result.kind === 'finished' && isComplete(run, step, result.text)) {
      return { status: 'done', message: `${step.label} concluida em ${turn} iteracao(oes)` }
    }
  }
  return { status: 'incomplete', message: `${step.label} nao fechou em ${step.maxIterations} iteracoes` }
}

function isComplete(run, step, text) {
  const { stateDir, log } = run
  if (!endsWithPromise(text, step.promise)) return false
  const open = step.checksProgress ? openItems(stateDir) : 0
  if (open > 0) {
    log(`Promise recusada: progress.md ainda tem ${open} item(ns) aberto(s)`)
    return false
  }
  return !run.config.check || passesCheck(run)
}

// Quem prova e o comando, nao o modelo. A saida da falha vai para o prompt da proxima iteracao
function passesCheck({ config, stateDir, log }) {
  const failurePath = path.join(stateDir, CHECK_FAILURE_FILE)
  try {
    execSync(config.check, { cwd: config.cwd, stdio: 'pipe', timeout: config.timeoutMinutes * 60_000, maxBuffer: 50 * 1024 * 1024 })
    fs.rmSync(failurePath, { force: true })
    log(`Check passou: ${config.check}`)
    return true
  } catch (err) {
    const output = `${err.stdout ?? ''}${err.stderr ?? ''}`.trim() || err.message
    fs.writeFileSync(failurePath, output.slice(-CHECK_TAIL_CHARS))
    log(`Promise recusada: "${config.check}" saiu com ${err.status ?? 'tempo esgotado'}, saida em ${CHECK_FAILURE_FILE}`)
    return false
  }
}

// So vale como ultima linha: no meio do texto ela costuma ser citacao ("nao emiti <promise>...")
function endsWithPromise(text, promise) {
  const lastLine = text.trim().split('\n').at(-1).replace(/^[\s`*]+|[\s`*]+$/g, '')
  return lastLine === `<promise>${promise}</promise>`
}

function openItems(stateDir) {
  return (readState(stateDir, 'progress.md').match(/^\s*[-*] \[ \]/gm) ?? []).length
}

// --- Execucao do claude ---

// kind: finished (respondeu), unfinished (acabaram os turnos), failed (tempo ou servidor, vale repetir),
//       blocked (login, cota, comando ausente: repetir nao resolve), cancelled
function runClaude({ config, stateDir, signal, log }, prompt) {
  const { ANTHROPIC_API_KEY: _apiKey, ...env } = process.env // com a chave no ambiente, -p cobra na API e ignora o plano

  return new Promise(resolve => {
    // prompt por stdin: na linha de comando o Windows corta em 32 mil caracteres
    const child = spawn('claude', claudeArgs(config), { cwd: config.cwd, env, detached: !IS_WINDOWS, windowsHide: true })
    let final = null
    let stderr = ''

    const settle = result => {
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      resolve(result)
    }
    const kill = result => {
      settle(result)
      killTree(child.pid)
      child.stdout.destroy()
    }
    const onAbort = () => kill({ kind: 'cancelled', text: '', detail: 'sinal recebido' })
    const timer = setTimeout(
      () => kill({ kind: 'failed', text: '', detail: `tempo esgotado (${config.timeoutMinutes} min)` }),
      config.timeoutMinutes * 60_000
    )
    signal.addEventListener('abort', onAbort)

    child.on('error', err => settle({ kind: 'blocked', text: '', detail: `abrir o claude: ${err.message}` }))
    child.on('close', code => settle(classify(final, stderr.trim() || `saiu com codigo ${code} sem resultado`)))
    child.stderr.on('data', chunk => (stderr += chunk))
    readline.createInterface({ input: child.stdout }).on('line', line => {
      const event = parseEvent(line)
      if (event?.type === 'result') final = event
      describe(event, config.cwd).forEach(text => log(`  ${text}`))
    })
    child.stdin.on('error', err => log(`  stdin: ${err.message}`))
    child.stdin.end(prompt)
  })
}

function claudeArgs(config) {
  return [
    '-p',
    '--output-format', 'stream-json', '--verbose',
    '--permission-mode', config.permissionMode,
    '--permission-prompts', 'none',
    '--max-turns', String(config.maxTurns),
    ...(config.model ? ['--model', config.model] : []),
    ...(config.mcp ? [] : ['--strict-mcp-config']),
    '--disallowedTools', ...ALWAYS_DENIED
  ]
}

function classify(final, processError) {
  if (!final) return { kind: 'failed', text: processError, detail: processError.slice(0, 300) }

  const text = final.result ?? (final.errors ?? []).join('\n')
  if (final.terminal_reason === 'api_error') {
    return { kind: final.api_error_status >= 500 ? 'failed' : 'blocked', text, detail: text.slice(0, 300) }
  }
  const stats = `${final.num_turns} turnos, ${Math.round(final.duration_ms / 1000)} s, US$ ${final.total_cost_usd.toFixed(3)} (estimativa)`
  if (final.subtype !== 'success') return { kind: 'unfinished', text, detail: `${final.subtype}, ${stats}` }
  return { kind: 'finished', text, detail: stats }
}

function parseEvent(line) {
  try {
    return JSON.parse(line)
  } catch {
    return null // linha que nao e evento, por exemplo aviso de hook
  }
}

// Uma linha por ferramenta usada e uma por bloqueio, para o tail -f mostrar o que acontece
function describe(event, cwd) {
  const content = event?.message?.content
  if (!Array.isArray(content)) return []
  return content.flatMap(block => {
    if (block.type === 'tool_use') return [`${block.name}: ${oneLine(withoutCwd(block.input.command ?? block.input.file_path ?? block.input.skill ?? '', cwd))}`]
    if (block.type === 'tool_result' && block.is_error) return [`! ${oneLine(JSON.stringify(block.content))}`]
    return []
  })
}

function withoutCwd(text, cwd) {
  return text.replaceAll(cwd, '.').replaceAll(cwd.replace(/\\/g, '/'), '.').replace(/^cd "?\."? && /, '').replaceAll('./', '')
}

function oneLine(text) {
  return String(text).replace(/\s+/g, ' ').slice(0, 160)
}

function killTree(pid) {
  if (!pid) return
  try {
    if (IS_WINDOWS) execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', timeout: 10_000 })
    else process.kill(-pid, 'SIGKILL')
  } catch {
    // ja tinha terminado
  }
}

function stopRunner(stateDir) {
  const pid = runningPid(stateDir)
  if (!pid) {
    console.log('Nenhum loop ativo nessa tarefa.')
    return EXIT_CODE.done
  }
  if (IS_WINDOWS) killTree(pid)
  else process.kill(pid, 'SIGTERM')
  fs.rmSync(path.join(stateDir, 'runner.pid'), { force: true })
  console.log(`Loop encerrado (pid ${pid}).`)
  return EXIT_CODE.done
}

function runningPid(stateDir) {
  const pid = Number(readState(stateDir, 'runner.pid'))
  if (!pid) return null
  try {
    process.kill(pid, 0)
    return pid
  } catch {
    return null
  }
}

// --- Prompt ---

function buildPrompt({ config, stateDir }, step, turn) {
  const statePath = file => path.join(stateDir, file).replace(/\\/g, '/')
  const stateFiles = ['context.md', 'progress.md', 'journal.md', 'plan.md', 'findings.md'].filter(file => readState(stateDir, file))
  const promise = `<promise>${step.promise}</promise>`

  return [
    `[Ralph Loop: ${config.taskType} ${config.taskId} | ${step.label} | Iteration ${turn}/${step.maxIterations || 'unlimited'}]`,
    '',
    'You are in an AUTONOMOUS LOOP. Each iteration runs in a CLEAN session: you have NO memory of previous iterations. Everything you need is in the state files below. Nobody is watching, so never ask questions: decide and record why in the journal.',
    '',
    ...pipelineStatus(stateDir, step.phaseName),
    ...stateFiles.flatMap(file => [`## State: ${file}`, '```markdown', readState(stateDir, file), '```', '']),
    ...checkFailure(stateDir, config.check),
    '## Task instructions',
    readState(stateDir, step.promptFile),
    '',
    '## Rules for this iteration',
    '1. Work on ONE pending item of progress.md, the next one, and stop',
    ...(step.phaseName ? [`2. Stay in phase "${step.phaseName}"`] : ['2. Run the tests before marking the item']),
    '3. Before the first code edit, invoke the `code-quality` skill and the skill of the language: a hook denies the edit without them',
    '4. Commit the code with a conventional commit. The state files stay out of the commit',
    '5. Mark the item with [x] in progress.md and add an entry "## Iteração N" to journal.md: 2 lines if it worked, full detail (what failed, why, lesson) if it did not',
    '6. If the journal shows 2 iterations stuck on the same item, change the approach completely',
    `7. Only when everything is done and proven, end your answer with ${promise} alone on the last line. Otherwise do not write that tag at all, not even to say it is missing`,
    '',
    '## State files to update',
    ...[...new Set(['progress.md', 'journal.md', ...stateFiles])].map(file => `- ${statePath(file)}`)
  ].join('\n')
}

function checkFailure(stateDir, check) {
  const output = readState(stateDir, CHECK_FAILURE_FILE)
  return output ? [`## The last completion was REFUSED: \`${check}\` failed. Fix this first`, '```', output, '```', ''] : []
}

function pipelineStatus(stateDir, currentPhase) {
  if (!currentPhase) return []
  return ['## Pipeline', ...readPhases(stateDir).map(p => `- ${p.name}: ${p.status}${p.name === currentPhase ? ' (CURRENT)' : ''}`), '']
}

// --- Fases ---

function readPhases(stateDir) {
  const raw = readState(stateDir, 'phases.json')
  if (!raw) return []
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new Error(`phases.json invalido: ${err.message}`)
  }
}

function updatePhaseStatus(stateDir, phaseName, status) {
  const phases = readPhases(stateDir).map(p => (p.name === phaseName ? { ...p, status, updatedAt: new Date().toISOString() } : p))
  fs.writeFileSync(path.join(stateDir, 'phases.json'), JSON.stringify(phases, null, 2))
}

const SKIP_SECTION = {
  no_perf_target: '## Performance Target',
  no_doc_gaps: '## Documentation',
  no_test_gaps: '## Test Coverage',
  no_security_scope: '## Security'
}

function isSkippable(condition, stateDir) {
  const section = SKIP_SECTION[condition]
  const progress = readState(stateDir, 'progress.md')
  return Boolean(section && progress && !progress.includes(section))
}

// --- Configuracao ---

function parseArgs(args) {
  let config = DEFAULTS
  for (let i = 0; i < args.length; i++) {
    const flag = FLAGS[args[i]]
    const option = OPTIONS[args[i]]
    if (flag) {
      config = { ...config, [flag]: true }
      continue
    }
    if (!option) throw new Error(`opcao desconhecida: ${args[i]} (veja --help)`)
    if (args[i + 1] === undefined) throw new Error(`falta o valor de ${args[i]}`)
    config = option(config, args[++i])
  }
  return config
}

function wholeNumber(name, value, min) {
  const number = Number(value)
  if (!Number.isInteger(number) || number < min) throw new Error(`${name} precisa ser inteiro a partir de ${min}, veio "${value}"`)
  return number
}

function stateDirFor(config) {
  if (!config.taskId) throw new Error('falta --task-id')
  return path.join(config.cwd, '.claude', 'ralph-state', config.taskId)
}

function validateConfig(config, stateDir) {
  if (!TASK_TYPES.includes(config.taskType)) throw new Error(`--task-type precisa ser: ${TASK_TYPES.join(', ')}`)
  if (!PERMISSION_MODES.includes(config.permissionMode)) throw new Error(`--permission-mode precisa ser: ${PERMISSION_MODES.join(', ')}`)

  const phases = readPhases(stateDir).filter(p => p.status !== 'completed' && p.status !== 'skipped')
  const hasPhases = readPhases(stateDir).length > 0
  const promptFiles = hasPhases ? phases.map(p => phaseStep(p).promptFile) : ['prompt.md']
  const missing = promptFiles.filter(file => !readState(stateDir, file))
  if (missing.length > 0) throw new Error(`falta em ${stateDir}: ${missing.join(', ')}`)

  const pid = runningPid(stateDir)
  if (pid) throw new Error(`ja existe um loop ativo nessa tarefa (pid ${pid}). Encerre com --stop`)
}

// --- Arquivos de estado ---

function readState(stateDir, file) {
  const filePath = path.join(stateDir, file)
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8').trim() : ''
}

function readIteration(stateDir) {
  return Number(readState(stateDir, '.iteration')) || 1
}

function writeIteration(stateDir, number) {
  fs.writeFileSync(path.join(stateDir, '.iteration'), String(number))
}

function createLogger(stateDir) {
  const logPath = path.join(stateDir, 'output.log')
  return message => {
    const line = `[${new Date().toTimeString().slice(0, 8)}] ${message}\n`
    fs.appendFileSync(logPath, line)
    process.stdout.write(line)
  }
}

const WINDOWS_TOAST = [
  'Add-Type -AssemblyName System.Windows.Forms, System.Drawing',
  '$n = New-Object System.Windows.Forms.NotifyIcon',
  '$n.Icon = [System.Drawing.SystemIcons]::Information',
  '$n.Visible = $true',
  "$n.ShowBalloonTip(5000, 'Ralph Loop', $env:RALPH_MESSAGE, 'Info')",
  'Start-Sleep -Seconds 2',
  '$n.Dispose()'
].join('; ')

function notify({ log }, message) {
  const [command, args] = IS_WINDOWS
    ? ['powershell', ['-NoProfile', '-Command', WINDOWS_TOAST]]
    : ['osascript', ['-e', 'on run argv', '-e', 'display notification (item 1 of argv) with title "Ralph Loop"', '-e', 'end run', message]]
  if (!IS_WINDOWS && process.platform !== 'darwin') return
  try {
    execFileSync(command, args, { stdio: 'ignore', timeout: 10_000, env: { ...process.env, RALPH_MESSAGE: message } })
  } catch (err) {
    log(`Aviso na tela falhou: ${err.message.split('\n')[0]}`)
  }
}

// Resume as iteracoes antigas do journal e deixa as ultimas JOURNAL_KEEP por extenso
function compactJournalIfNeeded({ stateDir, log }) {
  const content = readState(stateDir, 'journal.md')
  const blocks = content.split(/^(?=## )/m)
  const iterations = blocks.filter(b => /^## Itera[çc][aã]o \d+/.test(b))
  if (iterations.length <= JOURNAL_KEEP) return

  const old = new Set(iterations.slice(0, -JOURNAL_KEEP))
  const previousSummary = blocks.find(b => b.startsWith('## Resumo')) ?? '## Resumo das iteracoes antigas\n'
  const others = blocks.filter(b => !old.has(b) && b !== previousSummary)
  const [header, ...rest] = others[0].startsWith('## ') ? ['# Journal\n\n', ...others] : others

  fs.writeFileSync(path.join(stateDir, 'journal.md'), [
    header,
    `${previousSummary.trimEnd()}\n${[...old].map(summarizeIteration).join('\n')}\n\n`,
    ...rest
  ].join(''))
  log(`Journal compactado: ${old.size} iteracoes resumidas`)
}

function summarizeIteration(block) {
  const title = block.split('\n')[0].replace(/^## /, '')
  const field = name => block.match(new RegExp(`${name}:?\\**:?\\s*(.+)$`, 'mi'))?.[1].trim()
  const details = [field('Crit[eé]rio'), field('Commit'), field('Li[çc][aã]o')].filter(Boolean)
  return `- ${[title, ...details].join(' | ')}`
}

module.exports = { buildPrompt, classify, compactJournalIfNeeded, endsWithPromise, parseArgs }
