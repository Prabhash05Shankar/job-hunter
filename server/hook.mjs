// PreToolUse hook: asks the server about every action. Exit 2 blocks, so any failure here also blocks.
let raw = ''; for await (const c of process.stdin) raw += c;
try {
  const r = await fetch(process.env.JH_GUARD, { method: 'POST', body: raw, signal: AbortSignal.timeout(8000) });
  const { block } = await r.json();
  if (!r.ok || block !== null) { console.error(block || 'Blocked'); process.exitCode = 2; }
} catch { console.error('Guard unreachable: blocked'); process.exitCode = 2; }
