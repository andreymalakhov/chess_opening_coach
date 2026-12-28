import { Chess } from './chess.js';
import { OPENINGS, STARTS } from './openings.js';
import engine from './engine.js';
import { t, sanText, pieceText, setLang, lang } from './i18n.js';

const $ = id => document.getElementById(id);
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ot.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ot.' + k, JSON.stringify(v)); } catch {} },
};
const pick = a => a[Math.floor(Math.random() * a.length)];
const wait = ms => new Promise(r => setTimeout(r, ms));
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const colour = c => t(c === 'w' ? 'White' : 'Black');

/* ---------- the book ---------- */
const keyOf = fen => fen.split(' ').slice(0, 4).join(' ');
for (const o of OPENINGS) {
  o.book = new Map(); o.ends = new Map();
  o.lines.forEach((line, n) => {
    const c = new Chess(); line.sans = [];
    for (const [, san, note] of line.moves.matchAll(/([^\s{}]+)(?:\s*\{([^}]*)\})?/g)) {
      const key = keyOf(c.fen());
      if (!o.book.has(key)) o.book.set(key, new Map());
      const at = o.book.get(key);
      if (!at.has(san)) at.set(san, { san, note: '', lines: new Set() });
      const m = at.get(san); m.note ||= note || ''; m.lines.add(n);
      const played = c.move(san); m.from = played.from; m.to = played.to; line.sans.push(san);
    }
    o.ends.set(keyOf(c.fen()), n);
  });
}
// Position -> opening name, for free games: the starting positions, and the book moves that follow them.
const nameAt = new Map();
for (const [name, moves] of STARTS) { const c = new Chess(); moves.split(' ').forEach(m => c.move(m)); nameAt.set(keyOf(c.fen()), name); }
for (const o of OPENINGS) for (const line of o.lines) {
  const c = new Chess(); let name = '';
  for (const m of line.sans) { c.move(m); const k = keyOf(c.fen()); name = nameAt.get(k) ?? name; if (name) nameAt.set(k, name); }
}
const byId = id => OPENINGS.find(o => o.id === id);

/* ---------- state ---------- */
let settings = { level: 2, help: 'guide', lang: 'en', ...store.get('settings', {}) };
setLang(settings.lang);
let progress = store.get('progress', {});   // {openingId: {lineName: 1 finished | 2 from memory}}
let chess = new Chess(), G = null, turnNo = 0;  // turnNo cancels work that belongs to an older position
let sel = null, view = null, arrows = [];

const op = () => G && byId(G.op);
const bookHere = () => op()?.book.get(keyOf(chess.fen()));
const mine = () => chess.turn() === G.side;

function snapshot() {
  if (!G) return null;
  const { op, side, target, choice, surprise, hinted, flipped, ended, marks } = G;
  let moves = chess.history();
  if (G.phase === 'ask') moves = moves.slice(0, -1);
  return { op, side, target, choice, surprise, hinted, flipped, ended, marks: marks.slice(0, moves.length), moves };
}
const save = () => store.set('game', snapshot());

/* ---------- game flow ---------- */
function newGame(id, side, target = 'any') {
  const o = byId(id);
  let line = null, surprise = null;
  if (o) {
    const done = progress[id] || {}, all = o.lines.map((l, i) => i);
    const least = Math.min(...all.map(i => done[o.lines[i].name] || 0));
    line = typeof target === 'number' ? target : pick(all.filter(i => (done[o.lines[i].name] || 0) === least));
    if (target === 'surprise') surprise = 3 + Math.floor(Math.random() * 8);
  }
  chess = new Chess();
  G = { op: id, side: o ? o.side : side, target: line, choice: target, surprise, hinted: false, flipped: false, ended: null, marks: [], phase: '', them: null };
  view = null;
  if (location.hash !== '#play') location.hash = 'play'; else show();
  step();
}

