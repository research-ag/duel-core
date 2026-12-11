// A listing's page on this dashboard (pages/site.tsx). The last full
// build wrote every listing's slug into index.html by frontend canister
// id, so a listing registered or re-keyed since, and every listing under
// `npm run watch`, has none yet.

import type { GameView } from "./types";

const slugs: Record<string, string> = (() => {
  try {
    return JSON.parse(
      document.getElementById("game-pages")?.textContent ?? "{}"
    );
  } catch {
    return {};
  }
})();

export function gamePageOf(game: GameView): string | undefined {
  const slug = slugs[game.frontendCanisterId.toText()];
  return slug ? new URL(`/${slug}/`, location.origin).href : undefined;
}
