// The dashboard's static side, written by build.js from the live
// registry: a page per listing at /<slug>/ (its banner beside it), the
// list of games inside index.html's #root for crawlers that run no
// JavaScript (React replaces it on load), the listings' ItemList JSON-LD,
// each listing's slug for the app (src/gamePage.ts), and sitemap.xml. A
// listing's page changes only with a new build.

import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { Footer } from "../src/components/Footer";
import { HeroText } from "../src/components/HeroText";
import { ArrowDown, ArrowRight, Bot, BrandMark } from "../src/components/Icons";
import { gameUrl, optToMaybe } from "../src/types";
import { CONTENT } from "./content";
import { readListings } from "./listings";
import type { Listing } from "./listings";

const SITE = "https://games.ic0.info";
const DEFAULT_COMPLEXITY = "Default";
const MAX_BOT_LINKS = 6;
const FONTS = [
  "InstrumentSerif-Regular.woff2",
  "InstrumentSerif-Italic.woff2",
  "Manrope-Variable.woff2",
];

export interface SiteFile {
  /// Relative to dist/.
  path: string;
  body: string | Uint8Array;
}

export async function buildSite(
  registry: string,
  indexHtml: string,
  reserved: Set<string>
): Promise<SiteFile[]> {
  const listings = (await readListings(registry, reserved)).sort((a, b) =>
    a.game.title.localeCompare(b.game.title)
  );
  const files: SiteFile[] = listings.flatMap((l) => [
    { path: `${l.slug}/index.html`, body: gamePage(l, listings) },
    ...(l.banner ? [{ path: `${l.slug}/banner.png`, body: l.banner }] : []),
  ]);
  files.push({ path: "index.html", body: fillIndex(indexHtml, listings) });
  files.push({ path: "sitemap.xml", body: sitemap(listings) });
  return files;
}

function idOf(l: Listing): string {
  return l.game.frontendCanisterId.toText();
}

function pageUrl(l: Listing): string {
  return `${SITE}/${l.slug}/`;
}

function ledeOf(l: Listing): string {
  return (
    CONTENT[idOf(l)]?.description ??
    (l.game.description.trim() ||
      `${l.game.title}, a game for two players, online.`)
  );
}

/// None for a game URL that does not parse; a bot link replaces the URL's
/// own fragment.
function botLinks(l: Listing): { href: string; label: string }[] {
  let url: URL;
  try {
    url = new URL(gameUrl(l.game));
  } catch {
    return [];
  }
  const named = l.bots.length > 1;
  return l.bots
    .flatMap((b) =>
      b.complexities.map((c) => {
        url.hash = `new&b=${encodeURIComponent(`${b.principal}:${c}`)}`;
        return {
          href: url.href,
          label:
            `Play ${named ? b.name : "a bot"}` +
            (c === DEFAULT_COMPLEXITY ? "" : `: ${c}`),
        };
      })
    )
    .slice(0, MAX_BOT_LINKS);
}