function restore(d) {
  if (!d || !Array.isArray(d.moves) || (d.op !== 'free' && !byId(d.op)?.lines[d.target])) return false;
  const c = new Chess();
  try { d.moves.forEach(m => c.move(m)); } catch { return false; }
  chess = c; view = null;
  G = { ...d, marks: d.marks || [], ended: byId(d.op)?.lines[d.ended] ? d.ended : null, phase: '', them: null };
  return true;
}

function step() {
  const id = ++turnNo; sel = null; arrows = [];
  noteEnd();
  if (mine() && bookHere() && settings.help === 'guide') G.hinted = true;   // the coach is about to show the move
  save();
  if (chess.isGameOver()) { G.phase = 'over'; return render(); }
  if (!mine()) return computer(id);
  G.phase = 'you'; G.before = null;
  if (!bookHere() && settings.help !== 'off') G.before = engine.analyse(new Chess2(chess), 450);
  render();
}

function noteEnd() {
  const o = op(); if (!o || G.ended != null) return;
  const n = o.ends.get(keyOf(chess.fen())); if (n == null) return;
  G.ended = n;
  const name = o.lines[n].name, p = progress[o.id] ||= {};
  p[name] = Math.max(p[name] || 0, settings.help !== 'guide' && !G.hinted ? 2 : 1);
  store.set('progress', progress);
}

async function computer(id) {
  G.phase = 'think'; render();
  const at = bookHere(), pause = wait(500);
  let move, note = '', inBook = false, surprised = false;
  if (at) {
    const all = [...at.values()];
    if (G.surprise != null && chess.history().length >= G.surprise) {
      move = await engine.offBook(new Chess2(chess), all.map(m => m.san));
      if (id !== turnNo) return;
      if (move) { surprised = true; note = 'This is not in the opening book. Use the same ideas and answer the threat first.'; }
    }
    if (!move) { move = pick(all.filter(m => m.lines.has(G.target)).concat(all.some(m => m.lines.has(G.target)) ? [] : all)); note = move.note; inBook = true; }
  } else move = await engine.move(new Chess2(chess), settings.level);
  await pause;
  if (id !== turnNo) return;
  if (surprised) G.surprise = null;
  const m = chess.move(inBook ? move.san : move);
  G.marks.push(inBook ? 1 : 0); G.them = { san: m.san, note };
  view = null; step(); slide(m);
}
// A copy, so the engine never sees a position that changed while it was waiting.
function Chess2(c) { const n = new Chess(); c.history().forEach(m => n.move(m)); return n; }

async function play(from, to, promotion, dragged) {
  const at = bookHere(), before = G.before;
  let m; try { m = chess.move({ from, to, promotion }); } catch { return; }
  const id = ++turnNo, inBook = !!at?.has(m.san);
  G.marks.push(inBook ? 1 : 0); sel = null; arrows = []; view = null;
  const go = () => { step(); if (!dragged) slide(m); };
  if (settings.help === 'off' || inBook || chess.isGameOver()) return go();
  if (at) {                                       // left the opening
    G.phase = 'ask'; G.hinted = true;
    G.ask = { kind: 'book', san: m.san, best: [...at.values()][0] };
    save(); render(); if (!dragged) slide(m);
    const now = await engine.analyse(new Chess2(chess), 500);
    if (id !== turnNo) return;
    G.ask.score = now ? -now.score : null; G.ask.reply = now && replySan(now.move);
    return renderCoach();
  }
  G.phase = 'check'; render(); if (!dragged) slide(m);  // after the opening: only warn about real mistakes
  const was = await before, now = await engine.analyse(new Chess2(chess), 450);
  if (id !== turnNo) return;
  if (was && now) {
    const loss = was.score + now.score, after = -now.score;
    if (loss >= 150 && after < 300) {
      const best = new Chess2(chess); best.undo();
      G.phase = 'ask';
      G.ask = { kind: 'slip', san: m.san, loss, after, reply: replySan(now.move), better: sanOf(best, was.move) };
      arrows = [{ ...now.move, bad: true }];
      return render();
    }
  }
  step();
}
const sanOf = (c, mv) => { try { return new Chess2(c).move(mv).san; } catch { return null; } };
const replySan = mv => sanOf(chess, mv);

