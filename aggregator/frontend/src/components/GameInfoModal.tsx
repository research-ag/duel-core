// A listing's details, opened from the card's info button. The backend
// is never stored here: it is read live from the frontend's `ic_env`
// cookie (canisterHttp.ts), so a frontend that relinks shows its new
// backend on the next page load. The backend view lists every listed
// frontend whose cookie names the same backend, by asking each of them.

import { useEffect, useState } from "react";

import { backendOf, rawUrl, semanticsOf, serves } from "../canisterHttp";
import type { Reading } from "../cycles";
import {
  STATUS_WORD,
  statusNote,
  statusOf,
  trackGame,
  useCycleStore,
} from "../cycles";
import { gamePageOf } from "../gamePage";
import { grafanaUrlOf } from "../grafana";
import { useSupport } from "../hooks/useSupport";
import type { Purpose } from "../support";
import { blocker } from "../support";
import type { GameView, Target } from "../types";
import { gameUrl, optToMaybe } from "../types";
import { CodeBlock, CopyId } from "./CodeBlock";
import { CyclesBadge } from "./CyclesBadge";
import { ArrowRight, Bot, Brush } from "./Icons";
import { Modal } from "./Modal";
import { TopUp } from "./TopUp";

/// `undefined` while the lookup runs, `null` when there is no answer.
type Lookup<T> = T | null | undefined;

/// Which page of the modal is open.
export type Page = "frontend" | "backend" | "topup";

