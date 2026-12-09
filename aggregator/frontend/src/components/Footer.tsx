// The site footer, on the dashboard and on every page pages/site.tsx
// writes; `children` follow its links.

import type { ReactNode } from "react";

import { BrandMark } from "./Icons";

export function Footer({ children }: { children?: ReactNode }) {
  return (
    <footer className="footer">
      <div className="wrap">
        <span className="brand">
          <BrandMark />
          <span className="brand-word">
            Duel<em>.</em>
          </span>
        </span>
        <nav>
          <a
            href="https://github.com/research-ag/duel-core"
            target="_blank"
            rel="noreferrer"
          >
            research-ag/duel-core
          </a>
          <a
            href="https://github.com/research-ag/duel-core/blob/main/skills/duel-game-core/SKILL.md"
            target="_blank"
            rel="noreferrer"
          >
            Build a game
          </a>
          <a
            href="https://internetcomputer.org"
            target="_blank"
            rel="noreferrer"
          >
            Internet Computer
          </a>
          {children}
        </nav>
      </div>
    </footer>
  );
}