function takeBack() {
  closePromo();
  if (!G || !chess.history().length) return;
  turnNo++;
  const one = G.phase === 'ask' || G.phase === 'think' || G.phase === 'check';
  chess.undo(); G.marks.pop();
  if (!one && !mine() && chess.history().length) { chess.undo(); G.marks.pop(); }
  G.them = null; view = null;
  const last = chess.history().at(-1);
  if (last && mine()) {
    const c = new Chess2(chess); c.undo();
    G.them = { san: last, note: op()?.book.get(keyOf(c.fen()))?.get(last)?.note || '' };
  }
  step();
}

async function hint() {
  if (G.phase !== 'you') return;
  G.hinted = true; view = null; save();
  const at = bookHere(), id = turnNo;
  if (at) { G.shown = turnNo; return render(); }
  G.phase = 'you'; G.tip = { id }; render();
  const r = await engine.analyse(new Chess2(chess), 900);
  if (id !== turnNo) return;
  if (r) { arrows = [r.move]; G.tip = { id, san: sanOf(chess, r.move), score: r.score }; }
  else G.tip = { id, failed: true };
  render();
}
function standing(s) {
  const a = Math.abs(s);
  if (a > 9000) return t(s > 0 ? 'You have a forced checkmate.' : 'The computer has a forced checkmate.');
  if (a < 60) return t('The position is about level.');
  if (s > 0) return t(a < 150 ? 'You are slightly better.' : a < 400 ? 'You are clearly better.' : 'You are winning.');
  return t(a < 150 ? 'The computer is slightly better.' : a < 400 ? 'The computer is clearly better.' : 'The computer is winning.');
}
function tipText(x) {
  if (x.failed) return t('The engine did not load, so there is no hint for this position.');
  return x.san ? `${t('{move} is a good move here.', { move: x.san })} ${standing(x.score)}` : t('Looking for a good move…');
}

