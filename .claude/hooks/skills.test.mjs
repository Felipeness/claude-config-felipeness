// node --test skills.test.mjs   (ao lado de despacho.js e skills-gate.js)
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const AQUI = dirname(fileURLToPath(import.meta.url))
const pastas = []
let casa

beforeEach(() => {
  casa = mkdtempSync(join(tmpdir(), 'skills-gate-'))
  pastas.push(casa)
  for (const nome of ['code-quality', 'typescript', 'react', 'go', 'rust']) {
    mkdirSync(join(casa, '.claude/skills', nome), { recursive: true })
    writeFileSync(join(casa, '.claude/skills', nome, 'SKILL.md'), '')
  }
})
after(() => pastas.forEach((pasta) => rmSync(pasta, { recursive: true, force: true })))

function roda(hook, evento) {
  const env = { ...process.env, USERPROFILE: casa, HOME: casa, TEMP: join(casa, 'tmp'), TMP: join(casa, 'tmp') }
  const input = typeof evento === 'string' ? evento : JSON.stringify(evento)
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(AQUI, hook)], { input, env, encoding: 'utf8', timeout: 10000 })
  assert.equal(status, 0)
  return { saida: stdout ? JSON.parse(stdout).hookSpecificOutput : null, stderr }
}

const despacha = (tool_input) => roda('despacho.js', { tool_name: 'Agent', tool_input }).saida
const gate = (hook_event_name, tool_name, resto) =>
  roda('skills-gate.js', { session_id: 's1', hook_event_name, tool_name, ...resto }).saida
const edita = (file_path, quem = {}) => gate('PreToolUse', 'Edit', { tool_input: { file_path }, ...quem })
const invoca = (skill, quem = {}) => gate('PreToolUse', 'Skill', { tool_input: { skill }, ...quem })
const comando = (bashEditDiff, quem = {}) => gate('PostToolUse', 'Bash', { tool_response: { bashEditDiff }, ...quem })

test('despacho completa o prompt e preserva os outros campos', () => {
  const pedido = { description: 'd', prompt: 'Corrija src/a.ts', subagent_type: 'general-purpose', model: 'opus', name: 'x' }
  const saida = despacha(pedido)
  const { prompt, ...resto } = saida.updatedInput
  assert.deepEqual(resto, { description: 'd', subagent_type: 'general-purpose', model: 'opus', name: 'x' })
  assert.ok(prompt.startsWith('Corrija src/a.ts\n\n'))
  assert.match(prompt, /`code-quality` e a da linguagem do arquivo \(`typescript`\)/)
  assert.equal('permissionDecision' in saida, false)
})

for (const [texto, esperado] of [
  ['Ajuste Botao.tsx', '(`react`, `typescript`)'],
  ['Rode go test e corrija', '(`go`)'],
  ['Mude lib.rs', '(`rust`)'],
  ['Arrume o cadastro', 'a da linguagem do arquivo.'],
]) {
  test(`despacho detecta a linguagem em: ${texto}`, () => {
    assert.ok(despacha({ prompt: texto }).updatedInput.prompt.includes(esperado))
  })
}

test('despacho não manda carregar skill de linguagem que não existe', () => {
  const { prompt } = despacha({ prompt: 'Corrija Conta.cs' }).updatedInput
  assert.match(prompt, /`code-quality`\. Para/)
})

test('despacho não toca em quem já pede code-quality nem em agente que só lê', () => {
  assert.equal(despacha({ prompt: 'Invoque code-quality e corrija a.ts' }), null)
  assert.equal(despacha({ prompt: 'Ache a.ts', subagent_type: 'web-fetch' }), null)
  assert.equal(despacha({ prompt: 'Ache a.ts', subagent_type: 'pesquisa' }), null)
})

test('despacho põe Sonnet no Explore sem modelo e respeita o escolhido', () => {
  assert.deepEqual(despacha({ prompt: 'Ache', subagent_type: 'Explore' }).updatedInput, { prompt: 'Ache', subagent_type: 'Explore', model: 'sonnet' })
  assert.equal(despacha({ prompt: 'Ache', subagent_type: 'Explore', model: 'haiku' }), null)
})

