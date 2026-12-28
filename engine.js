// Talks to the Stockfish worker. Requests run one at a time.
const LEVELS = [
  { name: 'Newcomer', skill: 0, depth: 1, random: 0.4 },
  { name: 'Beginner', skill: 0, depth: 2, random: 0.15 },
  { name: 'Casual', skill: 4, depth: 4, random: 0 },
  { name: 'Club player', skill: 9, depth: 7, random: 0 },
  { name: 'Strong', skill: 15, depth: 10, random: 0 },
  { name: 'Master', skill: 20, time: 1500, random: 0 },
];
let worker, waiting = null, queue = Promise.resolve(), broken = false;

function start() {
  if (worker || broken) return;
  try {
    worker = new Worker('stockfish.js');
    worker.onmessage = e => waiting?.(String(e.data));
    worker.onerror = () => { broken = true; waiting?.('broken'); };
    worker.postMessage('uci');
  } catch { broken = true; }
}

function run(chess, { skill = 20, depth, time, multi = 1 }) {
  const job = queue.then(() => new Promise(done => {
    start();
    if (broken) return done(null);
    const lines = [];
    const LIMIT = 20000; let since = Date.now(), timer = setTimeout(late, LIMIT);
    function late() {   // a phone that was asleep wakes up long past the limit: give the engine a new chance
      if (Date.now() - since < LIMIT + 5000) return finish(null, true);
      since = Date.now(); timer = setTimeout(late, LIMIT);
    }
    function finish(value, dead) {
      clearTimeout(timer); waiting = null;
      if (dead) { broken = true; worker?.terminate(); }
      done(value);
    }
    waiting = text => {
      if (text === 'broken') return finish(null, true);
      const m = /multipv (\d+) .*?score (cp|mate) (-?\d+).*? pv (.+)/.exec(text);
      if (m) lines[m[1] - 1] = { score: m[2] === 'cp' ? +m[3] : +m[3] > 0 ? 10000 - m[3] : -10000 - m[3], pv: m[4].split(' ') };
      const b = /^bestmove (\S+)/.exec(text);
      if (b) finish({ best: b[1], score: lines[0]?.score ?? 0, lines: lines.filter(Boolean) });
    };
    const uci = chess.history({ verbose: true }).map(m => m.from + m.to + (m.promotion || ''));
    for (const c of [`setoption name Skill Level value ${skill}`, `setoption name MultiPV value ${multi}`,
      `position startpos${uci.length ? ' moves ' + uci.join(' ') : ''}`,
      time ? `go movetime ${time}` : `go depth ${depth}`]) worker.postMessage(c);
  }));
  queue = job.catch(() => {});
  return job;
}

const pick = a => a[Math.floor(Math.random() * a.length)];
const asMove = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

// If the engine cannot load, the game goes on with a very simple opponent.
function simple(chess) {
  const worth = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  return chess.moves({ verbose: true }).map(m => [(worth[m.captured] || 0) + (m.san.includes('#') ? 99 : 0) + Math.random(), m])
    .sort((a, b) => b[0] - a[0])[0][1];
}

const engine = {
  LEVELS,
  get broken() { return broken; },
  warm: start,
  async move(chess, level) {
    const l = LEVELS[level];
    if (Math.random() < l.random) return pick(chess.moves({ verbose: true }));
    const r = await run(chess, l);
    return r ? asMove(r.best) : simple(chess);
  },
  // Full-strength look at the position; score is for the side to move, in hundredths of a pawn.
  async analyse(chess, time = 500) {
    const r = await run(chess, { time });
    return r && { score: r.score, move: asMove(r.best) };
  },
  // A sensible move that is not in the book, or null.
  async offBook(chess, sans) {
    const r = await run(chess, { depth: 9, multi: 6 });
    if (!r) return null;
    const top = r.lines[0].score, book = new Set(chess.moves({ verbose: true }).filter(m => sans.includes(m.san)).map(m => m.lan));
    const l = r.lines.filter(x => !book.has(x.pv[0]) && top - x.score < 90);
    return l.length ? asMove(pick(l).pv[0]) : null;
  },
};
export default engine;