/* ---------- coach ---------- */
const btn = (text, fn, main) => h('button', { textContent: t(text), onclick: fn, className: main ? 'main' : '' });
const ideas = line => h('ul', {}, ...line.plans.map(x => h('li', { textContent: t(x) })));
function renderCoach() {
  const o = op(), done = o?.lines[G.ended], fresh = done && chess.history().length < done.sans.length + 6;   // the ideas stay open for three moves
  const out = [], at = bookHere(), help = settings.help, act = h('div', { className: 'row' });
  const p = (x, c = '') => out.push(h('p', { textContent: x, className: c })), title = x => out.push(h('h2', { textContent: x }));
  if (o && G.ended == null) {
    const len = o.lines[G.target].sans.length, n = Math.min(chess.history().length, len);
    if (at || G.phase === 'ask') out.push(h('div', { className: 'bar', title: t('Progress through this line') }, h('i', { style: `width:${100 * n / len}%` })));
  }
  if (G.phase === 'over') {
    const mate = chess.isCheckmate(), won = mate && !mine();
    title(t(mate ? (won ? 'Checkmate. You win!' : 'Checkmate. The computer wins.') : 'Draw'));
    p(t(mate ? (won ? 'Try the next level up, or the same opening from memory.' : 'Take back a few moves to try again, or start over.')
      : chess.isStalemate() ? 'Stalemate: the side to move has no legal move.' : chess.isThreefoldRepetition() ? 'The same position came up three times.' : chess.isInsufficientMaterial() ? 'Neither side has enough pieces to give checkmate.' : 'Fifty moves passed without a capture or a pawn move.'));
    act.append(btn('Play again', again, true), btn('Choose an opening', () => location.hash = 'openings'));
  } else if (G.phase === 'ask' && G.ask.kind === 'book') {
    const a = G.ask, s = a.score;
    title(t('{move} leaves the opening', { move: a.san }));
    p(help === 'recall' ? t('The opening has a different move here. Take back and try again, or ask for it with Hint. This run now counts as guided.') : `${t('The opening move is {move}.', { move: a.best.san })} ${t(a.best.note)}`);
    p(s === undefined ? t('Checking your move…') : s === null ? t('You can still play on from here.') : s < -120 ? t('Your move is a mistake. A strong answer is {move}.', { move: a.reply }) : `${t('Your move is playable.')} ${standing(s)}`, s < -120 ? 'bad' : '');
    act.append(btn('Take back', takeBack, true), btn('Play on', step));
  } else if (G.phase === 'ask') {
    const a = G.ask, pts = Math.round(a.loss / 100);
    title(t('Careful with {move}', { move: a.san }));
    p(a.after < -9000 ? t('It allows a forced checkmate, starting with {move}.', { move: a.reply }) : a.loss > 5000 ? t('You had a forced checkmate and this lets it go.')
      : t('It costs you about {n} points. A strong answer is {move}.', { n: pts, move: a.reply }), 'bad');
    if (a.better) p(t('{move} was better.', { move: a.better }));
    act.append(btn('Take back', takeBack, true), btn('Play on', step));
  } else {
    if (G.them && G.phase === 'you') p(t('The computer played {move}.', { move: G.them.san }) + (G.them.note && help !== 'off' ? ' ' + t(G.them.note) : ''), 'them');
    if (G.phase === 'think') { title(t('The computer is thinking')); const m = lastMine(); if (m) p(m); }
    else if (G.phase === 'check') { title(t('Checking your move')); }
    else if (at && help === 'guide' || at && G.shown === turnNo) { const m = [...at.values()][0]; title(t('Play {move}', { move: m.san })); p(t(m.note)); arrows = [m]; }
    else if (at && help === 'recall') { title(t('What comes next?')); p(t('Play the opening move from memory. Hint shows it, but then this run counts as guided.')); }
    else if (G.tip?.id === turnNo) { title(t('Hint')); p(tipText(G.tip)); }
    else if (done && fresh && !chess.inCheck()) {
      title(t('Opening complete')); p(t('{line} is done. Now play the middlegame with these ideas:', { line: t(done.name) }));
      out.push(ideas(done)); act.append(btn('Next line', () => newGame(G.op, null, 'any')));
    } else {
      const f = !o && named();
      title(t(chess.inCheck() ? 'You are in check' : 'Your move'));
      p(o ? (help === 'off' ? t('Plan: {idea}', { idea: t(o.idea) }) : done ? t('Look for checks, captures and threats first. I will warn you about big mistakes.') : `${t('You are out of the opening book.')} ${t(o.lines[G.target].watch || o.watch)}`) : f ? t('Opening: {name}.', { name: t(f) }) : t(help === 'off' ? 'Good luck.' : 'Look for checks, captures and threats first. I will warn you about big mistakes.'));
      if (done) { out.push(h('details', {}, h('summary', { textContent: t('Ideas for this line') }), ideas(done))); act.append(btn('Next line', () => newGame(G.op, null, 'any'))); }
    }
  }
  if (engine.broken) p(t('The strong engine did not load, so the computer plays simple moves.'), 'bad');
  if (act.children.length) out.push(act);
  $('coach').replaceChildren(...out);
}
function lastMine() {      // while the computer thinks, keep the reason for your move in view
  const last = chess.history().at(-1); if (!last || !op() || settings.help === 'off') return '';
  const c = new Chess2(chess); c.undo();
  const m = op().book.get(keyOf(c.fen()))?.get(last);
  return m ? `${sanText(m.san)}: ${t(m.note)}` : '';
}
function named() {         // latest known opening reached in a free game
  const c = new Chess(); let f = '';
  for (const m of chess.history()) { c.move(m); f = nameAt.get(keyOf(c.fen())) ?? f; }
  return f;
}

