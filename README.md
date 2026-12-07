# LoopSwap AIUB

LoopSwap AIUB combines reciprocal Skill Exchange, one-way Quick Help, and a Community Board. The five main screens are **Home**, **Explore**, **Create**, **Activity**, and **Profile**. Sign in to join the Campus Skill Exchange, or choose **Try Demo** for independent, fictional data and four personas.

If your local checkout includes `PROJECT_CONTEXT.md`, `AGENTS.md`, or `SPEC.md`, read those files before developing a feature.

## Run the full stack locally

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

## Three-minute judge demo

To open with the AIUB-only sign-up, choose **Practice sign-up** on the sign-in screen. A non-AIUB address is rejected. Enter a fictional @student.aiub.edu address, then type the practice code shown on screen (`246810`). **Join the skill exchange** then opens Try Demo. The walkthrough creates no account and sends no email, so it also works offline.

Open LoopSwap and select **Try Demo**. Use the persona switcher in the header. For an offline run, open the deployed app online once and wait for its service worker to finish installing before turning off the connection.

| Time | Show |
| --- | --- |
| 0:00–0:30 | Open **Profile → Demo Tools** and select **Load Direct Swap** as Khaled. Show the two-way invitation in Activity. |
| 0:30–1:15 | In **Demo Tools**, select **Load 3-Way Swap Ring**. Show the three delivery arrows. Switch through Khaled, Rafi, and Nusrat to accept each role. Open **Activity → Skill Exchange → Active Rings** to show the locked ring. |
| 1:15–2:40 | Select **Try Quick Help Demo** in Demo Tools and reset the demo in Explore. Switch to Rafi and claim Khaled’s JavaScript question. Switch to Khaled, accept Rafi, and save the suggested meetup. As Rafi, confirm it, start the session, and mark help provided. As Khaled, confirm resolution. |
| 2:40–3:00 | Reload and show the resolved session in **Activity → Quick Help → Help History**. |

Loading a swap scenario replaces the demo’s swap requests and rings. Guest Quick Help saves fictional requests and chat in that browser, with its own reset. The signed-in showcase sandbox and campus workspace use their existing server-side permissions and storage.

## Try a three-way ring

1. Open **Profile → Demo Tools** and select **Reset Demo Requests** in a demo workspace.
2. As Khaled, offer **Docker** and request **Figma** in Create. Post the request, then open the invitation through **Activity → Skill Exchange → Invitations** or **View Swap Ring** in My Posts.
3. In the guest demo, switch personas to accept each role, or use **Simulate 3-Way Lock**. To exercise real authentication, sign in as the seeded members in separate browser profiles and accept each role manually.
4. Open the locked ring in **Active Rings**. Propose one meetup, confirm it as the other members, and send a message in **Ring chat**. Mark each member’s help done. Use **Activity → Skill Exchange → My Posts** to withdraw an open request.

## Preview and deployment setup

1. On an isolated Supabase preview project, run `supabase/schema.sql`, `supabase/skill_exchange.sql`, `supabase/quick_help.sql`, `supabase/quick_help_sessions.sql`, `supabase/quick_help_relay.sql`, the reviewed `supabase/student_profiles.sql`, `supabase/contribution_events.sql`, and `supabase/community_board.sql` in that order. Keep the `loopswap` schema outside the exposed Data API schemas.
2. Set the Auth site URL and allow that origin’s exact `/auth/recovery` redirect. Configure an SMTP sender, copy `supabase/templates/confirmation.html` to the **Confirm signup** email template, and enable **Confirm email** in preview. Verify that the sign-up code and password-reset email reach a real inbox.
3. In the preview Auth dashboard, create the four addresses listed in `supabase/showcase.sql` with generated passwords and confirm their emails as test accounts, then run the script. It assigns them to the showcase workspace and inserts the initial seed once. Give the passwords to testers privately. After a reviewed rollout, apply the optional seventh script, `supabase/student_signup.sql`, to restrict new sign-ups to @student.aiub.edu addresses. Existing accounts keep their access. Once the restriction is installed, the dashboard can no longer create the four showcase addresses. Recreate one through the Auth admin API with `email_confirm: true` and app metadata `loopswap_showcase: true`.
4. Set a generated password and LOGIN on the existing `loopswap_api` database role. In Vercel Preview, set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (public publishable or legacy anon key), and server-only `LOOPSWAP_DATABASE_URL`. Use the transaction-pooler URL with username `loopswap_api.<project-ref>` and TLS. Keep the database URL out of client variables. Use Vite, `npm run build`, and output `dist`.
5. Smoke-test signup and password recovery, separate-user ring acceptance, chat, Help Relay, Community Board, and the guest demo in Preview. Apply the reviewed profile migration before promoting the new app. For an existing database, review and apply only the additive `supabase/community_board.sql` migration before deploying an app version that mounts Community Board. Community report rows are private and are retained with soft-deleted threads for moderation; this stage intentionally has no admin or moderator UI. Confirm hosted email delivery before enabling **Confirm email** in Production. Test the installed PWA over HTTPS and confirm it opens in standalone mode.

