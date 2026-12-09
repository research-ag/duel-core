// What a listing's page says beyond its registry entry, keyed by the
// listing's frontend canister id: the reference games in ../../../examples,
// each written from its rules module's SEMANTICS. A listing without an
// entry gets a page from its title, description and banner alone.

export interface Content {
  /// The `<title>`, before " | Duel".
  title: string;
  /// The meta description and the page's lede, in place of the
  /// registry's description.
  description: string;
  /// "How to play", one rule per item.
  rules: string[];
}

export const CONTENT: Record<string, Content> = {
  // examples/checkers
  "eag45-ayaaa-aaaac-qhela-cai": {
    title: "Checkers (English draughts): rules and free online play",
    description:
      "Play checkers online against a friend or a bot: English draughts on an 8×8 board, compulsory captures, free and with no sign-up.",
    rules: [
      "Black moves first. A man steps one square diagonally forward onto an empty dark square; a king steps one square diagonally in any direction.",
      "Capture by jumping an adjacent enemy piece onto the empty square beyond it. Men capture forward only, kings in any direction.",
      "Capturing is compulsory. You may pick any capture, not only the longest, but the jumping piece must go on while it can capture again.",
      "A man that ends its move on the far row becomes a king, never in the middle of a chain of jumps.",
      "You lose when you have no legal move on your turn, whether your pieces are all taken or all blocked. There are no draws.",
    ],
  },
  // examples/tic-tac-toe
  "umxxc-waaaa-aaaad-qmfya-cai": {
    title: "Tic-Tac-Toe (noughts and crosses): play online free",
    description:
      "Play Tic-Tac-Toe online against a friend or a bot, Easy or Hard. Noughts and crosses on a 3×3 grid, free and with no sign-up.",
    rules: [
      "X moves first, then the players take turns.",
      "On your turn, put your mark in any empty square.",
      "Three of your marks in a row, a column or a diagonal win.",
      "A full board with no line is a draw.",
    ],
  },
  // examples/ultimate-tic-tac-toe
  "lmbbd-cyaaa-aaaah-qu5sq-cai": {
    title: "Ultimate Tic-Tac-Toe: rules and free online play",
    description:
      "Play Ultimate Tic-Tac-Toe (super tic-tac-toe) online against a friend or a bot: nine boards in one, and every move picks the board your opponent plays next.",
    rules: [
      "The board is nine small tic-tac-toe boards in a 3×3 grid. X moves first.",
      "The square you play in a small board sends your opponent to the small board in the same position of the big grid.",
      "If that board is already decided, your opponent may play on any open board.",
      "Three in a row on a small board wins it. A full small board with no line is a tie, and it takes no more marks either way.",
      "Win three small boards in a row, a column or a diagonal to win the game. Every small board decided without such a line is a draw.",
    ],
  },
  // examples/chopsticks
  "wrhvn-yiaaa-aaaak-qzg3a-cai": {
    title: "Chopsticks hand game: rules and free online play",
    description:
      "Play Chopsticks, the finger-counting hand game, online against a friend or a bot (Bunny, Fox or Bear). Classic rules or the Instructables variant, free and with no sign-up.",
    rules: [
      "Each player starts with one finger up on each hand, and the players take turns.",
      "Attack: tap one of your hands on one of your opponent's. Their hand adds your hand's fingers; yours stays as it is.",
      "Classic rules: a hand that reaches five or more fingers is out. Instructables: counts wrap past five, so only exactly five puts a hand out.",
      "Split: instead of attacking, share your fingers anew between your two hands. Classic: at most four on a hand, and neither the hands you have nor the same two swapped. Instructables: only when one hand is out and the other even, into two equal hands.",
      "Put both of your opponent's hands out to win. There are no draws.",
    ],
  },
  // examples/rock-paper-scissors
  "gaiov-caaaa-aaaac-bga5q-cai": {
    title: "Rock Paper Scissors online: classic or with the well",
    description:
      "Play Rock Paper Scissors online against a friend or a bot, classic or with the well, in a match of up to nine round wins. Free and with no sign-up.",
    rules: [
      "Each round both players pick in secret, and both picks show at once.",
      "Rock beats scissors, scissors beat paper, paper beats rock. The same pick from both is a tied round.",
      "The well variant adds the well: rock and scissors fall into it, and paper covers it.",
      "Whoever opens the table picks the variant and how many round wins take the match, one to nine.",
    ],
  },
  // examples/007
  "awvd7-gaaaa-aaaao-a3n4q-cai": {
    title: "007 Duel: a two-player spy mind game online",
    description:
      "A simultaneous-move mind game for two: load, shoot, shield or mirror, and both agents act at once. Play a friend or a bot, free in your browser.",
    rules: [
      "Bond and Silva each pick one action in secret every round, and both act at once.",
      "Load: one more bullet. Five loads in a row charge the laser; any other action resets the charge.",
      "Shoot: spend a bullet. A shot kills an opponent who is loading. With the laser charged you fire it instead, through shield and mirror.",
      "Shield: stops a normal shot. The third shot it stops breaks it.",
      "Mirror: sends a normal shot back and kills the shooter. You have three, and each use spends one whether a shot comes or not.",
      "If both of you shoot in the same round, both die and the duel is a draw.",
    ],
  },
  // examples/racing
  "kenge-waaaa-aaaan-q6qea-cai": {
    title: "Racing Duel: a turn-based 3D racing game for two",
    description:
      "A turn-based 3D racing duel: plan your line each round and race one lap of an island track against a friend or a bot. Free in your browser.",
    rules: [
      "Each round both drivers plan their car's next stretch at the same time: how far to go and how hard to steer. Then both cars move.",
      "Your speed limits the plan: you can only speed up or brake so much in one round, and the faster you go, the wider you turn.",
      "Leave the track and your car stops at its edge, then stands still for two rounds.",
      "One lap of the island wins. If both cars finish in the same round, the one further along wins; an exact tie is a draw.",
    ],
  },
  // examples/dots-and-boxes
  "kh2gg-aiaaa-aaaau-ahhta-cai": {
    title: "Dots and Boxes: rules and free online play",
    description:
      "Play Dots and Boxes online against a friend or a bot (Easy or Hard): draw lines, close boxes, and fill the board with more boxes than your opponent.",
    rules: [
      "Whoever opens the table picks the board: three to six boxes a side. Blue moves first.",
      "On your turn, draw one line between two neighbouring dots.",
      "Close the fourth side of a box and it is yours, and you draw again. One line can close two boxes.",
      "When every line is drawn, the player with more boxes wins. Equal counts are a draw.",
    ],
  },
};