/* ---------- board ---------- */
const FILES = 'abcdefgh', cells = {};
let facing = null;
const bottomSide = () => G.flipped ? (G.side === 'w' ? 'b' : 'w') : G.side;
function squaresFor(side) {
  const r = [];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) r.push(side === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1));
  return r;
}
const dark = s => (FILES.indexOf(s[0]) + +s[1]) % 2 === 1;
function build(side) {
  facing = side;
  $('board').replaceChildren(...squaresFor(side).map((s, i) => {
    const b = cells[s] = h('button', { className: 'sq' + (dark(s) ? ' d' : ''), type: 'button', tabIndex: i === 63 ? 0 : -1 });
    b.dataset.s = s;
    if (i % 8 === 0) b.append(h('em', { className: 'r', textContent: s[1] }));
    if (i > 55) b.append(h('em', { className: 'f', textContent: s[0] }));
    return b;
  }));
}
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
function shown() {
  if (view == null) return { c: chess, last: chess.history({ verbose: true }).at(-1) };
  const c = new Chess(); let last;
  chess.history().slice(0, view).forEach(m => last = c.move(m));
  return { c, last };
}
function render() {
  if (!G) return;
  renderCoach();
  if (facing !== bottomSide()) build(bottomSide());
  const { c, last } = shown(), live = view == null, can = live && G.phase === 'you';
  const to = sel ? chess.moves({ square: sel, verbose: true }) : [];
  for (const s in cells) {
    const p = c.get(s), e = cells[s], kind = p ? p.color + p.type : '';
    // Keep the element when the piece stays: a phone can lose a drag if the touched element is replaced.
    const old = e.querySelector('.pc'), look = `pc ${kind}${can && p?.color === G.side ? ' mine' : ''}`;
    if (p && old?.classList.contains(kind)) { old.className = look; old.style.cssText = ''; }
    else { old?.remove(); if (p) e.append(h('span', { className: look })); }
    const hit = to.find(m => m.to === s);
    e.className = 'sq' + (dark(s) ? ' d' : '') + (last && (s === last.from || s === last.to) ? ' last' : '') + (s === sel ? ' sel' : '')
      + (hit ? ' to' : '') + (hit?.captured ? ' cap' : '') + (p?.type === 'k' && p.color === c.turn() && c.inCheck() ? ' check' : '');
    e.setAttribute('aria-label', s + (p ? ` ${pieceText(p.color, NAMES[p.type])}` : '') + (hit ? ', ' + t('can move here') : ''));
  }
  drawArrows(live ? arrows : []);
  const you = `${t('You')}, ${colour(G.side).toLowerCase()}`, it = `${t('Computer')}, ${t(engine.LEVELS[settings.level].name).toLowerCase()}`;
  const flip = bottomSide() !== G.side, name = t(op()?.name || 'Free game');
  $('top').replaceChildren(h('span', { textContent: flip ? you : it }), h('span', { textContent: name }));
  $('bottom').replaceChildren(h('span', { textContent: flip ? it : you }), h('span', { textContent: live ? (G.phase === 'you' ? t('Your turn') : '') : t('Looking at an earlier position') }));
  renderTaken(c);
  $('undo').disabled = !chess.history().length || (G.side === 'b' && chess.history().length === 1 && G.phase === 'you');
  $('hint').disabled = G.phase !== 'you';
  renderMoves(); renderLines();
}
// Pieces each side has captured, and who is ahead in points.
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function renderTaken(c) {
  const taken = { w: [], b: [] }, points = { w: 0, b: 0 };   // taken.w: pieces that White captured
  for (const m of c.history({ verbose: true })) if (m.captured) taken[m.color].push(m.captured);
  for (const row of c.board()) for (const p of row) if (p) points[p.color] += WORTH[p.type];
  const low = bottomSide();
  for (const [id, side] of [['takenBottom', low], ['takenTop', low === 'w' ? 'b' : 'w']]) {
    const foe = side === 'w' ? 'b' : 'w', lead = points[side] - points[foe], kids = [], words = [];
    for (const k of 'pnbrq') {
      const n = taken[side].filter(x => x === k).length; if (!n) continue;
      kids.push(h('span', { className: 'set-of' }, ...Array.from({ length: n }, () => h('i', { className: foe + k }))));
      words.push(`${t(NAMES[k])} × ${n}`);
    }
    const e = $(id);
    e.replaceChildren(...(kids.length ? [h('span', { className: 'tray' }, ...kids)] : []), ...(lead > 0 ? [h('b', { textContent: '+' + lead })] : []));
    e.setAttribute('aria-label', [words.length ? `${t('Captured')}: ${words.join(', ')}` : t('Nothing captured'), lead > 0 ? `${t('ahead by')} ${lead}` : ''].filter(Boolean).join('; '));
  }
}
function drawArrows(list) {
  const at = s => { const i = squaresFor(facing).indexOf(s); return [i % 8 + .5, Math.floor(i / 8) + .5]; };
  $('arrows').innerHTML = list.map(a => {
    const [x1, y1] = at(a.from), [x2, y2] = at(a.to), d = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / d, uy = (y2 - y1) / d;
    const bx = x2 - ux * .42, by = y2 - uy * .42, col = a.bad ? '#d02a1a' : '#ff6b4a';
    return `<g opacity=".88" fill="${col}"><line x1="${x1 + ux * .3}" y1="${y1 + uy * .3}" x2="${bx}" y2="${by}" stroke="${col}" stroke-width=".17" stroke-linecap="round"/><polygon points="${x2},${y2} ${bx - uy * .27},${by + ux * .27} ${bx + uy * .27},${by - ux * .27}"/></g>`;
  }).join('');
}
function slide(m) {
  if (calm.matches || document.hidden) return;
  const go = (from, to) => {
    const pc = cells[to]?.querySelector('.pc'); if (!pc) return;
    const a = cells[from].getBoundingClientRect(), b = cells[to].getBoundingClientRect();
    pc.style.zIndex = 5;
    pc.animate([{ transform: `translate(${a.x - b.x}px,${a.y - b.y}px)` }, { transform: 'none' }], { duration: 190, easing: 'ease-out' });
  };
  go(m.from, m.to);
  if (m.san.startsWith('O-O')) { const r = m.from[1], long = m.san.startsWith('O-O-O'); go((long ? 'a' : 'h') + r, (long ? 'd' : 'f') + r); }
}
function renderMoves() {
  const hist = chess.history(), out = [], cur = view ?? hist.length;
  hist.forEach((san, i) => {
    if (i % 2 === 0) out.push(h('li', { textContent: i / 2 + 1 + '.' }));
    const b = h('button', { textContent: sanText(san), onclick: () => look(i + 1) });
    if (i + 1 === cur) b.setAttribute('aria-current', 'true');
    out.push(h('li', {}, b));
  });
  const ol = $('moves').querySelector('ol'); ol.replaceChildren(...out);
  const on = ol.querySelector('[aria-current]'); if (on) ol.scrollTop = on.offsetTop - ol.offsetTop - ol.clientHeight / 2;
  $('first').disabled = $('prev').disabled = !cur; $('next').disabled = $('last').disabled = view == null;
}
function look(n) { const len = chess.history().length; view = n >= len ? null : Math.max(0, n); sel = null; render(); }