## Try a Quick Help session

On **Create** and **Explore**, choose **Skill Exchange** to trade skills through a Swap Ring or **Quick Help** for one-way help. Use **Activity** for your requests and sessions. Drafts stay on the device until a confirmed submission or explicit discard.

1. Sign in as two showcase students in separate browser profiles. As the helper, go to **Explore → Quick Help → Offer help**. Save a topic, meeting mode, and future availability in Dhaka time.
2. As the requester, go to **Create → Quick Help** and post a short question with the same topic, mode, and overlapping availability. **Activity → Quick Help → My Requests** shows suggested helpers and reasons.
3. Switch to the helper, claim the request, then switch back to the requester and accept the helper. Both can now see the request details and private chat.
4. One participant proposes a meetup within the shared availability and the other confirms it. Start the session, mark help provided as the helper, and confirm resolution as the requester. **Still need help** returns the same session to in progress. Completed sessions retain read-only history.

`GET /api/quick-help` and `POST /api/quick-help` require an authenticated user with a profile. [The shared contract](src/lib/quickHelpContract.ts) defines the snapshot and commands. Send the Supabase bearer token and a `{ requestId, command }` body for writes. Reuse the UUID for a retry of the same command.

## Try Help Relay

1. As the accepted helper on an unresolved request, choose **Relay to another helper** and write a short handoff note about what you tried and what still needs attention. Submitting the note reopens the same request for the rest of its availability window.
2. As a third showcase student with matching availability, claim the reopened request. Sign back in as the requester and accept the claim. The new helper can now read the latest handoff note and start a separate private chat.
3. Check **Activity → Quick Help → Help History** as the original helper to see the read-only session. The requester can review both sessions and cancel the unresolved request if help is no longer needed. Previous helpers cannot claim the same request again.

## Try Community Board

On **Create**, choose **Ask Community** for a focused question or **Start Discussion** for an open academic conversation. On **Explore**, choose **Community Board** to search the 100 most recent posts, filter by category, or show recent posts, unresolved questions, and active discussions. Open a thread to reply, mark posts or replies helpful, edit or delete your own contribution, close or reopen your own thread, or submit a private report. **Activity → Community Board** separates **My Posts** from **My Replies**, with counts and statuses.

The campus board requires a confirmed AIUB student email. Showcase accounts use an isolated showcase board, and **Try Demo** community posts stay in browser storage on the device. There are no attachments and no moderator interface. Reports are private; reported content is soft-deleted rather than erased so a later moderation process can review it.

On your own open question, **Get Direct Help** copies the question into a separate Quick Help draft. It never submits the draft and asks before replacing an edited Quick Help draft. The question author can accept one reply from another student; accepting it resolves the question, blocks further replies, and protects the accepted reply from deletion. Reopening the question clears the accepted solution and returns it to unresolved. Discussions can be closed and reopened but do not accept solutions.

`GET /api/community` and `POST /api/community` use the same bearer-token and `{ requestId, command }` conventions as Quick Help. Use `?post=<id>` for a thread and `?mine=posts` or `?mine=replies` for Activity.

## Verification

Run `npm run test` and `npm run build`. The PostgreSQL integration tests use the real schema and API handlers behind a simulated Auth endpoint. Set `LOOPSWAP_TEST_ADMIN_URL` and `LOOPSWAP_TEST_RUNTIME_URL` to admin and restricted-role connections for a disposable PostgreSQL database named `loopswap_integration_test` on `127.0.0.1`. Prepare it with this fixture, apply the base schema scripts through `supabase/contribution_events.sql`, then `supabase/community_board.sql`, and give `loopswap_api` a LOGIN password:

```sql
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users(id uuid primary key, email text unique, raw_app_meta_data jsonb default '{}'::jsonb);
```

Don't apply `student_signup.sql` to that database. Its test applies the restriction inside a rolled-back transaction so the other suites can keep their fixture addresses. Tests cover concurrent matches, private profiles, Quick Help discovery and claims, relay privacy, Community Board identity, retries, resolution, reactions, reports, quotas, workspace isolation, and the student sign-up restriction.
