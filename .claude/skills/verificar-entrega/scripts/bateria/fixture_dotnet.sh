#!/usr/bin/env bash
# Fixture .NET: base limpa + diff com defeitos conhecidos. Imprime o diretorio.
set -e
R=$(mktemp -d "${TMPDIR:-/tmp}/ve-dn.XXXX")
mkdir -p "$R/src" "$R/test" && cd "$R"
git init -q -b main && git config user.email t@t && git config user.name t
cat > src/Api.csproj <<'EOF'
<Project Sdk="Microsoft.NET.Sdk.Web"><PropertyGroup><TargetFramework>net8.0</TargetFramework></PropertyGroup></Project>
EOF
printf 'FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build\nFROM mcr.microsoft.com/dotnet/aspnet:8.0\n' > Dockerfile
cat > src/appsettings.json <<'EOF'
{ "Logging": { "LogLevel": { "Default": "Information" } },
  "Limits": { "Used": 1 } }
EOF
cat > src/LimitsSettings.cs <<'EOF'
public class AppSettings { public LimitsSettings Limits { get; set; } = new(); }
public class LimitsSettings
{
    public int Used { get; set; } = 1;
}
EOF
cat > src/Reader.cs <<'EOF'
public class Reader { public int Read(AppSettings s) => s.Limits.Used; }
EOF
git add -A && git commit -qm "chore: base" && git update-ref refs/remotes/origin/main HEAD

cat > src/appsettings.json <<'EOF'
{ "Logging": { "LogLevel": { "Default": "Information" } },
  "Limits": { "Used": 1, "Dead": 5 } }
EOF
cat > src/LimitsSettings.cs <<'EOF'
public class AppSettings { public LimitsSettings Limits { get; set; } = new(); }
public class LimitsSettings
{
    public int Used { get; set; } = 1;
    public int Dead { get; set; } = 5;
}
EOF
cat > src/UserService.cs <<'EOF'
using System.Net.Http;
public class UserService
{
    private static int _calls = 0;
    private readonly IRepo _repo;

    public async void Fire() { await Task.Yield(); }

    public User GetUser(string id)
    {
        _calls++;
        var u = _repo.FindAsync(id).GetAwaiter().GetResult();
        _repo.Save(u);
        var now = DateTime.Now;
        var c = new HttpClient();
        try { u.Touch(); } catch (Exception) { }
        // var x = "catch {}  async void";
        return u!;
    }

    public async Task SyncAll(List<string> ids)
    {
        foreach (var id in ids)
        {
            await _repo.FindAsync(id);
        }
        var list = [1, 2, 3];
        Console.WriteLine("ok");
    }
}
EOF
# regras de negocio: throw esperado, guarda repetida, cadeia de if + Add.
# Negativos: ArgumentNullException e guarda de programacao; dois ifs nao formam cadeia.
mkdir -p src/Domain
cat > src/Domain/OtpHandler.cs <<'EOF'
public class OtpHandler
{
    public string Check(string code, string phone, string typed)
    {
        ArgumentNullException.ThrowIfNull(code);
        if (code.Length == 0) throw new ArgumentNullException(nameof(code));
        if (code != "1") throw new StatusCodeException("Codigo invalido");
        var a = Mobile(phone) ?? throw new InvalidOperationException("tel");
        var b = Mobile(typed) ?? throw new InvalidOperationException("tel");
        var signals = new List<string>();
        if (a.Length > 1) signals.Add("a");
        if (b.Length > 1) signals.Add("b");
        if (code.Length > 1) signals.Add("c");
        var few = new List<string>();
        if (a.Length > 2) few.Add("x");
        if (b.Length > 2) few.Add("y");
        return a + b + signals.Count + few.Count;
    }
}
EOF
# outra classe com uma propriedade de mesmo nome, lida em outro arquivo: nao
# pode manter viva a chave morta Limits:Dead
cat > src/Other.cs <<'EOF'
public class OtherSettings { public int Dead { get; set; } }
public class OtherReader { public int Read(OtherSettings o) => o.Dead; }
EOF
cat > test/UserServiceTests.cs <<'EOF'
public class UserServiceTests
{
    [TestMethod, Ignore]
    public void Works() { Thread.Sleep(100); }
}
EOF
git add -A
echo "$R"