const dot = n => h('span', { className: 'dot' + (n === 2 ? ' full' : n ? ' half' : '') });
const doneText = n => t(n === 2 ? 'played from memory' : n ? 'played with help' : 'not played yet');
function renderLines() {
  const o = op(); if (!o) return $('lines').replaceChildren();
  $('lines').replaceChildren(h('h3', { textContent: t('Choose what the computer plays') }),
    ...o.lines.map((l, i) => {
      const n = progress[o.id]?.[l.name] || 0, b = h('button', { onclick: () => newGame(o.id, null, i), title: doneText(n) }, dot(n), t(l.name));
      if (i === G.target && G.choice !== 'surprise') b.setAttribute('aria-current', 'true');
      return b;
    }),
    (() => { const b = h('button', { onclick: () => newGame(o.id, null, 'surprise') }, t('Surprise me: leave the book early')); if (G.choice === 'surprise') b.setAttribute('aria-current', 'true'); return b; })());
}

/* ---------- moving pieces: tap, drag or keyboard ---------- */
const canMove = () => G && view == null && G.phase === 'you';
function choose(s) {
  if (view != null) return look(Infinity);
  if (!canMove()) return;
  if (sel && sel !== s && attempt(sel, s)) return;
  const p = chess.get(s);
  sel = p && p.color === G.side && sel !== s ? s : null;
  render();
}
function attempt(from, to, dragged) {
  const ms = chess.moves({ square: from, verbose: true }).filter(m => m.to === to);
  if (!ms.length) return false;
  if (ms[0].promotion) {
    const box = $('promo'), id = turnNo;
    box.replaceChildren(...['q', 'r', 'b', 'n'].map(k => { const b = h('button', { className: G.side + k, onclick: () => { box.hidden = true; if (id === turnNo) play(from, to, k, dragged); } }); b.setAttribute('aria-label', t('Promote to: {piece}', { piece: t(NAMES[k]) })); return b; }));
    box.hidden = false; box.firstChild.focus();
  } else play(from, to, undefined, dragged);
  return true;
}
function closePromo() { if ($('promo').hidden) return false; $('promo').hidden = true; sel = null; render(); return true; }
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('promo').hidden) { const s = sel; closePromo(); cells[s]?.focus(); } });
// A tap outside the choice of piece closes it. On the board or on Take back, closing is all that the tap does.
addEventListener('click', e => {
  if ($('promo').hidden || skipClick || $('promo').contains(e.target)) return;
  closePromo();
  if ($('board').contains(e.target) || e.target === $('undo')) e.stopPropagation();
}, true);
let drag = null, skipClick = false;
$('board').addEventListener('pointerdown', e => {
  skipClick = false;
  const pc = e.target.closest('.pc.mine'); if (!pc || !canMove() || e.button) return;
  drag = { s: pc.parentNode.dataset.s, x: e.clientX, y: e.clientY, on: false };
});
addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.on && Math.hypot(dx, dy) < 6) return;
  if (!canMove()) { drag = null; return; }
  if (!drag.on) { drag.on = true; sel = drag.s; render(); $('board').style.overflow = 'visible'; }
  const pc = cells[drag.s].querySelector('.pc'); pc.classList.add('drag'); pc.style.transform = `translate(${dx}px,${dy}px)`;
});
function drop(e, cancel) {
  const d = drag; drag = null; if (!d?.on) return;
  skipClick = true; setTimeout(() => skipClick = false, 50); $('board').style.overflow = '';
  const to = !cancel && document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.sq')?.dataset.s;
  if (to && to !== d.s && attempt(d.s, to, true)) return;
  sel = null; render();
}
addEventListener('pointerup', e => drop(e)); addEventListener('pointercancel', e => drop(e, true));
$('board').addEventListener('click', e => { if (skipClick) { skipClick = false; return; } const s = e.target.closest('.sq'); if (s) choose(s.dataset.s); });
$('board').addEventListener('keydown', e => {
  const k = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key], order = squaresFor(facing), i = order.indexOf(e.target.dataset?.s);
  if (e.key === 'Escape') { sel = null; render(); }
  if (!k || i < 0) return;
  e.preventDefault();
  if (k === -1 && i % 8 === 0 || k === 1 && i % 8 === 7 || !order[i + k]) return;
  cells[order[i]].tabIndex = -1; cells[order[i + k]].tabIndex = 0; cells[order[i + k]].focus();
});

