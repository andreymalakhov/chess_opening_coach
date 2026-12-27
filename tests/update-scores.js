// Scores every new book position with Stockfish and saves the result in scores.json.
// Needs Stockfish installed (for example: brew install stockfish). Run with: npm run scores
// Scores are for White, in hundredths of a pawn. Delete scores.json first to redo them all.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { LINES, keyOf } from './book.js';

const DEPTH = 18, DEEP = 26, FILE = new URL('./scores.json', import.meta.url);
const old = existsSync(FILE) ? JSON.parse(readFileSync(FILE)) : {}, scores = {};
const fens = new Map(LINES.flatMap(l => [...l.plies.map(p => p.before), l.end]).map(f => [keyOf(f), f]));
let depth = DEPTH, todo = [...fens].filter(([k]) => { if (k in old) scores[k] = old[k]; return !(k in old); });
console.log(`${todo.length} of ${fens.size} positions to score`);

async function worker() {
  const sf = spawn('stockfish');
  let buffer = '', hear;
  sf.on('error', () => { console.error('Stockfish was not found. Install it first.'); process.exit(1); });
  sf.stdout.on('data', d => { buffer += d; const lines = buffer.split('\n'); buffer = lines.pop(); lines.forEach(t => hear?.(t)); });
  while (todo.length) {
    const [key, fen] = todo.shift();
    scores[key] = await new Promise(done => {
      let last = 0;
      hear = t => {
        const m = /score (cp|mate) (-?\d+)/.exec(t);
        if (m) last = m[1] === 'cp' ? +m[2] : Math.sign(+m[2]) * 10000;
        if (t.startsWith('bestmove')) done(fen.split(' ')[1] === 'w' ? last : -last);
      };
      sf.stdin.write(`ucinewgame\nposition fen ${fen}\ngo depth ${depth}\n`);
    });
  }
  sf.stdin.end('quit\n');
}
const run = () => Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, worker));
await run();

// A quick search can be wrong. Look deeper wherever a recommended move seems to cost something.
const again = new Map();
for (const l of LINES) for (const p of l.plies.filter(p => p.mine)) {
  const cost = (scores[keyOf(p.before)] - scores[keyOf(p.after)]) * (l.opening.side === 'w' ? 1 : -1);
  if (cost > 60) for (const fen of [p.before, p.after]) again.set(keyOf(fen), fen);
}
console.log(`${again.size} positions to look at more deeply`);
depth = DEEP; todo = [...again];
await run();
writeFileSync(FILE, '{\n' + Object.keys(scores).sort().map(k => `${JSON.stringify(k)}: ${scores[k]}`).join(',\n') + '\n}\n');
