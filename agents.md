# AGENTS.md — LoopSwap AIUB

## Commands (run and verify before declaring any task done)
- Install: `npm install`
- Dev server: `npm run dev -- --host`
- Unit tests: `npm run test` (Vitest)
- Typecheck + Build: `npm run build` (`tsc -b && vite build`)

## Stack
- Vite + React + TypeScript (strict mode, no `any`)
- Tailwind CSS v4 (`@tailwindcss/vite`, no `tailwind.config.js`)
- Icons: `lucide-react`
- Backend: Supabase (`@supabase/supabase-js`) with graceful fallback seed mode

## Hard Architectural Rules
1. Mobile-first ONLY: Root app container is locked to `max-w-[414px] mx-auto min-h-[100dvh] overflow-x-hidden`.
2. Zero horizontal overflow at `375px` viewport width. Never use `100vh`; always use `100dvh`.
3. Pure logic separation: All graph and cycle-matching math lives ONLY in `src/lib/cycleEngine.ts` with zero React or Supabase imports.
4. No "wallet", "bank", or "coin balance" UI metaphors (per Bellotti et al., ACM CHI 2014). Use reciprocal "Swap Rings" and completion states.
5. Never modify existing unit tests in `src/lib/cycleEngine.test.ts` to make them pass.
6. Keep components under 180 lines. No dead code, no unused files.

## Verification Before Finishing Any Prompt
- Run `npm run test` and `npm run build`. Both must exit with code 0.