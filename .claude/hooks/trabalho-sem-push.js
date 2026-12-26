#!/usr/bin/env node
// SessionStart (startup): uma vez por semana, avisa quais repositórios têm commit que só existe nesta máquina.
// A varredura leva segundos, então roda solta em segundo plano e o aviso sai na sessão seguinte.
// Uso manual, sem esperar: node trabalho-sem-push.js --agora
//
// Só acusa o que é perda de verdade: repositório sem remoto, branch à frente do upstream sem ter divergido,
// e a branch atual que nunca foi enviada. Branch com upstream apagado foi mesclada por squash e fica de fora.
const { execFile, spawn } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const SEMANA_MS = 7 * 24 * 60 * 60 * 1000
const RAIZES = (process.env.REPOS_PASTAS || 'repos;pessoal;Desktop;Desktop/Projects;Desktop/dev').split(';')
// Expressao com os remotos que ficam de fora, por exemplo "minha-empresa".
const IGNORADOS = process.env.REPOS_IGNORADOS && new RegExp(process.env.REPOS_IGNORADOS, 'i')
const ESTADO = path.join(os.homedir(), '.claude', '.state', 'sem-push.json')

const estadoSalvo = () => {
  try { return JSON.parse(fs.readFileSync(ESTADO, 'utf8')) } catch { return { em: 0, achados: [], mostrado: true } }
}
const salva = (estado) => {
  fs.mkdirSync(path.dirname(ESTADO), { recursive: true })
  fs.writeFileSync(ESTADO, JSON.stringify(estado, null, 1))
}

// .git como arquivo é worktree: os commits dela já aparecem no repositório principal.
const repositorios = () => RAIZES.flatMap((raiz) => {
  const base = path.join(os.homedir(), raiz)
  if (!fs.existsSync(base)) return []
  return fs.readdirSync(base, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.statSync(path.join(base, d.name, '.git'), { throwIfNoEntry: false })?.isDirectory())
    .map((d) => path.join(base, d.name))
})

const git = (dir, ...args) => new Promise((ok) => {
  execFile('git', ['-C', dir, ...args], { encoding: 'utf8', timeout: 15000, windowsHide: true }, (erro, saida) => ok(erro ? '' : saida.trim()))
})

async function semPush(dir) {
  const [refs, remotos] = await Promise.all([
    git(dir, 'for-each-ref', 'refs/heads', '--format=%(HEAD)|%(refname:short)|%(upstream)|%(upstream:track)|%(committerdate:short)'),
    git(dir, 'remote', '-v'),
  ])
  if (!refs || IGNORADOS?.test(remotos)) return []
  const ramos = refs.split('\n').map((l) => {
    const [atual, nome, upstream, situacao, data] = l.split('|')
    return { atual: atual === '*', nome, upstream, situacao, data }
  })
  const suspeitos = ramos.filter((r) => !remotos
    ? r.atual
    : r.upstream ? /^\[ahead \d+\]$/.test(r.situacao) : r.atual)
  return Promise.all(suspeitos.map(async (r) => ({
    repo: path.basename(dir), ramo: r.nome, ultimo: r.data, semRemoto: !remotos,
    commits: Number(await git(dir, 'rev-list', '--count', r.nome, ...(remotos ? ['--not', '--remotes'] : []))),
  })))
}

async function emLotes(itens, tamanho, fn) {
  const saida = []
  for (let i = 0; i < itens.length; i += tamanho) saida.push(...await Promise.all(itens.slice(i, i + tamanho).map(fn)))
  return saida
}

const descreve = (r) => `${r.repo} (${r.ramo}): ${r.commits}, último em ${r.ultimo.split('-').reverse().join('/')}${r.semRemoto ? ', sem remoto' : ''}`

async function varre() {
  const achados = (await emLotes(repositorios(), 8, semPush)).flat().filter((r) => r.commits > 0)
    .sort((a, b) => b.ultimo.localeCompare(a.ultimo))
  salva({ em: Date.now(), achados, mostrado: false })
}

function avisa() {
  const estado = estadoSalvo()
  if (estado.mostrado || !estado.achados.length) return
  salva({ ...estado, mostrado: true })
  const { achados } = estado
  const resto = achados.length > 10 ? `\n  e mais ${achados.length - 10} em ${ESTADO}` : ''
  console.log(JSON.stringify({ systemMessage: `Commits que só existem nesta máquina (aviso semanal):\n  ${achados.slice(0, 10).map(descreve).join('\n  ')}${resto}` }))
}

async function principal() {
  if (process.argv.includes('--varrer')) return varre()
  if (process.argv.includes('--agora')) { await varre(); return avisa() }
  avisa()
  const estado = estadoSalvo()
  if (Date.now() - estado.em < SEMANA_MS) return
  salva({ ...estado, em: Date.now() })
  spawn(process.execPath, [__filename, '--varrer'], { detached: true, stdio: 'ignore', windowsHide: true }).unref()
}

principal().catch((erro) => { console.error(`trabalho-sem-push: ${erro.message}`); process.exit(1) })
