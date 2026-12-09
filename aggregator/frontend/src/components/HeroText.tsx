// The landing headline: Hero.tsx's, and the static copy pages/site.tsx
// writes into index.html for crawlers that run no JavaScript.

export function HeroText() {
  return (
    <>
      <span className="eyebrow">Two players · one table · on-chain</span>
      <h1>
        Pick your <em>duel.</em>
      </h1>
      <p className="hero-lede">
        Head-to-head games built on the Duel framework and running entirely on
        the Internet Computer. Open a table, send the link, play — or build a
        game of your own and list it here.
      </p>
    </>
  );
}