/* ---------- pages and controls ---------- */
function mini(o) {
  const c = new Chess(); o.lines[0].sans.slice(0, o.show).forEach(m => c.move(m));
  return h('span', { className: 'mini' }, ...squaresFor(o.side).map(s => { const p = c.get(s); return h('i', { className: (dark(s) ? 'd ' : '') + (p ? p.color + p.type : '') }); }));
}
function renderHome() {
  for (const [id, side] of [['white', 'w'], ['black', 'b']])
    $(id).replaceChildren(...OPENINGS.filter(o => o.side === side).map(o => {
      const done = o.lines.map(l => progress[o.id]?.[l.name] || 0), n = done.filter(Boolean).length;
      return h('button', { className: 'card', onclick: () => newGame(o.id) }, mini(o),
        h('span', {}, h('b', { textContent: t(o.name) }), t(o.idea), h('small', { textContent: t(o.level) }),
          h('span', { className: 'dots' }, ...done.map(dot), t('{n} of {all} lines', { n, all: done.length }))));
    }));
  const live = G && chess.history().length && !chess.isGameOver();
  $('resume').hidden = !live; if (live) $('resume').textContent = t('Continue: {name}', { name: t(op()?.name || 'Free game') });
}
function show() {
  const playing = location.hash === '#play' && G;
  $('play').hidden = !playing; $('openings').hidden = !!playing; $('promo').hidden = true;
  if (playing) { render(); engine.warm(); } else renderHome();
  scrollTo(0, 0);
}
const again = () => G.op === 'free' ? newGame('free', G.side) : newGame(G.op, null, G.choice === 'surprise' ? 'surprise' : G.target);

