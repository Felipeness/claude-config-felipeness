# -*- coding: utf-8 -*-
"""Regras de desenho de Rust do gate verificar-entrega.

Forma e duplicacao vem do desenho.py compartilhado. Aqui ficam as regras de
Rust. Bloco #[cfg(test)] fica de fora das regras de unwrap: em teste, unwrap e
a assercao.

Uso: python desenho_rust.py <arquivo.rs> [...]   (DESENHO_BASE = merge base)
"""
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.abspath(__file__)))), "verificar-entrega", "scripts"))
from regras import rodar  # noqa: E402


def inicio_dos_testes(arq):
    for i, linha in enumerate(arq.L):
        if re.search(r"#\[cfg\(test\)\]", linha):
            return i
    return len(arq.L)


def linhas(arq, a):
    fim = inicio_dos_testes(arq)
    producao = [i for i in range(fim) if arq.adicionada(i)]
    for i in producao:
        codigo = arq.ML[i]
        ref = f"{arq.path}:{i + 1}: {arq.L[i].strip()[:110]}"
        if re.search(r"\.unwrap\(\)|\.expect\(", codigo):
            a.atencao("unwrap/expect em código de produção: entra em pânico. propague com ?", ref)
        if re.search(r"\bstatic\s+mut\b", codigo):
            a.falhou("static mut: estado global sem sincronização (use OnceLock/Mutex/atomic)", ref)
        if re.search(r"\bunsafe\s*\{", codigo):
            a.atencao("bloco unsafe novo: diga na PR qual invariante garante a segurança", ref)
        if re.search(r"^\s*let\s+_\s*=\s*[\w:.]+\(", codigo):
            a.atencao("Result descartado com let _: trate ou diga por que pode sumir", ref)
        if re.search(r"reqwest::get\(|Client::new\(\)", codigo):
            a.atencao("cliente HTTP sem timeout: use Client::builder().timeout(...)", ref)


def bloqueio_em_async(arq, a):
    for f in arq.funcs:
        cabecalho = arq.ML[f["ini"]]
        if "async" not in cabecalho or not arq.tocada(f):
            continue
        corpo = "\n".join(arq.ML[f["ini"]:f["fim"]])
        if re.search(r"std::thread::sleep|std::fs::|\.blocking_\w+\(|std::sync::Mutex", corpo):
            a.atencao("chamada bloqueante dentro de async fn: trava o executor (use tokio::fs, spawn_blocking)",
                      f"{arq.path}:{f['ini'] + 1} {f['nome']}")


def io_em_laco(arq, a):
    a.io_em_laco(arq, r"\b(for|while|loop)\b", r"\.await\b",
                 "await dentro de laço (N+1): busque em lote ou use join_all/buffer_unordered com limite")


REGRAS = [linhas, bloqueio_em_async, io_em_laco]

if __name__ == "__main__":
    sys.exit(rodar(REGRAS, "Rust"))
