# duel-game-core: generic 2-player session engine + client

Two rules-agnostic packages, `duel-game-core` on mops and
`@research-ag/duel-game-core` on npm, for 2-player games on the
Internet Computer. A game is either `#simultaneous` (both seats act
every round) or `#turnBased` (the rules say whose action comes next,
one or several per turn), chosen by the
`Mode` tag on its `Spec`. Neither package knows any particular game.

Read [`DESIGN.md`](DESIGN.md) first: the overall design with diagrams
(identity, revs, the query/update split, keep-alive, bots, data vs
behaviour).

- **`backend/`**: the Motoko mops package. `src/types.mo` defines the
  shared type surface (`Spec<S, M, V, O>`, `Seat`, `PlayerId`, `Phase`,
  `TableView`, `Err`, `Res`, `Table`, `Registry`, `Rng`, ...),
  re-exported by `src/lib.mo` (`mo:duel-game-core`). A game supplies
  four types (`S` state, `M` action, `V` what one seat sees (`view`),
  `O` a table's options) and pure functions tagged
  `#turnBased { checkOptions; init; toMove; move; view }` or
  `#simultaneous { checkOptions; init; validate; resolve; view }`.
  Modules, each on its own import subpath:
  - `rng.mo`: the framework's random-number generator (`mo:prng`
    SFC64), one per canister in the stable data, seeded from `Time.now()`
    and handed to `init`/`move`/`resolve`.
  - `table.mo`: the single-table primitive: `Table.new` plus
    `join`/`submit`/`rematch`/`leave`/`reset`/`claimWin`/`ackEnded`/
    `status`/`sweep`. Every `Table` carries a stable `rev`. A `#code`
    table is an invite: its staging waits `INVITE_WAIT_NS` (30 min)
    without its creator, and its game gives each seat's first move
    `INVITE_GRACE_NS` (10 min) more on both clocks (`gameClaimNs`/
    `gameIdleNs`; every check on an `#active` phase goes through them).
  - `registry.mo`: the multi-table router built on it: `Registry.new`,
    `createTable`/`createTableReserving`/`listTables`/`joinTable`/
    `peekNextTableId`, the table-scoped operations (`submit`/`rematch`/
    `leave`/`reset`/`claimWin`/`ackEnded`/`view`, each naming its table
    by id), `tablesOf(player)` (read off the tables, never stored),
    `MAX_TABLES_PER_PLAYER` (3, `#tooManyTables`; a `cp:` player
    `MAX_TABLES_PER_CANISTER_PLAYER`, 25), `sweep`,
    `setTimeouts` (every host calls it on the line after the
    declaration: a stable `duel` skips `Transport.new` on upgrade), and
    the optional `attachMetrics(pt)` (`mo:promtracker`). Tables are
    `#open` or `#code`-protected and carry typed `options : O` picked by
    their creator, checked by the game's `checkOptions` (`#badOptions`)
    and read by its `init`. No game logic is reimplemented here.
  - `transport.mo`: MANDATORY, the only client interface.
    - A player is the caller's principal (`playerOf`; anonymous is
      `#unauthorized`); no method takes a session id.
    - Data: `Transport.Duel<S, M, O>` (`new()`: the registry,
      `lobbyRev`, presence, the `rng`), a plain stable record.
      Behaviour: module functions called `duel.f(env, …)`, where
      `Transport.Env<S, M, V, O>` (a `transient let` in the host)
      carries the only function values (the `Spec`, the game's
      `callBot`, a `#elo`/`#best` rating) and the sweep timer
      (`sweeper = Transport.sweeper()`).
    - Reading is by query only: `duel_lobby(rev)` (open tables +
      `yours`) and `duel_table(tableId, rev)` (the caller's
      `TableView<V>`, built through the game's `view`). Each answers
      `#unchanged` while the lobby's or table's `rev` is current;
      nothing is stored per reader.
    - Mutations: `duel_submit` replies with the table's fresh view;
      `duel_create_table`/`join_table`/`rematch`/`leave`/`reset`/
      `claim_win`/`ack_ended` reply with an `Ack` (table + `rev`) and
      the client polls the table. After every mutation the transport
      bumps revs, scores a fresh debrief and settles canister players.
    - Presence only keeps a waiting table open (`duel_keep_alive` every
      `KEEP_ALIVE_SECS` 20; `sweep` every `SWEEP_SECS` 30;
      `PRESENCE_TTL_NS` 60 s; a `#code` table also waits out
      `INVITE_WAIT_NS`); silence never ends a game.
    - The sweep timer runs only while a table or a presence entry
      exists: `Transport.wake` (after every update that records
      presence, rejected mutations included, and from the mixin at
      install/upgrade; never from a query) starts it, the sweep that
      leaves neither cancels it. An idle canister schedules no sweeps.
      `wake` also replaces a timer that has not swept for
      `SWEEP_STALLED_NS` (90 s; lost while out of cycles).
    - `transport_actor_mixin.mo` supplies every method naming none of
      the game's types
      (`include TransportActorMixin<system>(duel.lobby(env))`). A mixin
      cannot take type parameters, so the host declares
      `duel_create_table`/`duel_lobby`/`duel_submit`/`duel_table` itself
      as one-line pass-throughs.
  - `canister_players.mo`: OPTIONAL. Lets a canister take a seat as
    player `cp:<principal>:<complexity>` (`idForCanister`), derived from
    `msg.caller` so nothing is spoofable.
    - Data: `newStore()` (the bot directory, in-flight asks, tables
      settling inside a reply), passed in the `env` with the game's
      `BotIface.callBot` (continuation-passing, `<system>`).
    - The game canister calls the bot's `make_move` with a
      `MoveRequest<V, M>` (the bot's own view, never the hidden state)
      and treats the reply as the move. Silence, a trap, or a
      still-illegal move after one retry leaves the ordinary timeout
      machinery to act.
    - `settle(ctx, now, id)` asks a due seat, claims a win for an
      overdue WAITING seat, arms a timer for one not yet overdue, or
      acks a finished debrief once no live human partner is still
      deciding. A canister seat that became due inside another
      canister's reply is asked from a 0 s timer (bot-vs-bot plays one
      move per message).
    - Bot DISCOVERY: `registerBot`/`unregisterBot`/`listBots`/
      `rankedBots`, `leaderboardKey(p, complexity)` (= the player id).
  - `canister_players_actor_mixin.mo`:
    `include CanisterPlayersActorMixin(duel.canisterPlayers(env), bots.directory, ?leaderboard)`
    supplies the five `*_as_canister` methods (join/leave/ack_ended/
    claim_win/reset, each taking an explicit `tableId`) plus
    `register_bot(name, complexities)`/`unregister_bot()`/`list_bots()`.
    A bot never opens a table, and there is no `submit_as_canister` and
    no `rematch_as_canister`.
  - `http.mo`, `http_actor_mixin.mo`: MANDATORY.
    `include HttpActorMixin(routes)` supplies `http_request` over
    plain-text `(path, () -> Text)` routes; every host routes
    `/semantics` to its rules module's `SEMANTICS` text (`/metrics` and
    game data such as racing's `/track` ride the same list).
    `Http.respond` is the pure router. The module itself is never
    served by the canister; it lives in hosty.live's module store (rule
    15).
  - `leaderboard.mo`, `elo.mo`, `leaderboard_actor_mixin.mo`: OPTIONAL,
    game-agnostic. A top-N highest-first `Board`
    (`new(keep, defaultScore)`, `setScore`, `recordIfBetter`,
    `scoreOf`, `top`), the pure chess-ELO `update`, and
    `include LeaderboardActorMixin(board, n)` supplying
    `get_leaderboard`. The transport fills it on every fresh debrief,
    per `env.scoring.rating`: `#elo { k }` or a game's `#best pick`
    (`Debrief -> [(Seat, Int)]`, a score per seat it credits; a
    lower-is-better metric is converted first).

  See `backend/README.md` for the `Spec<S, M, V, O>` contract and full
  wiring.

