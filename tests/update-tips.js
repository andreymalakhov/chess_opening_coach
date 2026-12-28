// Plays every tip against Black's or White's likely replies with Stockfish and saves what it costs in tips.json.
// Runs as part of: npm run scores. Costs are in hundredths of a pawn, compared with the best move.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Chess, LINES, keyOf } from './book.js';
import { tipMoves, tipSans } from './tips.js';

const FILE = new URL('./tips.json', import.meta.url), old = existsSync(FILE) ? JSON.parse(readFileSync(FILE)) : {}, out = {};
const todo = [];
for (const l of LINES) for (const tip of l.line.plans) if (tipMoves(tip).length) {
  const key = `${keyOf(l.end)} | ${tip}`;
  if (key in old) out[key] = old[key]; else todo.push([key, l.end, tip]);
}
console.log(`${todo.length} tips to play out`);

function engine() {
  const sf = spawn('stockfish'); let buffer = '', hear;
  sf.on('error', () => { console.error('Stockfish was not found. Install it first.'); process.exit(1); });
  sf.stdout.on('data', d => { buffer += d; const lines = buffer.split('\n'); buffer = lines.pop(); lines.forEach(t => hear?.(t)); });
  return { quit: () => sf.stdin.end('quit\n'), look: (fen, multi, depth) => new Promise(done => {
    const found = [];
    hear = t => {
      const m = /multipv (\d+) .*?score (cp|mate) (-?\d+).*? pv (\S+)/.exec(t);
      if (m) found[m[1] - 1] = { score: m[2] === 'cp' ? +m[3] : Math.sign(+m[3] || -1) * 10000, move: m[4] };
      if (t.startsWith('bestmove')) done(found.filter(Boolean));
    };
    sf.stdin.write(`setoption name MultiPV value ${multi}\nposition fen ${fen}\ngo depth ${depth}\n`);
  }) };
}
const played = (fen, u) => { const c = new Chess(fen); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return c; };
async function worker() {
  const sf = engine();
  while (todo.length) {
    const [key, end, tip] = todo.shift(), cost = out[key] = {};
    const replies = await sf.look(end, 5, 14);
    for (const r of replies.filter(r => replies[0].score - r.score < 120)) {
      const c = played(end, r.move), reply = c.history().at(-1), best = (await sf.look(c.fen(), 1, 15))[0].score;
      for (const san of tipSans(c, tip)) {
        const d = new Chess(c.fen()); d.move(san);
        const now = d.isCheckmate() ? 10000 : d.isGameOver() ? 0 : -(await sf.look(d.fen(), 1, 15))[0].score;
        (cost[san.replace(/[+#]/, '')] ||= {})[reply] = Math.max(0, best - now);
      }
    }
  }
  sf.quit();
}
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, worker));
writeFileSync(FILE, '{\n' + Object.keys(out).sort().map(k => `${JSON.stringify(k)}: ${JSON.stringify(out[k])}`).join(',\n') + '\n}\n');
