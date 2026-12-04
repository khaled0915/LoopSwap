# LoopSwap AIUB

## Run locally

Run `npm install` and `npm run dev -- --host`. Open the Vite URL on a phone or in a 375–414 px viewport. Run `npm run test` and `npm run build` to verify.

## Connect Supabase

1. In the target Supabase project's SQL Editor, run [the schema](supabase/schema.sql). This installs four domain tables, a demo revision table, and two transactional RPCs.
2. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` to the project URL and `VITE_SUPABASE_PUBLISHABLE_KEY` to the project's public publishable or legacy anon key. Restart Vite or rebuild the deployed app.
3. Open **Engine & Demo**. Its data source reads **Supabase** after connection. Each browser keeps an unguessable demo ID in local storage. The four personas share that private market. Reloads use the same ID to read the saved database rows. Reset affects only that demo.

If Supabase becomes unreachable, a banner identifies the local demo and offers **Reconnect to Supabase**. The app opens the saved local demo or starts one from the last loaded market. Local edits stay in browser storage. Reconnecting opens the cloud market. If a write loses its connection, a dismissible message asks you to verify that change after reconnecting. Concurrent writes use revision checks. Other tabs refresh on focus and poll every five seconds.

## Three-way demo

Reset the market, select Khaled, and open **Post**. Offer Docker and request Figma. The preview predicts a three-way ring. Submit, reload, and select a node to inspect the skill handoff. Accept Khaled's role and use **Simulate 3-Way Lock** on **Engine & Demo** to record all three acceptances. Switch personas to mark each member's help done.
