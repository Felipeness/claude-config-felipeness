#!/usr/bin/env bash
# Entrada do gate. A logica mora no check.py ao lado.
# Uso: bash check.sh [base]     exit 0 passou, 1 FALHOU, 2 nao deu para rodar
PY=$(command -v python3 || command -v python) || { echo "python nao encontrado: o gate nao rodou"; exit 2; }
exec "$PY" "$(dirname "${BASH_SOURCE[0]}")/check.py" "$@"