- **`frontend/`**: the npm package (TypeScript in `src/`, ships
  compiled `dist/`), in three layers:
  - `client.js`, the headless client:
    `createDuelClient({ transport, session })` owns the transport, the
    current `Status`, the one call in flight, error lifetime, the
    identity lock, and the stale-view resync, and publishes immutable
    `ClientState` snapshots; no DOM, no HTML. Its pure `withLocalMove`
    overlays a pending submit through the optional
    `GamePlugin.applyLocal`, so every UI shows the player's own move
    before the reply. Links are its pure `parseLink`/`linkFragment`
    (`#t=<table>&c=<code>` takes that table's free seat;
    `#new[&o=<option key>][&s=p2][&b=<bot>:<complexity>]` opens a table,
    optionally with a bot), `inviteLinkOf`, `randomCode` and
    `followLink(client, link, opts)`.
  - `render.js`, the default UI: one pure `view -> HTML` function per
    generic screen (lobby/staging/rematch/busy/debrief/...), collected
    in `defaultScreens`, plus `renderLeaderboard`/`renderBotList`/
    `renderSeatChoice`, which a game mounts itself. `bots.js` mounts
    those as the default 🏆 and 🤖 overlays (`mountLeaderboard`,
    `mountBotChallenge`) over the headless `createBotInviter` (seats a
    bot through its `play`, re-invites it on a rematch), which a custom
    UI uses alone.
  - `app.js`, the default shell:
    `start({ plugin, transport, session, screens?, confirm?, promptCode? })`
    binds client to screens in `#screen` (delegated clicks, spinner,
    countdowns, header controls, error banner, overlays, the invite
    table's share button) and returns the client. It follows the page's
    link (`watchLinks`, on load and on `hashchange`); one naming a bot
    is `mountBotChallenge`'s. `takeLink`/`linkUrl`/`shareLink`/
    `shareFromButton` are exported for custom UIs.

  Also session identity (an anonymous keypair per browser in
  `localStorage`; `regenerate` gives one tab its own in
  `sessionStorage`); the `DuelTransport` client (`transport.js`:
  follows the lobby or one table by query, a 500 ms poll with a 3 s
  per-poll timeout, and composes the `Status`; serialized update calls;
  `duel_keep_alive` every 20 s while waiting at a table); and Candid IDL
  scaffolding (`idl.js`, which also declares
  `get_leaderboard`/`register_bot`/`unregister_bot`/`list_bots`
  unconditionally, and `buildBotPlayIdlFactory` for calling a
  discovered bot's `play`). `module-store.js` is standalone:
  `fetchGameModule(id)` reads the certified `module_hash`, downloads
  `https://api.hosty.live/modules/<hash>`, and rejects a missing module
  or a body whose SHA-256 differs. See `frontend/README.md` for the
  `GamePlugin` contract, "Replacing screens", and "The headless client".

- **`backend/test/*.test.mo`**: interpreter suites (`mops test`
  discovers the `.test.mo` suffix only). `Engine`/`Lifecycle` cover
  `table.mo`; `Lobby`/`LobbyLifecycle` cover `registry.mo` (including
  `createTableReserving`, the table cap); `Alternating` covers
  `#turnBased` mode (and an invite table's first-move grace);
  `Transport` drives a real `Duel` (revs,
  `#unchanged`, `yours`, the cap, keep-alive through a sweep, the
  sweep timer starting, stopping, and replaced when stalled);
  `CanisterPlayers` covers `canister_players.mo` with a hand-built
  context whose fan-out settles and whose timers are only recorded (the
  interpreter has none);
  `Leaderboard`/`Elo`/`Http`/`Rng` cover their modules directly. `FakeGame.mo`/
  `FakeTurnGame.mo` are throwaway specs for these suites.
- **`backend/bench/engine.bench.mo`**: `mops bench`, engine overhead
  only.

`examples/` holds reference games, each a pure rules module + thin host
actor + `GamePlugin` frontend + deploy config, with its own `CLAUDE.md`:

- `#simultaneous`: `007`, `racing`, `rock-paper-scissors`.
  `#turnBased`: `checkers`, `tic-tac-toe`, `ultimate-tic-tac-toe`,
  `chopsticks`, `dots-and-boxes`.
- Follow-up moves: `dots-and-boxes` (a closed box draws again). One
  `Action` is the whole turn, built locally by its plugin and sent in
  one submit.
- Table options: `rock-paper-scissors`
  (`Options = { variant; winsNeeded }`, gated in `validate`, bounded by
  `checkOptions`) and `chopsticks` (`Options = Variant`, branching in
  `validate` and `resolve`).
- Custom UI: `007` and `chopsticks` (every screen their own, over
  `client.js` alone; `chopsticks` is a port of an existing app's design,
  with an opponent-move replay and a client-side move history).
  `rock-paper-scissors` replaces one screen through `start({ screens })`.
- Every example but `racing` (whose 3D scene is its own) keeps the
  opponent's last move visible, debrief included, and implements
  `applyLocal`.
- Each example's `frontend/src/index.html` names its live frontend
  (`https://<frontend-id>.icp0.io/`, from
  `.icp/data/mappings/ic.ids.json`) in its canonical, Open Graph and
  JSON-LD tags, beside `og.jpg` (its dashboard banner), `robots.txt` and
  `sitemap.xml`; a new frontend canister id updates all four, and the
  key of the example's entry in `aggregator/frontend/pages/content.ts`
  (its page on the dashboard), whose rules follow its `SEMANTICS`.
- All ship a `bot/` canister player, serving promtracker's system
  metrics at `/metrics` as every bot does; `007` (`["Easy", "Medium"]`),
  `tic-tac-toe` (`["Easy", "Hard"]`) and `chopsticks`
  (`["Bunny", "Fox", "Bear"]`) are the multi-complexity references.

A real game lives in its own repo with the same layout; start from
`skills/duel-game-core/SKILL.md`.

`aggregator/` is a separate product (Internet Identity login, developer
profiles, a public registry of games) built on the same tooling, not a
game on the engine. See `aggregator/CLAUDE.md`.

## Toolchain

- moc **2.2.4** (`[toolchain]` in `backend/mops.toml`,
  `aggregator/mops.toml`, every example and the skill's
  `mops.toml.template`) type-checks and tests everything in this repo,
  `mixin` declarations included. The package itself needs moc 2.0.0 or
  later (`[requirements]` in `backend/mops.toml`): no import that only
  feeds dot notation may be dropped while 2.0.0 still needs it.
- Engine code is `mo:core` only, never `mo:base`. `types.mo`/
  `registry.mo` import `promtracker` (opt-in wiring, always-compiled
  dependency) and `rng.mo` imports `prng`; nothing else has a
  third-party dependency.
  Any new module needs the same "why not in lib.mo" scrutiny before
  growing a dependency.
- `bench-helper`, `pocket-ic`, `wasm-opt` are dev-only, for `mops bench`.
- Frontend: `app.js`, `render.js`, `idl.js`, `ic-env.js` have zero npm
  dependencies. `transport.js` depends on `@icp-sdk/core/candid`;
  `identity.js` on `@icp-sdk/auth` + `@icp-sdk/core/identity`;
  `anon-identity.js` on `@icp-sdk/core/identity` only; `bots.js` and
  `module-store.js` on `@icp-sdk/core/agent` + `/principal`. Nothing
  else may grow a dependency.

## Build & test

```bash
cd backend
mops install
moc --check $(mops sources) src/lib.mo
mops test                  # all suites; "ALL ... CHECKS PASSED", any trap = fail
mops test Engine           # filter is a path substring
mops bench
```

```bash
cd frontend && npm install && npm run build && npm test
(for f in app client render idl ic-env transport identity anon-identity bots module-store; do
  node --check "dist/$f.js" || exit 1   # one file per call: node checks only its first argument
done)
```

### After touching anything under `frontend/`: refresh every example

`frontend/dist/` is gitignored and produced by `npm run build`. Each
example's `frontend/.npmrc` sets `install-links=true`, so
`@research-ag/duel-game-core` is COPIED into its `node_modules`, and npm
treats a `file:` dependency as up to date whenever the version matches:
a plain `npm install` after editing `frontend/` silently keeps stale code. The
examples' `allowScripts` gate also blocks the package's `prepare`
script, so nothing rebuilds `dist/` for you. Do this every time,
unprompted:

```bash
cd frontend && npm run build && cd ..
for ex in examples/*/frontend; do
  target="$ex/node_modules/@research-ag/duel-game-core"
  rsync -a --delete frontend/dist/ "$target/dist/"
  cp frontend/package.json frontend/style.css frontend/README.md "$target/"
  (cd "$ex" && npm run build)
done
```

If `frontend/package.json`'s `dependencies` changed, the copy is not
enough: wipe and reinstall each example (`rm -rf node_modules
package-lock.json && npm install`; `racing` still needs
`--legacy-peer-deps` for its own `rxjs` pin); a stale lockfile
entry otherwise makes npm skip the new sub-dependencies. Verify with
`ls node_modules/<new package>`.

`./deploy_examples.sh` builds `frontend/`, reinstalls each example, and
deploys all of them to the IC.

## Architecture rules (violating these reintroduces shipped bugs)

1. **All data is stable; function values are never stored.** Data lives
   in plain records declared as actor fields (`Transport.Duel`,
   `CanisterPlayers.Store`, `Leaderboard.Board`, promtracker's
   `Tracker`). Function values (the `Spec`, `callBot`, a `#best`
   rating) and the sweep timer's state live in the
   `transient let env : Transport.Env<…>`, rebuilt
   on every upgrade and passed to every `duel.f(env, …)` call; engine
   entry points take `spec` as a parameter. No class anywhere in the
   engine.
2. **The engine owns time.** `now : Int` (ns) is a parameter everywhere;
   `lib.mo`/`types.mo`/`table.mo`/`registry.mo` never import `Time`.
   `transport.mo`, `canister_players.mo`, and the mixins play
   the host's role and call `Time.now()` themselves.
3. **Rules stay pure.** `init`/`validate`/`resolve`/`move`/`view` build
   new records, never mutate; randomness only from the `rng` handed in.
4. **The rules are the only legality gate**: `move` in `#turnBased`,
   `validate` for each seat in `#simultaneous`, `checkOptions` for a
   table's options; a client's disabled buttons are cosmetic.
   `toMove` alone decides whose action is next; the engine never
   assumes alternation.
5. **Every phase carries a timestamp** (`since`/`lastActivity`) so idle
   eviction works from any phase.
6. **Rematch is create-then-join.** A rematch stages the SAME table with
   `reservedFor = partner` (or unreserved if the partner already acked
   the debrief); the partner's `rematch`/`join` matches that staging;
   `leave` while reserved declines it. Actor serialization makes
   simultaneous clicks race-free. Never replace with flag-and-poll.
7. **No silent endings.** `leave` from a live game gives both a shared
   `#aborted` debrief; `claimWin` (after `claimTimeoutNs`, plus
   `INVITE_GRACE_NS` before a `#code` table's first moves, never
   automatic, only the WAITING seat) gives `#claimed`; an idle takeover
   records the evicted players in `lastEnded` so their view shows
   `#endedByOther` until acked (a takeover of an expired debrief
   pre-acks them). `Table.pruneEnded` drops a notice nobody will ever
   ack, since `gcIfQuiesced` refuses to drop a table with an outstanding
   notice.
8. **Reads are pure queries with nothing per reader.** `duel_lobby`/
   `duel_table` answer from the lobby's / table's `rev`; a view is
   side-effect-free, and lazy idle resets happen only in mutating calls.
   Every mutation of a table bumps its `rev` (the `Duel`'s fan-out, and
   the sweep for what it changes); every lobby method bumps the lobby's.
9. **Pending moves and hidden state are hidden by construction**: a
   view exposes only Booleans about the opponent's pending move, and the
   game's `view(s, seat, over)` is the only way a state reaches a client
   or a bot.
10. **The frontend never assumes an agent-loading strategy.** `start()`
    and `createDuelClient()` take a required `transport` (the polling
    link from `connectTransport()`) and a required `session` built by
    the game; they import no agent, no CDN, and know no other transport.
11. **`transport.mo` is the sole mutation entry point and reimplements no game
    logic.** Every request dispatches to `Registry`'s operations; none
    is also a plain Candid method. The `*_as_canister` methods are the
    one deliberate exception, acting only as the caller's own `cp:`
    player, and `submit` is never exposed even there. A client sends
    one update at a time: two in-flight
    update calls have no ordering guarantee.
12. **Leave means left.** `status`/`join`/`rematch`/`tablesOf` use
    `activeDebriefSeat` so a player who acked their debrief stops being
    a participant even while the phase lingers for the partner; `leave`
    itself stays idempotent via plain `seatInDebrief`.
13. **`client.js` is headless and `render.js` is pure.** Neither touches
    `document`, storage, or timers other than the error TTL; every DOM
    concern lives in `app.js` or the game. Anything a game might want
    to redraw goes through `ClientState` or a `Screens` entry, never a
    private hook in `start()`.
14. **Timeouts are re-applied after the declaration.** Every actor field
    is stable (moc 2 actors are persistent by default), which makes
    `duel` stable, so `Transport.new()` (its registry starts at 90s/60s)
    runs on first install only; the next line is always
    `duel.registry.setTimeouts(...)` with the host's numbers, and the stored
    `Registry`/`Table` fields stay `var`. A `var` field inside a stable
    record is invariant across upgrades, so any
    further change to either stable type needs an explicit actor
    migration or a reinstall.

15. **Every backend's module is in hosty.live's module store, and it
    describes itself.** Clients fetch
    `https://api.hosty.live/modules/<module_hash>` by the canister's
    certified `module_hash` and always check the bytes' SHA-256 against
    it. A backend deployed through hosty.live is stored by hosty.live
    itself; one deployed with icp-cli carries the `icp.yaml` sync step
    `sh publish_wasm.sh backend` (the script sits next to `icp.yaml`,
    copied from the skill's template), which after every
    install/reinstall/upgrade on `ic` uploads the module the canister
    now runs to the store, naming the canister, which needs no token and
    has it verified against that canister. A game built in caffeine.ai
    is the one exception: Caffeine keeps its module, and third parties
    build from `/semantics` alone (`references/caffeine.md`).
    `snapshot_visibility` is
    never set to `public`, because a snapshot is the whole heap, access
    codes and pending moves included. Its host serves `Rules.SEMANTICS`
    at `/semantics`. That text, the `candid:service` metadata and the
    module are all a third party has to build a frontend or a bot
    (`skills/duel-game-core/references/frontend-for-existing-game.md`
    and `bot-for-existing-game.md`, which the aggregator's
    `frontendPrompt.ts`/`botPrompt.ts` condense); `Action` is described
    nowhere else. Any change to a game's `View`, `Action`, `Options` or
    rules updates its `SEMANTICS` in the same change. See
    `backend/README.md`, "Semantics over HTTP" and "Downloadable wasm".

## Skills (read before editing)

- `skills/duel-game-core/SKILL.md` (tracked, installable via
  `npx skills add research-ag/duel-core --skill duel-game-core`, or
  loaded by name through hosty.live's `hosty_get_skill { skill:
"duel-game-core" }`, the hosty.live prompts' way; hosty.live serves a
  copy it refreshes from this directory, so a change here reaches the
  connector only after hosty-live-api syncs it): building a game from a rules description:
  `Spec` design, templates, and `references/` for a Claude Code cloud
  session's setup (read first there: network access and the setup script
  that installs icp-cli and its local network launcher), canister bots,
  turn-based games, rich UIs, long-game testing, going live (hosty.live
  by MCP or web UI, or icp-cli and cycles, then the dashboard), a
  headless whole-game check (`play-test.mjs.template`), changing a live
  game (bot support, a leaderboard; the `check-upgrade.mjs.template`
  stable-compatibility check against the module the canister runs), a
  new frontend or a bot for an already-deployed game, and all of it in
  caffeine.ai (`references/caffeine.md`). The
  Host/app/index templates carry bot support and the leaderboard as
  commented lines marked BOTS/LEADERBOARD. Read it first for any
  game-building task, here or elsewhere.
- `.agents/skills/` (local, untracked): general Motoko playbooks:
  `motoko-general-style-guidelines` (2-space indent, 80 cols),
  `motoko-performance-optimizations` (never `Array.concat` in a loop;
  `table.mo`'s `pushAck` is fine because its list is bounded at 2),
  `motoko-compiler-warnings-fixes`, `motoko-core-code-improvements`
  (import order core / third-party / local; dot notation still needs the
  module imported), `motoko-dot-notation-migration`,
  `motoko-base-to-core-migration`, `motoko-doc-strings`, and the
  mops/CI/benchmark playbooks.

### Keeping `skills/` current

`skills/duel-game-core/` ships to third parties who read it cold.
Whenever a change touches anything it describes (an API, a `GamePlugin`
contract, a build command, a template shape, an example's structure),
update it in the same change, written as if fresh: no "used to",
"previously", "no longer", "deprecated", or any changelog voice. After
editing, re-read the whole affected file and its templates for
second-order staleness.

Caffeine's AI reads `references/caffeine/` over the web, and its fetch
returns only about the first 10,000 characters of a file. Every file
there, and every file of the skill they name (`references/caffeine.md`
lists them), stays under 8,000 characters (`rich-ui.md`, 8.4 KB, is the
one exception, still under the limit); check with `wc -c` after
editing one.

## Conventions

- Tests are plain interpreter scripts: `ok`/`expectErr` helpers +
  `Runtime.trap`. Extend in kind (`trap` lives in `Runtime`; `Debug`
  only has `print`).
- `msg`, not `label`, for text parameters (`label` is reserved).
- Touching engine semantics means updating the affected suites, both
  READMEs, `lib.mo`'s doc header, and `skills/`.
- Comments are sparse: no restating the code, no justifying imports,
  point to the README instead of duplicating it.
- Format with
  `npx -y prettier --plugin prettier-plugin-motoko --write '**/*.{mo,json,md}'`;
  CI checks it.
