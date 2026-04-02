#!/usr/bin/env node
// PreToolUse hook: warns when aws CLI used without --profile in Empresa repos
// Exit 0 = allow (always), but emit warning via stderr

let raw = '';
process.stdin.on('data', chunk => raw += chunk);
process.stdin.on('end', () => {
  try {
    const { tool_input } = JSON.parse(raw);
    const command = tool_input?.command || '';

    // Only check aws commands
    if (!/^\s*aws\s/.test(command)) process.exit(0);

    // Check if already has --profile
    if (/--profile/.test(command)) process.exit(0);

    // Check if AWS_PROFILE is set in the command
    if (/AWS_PROFILE/.test(command)) process.exit(0);

    // Check if we're in a Empresa directory
    const cwd = process.cwd();
    const empresaPaths = ['Empresa', 'empresa', 'projeto-x', 'projeto-y'];
    const inEmpresa = empresaPaths.some(p => cwd.includes(p));

    if (inEmpresa) {
      process.stderr.write(
        '[AWS Profile Warning] You are in a Empresa project but using the default AWS profile.\n' +
        'Add --profile empresa to your command, or set AWS_PROFILE=empresa.\n'
      );
    }
  } catch {
    // Parse error — allow silently
  }
  process.exit(0);
});
