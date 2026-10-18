# Decisions

These are choices made while building the MVP. Each one is marked with whether it changed the original spec.

## Cost: free tiers only (changed by request)
- **Hosting:** Vercel Hobby (web), Render free web service (game server), Supabase Free (Postgres). **Railway was dropped** because it has no free tier.
- **No paid add-ons:** no Redis or Upstash, no paid APIs. The profanity filter is a local word list, and cards are drawn with CSS, so there are no image assets or licences.

## Auth: guest-only, issued by our server (changed by request)
- Google sign-in was removed. Players pick a nickname and an emoji.
- **Supabase Auth isn't used at all.** `POST /api/guest` creates a profile and returns a signed token, `v1.<userId>.<HMAC-SHA256>` using `TOKEN_SECRET`. The browser keeps it in localStorage and sends it on every socket connection, and the server verifies it before anything else.
  - Why: no Supabase keys in the browser, one less service to configure, and the same security for chips. Only the server touches the DB.
  - Trade-off: clearing browser storage loses the guest account (the same is true of Supabase anonymous auth).

## Database
- **Tables:** `profiles`, `chip_transactions` (ledger), `hands`, plus **`table_seats`**.
  - `table_seats` was added beyond the spec. It records chips currently on a table, synced after every hand. Render's free tier restarts and sleeps, which wipes in-memory tables, so on boot `recover_orphans()` returns those chips to balances.
  - On a graceful shutdown (SIGTERM), every stack, including chips committed to an unfinished hand, is cashed out first.