$('level').append(...engine.LEVELS.map((l, i) => h('option', { value: i })));
function applyLang() {
  setLang(settings.lang);
  document.documentElement.lang = lang();
  document.title = t('Chess opening trainer');
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = t(e.dataset.t));
  document.querySelectorAll('[data-label]').forEach(e => e.setAttribute('aria-label', t(e.dataset.label)));
  [...$('level').options].forEach((e, i) => e.textContent = t(engine.LEVELS[i].name));
  $('lang').value = lang();
}
$('lang').onchange = e => { settings.lang = e.target.value; store.set('settings', settings); applyLang(); renderHome(); render(); };
$('level').value = settings.level; $('help').value = settings.help;
$('level').onchange = e => { settings.level = +e.target.value; store.set('settings', settings); render(); };
$('help').onchange = e => {
  settings.help = e.target.value; store.set('settings', settings);
  if (!G) return;
  if (G.phase === 'you') step(); else if (G.phase === 'ask' && settings.help === 'off') step(); else render();
};
$('undo').onclick = takeBack; $('hint').onclick = hint; $('again').onclick = again;
$('flip').onclick = () => { G.flipped = !G.flipped; save(); render(); };
$('resume').onclick = () => location.hash = 'play';
$('first').onclick = () => look(0); $('last').onclick = () => look(Infinity);
$('prev').onclick = () => look((view ?? chess.history().length) - 1); $('next').onclick = () => look(view + 1);
$('copy').onclick = async e => {
  const b = e.currentTarget; let ok = true;
  try { await navigator.clipboard.writeText(new Chess2(chess).pgn()); } catch { ok = false; }
  b.textContent = t(ok ? 'Copied' : 'Copy failed'); setTimeout(() => b.textContent = t('Copy PGN'), 1500);
};
document.querySelectorAll('[data-free]').forEach(b => b.onclick = () => newGame('free', b.dataset.free));
addEventListener('hashchange', show);

const hot = self.claude?.hot;
hot?.snapshot?.(() => ({ game: snapshot(), settings }));
function boot(d) {
  if (d?.settings) { settings = { ...settings, ...d.settings }; $('level').value = settings.level; $('help').value = settings.help; }
  applyLang();
  const ok = restore(d?.game || store.get('game', null));
  show(); if (ok) step();
}
if (hot?.ready) hot.ready(boot); else boot(hot?.data ?? {});

// Installable, offline copy when served from its own web address.
if (self === top && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  document.head.append(h('link', { rel: 'manifest', href: 'manifest.webmanifest' }), h('link', { rel: 'apple-touch-icon', href: 'icon-180.png' }));
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
