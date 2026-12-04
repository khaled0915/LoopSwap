# LoopSwap AIUB

LoopSwap matches skill offers and requests in rings of two to four students. Sign in to join the shared campus skill exchange, or choose **Try Demo** to open an independent judge demo with four personas. Both modes support posting, matching, accepting roles, meetups, ring chat, and recording completed help.

## Run the full stack locally

Use Node.js 22 and Supabase CLI v3. For the standard local setup, start a Docker-compatible runtime first.

```sh
npm install
npx supabase start
npx supabase status --env | node scripts/setup-local.mjs
npm run dev:local
```

Open [LoopSwap locally](http://127.0.0.1:5173/). The setup script accepts only the local Supabase endpoints. It applies the schema, creates or reuses the restricted API database login, and provisions four Supabase Auth users in a shared showcase sandbox. The generated configuration lives in ignored `.env.localstack.local`. Use the login pairs in ignored `.env.showcase.local` to test the signed-in sandbox. Keep that file local and share credentials privately.

If port 5173 is already in use, run `npm run dev:local -- --port 5178` and open [port 5178](http://127.0.0.1:5178/). The local Auth settings allow password recovery on both ports.

On a supported Linux or WSL distribution with Supabase CLI installed, you can use the native runtime without Docker. From the repo in that distribution, run `SUPABASE_EXPERIMENTAL_STACK=1 supabase start --runtime native --preparation on-demand`. Run the remaining setup commands against that local stack.

For real signup locally, use any test email and password. The local Auth configuration disables email confirmation. Test **Forgot password?** with that address and open the reset link from [Mailpit](http://127.0.0.1:54324/) in the same browser. Keep the same LoopSwap origin throughout the recovery flow.

If you only want the browser demo, run `npm run dev -- --host` and choose **Try Demo**. It supports browser-only storage when Supabase is unavailable.

## Try a three-way ring

1. Open **Engine & Demo** and select **Reset Demo Requests** in a demo workspace.
2. As Khaled, offer **Docker** and request **Figma**. Post the request to form a three-person ring.
3. In the guest demo, switch personas to accept each role, or use **Simulate 3-Way Lock**. To exercise real authentication, sign in as the seeded members in separate browser profiles and accept each role manually.
4. After lock, propose one meetup. Confirm it as the other members and send a message in **Ring chat**. Mark each member’s help done to complete the ring. Use **Explore → My Requests** to withdraw an open request.

## Preview and deployment setup

1. On an isolated Supabase preview project, run `supabase/schema.sql` and `supabase/skill_exchange.sql` in that order. The first upgrades the guest RPCs and removes direct browser grants. The second creates the private `loopswap` schema. Keep that schema outside the exposed Data API schemas.
2. Enable email/password signup with **Confirm email** off for the showcase. Set the Auth site URL and allow that origin’s exact `/auth/recovery` redirect. Configure an SMTP sender and verify delivery to a tester’s inbox before a hosted release.
3. In the preview Auth dashboard, create the four addresses listed in `supabase/showcase.sql` with generated passwords, then run the script. It assigns them to the showcase workspace and inserts the initial seed once. Give the passwords to testers privately.
4. Set a generated password and LOGIN on the existing `loopswap_api` database role. In Vercel Preview, set `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (public publishable or legacy anon key), and server-only `LOOPSWAP_DATABASE_URL`. Use the transaction-pooler URL with username `loopswap_api.<project-ref>` and TLS. Keep the database URL out of client variables. Use Vite, `npm run build`, and output `dist`.
5. Smoke-test signup and password recovery, separate-user ring acceptance, chat, and the guest demo on Preview before repeating the setup in Production. Test the installed PWA over HTTPS and confirm it opens in standalone mode.

## Verification

Run `npm run test` and `npm run build`. The optional PostgreSQL integration tests use the Vercel handler and the real schema behind a simulated Auth endpoint. Set `LOOPSWAP_TEST_ADMIN_URL` and `LOOPSWAP_TEST_RUNTIME_URL` to admin and restricted-role connections for a disposable PostgreSQL database named `loopswap_integration_test` on `127.0.0.1`, with an `auth.users` fixture and both schemas applied. They exercise separate users, concurrent requests, repeat saves, scheduling, private chat, cancellation, and guest isolation.