test('despacho barra fork sem a marca e libera com ela', () => {
  assert.equal(despacha({ prompt: 'Siga', subagent_type: 'fork' }).permissionDecision, 'deny')
  assert.equal(despacha({ prompt: '[herda-contexto] Siga', subagent_type: 'fork' }), null)
})

test('os dois deixam passar entrada ilegível e registram o erro', () => {
  for (const hook of ['despacho.js', 'skills-gate.js']) {
    const { saida, stderr } = roda(hook, 'nao é json')
    assert.equal(saida, null)
    assert.match(stderr, new RegExp(hook))
  }
})

test('gate nega até as skills serem invocadas pelo mesmo agente', () => {
  const [a, b] = [{ agent_id: 'a' }, { agent_id: 'b' }]
  assert.match(edita('C:/repo/x.ts', a).permissionDecisionReason, /code-quality, typescript/)
  invoca('code-quality', a)
  invoca('typescript', a)
  assert.equal(edita('C:/repo/x.ts', a), null)
  assert.equal(edita('C:/repo/x.ts', b).permissionDecision, 'deny')
  assert.equal(edita('C:/repo/x.ts').permissionDecision, 'deny')
})

test('gate aceita no fork as skills da conversa principal', () => {
  invoca('code-quality')
  invoca('plugin:typescript')
  assert.equal(edita('C:/repo/x.ts', { agent_id: 'f', agent_type: 'fork' }), null)
})

test('gate conta a skill digitada como comando', () => {
  roda('skills-gate.js', { session_id: 's1', hook_event_name: 'UserPromptExpansion', command_name: 'code-quality' })
  assert.equal(edita('C:/repo/X.cs'), null)
})

for (const [arquivo, falta] of [
  ['X.cs', 'code-quality'], ['x.py', 'code-quality'], ['X.java', 'code-quality'],
  ['x.rs', 'code-quality, rust'], ['x.go', 'code-quality, go'], ['X.tsx', 'code-quality, typescript ou react'],
]) {
  test(`gate cobra ${falta} em ${arquivo}`, () => {
    assert.ok(edita(`C:/repo/${arquivo}`).permissionDecisionReason.includes(`Skill: ${falta}. `))
  })
}

test('gate ignora texto, ferramental e rascunho, mas cobre worktree', () => {
  assert.equal(edita('C:/repo/a.md'), null)
  assert.equal(edita(join(casa, '.claude/hooks/a.js')), null)
  assert.equal(edita(join(casa, 'tmp/a.js')), null)
  assert.equal(edita('C:/repo/.claude/worktrees/w/src/a.ts').permissionDecision, 'deny')
  assert.equal(edita('C:/repo/.claude/plugin/a.ts').permissionDecision, 'deny')
})

test('gate avisa uma vez quando o Bash muda código', () => {
  const diff = { changedFiles: ['C:\\repo\\a.cs', 'C:\\repo\\a.md'] }
  assert.match(comando(diff).additionalContext, /code-quality/)
  assert.equal(comando(diff), null)
})

test('gate cala no Bash sem código, sem diff, dividido ou com a skill carregada', () => {
  assert.equal(comando({ changedFiles: ['C:/repo/a.md'] }), null)
  assert.equal(comando(undefined), null)
  assert.equal(comando({ changedFiles: ['C:/repo/a.cs'], shared: true }), null)
  invoca('code-quality')
  assert.equal(comando({ changedFiles: ['C:/repo/a.cs'] }), null)
})

test('README escrito inteiro pede /readme; ajuste com Edit passa', () => {
  mkdirSync(join(casa, '.claude/commands'), { recursive: true })
  writeFileSync(join(casa, '.claude/commands/readme.md'), '')
  const escreve = (file_path) => gate('PreToolUse', 'Write', { tool_input: { file_path } })
  assert.match(escreve('C:/repo/README.md').permissionDecisionReason, /readme/)
  assert.equal(edita('C:/repo/README.md'), null)
  assert.equal(escreve('C:/repo/docs/nota.md'), null)
  invoca('readme')
  assert.equal(escreve('C:/repo/README.md'), null)
})
