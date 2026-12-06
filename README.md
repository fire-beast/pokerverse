# ♠ PokerVerse

![PokerVerse table](docs/screenshots/table.png)

A real-time multiplayer poker platform built for playing with friends. PokerVerse supports three poker variants, private and public tables, guest accounts, and a server-authoritative game engine.

> **Play chips only.** PokerVerse does not support real-money gambling or chip purchases.

## Game modes

| Mode | How it works |
|---|---|
| **Texas Hold'em** | Each player receives two hole cards and shares five community cards. |
| **Pineapple** | Start with five hole cards and discard one after the flop before continuing with your best two. |
| **3 Lines** | Arrange six hole cards into three two-card lines. Three boards are dealt simultaneously; the player winning the most lines takes the pot. |

## Features

- **Real-time multiplayer:** Play with 2–6 players at a table.
- **Public and private tables:** Quick Play, public tables, or private rooms with a six-character code and invite link.
- **Guest accounts:** Join with a nickname and emoji; each guest starts with 10,000 play chips.
- **Poker mechanics:** No-Limit betting, side pots, all-in actions, and a 20-second action timer.
- **Reconnect protection:** Return to your seat after a temporary disconnect (up to 60 seconds).
- **Table experience:** Animated dealing, chip piles, win effects, chat, four felt colours, and an optional four-colour deck.
- **Fair information flow:** The server is authoritative; each browser receives only its own private hole cards.
- **Development bots and smoke tests:** Test tables locally without needing multiple people.

## Screenshots

| Sign-in | Lobby | On a phone |
|---|---|---|
| ![Sign-in](docs/screenshots/landing.png) | ![Lobby](docs/screenshots/lobby.png) | ![Phone](docs/screenshots/mobile.png) |

## Architecture

This is a pnpm monorepo:

| Path | Responsibility |
|---|---|
| apps/web | Next.js web application, styled with Tailwind CSS and animated with Framer Motion |
| apps/server | Node.js + Socket.IO real-time game server |
| packages/game-engine | Pure TypeScript poker rules and game logic, tested with Vitest |
| packages/shared | Shared event contracts, Zod schemas, and constants |
| supabase/migrations | PostgreSQL schema, row-level security, and atomic chip operations |

Tables are held in server memory. Local development uses a JSON-backed data store; production uses Supabase for persistent account and chip data.

## Run locally

### Requirements

- Node.js 20 or newer
- pnpm 9.12.3

Install dependencies and start the development servers:

```bash
pnpm install
pnpm test
pnpm dev
```

Open http://localhost:3000. The web app runs on port 3000 and the game server on port 4000.

No Supabase account or Docker setup is required for the local development flow; the server uses apps/server/data/dev-db.json.

### Test with multiple players

Each guest identity is stored in browser local storage. Use separate browser profiles (for example, a normal Chrome window, an Incognito window, and Firefox) to join the same private table as different players.

1. Start PokerVerse and create a private table.
2. Copy the invite link.
3. Open the link in another browser profile and join with a different guest nickname.
4. Seat at least two players to start a hand.

### Development bots

Fill a table with bots using:

```bash
pnpm --filter @pokerverse/server bots <TABLE_CODE> 3
```

Run the scripted end-to-end smoke test:

```bash
pnpm --filter @pokerverse/server smoke
```

The smoke test exercises the game modes and checks important properties such as hidden-card isolation and chip conservation. To run a single mode, set MODE=holdem, MODE=pineapple, or MODE=three-lines.

## Production deployment

PokerVerse is a full-stack, real-time application. **GitHub Pages alone cannot host it** because the Socket.IO game server and persistent database must run separately.

The repository includes a Render Blueprint in render.yaml. The deployment architecture is:

| Component | Service |
|---|---|
| Web application | Vercel (Next.js) |
| Real-time game server | Render (Node.js) |
| Persistent data | Supabase (PostgreSQL) |

### 1. Configure Supabase

1. Create a Supabase project.
2. Run the SQL migration in supabase/migrations/ using the Supabase SQL Editor (or link the project with the Supabase CLI and push migrations).
3. Copy the project URL and service-role/secret key.

Keep the service-role key private. It belongs only in the server environment, never in browser-side code or a committed file.

### 2. Deploy the game server

1. Create a new Blueprint in Render and select this repository.
2. Render reads render.yaml to configure the Node.js service.
3. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
4. Set WEB_ORIGIN to the deployed web app's origin.
5. Wait for deployment, then check the service's /health endpoint.

### 3. Deploy the web app

1. Import the repository into Vercel.
2. Set the project root directory to apps/web.
3. Add NEXT_PUBLIC_SERVER_URL with the deployed Render server URL.
4. Deploy the application.

### 4. Configure the allowed web origin

Set Render's WEB_ORIGIN to the exact Vercel deployment URL and redeploy the server. This keeps the server's browser-origin configuration aligned with the web app.

> Hosting providers and free-tier limits can change. Check their current plans and service behaviour before relying on a free deployment.

## Project notes

- See DECISIONS.md for the design and implementation decisions.
- See render.yaml for the server deployment blueprint.
- See .env.example for the environment variable names used by the project.

## Author

**Jeet Shah** · [chesswithjeet.com](https://chesswithjeet.com) · [GitHub](https://github.com/fire-beast) · [LinkedIn](https://www.linkedin.com/in/jeet-shah-79565b454)

---

Built for good games, good company, and better poker nights. ♠
