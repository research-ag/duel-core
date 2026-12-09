// Reads every listing from the live registry, with what its page needs
// from elsewhere: its banner, and the bots its backend's `list_bots`
// names. A game canister that does not answer costs its page only the
// bots; the registry not answering fails the build.

import { Actor, AgentError } from "@icp-sdk/core/agent";
import type { IDL } from "@icp-sdk/core/candid";
import type { Principal } from "@icp-sdk/core/principal";

import { getAgent, readBackendOf } from "../src/canisterHttp";
import { idlFactory } from "../src/idl";
import { optToMaybe } from "../src/types";
import type { AggregatorActor, GameView } from "../src/types";

export interface Bot {
  principal: string;
  name: string;
  complexities: string[];
}

export interface Listing {
  game: GameView;
  /// Its page is `/<slug>/`.
  slug: string;
  banner: Uint8Array | undefined;
  bots: Bot[];
}

const listBotsIdl: IDL.InterfaceFactory = ({ IDL }) =>
  IDL.Service({
    list_bots: IDL.Func(
      [],
      [
        IDL.Vec(
          IDL.Record({
            principal: IDL.Principal,
            name: IDL.Text,
            complexities: IDL.Vec(IDL.Record({ complexity: IDL.Text })),
          })
        ),
      ],
      ["query"]
    ),
  });

async function botsOf(frontend: string): Promise<Bot[]> {
  try {
    const backend = await readBackendOf(frontend);
    if (!backend) return [];
    const actor = Actor.createActor(listBotsIdl, {
      agent: await getAgent(),
      canisterId: backend,
    });
    const bots = (await actor.list_bots()) as {
      principal: Principal;
      name: string;
      complexities: { complexity: string }[];
    }[];
    return bots.map((b) => ({
      principal: b.principal.toText(),
      name: b.name,
      complexities: b.complexities.map((c) => c.complexity),
    }));
  } catch (err) {
    if (!noSuchMethod(err))
      console.warn(
        `pages: no bots for ${frontend}: ${String(err).split("\n")[0]}`
      );
    return [];
  }
}

/// Whether a call failed because the canister has no such method
/// (IC0536): a backend that takes no bots has no `list_bots`.
function noSuchMethod(err: unknown): boolean {
  if (!(err instanceof AgentError)) return false;
  const code = err.cause.code;
  return "rejectErrorCode" in code && code.rejectErrorCode === "IC0536";
}

function slugOf(title: string): string {
  return title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/// Each listing's slug from its title, oldest listing first. A slug
/// already taken, or naming a file in `reserved`, adds the start of the
/// listing's frontend canister id, then a number.
function assignSlugs(games: GameView[], reserved: Set<string>): string[] {
  const taken = new Set(reserved);
  const slugs = new Map<GameView, string>();
  const byAge = [...games].sort((a, b) =>
    a.createdAt === b.createdAt ? 0 : a.createdAt < b.createdAt ? -1 : 1
  );
  for (const g of byAge) {
    const id = g.frontendCanisterId.toText();
    const base = slugOf(g.title) || id;
    let slug = taken.has(base) ? `${base}-${id.slice(0, 5)}` : base;
    for (let n = 2; taken.has(slug); n++)
      slug = `${base}-${id.slice(0, 5)}-${n}`;
    taken.add(slug);
    slugs.set(g, slug);
  }
  return games.map((g) => slugs.get(g)!);
}

export async function readListings(
  registry: string,
  reserved: Set<string>
): Promise<Listing[]> {
  const actor = Actor.createActor(idlFactory, {
    agent: await getAgent(),
    canisterId: registry,
  }) as unknown as AggregatorActor;
  const games = await actor.listGames();
  const slugs = assignSlugs(games, reserved);
  return Promise.all(
    games.map(async (game, i) => {
      const [banner, bots] = await Promise.all([
        actor.getBanner(game.frontendCanisterId),
        botsOf(game.frontendCanisterId.toText()),
      ]);
      return {
        game,
        slug: slugs[i],
        banner: optToMaybe(banner),
        bots,
      };
    })
  );
}
