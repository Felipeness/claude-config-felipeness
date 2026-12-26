// node --test pipeline-precheck.test.mjs [ao lado do hook]
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOOK = path.join(import.meta.dirname, 'pipeline-precheck.js')
const { decide, respostaPara } = createRequire(import.meta.url)(HOOK)

const EXECUTAR = 'superpowers:subagent-driven-development'
const PLANO_NOVO = 'casa/.claude/guidelines/ABC-1/2026-12-20-plano.md'
const AUDITORIA_NOVA = 'casa/.claude/guidelines/ABC-1/2026-12-20-auditoria.md'
const PLANO_ANTIGO = 'repo/docs/superpowers/plans/2026-12-20-export.md'

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'precheck-'))
after(() => fs.rmSync(BASE, { recursive: true, force: true }))

const cenario = (arquivos) => {
  const raiz = fs.mkdtempSync(path.join(BASE, 'caso-'))
  for (const [nome, texto] of Object.entries(arquivos)) {
    fs.mkdirSync(path.dirname(path.join(raiz, nome)), { recursive: true })
    fs.writeFileSync(path.join(raiz, nome), texto)
  }
  return raiz
}
const transcriptCom = (raiz, ...planos) => {
  const arquivo = path.join(raiz, 'conversa.jsonl')
  const linha = (p) => JSON.stringify({ message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: path.join(raiz, p) } }] } })
  fs.writeFileSync(arquivo, planos.map(linha).join('\n'))
  return arquivo
}
const negou = (saida) => saida.hookSpecificOutput?.permissionDecision === 'deny'

const CASOS = [
  ['nega plano novo sem auditoria', { [PLANO_NOVO]: 'x' }, PLANO_NOVO, true],
  ['libera plano novo auditado no mesmo dia', { [PLANO_NOVO]: 'x', [AUDITORIA_NOVA]: 'Plano: 2026-12-20-plano.md\nResultado: pode executar' }, PLANO_NOVO, false],
  ['nega auditoria mais velha que o plano', { [PLANO_NOVO]: 'x', 'casa/.claude/guidelines/ABC-1/2026-12-19-auditoria.md': '2026-12-20-plano.md' }, PLANO_NOVO, true],
  ['nega auditoria de outra entrega no mesmo dia', { [PLANO_ANTIGO]: 'x', 'repo/docs/superpowers/audits/2026-12-20-login-audit.md': 'Plano: 2026-12-20-login.md' }, PLANO_ANTIGO, true],
  ['libera layout antigo com a auditoria certa', { [PLANO_ANTIGO]: 'x', 'repo/docs/superpowers/audits/2026-12-21-export-audit.md': '**Plan**: `2026-12-20-export.md`' }, PLANO_ANTIGO, false],
  ['nega auditoria que terminou em corrigir antes', { [PLANO_NOVO]: 'x', [AUDITORIA_NOVA]: '2026-12-20-plano\n**Resultado:** corrigir antes' }, PLANO_NOVO, true],
  ['libera sem auditoria quando o risco é normal', { [PLANO_NOVO]: '# Plano\n**Risco:** normal\n' }, PLANO_NOVO, false],
  ['nega sem auditoria quando o risco é alto', { [PLANO_NOVO]: '# Plano\n**Risco:** arriscada\n' }, PLANO_NOVO, true],
]
for (const [nome, arquivos, plano, esperado] of CASOS) {
  test(nome, () => {
    const raiz = cenario(arquivos)
    const saida = decide({ tool_input: { skill: EXECUTAR }, cwd: raiz, transcript_path: transcriptCom(raiz, plano) })
    assert.equal(negou(saida), esperado, JSON.stringify(saida))
  })
}

test('acha o plano citado no argumento a partir de outro repositório', () => {
  const raiz = cenario({ [PLANO_ANTIGO]: 'x', 'front/src/a.ts': '' })
  const args = 'plano: repo/docs/superpowers/plans/2026-12-20-export.md, 15 tarefas'
  assert.ok(negou(decide({ tool_input: { skill: EXECUTAR, args }, cwd: path.join(raiz, 'front', 'src') })))
})

test('usa o último plano aberto na conversa, não o mais novo da pasta', () => {
  const raiz = cenario({ [PLANO_ANTIGO]: 'x', 'repo/docs/superpowers/plans/2026-12-25-outro.md': 'x', 'repo/docs/superpowers/audits/2026-12-20-export-audit.md': '2026-12-20-export.md' })
  const saida = decide({ tool_input: { skill: EXECUTAR }, cwd: path.join(raiz, 'repo'), transcript_path: transcriptCom(raiz, PLANO_ANTIGO) })
  assert.deepEqual(saida, {})
})

test('cai no plano mais novo do repositório quando nada foi citado', () => {
  const raiz = cenario({ [PLANO_ANTIGO]: 'x' })
  assert.ok(negou(decide({ tool_input: { skill: 'superpowers:executing-plans' }, cwd: path.join(raiz, 'repo') })))
})

test('não exige constitution, gate de spec nem gate de plano', () => {
  const raiz = cenario({ 'repo/docs/superpowers/specs/2026-12-20-export-design.md': 'x', [PLANO_ANTIGO]: 'x' })
  for (const skill of ['superpowers:brainstorming', 'superpowers:writing-plans', 'code-quality']) {
    assert.deepEqual(decide({ tool_input: { skill }, cwd: path.join(raiz, 'repo') }), {})
  }
})

test('libera quando não há plano à vista', () => {
  assert.deepEqual(decide({ tool_input: { skill: EXECUTAR }, cwd: cenario({ 'repo/a.ts': '' }) }), {})
})

test('entrada quebrada libera e avisa', () => {
  assert.match(respostaPara('{').systemMessage, /pulada/)
})

test('responde JSON pela stdin, como o Claude Code chama', () => {
  const raiz = cenario({ [PLANO_NOVO]: 'x' })
  const input = JSON.stringify({ tool_name: 'Skill', tool_input: { skill: EXECUTAR }, cwd: raiz, transcript_path: transcriptCom(raiz, PLANO_NOVO) })
  const { status, stdout } = spawnSync(process.execPath, [HOOK], { input, encoding: 'utf8' })
  assert.equal(status, 0)
  assert.ok(negou(JSON.parse(stdout)))
})
