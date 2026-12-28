// Finds the moves that a tip in `plans` recommends, so that they can be played out against likely replies.
// Tips that depend on something ("If ...", "after Qc2", "when Black castles") are not tried, as the reply may not fit.
const LETTER = { knight: 'N', bishop: 'B', rook: 'R', queen: 'Q', king: 'K' };
export function tipMoves(tip) {
  const found = [];
  for (const s of tip.split(/(?<=[.!?]) (?=[A-Z])/)) {
    if (/^If\b|\b(after|once|when|before|later|then|first|would|unless)\b/i.test(s)) continue;
    for (const m of s.matchAll(/\b([KQRBN])[a-h]?x?([a-h][1-8])\b/g)) found.push({ piece: m[1], to: m[2] });
    for (const m of s.matchAll(/(?:\b([a-h][1-8]) )?\b(knight|bishop|rook|queen|king) (?:to|on) ([a-h][1-8])(?: or ([a-h][1-8]))?/g))
      if (!/\b(against|with|your|the) *$/.test(s.slice(0, m.index)) || /^(Bring|Put|Move|Play)\b/.test(s))
        for (const to of [m[3], m[4]]) if (to) found.push({ piece: LETTER[m[2]], from: m[1], to });
    if (/\b[Cc]astle\b/.test(s)) found.push({ castle: /long/.test(s) ? 'O-O-O' : 'O-O' });
  }
  return found;
}
// The legal moves in this position that carry out the tip.
export const tipSans = (chess, tip) => {
  const legal = chess.moves({ verbose: true }), wants = tipMoves(tip);
  return [...new Set(legal.filter(m => wants.some(w => w.castle ? m.san.replace(/[+#]/, '') === w.castle
    : m.piece.toUpperCase() === w.piece && m.to === w.to && (!w.from || w.from === m.from) && !m.san.startsWith('O'))).map(m => m.san))];
};
