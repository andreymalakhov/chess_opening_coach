# Chess opening trainer
One web app for computers, iPhone and Android. No build step: serve this folder over https.

- `openings.js`: the book. Copy a block to add an opening; `{text}` after a move is the coach's explanation.
- `ru.js`: all Russian texts, keyed by the English wording. `i18n.js` looks them up and shows moves with Russian piece letters.
- `engine.js`: difficulty levels and the link to Stockfish (`stockfish.js`, stockfish.js 10.0.2, GPLv3).
- `app.js`: game flow, coach, board. `chess.js`: rules (chess.js 1.4.0, BSD-2-Clause).
- `manifest.webmanifest`, `sw.js`, `icon-*.png`: "Add to Home Screen" and offline play. Raise the cache number in `sw.js` when files change.

Tests (Node 22 or newer, nothing to install): `npm test` checks every line for legal moves, names, explanations, plans, move quality, and that no tip loses material.
After you change moves in `openings.js`, run `npm run scores` first. It needs Stockfish installed and scores only the new positions. Do the same after you change `plans`: it plays each tip against the likely replies. A new line also needs an entry in `tests/names.json`, and every new text needs its Russian version in `ru.js`.
`npm run test:app` plays the real game in a browser. It needs Playwright; `tests/app.browser.js` says how to install it.
`package.json` and `tests/` are not needed on the web server.

For the app stores, wrap this folder with Capacitor as its `webDir`. Stockfish is GPLv3, so a published app must offer its source code.
Pieces: Colin M.L. Burnett, CC BY-SA 3.0. Fonts: Gabarito, Figtree and Onest (Cyrillic), OFL.

The full Stockfish licence is in `STOCKFISH-LICENSE.txt`.