function jsonScript(type: string, data: unknown, id?: string): ReactNode {
  return (
    <script
      id={id}
      type={type}
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}

function jsonLd(data: unknown): ReactNode {
  return jsonScript("application/ld+json", data);
}

function Topbar() {
  return (
    <header className="topbar">
      <div className="wrap">
        <a className="brand" href="/">
          <BrandMark />
          <span className="brand-word">
            Duel<em>.</em>
          </span>
          <span className="brand-tag">Dashboard</span>
        </a>
        <nav className="nav">
          <a className="btn ghost" href="/#games">
            All games
          </a>
        </nav>
      </div>
    </header>
  );
}

function Directory({ listings }: { listings: Listing[] }) {
  return (
    <ul className="directory">
      {listings.map((l) => (
        <li key={l.slug}>
          <a href={`/${l.slug}/`}>
            <b>{l.game.title}</b>
            <span>{ledeOf(l)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function GamePage({ listing, all }: { listing: Listing; all: Listing[] }) {
  const { game, slug, banner } = listing;
  const content = CONTENT[idOf(listing)];
  const title = content?.title ?? `${game.title}: play online`;
  const lede = ledeOf(listing);
  const image = banner
    ? { url: `${SITE}/${slug}/banner.png`, width: 800, height: 400 }
    : { url: `${SITE}/og.jpg`, width: 1200, height: 630 };
  const developer = optToMaybe(game.developerDisplayName);
  const others = all.filter((l) => l !== listing);
  return (
    <html lang="en">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="theme-color" content="#09090b" />
        <title>{`${title} | Duel`}</title>
        <meta name="description" content={lede} />
        <link rel="canonical" href={pageUrl(listing)} />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Duel Dashboard" />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={lede} />
        <meta property="og:url" content={pageUrl(listing)} />
        <meta property="og:image" content={image.url} />
        <meta property="og:image:width" content={String(image.width)} />
        <meta property="og:image:height" content={String(image.height)} />
        <meta property="og:image:alt" content={`${game.title} banner`} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={title} />
        <meta name="twitter:description" content={lede} />
        <meta name="twitter:image" content={image.url} />
        {jsonLd({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "VideoGame",
              name: game.title,
              url: pageUrl(listing),
              description: lede,
              image: image.url,
              gamePlatform: "Web browser",
              playMode: "MultiPlayer",
              numberOfPlayers: { "@type": "QuantitativeValue", value: 2 },
              potentialAction: { "@type": "PlayAction", target: gameUrl(game) },
              isPartOf: { "@id": `${SITE}/#website` },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  name: "Duel Dashboard",
                  item: `${SITE}/`,
                },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: game.title,
                  item: pageUrl(listing),
                },
              ],
            },
          ],
        })}
        {FONTS.map((f) => (
          <link
            key={f}
            rel="preload"
            href={`/fonts/${f}`}
            as="font"
            type="font/woff2"
            crossOrigin=""
          />
        ))}
        <link rel="stylesheet" href="/style.css" />
      </head>
      <body>
        <div className="shell">
          <Topbar />
          <main>
            <section className="hero game-hero">
              <div className="hero-montage" aria-hidden="true">
                {banner && (
                  <div
                    className="slide on"
                    style={{ backgroundImage: `url(/${slug}/banner.png)` }}
                  />
                )}
              </div>
              <div className="hero-veil" aria-hidden="true" />
              <div className="wrap">
                <span className="eyebrow">
                  {developer
                    ? `Two-player game · by ${developer}`
                    : "Two-player game"}
                </span>
                <h1>{game.title}</h1>
                <p className="hero-lede">{lede}</p>
                <div className="hero-row">
                  <a className="btn primary" href={gameUrl(game)}>
                    Play now <ArrowRight />
                  </a>
                  {botLinks(listing).map((b) => (
                    <a key={b.href} className="btn" href={b.href}>
                      <Bot /> {b.label}
                    </a>
                  ))}
                </div>
              </div>
            </section>
            {content && (
              <section className="section wrap">
                <div className="section-head">
                  <h2>How to play</h2>
                </div>
                <ol className="rules">
                  {content.rules.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ol>
              </section>
            )}
            {others.length > 0 && (
              <section className="section wrap">
                <div className="section-head">
                  <h2>More games</h2>
                </div>
                <Directory listings={others} />
              </section>
            )}
          </main>
          <Footer />
        </div>
      </body>
    </html>
  );
}

function gamePage(listing: Listing, all: Listing[]): string {
  return (
    "<!doctype html>\n" +
    renderToStaticMarkup(<GamePage listing={listing} all={all} />)
  );
}

function IndexStatic({ listings }: { listings: Listing[] }) {
  return (
    <div className="shell">
      <Topbar />
      <section className="hero">
        <div className="hero-montage" aria-hidden="true" />
        <div className="hero-veil" aria-hidden="true" />
        <div className="wrap">
          <HeroText />
          <div className="hero-row">
            <a className="btn primary" href="#games">
              Browse games <ArrowDown />
            </a>
          </div>
        </div>
      </section>
      <section className="section wrap" id="games">
        <div className="section-head">
          <h2>
            All games<small>{listings.length}</small>
          </h2>
        </div>
        <Directory listings={listings} />
      </section>
      <Footer />
    </div>
  );
}

function replaceMarker(html: string, marker: string, by: string): string {
  const comment = `<!-- pages:${marker} -->`;
  if (!html.includes(comment)) throw new Error(`index.html has no ${comment}`);
  return html.replace(comment, () => by);
}

function fillIndex(html: string, listings: Listing[]): string {
  const list = renderToStaticMarkup(<IndexStatic listings={listings} />);
  const ld = renderToStaticMarkup(
    <>
      {jsonLd({
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: "Games",
        itemListElement: listings.map((l, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: l.game.title,
          url: pageUrl(l),
        })),
      })}
    </>
  );
  const slugs = renderToStaticMarkup(
    <>
      {jsonScript(
        "application/json",
        Object.fromEntries(
          listings.map((l) => [
            idOf(l),
            { slug: l.slug, createdAt: String(l.game.createdAt) },
          ])
        ),
        "game-pages"
      )}
    </>
  );
  let out = replaceMarker(html, "directory", list);
  out = replaceMarker(out, "jsonld", ld);
  return replaceMarker(out, "slugs", slugs);
}

function sitemap(listings: Listing[]): string {
  const day = (ns: bigint) =>
    new Date(Number(ns / 1_000_000n)).toISOString().slice(0, 10);
  const urls = [
    `  <url>\n    <loc>${SITE}/</loc>\n    <changefreq>daily</changefreq>\n  </url>`,
    ...listings.map(
      (l) =>
        `  <url>\n    <loc>${pageUrl(l)}</loc>\n    <lastmod>${day(l.game.updatedAt)}</lastmod>\n  </url>`
    ),
  ];
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.join("\n") +
    "\n</urlset>\n"
  );
}
