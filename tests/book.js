// Reads openings.js the same way the game does, for the tests.
import { Chess } from '../chess.js';
import { OPENINGS } from '../openings.js';

export { Chess, OPENINGS };
export const keyOf = fen => fen.split(' ').slice(0, 4).join(' ');
export const parse = moves => [...moves.matchAll(/([^\s{}]+)(?:\s*\{([^}]*)\})?/g)].map(([, san, note = '']) => ({ san, note }));

// Every line with its moves replayed. `error` is set when a move is not legal.
export const LINES = OPENINGS.flatMap(o => o.lines.map(line => {
  const chess = new Chess(), plies = [];
  let error = null;
  for (const { san, note } of parse(line.moves)) {
    const before = chess.fen(), mine = chess.turn() === o.side;
    try {
      const m = chess.move(san);
      plies.push({ san, note, mine, before, after: chess.fen(), exact: m.san, number: Math.ceil(chess.history().length / 2) });
    } catch { error = `${san} is not legal after ${chess.history().join(' ')}`; break; }
  }
  return { opening: o, line, title: `${o.name}: ${line.name}`, id: `${o.id} / ${line.name}`, plies, end: chess.fen(), error };
}));
