#!/usr/bin/env node
/**
 * Extrai funcoes e lacos com I/O de arquivos TS/JS com o compilador TypeScript.
 * Nao instala nada. Um processo so para o lote inteiro: abrir um node por arquivo
 * custava 0,3 a 0,5 s cada.
 *
 * argv: raizes onde procurar node_modules/typescript, em ordem de preferencia.
 * stdin: JSON [{chave, nome, fonte}]
 * stdout: JSON {chave: {funcoes: [{nome, ini, fim, params, nomes_params, nest, cog, acumula}], lacos_io: [[laco, chamada]]}}
 * Linhas em indice 0-based, `fim` exclusivo, para casar com o fatiamento do Python.
 */
require('node:module').enableCompileCache?.() // o compilador e grande: relido do cache, abre em um terco do tempo

// Aqui so se le sintaxe, entao a versao exata nao importa: vale a do projeto ou a global.
function carregarTypescript(raizes) {
  for (const raiz of raizes) {
    try {
      const ts = require(require.resolve('typescript', { paths: [raiz] }))
      if (typeof ts.createSourceFile === 'function') return ts
    } catch {
      continue // raiz sem typescript: tenta a proxima
    }
  }
  return process.exit(3) // sem compilador, o chamador cai no fallback
}
const ts = carregarTypescript(process.argv.slice(2))

// .ts nao pode ser lido como TSX: `<T>(x: T) =>` e `<Tipo>valor` viram tag JSX.
function tipoDoArquivo(nome) {
  if (/\.tsx$/i.test(nome)) return ts.ScriptKind.TSX
  if (/\.ts$/i.test(nome)) return ts.ScriptKind.TS
  return ts.ScriptKind.JSX
}

const ehFuncao = (n) =>
  ts.isFunctionDeclaration(n) ||
  ts.isMethodDeclaration(n) ||
  ts.isArrowFunction(n) ||
  ts.isFunctionExpression(n) ||
  ts.isConstructorDeclaration(n) ||
  ts.isGetAccessor(n) ||
  ts.isSetAccessor(n)

const ehLacoSobreColecao = (n) =>
  ts.isForStatement(n) || ts.isForInStatement(n) || ts.isForOfStatement(n)

const ehLaco = (n) => ehLacoSobreColecao(n) || ts.isWhileStatement(n) || ts.isDoStatement(n)

// Ternario e `catch` nao entram: o primeiro nao e bloco e o segundo e irmao do `try`.
const ehBloco = (n) => ts.isIfStatement(n) || ehLaco(n) || ts.isSwitchStatement(n) || ts.isTryStatement(n)

const ehElseIf = (n) => ts.isIfStatement(n) && ts.isIfStatement(n.parent) && n.parent.elseStatement === n

function profundidade(no, atual = 0) {
  let maximo = atual
  no.forEachChild((filho) => {
    if (ehFuncao(filho)) return // medida em separado
    const passo = ehBloco(filho) && !ehElseIf(filho) ? atual + 1 : atual
    maximo = Math.max(maximo, profundidade(filho, passo))
  })
  return maximo
}

const ehFuncaoComCorpo = (n) => ehFuncao(n) && n.body && ts.isBlock(n.body)

const ehDesvio = (n) =>
  ts.isIfStatement(n) ||
  ehLaco(n) ||
  ts.isSwitchStatement(n) ||
  ts.isCatchClause(n) ||
  ts.isConditionalExpression(n)

const OPERADORES_LOGICOS = new Set([ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken])
const ehJsx = (n) => (ts.isParenthesizedExpression(n) ? ehJsx(n.expression) : ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n))

// `a && b && c` custa 1: so conta quando o operador muda. `x && <Tela />` e mostrar ou nao, nao e condicao composta.
function abreSequenciaLogica(n) {
  if (!ts.isBinaryExpression(n) || !OPERADORES_LOGICOS.has(n.operatorToken.kind) || ehJsx(n.right)) return false
  const pai = n.parent
  return !(ts.isBinaryExpression(pai) && pai.operatorToken.kind === n.operatorToken.kind)
}

const foraDosParenteses = (n) => (ts.isParenthesizedExpression(n.parent) ? foraDosParenteses(n.parent) : n)

// `else if`, ou `a ? x : b ? y : z`, que se le do mesmo jeito: a cadeia nao aninha.
function continuaCadeia(n) {
  if (!ts.isConditionalExpression(n)) return ehElseIf(n)
  const elo = foraDosParenteses(n)
  return ts.isConditionalExpression(elo.parent) && elo.parent.whenFalse === elo
}

function custo(n, nivel) {
  if (abreSequenciaLogica(n)) return 1
  if (!ehDesvio(n)) return 0
  const temElse = ts.isIfStatement(n) && n.elseStatement && !ts.isIfStatement(n.elseStatement)
  return (continuaCadeia(n) ? 1 : 1 + nivel) + (temElse ? 1 : 0)
}