- **RLS is enabled on every table, with no policies:** the anon/authenticated roles can't read or write anything, because the browser never talks to Supabase. Execute on the chip functions is revoked from `public`/`anon`/`authenticated` and granted only to `service_role`. This was verified by running the migration in PGlite.
- **All chip changes go through `chip_move()`:** one atomic balance update plus a ledger row, so `sum(delta) == chips` always holds. `buy_in`, `cash_out` (idempotent: there's no double credit if called twice), `refill`, and `recover_orphans` are built on it.
- **One seat per player across all tables** (the `table_seats` primary key is `user_id`).
- **Local dev uses a JSON-file store** (`FileStore`) with the same semantics, so `pnpm dev` works with zero setup. Supabase is used automatically when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set.

## Engine
- **The engine is pure TypeScript with no I/O.** Shuffling uses Web Crypto `getRandomValues` (crypto-secure, unbiased via rejection sampling) and Fisher–Yates. Tests inject a seeded RNG or a pre-arranged deck.
- **Hand evaluator:** our own, which tries all 5-card combinations. It's fast enough for 6 players and avoids dependency or licence concerns. `bestHandExactly(hole, board, 2, 3)` is ready for Omaha.
- **`GameVariant` interface:**
  - It covers hole cards, number of boards, streets, betting type, `phasesAt(hook)` for simultaneous decision phases, `evaluate`, and `awardPot`.
  - The core state machine only calls these hooks.
  - A test registers a Pineapple-style discard variant and proves it works without any core change.
  - Pot-limit max-raise is already supported.
- **Min-raise:** a raise must be at least as large as the last full bet or raise on the street. An all-in for less than a full raise doesn't re-open betting to players who already acted (tracked with `raiseLevel`).
- **Uncalled bets** are returned to the bettor, but never to a player who folded (dead money stays in the pot).
- **Button and blinds:**
  - The button moves to the next seated, active player. There are no dead-button or missed-blind rules: new players are dealt in immediately. Simple, and fine for friends.
  - Heads-up: the button posts the small blind, acts first preflop and last postflop.
  - A short-stacked blind posts all-in, and the call amount stays the full big blind.
- **Showdown:** every player still in the hand shows. Hands that end by folds reveal nothing.
- **Odd chips** are dealt one at a time to winners in clockwise order starting left of the button.

## Game modes (added)
- **Pineapple** (`variants/pineapple.ts`): 5 hole cards; a discard phase runs on a new `dealt:<street>` hook, i.e. right after the flop, turn and river cards fall and *before* that street's betting. All-in players still discard. Showdown is plain Hold'em with the last 2. Timeout discard keeps the best made Hold'em hand.
- **3 Lines** (`variants/threeLines.ts`): 6 hole cards, split into 3 lines in an `arrange` phase before preflop betting (30s). The payload is the 6 cards in line order. Three boards; **no burn cards** (new `burn: false` variant option) because 6 × 6 + 3 × 5 = 51 cards. Each line is Hold'em on its own board. Line points are counted in 60ths so 2–6-way ties split exactly; most points takes the pot, equal points split it. Side pots are scored per pot among their eligible players.
- **Decision phases are simultaneous** with one shared clock per phase (not per player); whoever hasn't chosen when it runs out gets the auto choice. Submitting doesn't restart the clock. Decision timeouts don't count towards being sat out.
- Every table has one fixed mode. Permanent public tables: Hold'em at all three stakes, Pineapple and 3 Lines at 10/20 and 50/100.
- `hands.variant` column records the mode; multi-board hands store all boards flattened.

## Server
- **Socket.IO with an ack on every intent.** Every payload is validated with zod, and each socket is rate-limited with a token bucket (chat has its own, stricter bucket).
- **Personalised snapshots:** each client gets a full `table:state` snapshot built by `toView(hand, seat)`, which strips the deck and other players' hidden cards. That's simpler and more robust than event diffs, and it makes reconnects trivial. Animations are driven by state changes on the client, so there's no separate event stream.
- **Timers:**
  - 20s to act, then auto-check or fold. Two timeouts in a row sit the player out.
  - The countdown is sent as "ms left", not a timestamp, to avoid clock skew.
  - The next hand starts 4s after a hand ends, **plus 2s after a showdown** so people can read the result.
- **Disconnects:** after 60s of grace, the player is folded and sat out. After 5 more minutes away, they're stood up and their chips are returned.
- **Leaving mid-hand** folds you. Your seat and chips are released when the hand ends.
- **Sit out** takes effect from the next hand.
- **Busted players** (0 chips) are stood up automatically after the hand.
- **Rebuy:** stand up and sit again.
- **Tables:**
  - 3 permanent public tables (one per stake level).
  - Quick Play picks the fullest public table with a free seat you can afford, or creates a new one.
  - Empty extra public tables are removed after 2 minutes, private tables after 10.
- **Quick Play and new private tables auto-seat you** with the biggest buy-in you can afford (100 BB max).

## Frontend
- **No Supabase client and no global state library.** The app uses a tiny `useSyncExternalStore` store plus the socket.
- **Layout:**
  - The seat ring is rotated so your seat is always at the bottom centre.
  - Portrait screens get a vertical oval and landscape screens a horizontal one.
  - Opponents' cards sit beside their avatar so they don't collide with their bets.
- **Fonts:** Outfit (UI) and Cinzel (logo/titles) via `next/font/google`, which self-hosts them at build time, so there are no runtime requests to Google. (Changed from the system font stack for a more polished look.)
- **Sound:** synthesized with Web Audio (`lib/sound.ts`), driven by diffing table snapshots. No audio files. Mute is in the table menu.
- **Discard / line choices** are made by tapping the cards at your seat; the footer shows the timer, an Auto/Suggest button (the same helper the server uses on timeout) and Confirm. 3 Lines starts from the suggested split.
- **Without `NEXT_PUBLIC_SERVER_URL`,** the web app connects to `<same host>:4000`, so phones on the same Wi-Fi work with no config.

## Dev tools (not part of the product)
- `scripts/smoke.ts`: an automated 3-player end-to-end test.
- `scripts/bots.ts`: fills seats with bots for solo testing. Bots are never created by the server itself.
