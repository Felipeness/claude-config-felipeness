#!/usr/bin/env bash
# Fixtures Go, Rust e Python: base limpa + diff com defeitos conhecidos.
# Uso: fixture_outras.sh go|rust|python   -> imprime o diretorio
set -e
L=$1
R=$(mktemp -d "${TMPDIR:-/tmp}/ve-$L.XXXX")
cd "$R" && git init -q -b main && git config user.email t@t && git config user.name t

case $L in
go)
  printf 'module x\n\ngo 1.20\n' > go.mod
  printf 'FROM golang:1.19 AS build\n' > Dockerfile
  printf 'package x\n\nfunc Ok() int { return 1 }\n' > ok.go
  git add -A && git commit -qm "chore: base" && git update-ref refs/remotes/origin/main HEAD
  cat > svc.go <<'EOF'
package x

import (
	"context"
	"fmt"
	"net/http"
	"slices"
)

var cache = map[string]string{}

func GetUser(ids []string) error {
	ctx := context.Background()
	for _, id := range ids {
		_, _ = db.Query(id)
	}
	db.Exec("update")
	v, _ := strconv.Atoi("1")
	go func() { http.Get("x") }()
	fmt.Println(v, min(1, 2), slices.Max(ids), ctx)
	if err != nil { return nil }
	return nil
}
EOF
  cat > svc_test.go <<'EOF'
package x

import "testing"

func TestUser(t *testing.T) {
	t.Skip("depois")
	time.Sleep(10)
}
EOF
  ;;
rust)
  printf '[package]\nname = "x"\nrust-version = "1.70"\n' > Cargo.toml
  mkdir -p src && printf 'pub fn ok() -> u8 { 1 }\n' > src/lib.rs
  git add -A && git commit -qm "chore: base" && git update-ref refs/remotes/origin/main HEAD
  cat > src/svc.rs <<'EOF'
static mut COUNT: u32 = 0;

pub async fn load(ids: Vec<String>) -> Result<(), Error> {
    let cfg = std::fs::read_to_string("x").unwrap();
    let cell = LazyLock::new(|| 1);
    for id in ids {
        fetch(&id).await?;
    }
    let _ = save(&cfg);
    dbg!(&cfg);
    println!("ok");
    Ok(())
}

#[cfg(test)]
mod tests {
    #[test]
    #[ignore]
    fn works() {
        let v = load(vec![]).unwrap();
    }
}
EOF
  ;;
python)
  printf '[project]\nname = "x"\nrequires-python = ">=3.9"\n' > pyproject.toml
  printf 'def ok():\n    return 1\n' > app.py
  git add -A && git commit -qm "chore: base" && git update-ref refs/remotes/origin/main HEAD
  cat > svc.py <<'EOF'
import requests


def get_user(user_id: str) -> dict | None:
    match user_id:
        case "x":
            pass
    print("debug")
    breakpoint()
    _cache[user_id] = 1
    return None
EOF
  mkdir -p tests && cat > tests/test_svc.py <<'EOF'
import pytest
import time


@pytest.mark.skip
def test_user():
    time.sleep(1)
EOF
  ;;
esac
git add -A
echo "$R"
