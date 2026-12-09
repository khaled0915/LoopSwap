# LoopSwap AIUB

**Swap skills. Get unstuck. Build together.** LoopSwap AIUB is a campus peer-to-peer skill exchange platform for the students of American International University–Bangladesh (AIUB). The five main screens are **Home**, **Explore**, **Create**, **Activity**, and **Profile**. Sign in to join the Campus Skill Exchange, or choose **Try Demo** for independent, fictional data and four personas (Khaled, Rafi, Nusrat, Tanvir).

## Project overview and problem statement

University students constantly need help with courses, tools, and projects — and other students nearby already have those exact skills. Yet help today depends on luck and personal networks: you ask the few friends you know, post in noisy group chats, or go without. Informal help is also asymmetric and awkward — one student keeps giving, the other keeps taking, with no structure, no reciprocity, and no record of contribution.

LoopSwap AIUB turns the campus itself into the network. It matches students who can teach with students who want to learn, organizes them into reciprocal **Swap Rings** where everyone teaches and everyone learns, and provides structured one-way help, team formation, and community discussion — with no money involved. Contribution is recognized through a campus leaderboard, so helping others becomes visible and rewarding.

## Platform services

### Skill Exchange — Swap Rings

Students post what they can teach and what they want to learn. The matching engine discovers **cycles** — two-way swaps or three-way rings where each member teaches one skill and learns another, so no money changes hands. Members accept their roles, the ring locks, they coordinate one meetup in a private ring chat with shared availability, and each member confirms their part. Completed rings earn leaderboard points for every member.

### Quick Help

One-way help for a single problem: post a question with topic, meeting mode (online or on campus), and availability. Jarvis ranks suggested helpers by real criteria — declared topic match, course and availability fit — and the requester invites them in order, one at a time. Once a helper is accepted, both sides share a private chat, propose and confirm a meetup inside the overlapping availability, run the session, and confirm resolution. Helpers can be volunteers or set a rate in BDT. If a helper gets stuck, **Help Relay** hands the request — with a handoff note — to another helper without losing the session history.

### Projects

Students post project ideas — hackathons, competitions, startups, research — with the skills they need and open seats. Jarvis computes a real compatibility score comparing each applicant's skills against the project's requirements and explains it, but the owner always decides. Accepted members get a private team chat. Team-full projects stay visible but close applications.

### Community Board

A moderated academic board for the campus: ask a focused question or start an open discussion, filter by category, mark posts helpful, and reply. Question authors can accept one reply as the solution. Reports are private, and reported content is soft-deleted for later review. A question author can escalate with **Get Direct Help**, which copies the question into a Quick Help draft.

## LoopSwap Jarvis AI Assistant

Jarvis is the built-in campus copilot, available from the floating sparkle button on every screen. Its defining rule: **it answers only from real campus data and never invents matches** — when nothing fits, it says so honestly and suggests what to do instead.

- **Discovery in plain language** — "find hackathon teams that match my skills" or "who can help with calculus" searches real swap requests, projects, helpers, and community threads, with deep-link reference chips into the actual app screens.
- **Drafting** — Jarvis drafts skill exchange posts, quick help requests, project descriptions, and community questions, which the student reviews and edits before anything is submitted. Nothing is ever posted automatically.
- **Ranking and scoring** — Jarvis ranks quick-help candidates and scores project applicants, always with human-deciding framing: rankings are advisory, never automatic.
- **Honest limits** — answers are rate-limited per day with the remaining count shown, and Jarvis states when it cannot answer rather than hallucinating.

## Technology stack and architecture

