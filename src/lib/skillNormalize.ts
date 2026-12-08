// Deterministic skill canonicalization for swap matching. Pure — no React, no Supabase.
// Skills are matched by exact string in cycleEngine, so both sides of an edge must
// canonicalize identically BEFORE reaching the engine. Layer 1 (free, deterministic);
// semantic/AI matching is a separate future layer.

// Curated lexical aliases, keyed by normalized form (lowercase, single spaces).
// Conservative by design: spelling/notation variants only, never semantic guesses.
// Extend carefully — a wrong alias creates false matches for every user.
const aliases: Record<string, string> = {
  'reactjs': 'react', 'react.js': 'react',
  'nodejs': 'node', 'node.js': 'node',
  'js': 'javascript',
  'py': 'python',
  'cpp': 'c++',
  'oop1': 'oop 1', 'oop-1': 'oop 1', 'oop_1': 'oop 1',
  'ms excel': 'excel', 'microsoft excel': 'excel',
  'tailwindcss': 'tailwind',
  'postgres': 'postgresql',
}

export function canonicalSkill(input: string): string {
  const normalized = input.trim().toLowerCase().replace(/\s+/g, ' ')
  return aliases[normalized] ?? normalized
}
