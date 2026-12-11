// A listing's page on this dashboard (pages/site.tsx). The last full
// build wrote every listing's slug into index.html by frontend canister
// id, with the listing's createdAt, so a listing registered (again, under
// the same id, included) or re-keyed since, and every listing under
// `npm run watch`, has none yet.

import type { GameView } from "./types";

const pages: Partial<Record<string, { slug: string; createdAt: string }>> =
  (() => {
    try {
      return JSON.parse(
        document.getElementById("game-pages")?.textContent ?? "{}"
      );
    } catch {
      return {};
    }
  })();

export function gamePageOf(game: GameView): string | undefined {
  const page = pages[game.frontendCanisterId.toText()];
  return page?.createdAt === String(game.createdAt)
    ? new URL(`/${page.slug}/`, location.origin).href
    : undefined;
}