- **Frontend**: Vite + React + TypeScript in strict mode, Tailwind CSS v4, lucide-react icons. Mobile-first PWA locked to a phone-width shell, installable, with a service worker for offline demo use.
- **Backend**: Supabase (Auth + PostgreSQL) with a thin serverless API layer (Vercel Node functions in `api/`). The client never queries the database directly for exchanges — all writes go through bearer-token API commands with per-user idempotency keys, so retries are safe.
- **Matching engine**: all graph and cycle-matching math lives in `src/lib/cycleEngine.ts` as pure logic with zero React or Supabase imports, independently unit-tested.
- **AI**: server-side completion endpoint with the campus digest assembled per user; the guest demo uses a fully local simulated brain so it works offline.
- **Workspace isolation**: three strictly separated workspaces — the **campus** exchange (real AIUB students), the **showcase** sandbox (the four demo accounts, isolated from campus data), and the **guest** demo (browser-local storage only). Isolation is enforced server-side and tested.
- **Testing**: Vitest unit tests for pure logic plus PostgreSQL integration tests that run the real schema and API handlers against a disposable database.

## Security and privacy

- **AIUB-only sign-up**: new accounts require a confirmed `@student.aiub.edu` email, enforced at the database level by `supabase/student_signup.sql` — not just in the UI.
- **Privacy by default**: request details, helper identity, and chats become visible only after a helper is accepted. Quick Help discovery shows nothing personal. Profile emails are never exposed to other students.
- **Least-privilege database access**: the API connects through the restricted `loopswap_api` role, never the service role; the database URL is a server-only secret, kept out of all client variables.
- **Member-scoped everything**: ring actions, team chats, and session commands are validated server-side against membership; signed-in identity is derived on the server, never trusted from the client.
- **Workspace isolation**: campus, showcase, and guest data never mix — enforced in the API and covered by integration tests.
- **Community safety**: reports are private, soft-deletion preserves content for moderation, and contributors can edit or delete their own posts.

## Installation and setup instructions

### Run the full stack locally

Use Node.js 22 and Supabase CLI v3. For the standard local setup, start a Docker-compatible runtime first.

Use Node.js 22 and Supabase CLI v3. For the standard local setup, start a Docker-compatible runtime first.

```sh
npm install
npx supabase start
npx supabase status --env | node scripts/setup-local.mjs
npm run dev:local
```

