# LoopSwap AIUB

## Run locally

Run `npm install` and `npm run dev -- --host`. Open the Vite URL on a phone or in a 375–414 px viewport. Run `npm run test` and `npm run build` to verify.

## Connect Supabase

1. Run [the schema](supabase/schema.sql) in the demo Supabase project's SQL Editor. You can rerun it to update the policies and functions. The ACC demo policies give anonymous and authenticated clients full access to the four demo tables. Use synthetic data in a dedicated demo project.
2. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` to the project URL and `VITE_SUPABASE_ANON_KEY` to the project's public publishable or legacy anon key. Restart Vite.
3. Confirm the header displays **Live DB**. The browser stores a demo ID so reloads reopen the same market. **Reset to Stuck Market** replaces that market's requests in one transaction.

## Deploy to Vercel

Import the repo with the Vite preset. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the target environment. Use `npm run build` and the `dist` output directory, then deploy. On the HTTPS URL, confirm **Live DB**, reload a route, and install LoopSwap from the phone's browser menu. Open it from the home screen to check standalone display.

If Supabase is unconfigured or a query fails, the header displays **Local Fallback**. The app opens the saved local demo or starts one from the last loaded market. Local edits stay in browser storage. Supabase errors are logged to the browser console, and **Reconnect to Supabase** reopens the cloud market. If a write loses its connection, a dismissible message asks you to verify that change after reconnecting. Concurrent writes use revision checks. Other tabs refresh on focus and poll every five seconds.

## Three-way demo

Reset the market, select Khaled, and open **Post**. Offer Docker and request Figma. The preview predicts a three-way ring. Submit, reload, and select a node to inspect the skill handoff. Accept Khaled's role and use **Simulate 3-Way Lock** on **Engine & Demo** to record all three acceptances. Switch personas to mark each member's help done.
