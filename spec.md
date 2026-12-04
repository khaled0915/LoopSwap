# SPEC.md — LoopSwap AIUB (Multi-Way Campus Skill-Swap PWA)

## 1. Core Problem & Academic Grounding
Campus peer-help boards fail due to the "double coincidence of wants": Student A offers Docker and needs Figma, while Student B offers Figma and needs Algorithms—so 1-to-1 matching yields 0 matches.
- Matching Engine Inspiration: Balanced multi-way cycle exchange mechanisms (Dur & Ünver, 2019, Journal of Political Economy, 127(3)).
- UX Inspiration: Community-centered reciprocal exchange without rigid time-banking wallets (Bellotti et al., 2014, ACM CHI).

## 2. Core Algorithm (`src/lib/cycleEngine.ts`)
Input: `SwapIntent[]` where each open intent has:
- `id: string`
- `userId: string`
- `userName: string`
- `offerSkill: string` (normalized lowercase tag, e.g., `"docker"`)
- `needSkill: string` (normalized lowercase tag, e.g., `"figma"`)
- `courseCode?: string` (e.g., `"CSE305"`)
- `slot: string` (e.g., `"Sun/Tue 12:30 PM"`, `"Online Evening"`)
- `durationMins: 20 | 30 | 45`
- `status: "open" | "in_ring" | "completed"`

Algorithm steps:
1. Filter to `status === "open"`.
2. Build directed graph: edge `A -> B` exists if `A.userId !== B.userId` AND `A.needSkill === B.offerSkill` (meaning A gets help from B).
3. Find all elementary directed cycles of length `k` where `2 <= k <= 4` (capped at 4 to prevent real-world scheduling collapse).
4. Canonicalize cycles by rotating each cycle so the lexicographically smallest `intent.id` is first; deduplicate identical rings.
5. Score candidate rings:
   - Prefer shorter cycles first (`k = 2` direct swaps, then `k = 3`, then `k = 4`) OR toggleable mode `"maximize-unlocked"` that prioritizes 3-way cycles when 0 direct matches exist.
   - Add tie-breaker bonus if members share the same `slot` (+2 per shared slot).
6. Select a node-disjoint set of rings greedily by score (no `userId` appears in more than one active ring).
7. Return `MatchReport`:
   - `rings: SwapRing[]` (ordered list of edges: `helper -> receiver` with `skill`)
   - `directMatchCount: number` (how many students match under naive 1-to-1 pairing only)
   - `loopSwapMatchCount: number` (total students matched including 3-way and 4-way rings)
   - `unmatchedIntents: SwapIntent[]`
   - `adjacencyDebug: Record<string, string[]>` (for the live Algorithm Inspector screen)

## 3. Supabase Postgres Schema (`supabase/schema.sql`)
Tables:
1. `profiles` (`id uuid pk`, `student_id text`, `full_name text`, `dept text`, `semester text`, `completed_swaps int default 0`)
2. `swap_intents` (`id uuid pk`, `user_id uuid`, `user_name text`, `offer_skill text`, `need_skill text`, `course_code text`, `duration_mins int`, `slot text`, `campus_spot text`, `status text default 'open'`, `created_at timestamptz default now()`)
3. `swap_rings` (`id uuid pk`, `cycle_length int`, `status text default 'proposed'`, `created_at timestamptz default now()`)
4. `ring_members` (`id uuid pk`, `ring_id uuid fk`, `intent_id uuid fk`, `user_id uuid`, `user_name text`, `gives_skill text`, `helps_user_name text`, `receives_skill text`, `helped_by_user_name text`, `accepted boolean default false`, `completed boolean default false`)

Note: Include a 1-Click Demo Identity Switcher (e.g., "Khaled", "Rafi", "Nusrat", "Tanvir") stored in session state so judges never face login/OTP friction, while still writing real rows to Supabase Postgres.

## 4. Mobile-First UI Screens (Fixed 4-Tab Bottom Bar, 375px–414px)
- Top Header: App name ("LoopSwap"), active demo user pill (tappable to switch persona), live DB sync dot.
- Tab 1 — **Rings (Home)**:
  - Hero KPI strip: `"1-to-1 Matches: 0"` vs `"LoopSwap Matches: 3"` (turns emerald when a cycle closes).
  - Interactive **SVG Swap Ring Visualizer**: renders 2, 3, or 4 student nodes in a circle with directed curved arrows labeled with the exact skill passed (`Khaled --Docker--> Rafi --Figma--> Nusrat --Algo--> Khaled`).
  - Action card: `"Accept My Role in Ring"` button + live 3-member acceptance checklist (`1/3`, `2/3`, `3/3 Locked`) + `"Mark Help Done"` toggle.
- Tab 2 — **Post (+)**:
  - Single-screen thumb-friendly form (44px+ tap targets):
    - Preset skill chips + custom input for `I Can Help With` and `I Need Help With` (include AIUB CSE favorites: `Docker`, `Figma`, `Algorithms`, `React`, `SQL`, `Assembly`, `LaTeX`).
    - Course code (optional), Duration (`20m / 30m / 45m`), Spot (`Annex 3`, `Library 4F`, `D-Building`, `Online`).
  - Instant preview banner before submit: `"This post will immediately close a 3-way Swap Ring!"` if `findSwapRings()` detects a match.
- Tab 3 — **Explore**:
  - Filter pills: `All`, `Closes a Ring 🔥`, `Micro-Help`, `Project Partner`.
  - Cards showing Offer/Need tags, campus spot, and a `"Close This Loop"` CTA that pre-fills Tab 2.
- Tab 4 — **Engine & Demo**:
  - **Judge Demo Controls**:
    1. `"Reset to Stuck Market (0 Direct Matches)"` — seeds 2 open intents (`Rafi: Figma -> Algo`, `Nusrat: Algo -> Docker`) plus 2 unrelated open requests.
    2. `"Simulate 3-Way Lock"` — confirms other members' acceptance so judge sees ring transition from `Proposed` to `Locked`.
  - **Live Algorithm Inspector**: collapsible panel displaying raw directed adjacency edges, detected canonical cycles, complexity note, and citations to Dur & Ünver (2019) and Bellotti et al. (2014).