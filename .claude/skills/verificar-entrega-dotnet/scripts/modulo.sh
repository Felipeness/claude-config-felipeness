# Modulo .NET (C#) do gate verificar-entrega. Carregado pelo check.sh do roteador.

dotnet_extensoes() { echo '\.cs$'; }
dotnet_teste()     { echo '(^|/)tests?/|\.Tests?(\.[A-Za-z]+)*/|Tests?\.cs$'; }

# Major do TargetFramework (net8.0 -> 8). Olha os .csproj e o Directory.Build.props.
dotnet_tfm() {
  git ls-files '*.csproj' 'Directory.Build.props' 2>/dev/null \
    | xargs grep -hoE '<TargetFrameworks?>[^<]*' 2>/dev/null \
    | grep -oE 'net[0-9]+' | grep -oE '[0-9]+' | sort -n | uniq | tail -1
}

# Imagem do estagio final do Dockerfile (o que roda em producao, nao o sdk do build).
dotnet_imagem() {
  local df; df=$(git ls-files 'Dockerfile' '*/Dockerfile' 'Dockerfile.*' 2>/dev/null | head -1)
  [ -z "$df" ] && return
  local v; v=$(grep -iE '^FROM ' "$df" | tail -1 | grep -oE 'dotnet/(aspnet|runtime|runtime-deps|sdk):[0-9]+' | grep -oE '[0-9]+$')
  [ -n "$v" ] && echo "$v $df"
}

# C# padrao por .NET: 6->10, 7->11, 8->12, 9->13, 10->14.
dotnet_csharp_de() { echo $(( $1 + 4 )); }

dotnet_runtime() { # $1 codigo
  local codigo=$1 tfm img alvo csharp langv
  tfm=$(dotnet_tfm)
  if [ -z "$tfm" ]; then warn "nao achei TargetFramework nos .csproj"; return; fi
  img=$(dotnet_imagem)
  echo "  destino: net$tfm${img:+ (imagem final: dotnet ${img%% *} em ${img#* })}"
  abre
  if [ -n "$img" ] && [ "${img%% *}" != "$tfm" ]; then
    fail "projeto em net$tfm, imagem final em .NET ${img%% *}: app framework-dependent nao sobe sem RollForward"
  fi
  if command -v dotnet >/dev/null && ! dotnet --list-runtimes 2>/dev/null | grep -q "Microsoft.NETCore.App $tfm\."; then
    warn "runtime .NET $tfm nao instalado aqui: teste local so roda com DOTNET_ROLL_FORWARD e nao prova o runtime de destino"
  fi
  langv=$(git ls-files '*.csproj' 'Directory.Build.props' 2>/dev/null | xargs grep -hoE '<LangVersion>[^<]*' 2>/dev/null | head -1 | sed 's/<LangVersion>//')
  case "$langv" in
    latest|preview|latestMajor) csharp=99 ;;
    [0-9]*) csharp=${langv%%.*} ;;
    *) csharp=$(dotnet_csharp_de "$tfm") ;;
  esac
  dotnet_exige() { # $1 regex  $2 versao minima  $3 descricao  $4 "csharp"|"net"
    local tem=$csharp; [ "$4" = net ] && tem=$tfm
    [ "$tem" -ge "$2" ] && return 0
    local hit; hit=$(echo "$codigo" | no_diff "$1" | head -4)
    [ -n "$hit" ] && { fail "$3 exige ${4/csharp/C#} $2+, destino tem ${4/csharp/C#} $tem:"; echo "$hit" | mostra; }
    return 0
  }
  dotnet_exige '"""'                                          11 "raw string literal"                  csharp
  dotnet_exige '\brequired [A-Za-z<]'                         11 "membro required"                      csharp
  dotnet_exige '^\s*file (sealed |static )?(class|record|struct)' 11 "tipo file-local"                 csharp
  dotnet_exige '(class|struct) \w+(<[^>]*>)?\([^)]'          12 "primary constructor em classe"       csharp
  dotnet_exige '=\s*\[[^]]*\]\s*;|\(\[\]\)|return \[\]'       12 "collection expression"               csharp
  dotnet_exige 'params (ReadOnlySpan|Span|IEnumerable|IReadOnlyList|List)<' 13 "params collection"     csharp
  dotnet_exige '\bextension\s*\('                             14 "extension block"                     csharp
  dotnet_exige '\bTimeProvider\b|FrozenDictionary|FrozenSet|SearchValues|CompositeFormat' 8 "API do .NET 8" net
  dotnet_exige 'new Lock\(\)|Task\.WhenEach|Base64Url\.|OrderedDictionary<'              9 "API do .NET 9" net
  fecha "nenhuma sintaxe ou API acima de net$tfm / C# $csharp no diff"
}

