# aggregator: the game registry / landing page for this framework

A standalone product on this repo's Motoko/TypeScript tooling, not part
of either `duel-game-core` package and not a game on the engine:
Internet Identity login, a developer's editable display name, and a
public, filterable grid of registered games. Two canisters (`icp.yaml`,
Motoko backend, bundled static frontend), its own Candid interface, no
`transport.mo`.

## Backend

- **`src/Types.mo`**: `Profile`, `Game`/`GameView` (stored record vs.
  returned view, banner blob excluded), `GameInput`/`GameEdit`, `Err`.
- **`src/Png.mo`**: reads the PNG signature + `IHDR` to recover banner
  dimensions. Pure.
- **`src/Store.mo`**: every operation (`setDisplayName`,
  `registerGame`, `updateGame`, `deregisterGame`, `transferGame`, reads)
  over an explicit `State` (two `mo:core/Map`s). `now` is a parameter,
  no `Time`.
  - A game is keyed by its `frontendCanisterId` (its `GameId`), the
    only canister id a listing holds. Registering the same one twice is
    rejected, and an edit that changes it re-keys the game
    (`#gameAlreadyRegistered` if taken).
  - `deregisterGame` uses `updateGame`'s ownership gate (`#notOwner`)
    and removes the record and banner; it never touches the game's own
    canisters.
  - `transferGame(now, id, from, to)` hands a listing to another
    developer: `from` must be its developer (`#notOwner`), `to` not
    anonymous (`#anonymousDeveloper`).
- **`src/Main.mo`**: thin host actor. It owns the `Store.State`, reads
  `msg.caller`/`Time.now()` and forwards to `Store`.
  `transferGame(id, from, to)` is the one admin method: controllers
  only (`#notController`). Plain Candid methods are fine here, since
  independent developers never contend the way two seats at one table
  do. `mo:promtracker/mixins/http` serves `/metrics` (promtracker's
  system metrics, cycles included, plus a `games_registered` gauge), so
  the dashboard can show its own backend's balance in the footer.
  `getBannerRequirements` lets the frontend validate against the exact
  numbers `Store.mo` enforces.
- **`test/Store.test.mo`**: interpreter suite over `Png.dimensions` and
  every `Store.mo` entry point (anonymous rejection, validation,
  ownership on edit/deregister, re-keying on a frontend change,
  transfers, display-name resolution, deregistered games gone from
  every read path).