Open [LoopSwap locally](http://127.0.0.1:5173/). The setup script accepts only the local Supabase endpoints. It applies the base schema scripts, including `supabase/contribution_events.sql` and `supabase/community_board.sql`, creates or reuses the restricted API database login, and provisions four Supabase Auth users. It then installs the AIUB student sign-up restriction from `supabase/student_signup.sql` and assigns the four users to a shared showcase sandbox. Rerunning the script is safe. The generated configuration lives in ignored `.env.localstack.local`. Use the login pairs in ignored `.env.showcase.local` to test the signed-in sandbox. Keep that file local and share credentials privately.

If port 5173 is already in use, run `npm run dev:local -- --port 5178` and open [port 5178](http://127.0.0.1:5178/). The local Auth settings allow password recovery on both ports.

On a supported Linux or WSL distribution with Supabase CLI installed, you can use the native runtime without Docker. From the repo in that distribution, run `SUPABASE_EXPERIMENTAL_STACK=1 supabase start --runtime native --preparation on-demand`. Run the remaining setup commands against that local stack.

For real signup locally, use a fictional @student.aiub.edu email and password, then copy the sign-up code from [Mailpit](http://127.0.0.1:54324/). Enter it before completing the display-name step. Test **Forgot password?** with that email and open the reset link from Mailpit in the same browser and on the same LoopSwap origin. The local setup script preconfirms only the four fictional showcase accounts.

`npm run dev` is an alias for `npm run dev:local`. Both start Vite in `localstack` mode on `127.0.0.1:5173` with a strict port and read the ignored `.env.localstack.local`, so don't append `--host`. Both first run `scripts/ensure-local-stack.mjs`, which resumes a stopped local Supabase stack before Vite starts, for example after restarting your computer. It uses the WSL native runtime on Windows and `npx supabase start` elsewhere, and hides the start output because that output includes the local keys. If the stack cannot start, Vite still opens and the sign-in screens show Disconnected. Use the same browser address each time so the session and drafts stay available. **Try Demo** also works with browser-only storage when Supabase is unavailable. For a frontend-only session without the local stack, run `npx vite`, which uses Vite's default mode and your optional `.env.local`.

### Try a three-way ring

1. Open **Profile → Demo Tools** and select **Reset Demo Requests** in a demo workspace.
2. As Khaled, offer **Docker** and request **Figma** in Create. Post the request, then open the invitation through **Activity → Skill Exchange → Invitations** or **View Swap Ring** in My Posts.
3. In the guest demo, switch personas to accept each role, or use **Simulate 3-Way Lock**. To exercise real authentication, sign in as the seeded members in separate browser profiles and accept each role manually.
4. Open the locked ring in **Active Rings**. Propose one meetup, confirm it as the other members, and send a message in **Ring chat**. Mark each member’s help done. Use **Activity → Skill Exchange → My Posts** to withdraw an open request.

### Try a Quick Help session

On **Create** and **Explore**, choose **Skill Exchange** to trade skills through a Swap Ring or **Quick Help** for one-way help. Use **Activity** for your requests and sessions. Drafts stay on the device until a confirmed submission or explicit discard.

1. Sign in as two showcase students in separate browser profiles. As the helper, go to **Explore → Quick Help → Offer help**. Save a topic, meeting mode, and future availability in Dhaka time.
2. As the requester, go to **Create → Quick Help** and post a short question with the same topic, mode, and overlapping availability. **Activity → Quick Help → My Requests** shows suggested helpers and reasons.
3. Switch to the helper, claim the request, then switch back to the requester and accept the helper. Both can now see the request details and private chat.
4. One participant proposes a meetup within the shared availability and the other confirms it. Start the session, mark help provided as the helper, and confirm resolution as the requester. **Still need help** returns the same session to in progress. Completed sessions retain read-only history.

`GET /api/quick-help` and `POST /api/quick-help` require an authenticated user with a profile. [The shared contract](src/lib/quickHelpContract.ts) defines the snapshot and commands. Send the Supabase bearer token and a `{ requestId, command }` body for writes. Reuse the UUID for a retry of the same command.

### Try Help Relay

1. As the accepted helper on an unresolved request, choose **Relay to another helper** and write a short handoff note about what you tried and what still needs attention. Submitting the note reopens the same request for the rest of its availability window.
2. As a third showcase student with matching availability, claim the reopened request. Sign back in as the requester and accept the claim. The new helper can now read the latest handoff note and start a separate private chat.
3. Check **Activity → Quick Help → Help History** as the original helper to see the read-only session. The requester can review both sessions and cancel the unresolved request if help is no longer needed. Previous helpers cannot claim the same request again.

### Try Community Board

On **Create**, choose **Ask Community** for a focused question or **Start Discussion** for an open academic conversation. On **Explore**, choose **Community Board** to search the 100 most recent posts, filter by category, or show recent posts, unresolved questions, and active discussions. Open a thread to reply, mark posts or replies helpful, edit or delete your own contribution, close or reopen your own thread, or submit a private report. **Activity → Community Board** separates **My Posts** from **My Replies**, with counts and statuses.

The campus board requires a confirmed AIUB student email. Showcase accounts use an isolated showcase board, and **Try Demo** community posts stay in browser storage on the device. There are no attachments and no moderator interface. Reports are private; reported content is soft-deleted rather than erased so a later moderation process can review it.

On your own open question, **Get Direct Help** copies the question into a separate Quick Help draft. It never submits the draft and asks before replacing an edited Quick Help draft. The question author can accept one reply from another student; accepting it resolves the question, blocks further replies, and protects the accepted reply from deletion. Reopening the question clears the accepted solution and returns it to unresolved. Discussions can be closed and reopened but do not accept solutions.

`GET /api/community` and `POST /api/community` use the same bearer-token and `{ requestId, command }` conventions as Quick Help. Use `?post=<id>` for a thread and `?mine=posts` or `?mine=replies` for Activity.