dotnet_testes() { # $1 codigo  $2 testes
  local codigo=$1 testes=$2 hit
  if [ -z "$testes" ]; then
    if [ -n "$codigo" ]; then warn "diff mexe em codigo e nao toca nenhum arquivo de teste"; else ok "sem codigo, sem teste esperado"; fi
    return
  fi
  abre
  hit=$(echo "$testes" | no_diff '\[[^]]*\b(Ignore|Explicit)\b|Skip\s*=\s*"')
  [ -n "$hit" ] && { fail "teste desligado ([Ignore], Skip =, [Explicit]):"; echo "$hit" | mostra 8; }
  hit=$(echo "$testes" | no_diff '^\s*//\s*(Assert\.|.*\.Should\(\)|.*\.Verify\(|.*\.Received\()')
  [ -n "$hit" ] && { fail "assert comentado:"; echo "$hit" | mostra 8; }
  hit=$(echo "$testes" | no_diff 'Thread\.Sleep\(|await Task\.Delay\(')
  [ -n "$hit" ] && { warn "espera fixa em teste (fica instavel sob carga; espere a condicao, ou use FakeTimeProvider):"; echo "$hit" | mostra; }
  hit=$(echo "$testes" | while read -r f; do
          [ -f "$f" ] && grep -qE '\[(TestMethod|DataTestMethod|Fact|Theory|Test|TestCase)\b' "$f" \
            && ! grep -qE 'Assert\.|\.Should\(|\.Verify\(|\.Received\(|Throws|ShouldBe|Expect\(' "$f" && echo "$f"
        done)
  [ -n "$hit" ] && { fail "arquivo de teste sem nenhuma asserção:"; echo "$hit" | mostra; }
  hit=$(echo "$testes" | while read -r f; do
          [ -f "$f" ] && grep -qE 'Environment\.SetEnvironmentVariable' "$f" \
            && ! grep -qE '\[(TestCleanup|ClassCleanup)\]|IDisposable|IAsyncLifetime|Dispose\(' "$f" && echo "$f"
        done)
  [ -n "$hit" ] && { warn "teste altera variavel de ambiente sem limpeza (vaza entre testes):"; echo "$hit" | mostra; }
  fecha "$(echo "$testes" | wc -l | tr -d ' ') arquivo(s) de teste, nenhum desligado"
}

# Chave de appsettings sem leitor: secao ligada a uma classe nossa, mas a folha
# nao existe em nenhum .cs. Foi assim que LimitePorMinutoDomingo ficou meses no
# appsettings e no Parameter Store depois que o codigo que lia saiu.
dotnet_config() { # roda sempre que o diff toca appsettings ou classe de Settings
  echo "$FILES" | grep -qE 'appsettings[^/]*\.json$|Settings?\.cs$|Options\.cs$' || return 0
  local saida orfas avisos
  saida=$("$PY" "$(dirname "${BASH_SOURCE[0]}")/config_orfa.py" 2>/dev/null || true)
  avisos=$(echo "$saida" | grep '^!' | sed 's/^! //' || true)
  orfas=$(echo "$saida" | grep -v '^!' | grep -v '^$' || true)
  [ -n "$avisos" ] && warn "$avisos"
  if [ -n "$orfas" ]; then
    warn "chave de configuracao que nenhum codigo le (apague aqui e no Parameter Store/Key Vault):"
    echo "$orfas" | mostra 10
  else
    ok "toda chave das secoes ligadas a Settings tem leitor${VE_PARAMETER_STORE:+ (repo e Parameter Store)}"
  fi
}

dotnet_sobras() { # $1 codigo
  local codigo=$1 hit
  hit=$(echo "$codigo" | no_diff 'Console\.(Write|WriteLine)\(|Debug\.(Write|WriteLine)\(')
  [ -n "$hit" ] && { warn "Console.WriteLine novo (use ILogger estruturado):"; echo "$hit" | mostra; }
  hit=$(echo "$codigo" | no_diff '^\s*throw \w+;')
  [ -n "$hit" ] && { warn "'throw ex;' zera o stack trace. use 'throw;':"; echo "$hit" | mostra 4; }
  hit=$(echo "$codigo" | no_diff 'throw new \w*Exception\(\w+\.Message\)')
  [ -n "$hit" ] && { warn "nova exceção só com .Message perde o stack. passe a original como inner:"; echo "$hit" | mostra 4; }
  hit=$(echo "$codigo" | no_diff '#pragma warning disable')
  [ -n "$hit" ] && { warn "#pragma warning disable novo (diga na PR por que o aviso nao vale):"; echo "$hit" | mostra 4; }
  return 0
}

dotnet_desenho() { # $1 codigo
  local arquivos; arquivos=$(echo "$1" | grep -v '^$')
  [ -z "$arquivos" ] && { ok "so teste no diff"; return; }
  # shellcheck disable=SC2086
  roda_py "$VE_SCRIPTS/desenho.py" $arquivos
  # shellcheck disable=SC2086
  roda_py "$(dirname "${BASH_SOURCE[0]}")/desenho_dotnet.py" $arquivos
}