- **`icp.yaml`**: `src/Main.mo` as `backend` (built by `mops build`,
  from `mops.toml`'s `[canisters]`), `frontend/dist` as `frontend`.

## Frontend (`frontend/`)

React + TypeScript, esbuild.

**Plumbing.** `idl.ts` is a hand-written `IDL.InterfaceFactory` for
`Main.mo` (verify against `moc --idl` when the service changes).
`api.ts` builds the actor (`ic-env.ts` is a local copy of
`@research-ag/duel-game-core/ic-env.ts`'s logic). `hooks/useAuth.ts`
wraps `AuthClient` (login required for writes; browsing is anonymous)
and hands the login's identity to `wallet.ts`. It opens Internet
Identity as a popup window, not a tab (a hidden dashboard tab's
throttled timers miss the signer's 2 s heartbeat, which then closes
the login), and `Header.tsx` shows a failed login's error.
`hooks/useBanner.ts` fetches `getBanner` into a cached object URL
(`invalidateBanner` after a banner edit).

**The page.** `App.tsx` lays it out:

- `Header.tsx`: the sticky topbar. The logged-in developer's chip is
  `DisplayNameEditor.tsx`, a popover with the principal, to rename or
  log out, with a principal-derived `avatarStyle`; beside it, the cycle
  wallet's balance (`WalletChip`).
- `Hero.tsx`: the headline over a slow crossfade of the registered
  banners, paused under `prefers-reduced-motion`.
- `GameGrid.tsx`: search with a `/` shortcut, developer chips, skeleton
  cards while loading; then a footer.
- `GameCard.tsx`: a banner-led card whose body glows with a blurred
  copy of its own banner. An info icon button opens `GameInfoModal.tsx`,
  and owners also get Edit/Deregister (the deregister confirm is a
  `Modal`). A card shows the developer's display name with the
  principal shortened beside it.
- `Modal.tsx` is the one dialog shell (blurred backdrop, Escape/backdrop
  close, scroll lock). `CodeBlock.tsx` is shared by the guides and the
  info dialog (`wrap` for prose and for the wallet's and top-up page's
  commands, folded under Copy; `open`, an **Open in Claude Code**
  link beside Copy; `CopyId`, a principal with a copy button, in the
  info dialog's Developer row and the profile popover).
  `Icons.tsx` holds the inline SVG icons and the brand mark.

**The guides.** `Wizard.tsx` is the two-pane stepper every guide is
built on (`initialStep`, and `reachable` locking later steps).

- Every guide ends its "How it works" step in `WayPicker.tsx`, a choice
  between the ways of `cloudSession.ts`'s `Way` (generic over its keys,
  so `HostySetup` reuses it), and shows only that way's steps and
  prompt afterwards (later steps stay locked until one is picked). The
  ways: `"caffeine"` (caffeine.ai alone: its AI builds, its preview
  tests, its Go live hosts), `"hosty"` (hosty.live, from a Claude Code
  cloud session or an agent on the computer) and `"own"` (icp-cli on
  the computer, the user's own key and cycles, no hosty.live).
- `CloudSessionSetup.tsx` holds the shared steps:
  - `HostySetup`: the hosty.live connector once (`ConnectorSteps`),
    then one path picked for where the agent runs, each naming the
    desktop app's Code tab. "In the cloud" is `CloudSessionSetup`: one
    GitHub repository for all the user's work, and `ENV_SETUP_PROMPT`,
    the message that has a session create the claude.ai environment
    (network domains, setup script (`SETUP_SCRIPT`, the same as
    `cloud-session.md`'s), launcher variable) with its
    `create_environment` tool, the wildcard domains added by hand after
    its approval card. The same values for the dialog are collapsed
    behind "Or set up the environment by hand", then `TokenSetup` (the
    `hl_` token, `.mcp.json` and network secret for a plan without
    connectors) behind "No connectors on your Team/Enterprise plan?".
    "On your computer" is `LocalAgentSetup`.
  - `OwnSetup`.
  - For going live: `HostyCycles` (the three ways hosty.live's Cycles
    page tops up a balance), `DeploySessionNote` (what needs a deploy
    session, and checking its request code) and `IcpIdentitySteps` (an
    icp identity and cycles).
  - `OpenNote`, under each hosty.live prompt.
- `ENV_SETUP_PROMPT` and the three hosty.live prompts open in a new
  cloud session through `claudeCodeLink` (`claude.ai/code/new?q=`, the
  prompts with `environment=hosty.live`): the prompt in the message box,
  not sent, in a browser or in the Claude app on a phone (which takes no
  environment). The own and caffeine.ai ways have no link.
- The texts are in `cloudSession.ts`: `loadSkill`, the one paragraph
  every hosty.live prompt carries (load the skill by `SKILL_NAME` with
  the connector's `hosty_get_skill`, or one of its references for the
  task, and what to say when the `hosty_*` tools are missing; every
  other rule of that way lives in the skill, `cloud-session.md` and
  `going-live.md`), and `OWN_RULES`, the opening of the own way's
  prompts, which install the skill with `SKILL_INSTALL`. The caffeine.ai
  prompts send Caffeine's AI to one file of the skill's
  `references/caffeine/` by its raw GitHub address (`frontendPrompt.ts`'s
  `caffeineReference` over `CAFFEINE_DIR`; it has no connector), which
  names the others it needs, and stop it when one does not open or
  comes back cut off (its fetch returns about the first 10,000
  characters); they carry only what those files cannot know (the
  game's ids, what the user decides). `CloudSessionSetup.tsx`'s
  `CaffeineSetup` is that way's set-up step; Caffeine's prices are the
  `CAFFEINE_*` constants. Each prompt function takes the way.
- `TutorialWizard.tsx` ("Build a new game", all three ways) stands
  alone: how it works, the set-up, `gamePrompt.ts`'s prompt finished
  with the user's rules, trying it, going live and the register flow.
  In caffeine.ai the user plays the draft in its preview and goes live
  with Go live, then registers the live address. On hosty.live the
  skill builds, tests with `play-test.mjs`, shows the game on free
  cloud engine canisters and buys the mainnet ones, unlisted, when the
  user says it goes live; on the own way the prompt's own steps lead to
  a local address, then `icp deploy`.
- The other two guides are about one listed game, opened either from
  the header on step 0, `GamePicker.tsx` (every listing, each checked
  by `support.ts` and disabled with its reason when the guide can't be
  followed for it: no published backend, no `/semantics`, or, for a
  bot, no `list_bots`), or from `GameInfoModal.tsx`'s two actions
  already filled in for that game (`Target`: the listing plus its
  backend id).
  - `FrontendTutorialWizard.tsx` ("Make your own frontend") is written
    for a player with no ICP or coding background, all three ways,
    ending in the register flow. Its prompt step shows
    `frontendPrompt.ts`'s prompt for the way, filled with the game's
    title, URL and backend id. caffeine.ai tests in its preview on the
    live backend's code-protected tables and goes live with its own
    action; the page registers by its address. hosty.live tests against
    a local wasm copy with icp-cli and the play-test, then, in a cloud
    session, puts the page on a free cloud engine canister on the live
    backend's code-protected tables, and goes live in a canister paid
    by card. The own way tests on the
    local copy and goes live with `icp deploy frontend`.
  - `BotTutorialWizard.tsx` ("Build a bot", all three ways):
    `botPrompt.ts`'s prompt, then going live through hosty.live (the
    agent creates, installs and registers in one deploy session) or
    with icp-cli, each ending in the bot's own `register` call with the
    backend id filled in (a bot is never listed on this dashboard).
    Those two ways test against a local copy of the game; for a game
    whose module is not in hosty.live's store the bot is unit-tested
    only and tried as its bought canister on the live game before it
    registers (`bot-for-existing-game.md`, "Without the game's
    module"). In caffeine.ai the bot is an app of its own, tried as its
    live canister before it is registered (a draft's games would stay
    on the game's leaderboard, and a draft signs in under another
    principal):
    `register` takes only an owner principal written into its code
    (Caffeine's admin role goes to the first sign-in), which the user
    reads off the live page; then its try-out form seats it at an
    access-code table the user opened on the live game (its
    `#new&b=<bot>:<level>` links, which open a table anyone sees, are
    for players).
- The own prompts condense `../skills/duel-game-core/SKILL.md` with
  `references/going-live.md` (`gamePrompt.ts`),
  `references/frontend-for-existing-game.md` and
  `bot-for-existing-game.md`, which the hosty.live prompts hand the
  work to; the caffeine.ai prompts hand it to `references/caffeine/`'s
  `game.md`, `bot.md` and `frontend.md` (the frontend one keeps the own
  way's steps around it). Change each pair together.

**A listing's backend.** `GameInfoModal.tsx` (the card's info button)
shows a listing's details (with its page on this dashboard, from
`gamePage.ts`, once a full build has written one) and, one click
further, its backend:
`/metrics` and `/semantics` links, its Grafana dashboard, the semantics
text, every listed frontend playing the same backend, and its cycle
balance with a **Top up** page.

- `cycles.ts` is the balance side: one page-wide store
  (`useSyncExternalStore`) of frontend → backend and backend → a
  `Reading` (`cycles_balance` and `rts_memory_size`, read from the
  backend's `/metrics` through `canisterHttp.ts`'s `fetchText`). It
  reads once per page load (`trackGame`, started by `GameGrid.tsx` for
  every listing; a failed call is retried twice, then reads as `null`
  like a missing gauge) and again on demand (`refreshCycles`, which
  keeps a known reading over a failed read). A read the IC refuses with
  IC0207 (`outOfCycles`) reads as `"frozen"`: under its freezing
  reserve a canister refuses even queries.
  - `statusOf` turns a reading into `healthy`/`low`/`down`/`frozen`.
    Between the freezing reserve and the reserve plus what one message
    prepays, reads work and every update (a move) is refused, which
    nothing outside a canister's controllers can see. `stopPointOf`
    estimates that point from memory alone, from 007's numbers and the
    default 30-day reserve (`RESERVE_PER_GIB` + `PREPAID`, about 0.40
    TC at 256 MiB): under it `down` ("Likely down"), within
    `LOW_MARGIN` above it `low`. Reading it costs the backend nothing.
  - `CyclesBadge.tsx` shows it on every card, in the modal and in the
    footer (its hover text names it a backend's; `of="Bot"` in the
    wallet); a `down` or `frozen` card gets a red edge, a greyed banner
    and `DownLabel`. `GameGrid.tsx`'s `DownStrip` lists those games
    above the grid for every visitor, each opening its top-up page;
    the `Low on cycles` chip filters on anything not healthy, and the
    logged-in developer's `OwnerStrip` counts their own.
- `TopUp.tsx` is the modal's third page (`GameInfoModal`'s
  `initialPage` opens it directly): for a logged-in visitor, the cycle
  wallet's `WalletSend`; a whole-dollar amount (1 to 100; under 5
  CyclePay asks the payer to sign in) into a prefilled CyclePay
  checkout (`cyclepay.org/c/<backend>/<usd>`, anyone can pay), Cycle
  Express (`cycle.express/?to=<backend>`) and, for the game's
  developer, the canister's hosty.live page and the icp-cli command.
  After any of them it re-reads `/metrics` every 5 s for two minutes and
  shows what arrived (for a frozen backend, its first readable
  balance). The dashboard never holds a hosty.live token and never
  takes a payment itself; the TC-per-dollar figure is an estimate at a
  fixed XDR rate. A frontend canister's balance is not shown: an
  asset canister serves no `/metrics`.
- `wallet.ts` is the logged-in principal's cycle wallet: its account on
  the cycles ledger (`um5iw-…`, ICRC-1, TCYCLES), funded from outside
  (`icp cycles transfer`). The page calls the ledger with the login's
  own identity: `icrc1_balance_of`, and `withdraw` (`sendCycles`), which
  deposits into any canister for `LEDGER_FEE` (0.0001 TC), with
  `created_at_time` so the ledger refuses a repeat. Sends go one at a
  time; one whose call threw is resent unchanged (`isResend`, past the
  balance check) before any other. A `Duplicate` answer resolves as
  `taken`, not `sent` (a refunded delivery leaves the duplicate entry),
  and `TopUp.tsx` watches the balance to tell. `Wallet.tsx` holds
  `WalletChip`, `WalletModal` (the balance; one-click targets per game,
  "My games" then "Other games" in one list that takes the height left
  in a dialog sized to the screen, searchable by a game's name or any
  of its canister ids: backend, frontends, and the bots its `list_bots`
  names (`support.ts`'s `botsOf`, the call the guides' check shares),
  asked with each bot's `/metrics` balance once the game's group
  scrolls into view, or for every game while a search runs; or any
  canister id; the principal and the funding command, collapsed) and `WalletSend`, the amount and
  Send button both the dialog and `TopUp.tsx` use. The principal is
  the login's on this origin of the dashboard.
- `grafana.ts` asks the promtracker dashboard registry
  (`iu7kc-saaaa-aaaao-bbama-cai`, the openapi-scraper project) with
  `getDashboard`; with none yet, and only for a backend serving
  `/metrics`, it calls `requestRegisterDashboard` and asks once more
  after 12 s.
- Nothing about the backend is stored: `canisterHttp.ts` calls other
  canisters' `http_request` as an anonymous Candid query (no CORS, no
  cookie filtering), reading each frontend's
  `PUBLIC_CANISTER_ID:backend` from its asset canister's `ic_env`
  cookie, or, without one, a caffeine.ai app's `backend` from its
  `/duel.json` (a page for another app's game) or `backend_canister_id`
  from its `/env.json` (the app's own backend), cached per page load.

**Registering.** `GameFormModal.tsx` is the register/edit form. Its
frontend field also takes a caffeine.ai app's live address
(`https://<name>.caffeine.xyz`): `canisterHttp.ts`'s
`canisterOfCaffeineApp` reads the canister id from the
`x-ic-canister-id` header every IC boundary node exposes to any origin
(`_headers`' `connect-src` allows `https://*.caffeine.xyz` for it), and
an empty custom domain takes the address. Before calling the backend it
refuses a page, or a page whose cookie names a
backend, on hosty.live's cloud engine (`canisterHttp.ts`'s
`onCloudEngine`: the canister's subnet from a certified `read_state`
delegation against `CLOUD_ENGINE_SUBNETS`), with a message telling the
developer to buy mainnet canisters. The check is client-side only; an
unreadable canister passes to the backend's own checks. Dropping or
picking a banner opens `ImageCropper.tsx` (`react-easy-crop`), which
rasterizes to the exact `getBannerRequirements()` size and checks
`maxBytes` before calling the backend (`Store.mo` remains the real
gate).

**Style and site.** `style.css` is the whole design system (tokens at
`:root`, dark only). The display serif (Instrument Serif) and text face
(Manrope) are vendored as woff2 in `src/fonts/` and copied by
`build.js`, because `_headers`' CSP allows only same-origin fonts. The
live site is the Duel Dashboard at https://games.ic0.info/
(`.well-known/ic-domains`): `index.html` carries its canonical URL, Open
Graph/Twitter tags and JSON-LD (the site and its publisher). `og.jpg`
(1200×630, the reference games' banners behind the headline),
`favicon.svg`, `apple-touch-icon.png` and `robots.txt` are copied by
`build.js`, with `google53b100fa3de8c651.html`, the project owner's
Google Search Console verification: removing it ends the property's
verification, and every owner added to it loses access.

**Static pages (`pages/`).** A full `npm run build` (not `watch`)
bundles `pages/site.tsx` for Node and runs it against the live
registry, the mainnet backend in `../.icp/data/mappings/ic.ids.json`;
the build fails when the registry does not answer. A new or edited
listing gets its page with the frontend's next deploy.

- `listings.ts` reads every listing, its banner, and the bots its
  backend's `list_bots` names (the backend through `canisterHttp.ts`'s
  `readBackendOf`; outside a page `ic-env.ts`'s `deriveHost` answers
  `https://icp-api.io`). A backend without `list_bots` gives no bots;
  any other failure warns. A listing's slug comes from its title, oldest
  listing first: one already taken, or naming a file in `dist/`, adds
  the start of the listing's frontend canister id, then a number.
- `site.tsx` renders with `react-dom/server`, sharing
  `components/Footer.tsx`, `HeroText.tsx` and `Icons.tsx` with the app:
  - `/<slug>/index.html` and `banner.png` per listing: its own title,
    description, Open Graph tags and JSON-LD (`VideoGame`,
    `BreadcrumbList`); the hero over its banner with Play now and a
    `#new&b=<bot>:<complexity>` link per bot level (at most six); "How
    to play"; every other listing.
  - In `index.html`, at `<!-- pages:directory -->` inside `#root`, the
    topbar, the headline and the list of games for crawlers without
    JavaScript (React replaces it on load), at `<!-- pages:jsonld -->`
    an `ItemList` of the pages, and at `<!-- pages:slugs -->` each
    listing's slug and `createdAt` by frontend canister id
    (`#game-pages`), which `src/gamePage.ts` reads for the info dialog
    (no link once the id is registered again).
  - `sitemap.xml`: the dashboard and every page.
- `content.ts`: what a reference game's page says beyond its listing
  (title, description, the rules from its `SEMANTICS`), keyed by its
  frontend canister id.

## Toolchain

moc 2.2.4; `core` only, no `mo:base`. Frontend dependencies:
`@icp-sdk/core`, `@icp-sdk/auth`, `react`/`react-dom`,
`react-easy-crop`; `npm install --legacy-peer-deps` (`@icp-sdk/auth` 8
declares a peer range on `@icp-sdk/core@^5`); `allowScripts` permits
esbuild's postinstall.

## Build & test

```bash
cd aggregator
mops install
MOC=$(mops toolchain bin moc)
"$MOC" --check $(mops sources) src/Main.mo
"$MOC" -r $(mops sources) test/Store.test.mo

cd frontend
npm install --legacy-peer-deps
npm run build
npx tsc -p tsconfig.json
node --check dist/app.js
node check-setup-script.mjs   # SETUP_SCRIPT = cloud-session.md's script (CI)
```

`icp deploy` runs `npm run build` itself; `npm install` stays manual.
`npm run build` reads the mainnet registry (`pages/`), so it needs the
network.

## Conventions

House style per the root `CLAUDE.md`'s Motoko skills. Not covered by
`skills/duel-game-core` (that skill is about games on the engine).