// Complexidade cognitiva: desvio custa 1 mais o nivel em que esta. Funcao interna com corpo e medida em separado.
function complexidade(no, nivel = 0) {
  let total = 0
  no.forEachChild((filho) => {
    if (ehFuncaoComCorpo(filho)) return
    const dentro = ehDesvio(filho) && !continuaCadeia(filho) ? nivel + 1 : nivel
    total += custo(filho, nivel) + complexidade(filho, dentro)
  })
  return total
}

const ehLet = (n) => ts.isVariableDeclarationList(n) && Boolean(n.flags & ts.NodeFlags.Let) && !ehLaco(n.parent)

const ehAtribuicao = ({ kind }) => kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment

function nomeReatribuido(n) {
  const alvo = ts.isBinaryExpression(n) && ehAtribuicao(n.operatorToken) ? n.left
    : ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n) ? n.operand : undefined
  return alvo && ts.isIdentifier(alvo) ? alvo.text : undefined
}

// Sem entrar em funcao interna: algum no de dentro passa no teste?
const contem = (no, teste) => Boolean(no.forEachChild((filho) => !ehFuncaoComCorpo(filho) && (teste(filho) || contem(filho, teste))))

function letsDe(no) {
  const nomes = new Set()
  contem(no, (n) => {
    if (ehLet(n)) n.declarations.forEach((d) => ts.isIdentifier(d.name) && nomes.add(d.name.text))
  })
  return nomes
}

// `let` de fora trocado dentro de um laco sobre colecao: e o que find, filter e reduce fazem sem `let`.
// Laco com `await` fica de fora: pagina de API e fila pedem uma volta depois da outra.
function acumulaEmLaco(funcao) {
  const lets = letsDe(funcao.body)
  return lets.size > 0 && contem(funcao, (laco) => {
    if (!ehLacoSobreColecao(laco) || contem(laco, ts.isAwaitExpression)) return false
    const daVolta = letsDe(laco)
    return contem(laco, (n) => lets.has(nomeReatribuido(n)) && !daVolta.has(nomeReatribuido(n)))
  })
}

function nomeDe(n) {
  if (n.name && ts.isIdentifier(n.name)) return n.name.text
  const p = n.parent
  const daAtribuicao = p && (ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) || ts.isPropertyDeclaration(p))
  if (daAtribuicao && ts.isIdentifier(p.name)) return p.name.text
  if (ts.isConstructorDeclaration(n)) return 'constructor'
  return '(anonima)'
}

const CHAMADA_IO = /^(find|query|execute|exec|save|insert|update|upsert|delete|remove|fetch|request|aggregate|count|distinct|create|get|post|put|patch|send|publish)/i

function nomeChamado(expressao) {
  if (!ts.isCallExpression(expressao)) return ''
  const alvo = expressao.expression
  if (ts.isIdentifier(alvo)) return alvo.text
  return ts.isPropertyAccessExpression(alvo) ? alvo.name.text : ''
}

// Primeiro `await` de banco ou rede no corpo do laco, sem entrar em funcao interna.
function ioAguardado(no) {
  if (ehFuncao(no)) return undefined
  if (ts.isAwaitExpression(no) && CHAMADA_IO.test(nomeChamado(no.expression))) return no
  return no.forEachChild(ioAguardado)
}

function analisar({ nome, fonte }) {
  const arquivo = ts.createSourceFile(nome, fonte, ts.ScriptTarget.Latest, true, tipoDoArquivo(nome))
  const linhaDe = (pos) => arquivo.getLineAndCharacterOfPosition(pos).line
  const funcoes = []
  const lacosIo = []
  const descreve = (no) => ({
    nome: nomeDe(no),
    ini: linhaDe(no.getStart(arquivo)),
    fim: linhaDe(no.getEnd()) + 1,
    params: no.parameters.length,
    nomes_params: no.parameters.map((p) => p.name).filter(ts.isIdentifier).map((n) => n.text),
    nest: profundidade(no),
    cog: complexidade(no),
    acumula: acumulaEmLaco(no),
  })
  const visita = (no) => {
    // Arrow de uma expressao so (`x => x * 2`) nao e funcao que vale medir.
    if (ehFuncaoComCorpo(no)) funcoes.push(descreve(no))
    const chamada = ehLacoSobreColecao(no) ? ioAguardado(no.statement) : undefined
    if (chamada) lacosIo.push([linhaDe(no.getStart(arquivo)), linhaDe(chamada.getStart(arquivo))])
    no.forEachChild(visita)
  }
  visita(arquivo)
  return { funcoes, lacos_io: lacosIo }
}

const lote = JSON.parse(require('fs').readFileSync(0, 'utf8'))
process.stdout.write(JSON.stringify(Object.fromEntries(lote.map((item) => [item.chave, analisar(item)]))))