export function GameInfoModal({
  game,
  games,
  isOwner,
  initialPage = "frontend",
  onClose,
  onGuide,
}: {
  game: GameView;
  games: GameView[];
  isOwner: boolean;
  initialPage?: Page;
  onClose: () => void;
  onGuide: (purpose: Purpose, target: Target) => void;
}) {
  const [backend, setBackend] = useState<Lookup<string>>(undefined);
  const [page, setPage] = useState<Page>(initialPage);
  const store = useCycleStore();
  const reading = backend ? store.readings.get(backend) : undefined;

  useEffect(() => trackGame(game), [game]);

  useEffect(() => {
    let cancelled = false;
    void backendOf(game.frontendCanisterId).then((id) => {
      if (!cancelled) setBackend(id ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [game]);

  return (
    <Modal onClose={onClose} className="info-modal">
      {page === "topup" && backend ? (
        <>
          <button
            type="button"
            className="info-back"
            onClick={() => setPage("frontend")}
          >
            ← {game.title}
          </button>
          <TopUp backend={backend} reading={reading} isOwner={isOwner} />
        </>
      ) : page === "backend" && backend ? (
        <BackendInfo
          backend={backend}
          reading={reading}
          game={game}
          games={games}
          onBack={() => setPage("frontend")}
          onTopUp={() => setPage("topup")}
        />
      ) : (
        <FrontendInfo
          game={game}
          backend={backend}
          reading={reading}
          onBackend={() => setPage("backend")}
          onTopUp={() => setPage("topup")}
          onGuide={onGuide}
        />
      )}
    </Modal>
  );
}

function FrontendInfo({
  game,
  backend,
  reading,
  onBackend,
  onTopUp,
  onGuide,
}: {
  game: GameView;
  backend: Lookup<string>;
  reading: Reading;
  onBackend: () => void;
  onTopUp: () => void;
  onGuide: (purpose: Purpose, target: Target) => void;
}) {
  const support = useSupport(game);
  const target = support?.backend
    ? { game, backend: support.backend }
    : undefined;
  const frontendBlocker = support && blocker(support, "frontend");
  const botBlocker = support && blocker(support, "bot");
  const developerName = optToMaybe(game.developerDisplayName);
  const gamePage = gamePageOf(game);
  return (
    <>
      <div className="modal-kicker">Frontend</div>
      <h2 className="modal-title">{game.title}</h2>
      <dl className="info-rows">
        <dt>Address</dt>
        <dd>
          <a href={gameUrl(game)} target="_blank" rel="noreferrer">
            {gameUrl(game)}
          </a>
        </dd>
        {gamePage && (
          <>
            <dt>Game page</dt>
            <dd>
              <a href={gamePage}>{gamePage}</a>
            </dd>
          </>
        )}
        <dt>Frontend canister</dt>
        <dd className="mono">{game.frontendCanisterId.toText()}</dd>
        <dt>Developer</dt>
        <dd>
          {developerName && <div>{developerName}</div>}
          <CopyId id={game.developer.toText()} />
        </dd>
        <dt>Backend canister</dt>
        <dd>
          {backend === undefined && (
            <span className="faint">Looking it up…</span>
          )}
          {backend === null && (
            <span className="faint">
              Not published: this frontend names no backend, neither in its
              ic_env cookie nor in a duel.json or env.json.
            </span>
          )}
          {backend && (
            <button
              type="button"
              className="info-link mono"
              onClick={onBackend}
            >
              {backend} <ArrowRight />
            </button>
          )}
        </dd>
        {backend && (
          <>
            <dt>Cycles</dt>
            <dd>
              <CyclesRow reading={reading} onTopUp={onTopUp} />
            </dd>
          </>
        )}
      </dl>
      <div className="modal-actions">
        {(support === undefined || botBlocker) && (
          <span className="note">
            {support === undefined
              ? "Checking what this game supports…"
              : (frontendBlocker ?? botBlocker)}
          </span>
        )}
        <button
          type="button"
          className="btn"
          disabled={!target || botBlocker !== undefined}
          onClick={() => target && onGuide("bot", target)}
        >
          <Bot />
          Build a bot
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={!target || frontendBlocker !== undefined}
          onClick={() => target && onGuide("frontend", target)}
        >
          <Brush />
          Make your own frontend
        </button>
      </div>
    </>
  );
}

/// The backend's balance with its status, what that means for moves,
/// and the way to the top-up page.
function CyclesRow({
  reading,
  onTopUp,
}: {
  reading: Reading;
  onTopUp: () => void;
}) {
  const status = statusOf(reading);
  return (
    <>
      <span className="cycles-row">
        {reading === undefined && <span className="faint">Reading…</span>}
        {reading === null && (
          <span className="faint">
            Not readable: no cycles_balance in /metrics.
          </span>
        )}
        {reading != null && status !== undefined && (
          <>
            <CyclesBadge reading={reading} />
            {reading !== "frozen" && (
              <span className={`status ${status}`}>{STATUS_WORD[status]}</span>
            )}
          </>
        )}
        <button type="button" className="info-link" onClick={onTopUp}>
          Top up <ArrowRight />
        </button>
      </span>
      {reading != null && <span className="cycles-note">{statusNote(reading)}</span>}
    </>
  );
}

function BackendInfo({
  backend,
  reading,
  game,
  games,
  onBack,
  onTopUp,
}: {
  backend: string;
  reading: Reading;
  game: GameView;
  games: GameView[];
  onBack: () => void;
  onTopUp: () => void;
}) {
  const [semantics, setSemantics] = useState<Lookup<string>>(undefined);
  const [metrics, setMetrics] = useState<boolean | undefined>(undefined);
  const [grafana, setGrafana] = useState<Lookup<string>>(undefined);
  const [players, setPlayers] = useState<GameView[] | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const hasMetrics = await serves(backend, "/metrics");
      if (cancelled) return;
      setMetrics(hasMetrics);
      const url = hasMetrics
        ? await grafanaUrlOf(backend).catch(() => undefined)
        : undefined;
      if (!cancelled) setGrafana(url ?? null);
    })();
    void semanticsOf(backend).then((text) => {
      if (!cancelled) setSemantics(text ?? null);
    });
    void Promise.all(games.map((g) => backendOf(g.frontendCanisterId))).then(
      (ids) => {
        if (!cancelled) setPlayers(games.filter((_, i) => ids[i] === backend));
      }
    );
    return () => {
      cancelled = true;
    };
  }, [backend, games]);

  return (
    <>
      <button type="button" className="info-back" onClick={onBack}>
        ← {game.title}
      </button>
      <div className="modal-kicker">Backend</div>
      <h2 className="modal-title mono info-id">{backend}</h2>
      <dl className="info-rows">
        <dt>Cycles</dt>
        <dd>
          <CyclesRow reading={reading} onTopUp={onTopUp} />
        </dd>
        <dt>Metrics</dt>
        <dd>
          {metrics === undefined && <span className="faint">Checking…</span>}
          {metrics === false && <span className="faint">Not served</span>}
          {metrics && (
            <a
              href={rawUrl(backend, "/metrics")}
              target="_blank"
              rel="noreferrer"
            >
              /metrics
            </a>
          )}
        </dd>
        <dt>Grafana</dt>
        <dd>
          {grafana === undefined && (
            <span className="faint">
              Looking it up (a new dashboard takes a few seconds)…
            </span>
          )}
          {grafana === null && (
            <span className="faint">
              {metrics
                ? "Not ready yet; reopen this in a minute."
                : "Needs /metrics."}
            </span>
          )}
          {grafana && (
            <a href={grafana} target="_blank" rel="noreferrer">
              Dashboard
            </a>
          )}
        </dd>
        <dt>Self-description</dt>
        <dd>
          {semantics === undefined && <span className="faint">Checking…</span>}
          {semantics === null && <span className="faint">Not served</span>}
          {semantics && (
            <a
              href={rawUrl(backend, "/semantics")}
              target="_blank"
              rel="noreferrer"
            >
              /semantics
            </a>
          )}
        </dd>
      </dl>

      <h3 className="info-heading">Frontends playing this backend</h3>
      {players === undefined && (
        <p className="faint">Asking {games.length} listed frontends…</p>
      )}
      {players && (
        <ul className="info-list">
          {players.map((g) => (
            <li key={g.frontendCanisterId.toText()}>
              <a href={gameUrl(g)} target="_blank" rel="noreferrer">
                {g.title}
              </a>
              {g.frontendCanisterId.compareTo(game.frontendCanisterId) ===
                "eq" && <span className="faint"> (this one)</span>}
            </li>
          ))}
        </ul>
      )}

      <h3 className="info-heading">Self-description</h3>
      {semantics === undefined && <p className="faint">Loading…</p>}
      {semantics === null && (
        <p className="faint">
          This backend serves no /semantics, so it is not a duel-game-core
          backend, or it predates self-description.
        </p>
      )}
      {semantics && <CodeBlock code={semantics} wrap />}
    </>
  );
}
