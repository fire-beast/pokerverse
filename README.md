# ♠ PokerVerse

Real-time multiplayer poker for you and your friends, on phones and laptops. Three games:

- **Texas Hold'em**: 2 hole cards, 1 board.
- **Pineapple**: 5 hole cards. Discard 1 right after the flop, the turn and the river are dealt (before that street's betting), then it's Hold'em with your last 2.
- **3 Lines**: 6 hole cards, split into 3 two-card lines before the flop. Three boards run together (3 flops, 3 turns, 3 rivers). Line N plays as Hold'em on board N. Win the most lines to take the pot; a tied line splits its point, and equal points split the pot.
 Play chips only, with no real money and nothing to buy. The hosting setup below uses free tiers only.

- Guest sign-in only: pick a nickname and an emoji. You start with 10,000 chips, plus a free refill when you drop below 500.
- Public tables for every game, Quick Play per game, and private tables (pick the game) with a 6-character code or invite link.
- Animated table with dealing, chip piles, a win burst, synthesized sound effects (no audio files), 4 felt colours and a 4-colour deck option.
- 2–6 players, No-Limit, side pots, a 20s action timer, 60s reconnect protection, and chat.
- The server is authoritative: a browser only ever receives its own hole cards.

```
apps/web               Next.js + Tailwind + Framer Motion (the website)
apps/server            Node + Socket.IO game server (tables live in memory)
packages/game-engine   Pure TypeScript poker engine + Vitest tests
packages/shared        Socket event contract, zod schemas, constants
supabase/migrations    Postgres schema, RLS, atomic chip functions
```

See [DECISIONS.md](DECISIONS.md) for the choices made and why.

---

## 1. Run locally

You need **Node 20+** and **pnpm** (`npm i -g pnpm`). For local dev you don't need Supabase, Docker or any account: the server saves data to `apps/server/data/dev-db.json`.

```bash
pnpm install
pnpm test          # engine unit tests
pnpm dev           # game server on :4000 + website on :3000
```

Open http://localhost:3000.

### Test with 3 players on one computer

Each browser profile is a separate guest, because your guest account is stored in that browser's localStorage. **Two normal tabs of the same browser are the same player.** So use:

1. **Window 1:** Chrome (normal). Go to http://localhost:3000, enter the name `Alice`, and click **Play as Guest**. Then click **Create private table** → 10/20, 6 seats → **Create table**. You're seated automatically. Click the table name at the top to copy the invite link.
2. **Window 2:** a Chrome **Incognito** window (Ctrl+Shift+N). Paste the link, enter the name `Bob`, then tap an empty seat → **Sit down**.
3. **Window 3:** a different browser (Edge or Firefox). Paste the link, enter the name `Carol`, and sit down.

A hand starts automatically once 2 or more players are seated. Things to try:

- Fold, call, and raise using the slider and the Min / ½ Pot / Pot / All-in buttons.
- Go all-in with short stacks to see side pots.
- Refresh a window mid-hand. You come back with your cards.
- Close a window for more than 60s. That player is folded and sat out.
- Chat, and use ⋯ → **4-colour deck**.

**Phones on your Wi-Fi:** find your PC's local IP (`ipconfig` → IPv4, e.g. `192.168.1.20`) and open `http://192.168.1.20:3000` on the phone. Allow Node through the Windows Firewall if prompted.

**Testing alone:** fill a table with bots (they also discard and set lines). These are a dev tool only and are never used in production.

```bash
pnpm --filter @pokerverse/server bots <TABLE_CODE> 3
```

**End-to-end check** (with `pnpm dev` running): 3 scripted players play several hands of each game. The test checks that no hidden cards leak and that chips are conserved. Add `MODE=pineapple` (or `holdem`, `three-lines`) to run one game only.

```bash
pnpm --filter @pokerverse/server smoke
```

---

## 2. Deploy for free

| Part | Service | Free-tier notes |
|---|---|---|
| Database | Supabase (Free) | The project pauses after 7 days with no activity. Click **Restore** in the dashboard and your data is kept. |
| Game server | Render (Free web service) | Sleeps after ~15 min without traffic. The first visit after that takes ~1 min to wake it up. |
| Website | Vercel (Hobby) | Free for non-commercial projects. |

None of these need a paid plan. Don't add a card or upgrade, and you won't be charged.

### Step 1: Supabase (database)

1. Go to https://supabase.com → **New project** (Free plan). Pick any name, a strong DB password, and the region closest to your friends.
2. In the project, open **SQL Editor** → **New query**. Paste the whole content of `supabase/migrations/20261013000000_init.sql` and click **Run**. It should say "Success. No rows returned".
3. Go to **Project Settings → API** (or **API Keys**) and copy:
   - the **Project URL** → this is `SUPABASE_URL`
   - the **service_role** key (or the new **secret** key, `sb_secret_…`) → this is `SUPABASE_SERVICE_ROLE_KEY`. Keep it secret: it goes **only** into Render.

(If you use the Supabase CLI instead: `supabase link --project-ref <ref>` then `supabase db push`.)

### Step 2: Push the code to GitHub

```bash
git add -A && git commit -m "PokerVerse MVP"
# create an empty repo on github.com, then:
git remote add origin https://github.com/<you>/pokerverse.git
git push -u origin main
```

### Step 3: Render (game server)

1. https://render.com → sign in with GitHub → **New → Blueprint** → choose your repo. Render reads `render.yaml`.
2. Fill in the env vars it asks for:
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from Step 1
   - `WEB_ORIGIN`: put `*` for now. You'll set the real Vercel URL in Step 5.
   - `TOKEN_SECRET` is generated for you.
3. **Apply**. When it's live, open `https://<your-service>.onrender.com/health`. You should see `{"ok":true,"store":"supabase"}`.

### Step 4: Vercel (website)

1. https://vercel.com → sign in with GitHub → **Add New → Project** → import the repo.
2. Set **Root Directory** to `apps/web`. The framework is detected as Next.js.
3. Add the environment variable `NEXT_PUBLIC_SERVER_URL` = `https://<your-service>.onrender.com`.
4. **Deploy**. You'll get a URL like `https://pokerverse-xyz.vercel.app`.

### Step 5: Lock it down

On Render, set `WEB_ORIGIN` to your Vercel URL (e.g. `https://pokerverse-xyz.vercel.app`) and save. The server redeploys. Then share the Vercel link with your friends.

### Updating later

`git push`. Vercel and Render redeploy automatically. On restart, the server returns every player's table chips to their balance, so nobody loses chips.

---

## Troubleshooting

- **"Connecting to the game server…" forever:** the Render server is waking up (wait ~1 min), or `NEXT_PUBLIC_SERVER_URL` / `WEB_ORIGIN` is wrong. Check `…onrender.com/health`.
- **Supabase errors after a quiet week:** the free project was paused. Restore it in the Supabase dashboard.
- **Lost my guest account:** guest accounts live in browser storage. Clearing site data or using a new browser creates a new guest.
