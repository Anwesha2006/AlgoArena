import assert from 'node:assert/strict';
import test from 'node:test';
import { problems } from './index';

test('the complete bank contains distinct, versioned originals', () => {
  assert.equal(problems.length, 20);
  assert.equal(problems.filter(p => p.difficulty === 'easy').length, 12);
  assert.equal(problems.filter(p => p.difficulty === 'medium').length, 8);
  assert.equal(new Set(problems.map(p => p.id)).size, problems.length);
  assert.equal(new Set(problems.map(p => p.title)).size, problems.length);
});

// Independent, deliberately simple solvers for small fixtures. The final
// fixture for each task hits a declared limit and has a closed-form answer.
const solve: Record<string, (s: string) => number | string> = {
  'reserve-lights': s => {
    const [, k, ...a] = numbers(s);
    return a.reverse().reduce((needed, delta) => Math.max(k, needed - delta), k);
  },
  'echo-window': s => {
    const [, d, ...a] = numbers(s);
    return a.reduce((total, x, i) =>
      total + a.slice(i + 1, i + 1 + d).filter(y => x === y).length, 0);
  },
  'rally-reel': s => {
    let start = 0, best = 0;
    for (let i = 0; i < s.length; i++) {
      for (let j = i; j < s.length; j++) {
        if (s[j] === '.' || (j > i && s[j] === s[j-1])) break;
        if (j - i + 1 > best) {
          best = j - i + 1;
          start = i + 1;
        }
      }
    }
    return [start, best].join(' ');
  },
  'patch-kits': s => {
    const [design, bin] = s.split('\n');
    let kits = 0;
    const patches = Array.from(bin);
    while (true) {
      let missing = 0;
      for (const letter of design) {
        const i = patches.indexOf(letter);
        if (i < 0) missing++;
        else patches.splice(i, 1);
      }
      if (missing) return [kits, missing].join(' ');
      kits++;
    }
  },
  'finish-camera': s => {
    let last = 0, changes = 0;
    for (const x of numbers(s).slice(1)) {
      if (last * x < 0) changes++;
      if (x) last = Math.sign(x);
    }
    return changes;
  },
  'badge-desk': s => {
    const line: string[] = [];
    let result = '';
    for (const ch of s) {
      if (ch === '-') result += line.shift() ?? '';
      else if (ch === '+') {
        if (line.length) line.push(line.shift()!);
      } else line.push(ch);
    }
    return result || '0';
  },
  'silent-caption': s => {
    let result = '';
    for (const [i, segment] of s.split('#').entries()) {
      for (const ch of segment) {
        if (ch === '!') result = result.slice(0, -1);
        else if (i % 2 === 0) result += ch;
      }
    }
    return result || 'EMPTY';
  },
  'tuning-gap': s => {
    const a = numbers(s).slice(1);
    let gap = Infinity, low = Infinity;
    for (const x of a) for (const y of a) {
      if (x < y && (y - x < gap || (y - x === gap && x < low))) {
        low = x;
        gap = y - x;
      }
    }
    return isFinite(low) ? [low, low + gap].join(' ') : -1;
  },
  'team-tab': s => {
    // The i-th most expensive free item needs at least 3i items that
    // expensive. Adjacent groups in sorted order attain all those bounds.
    const prices = numbers(s).slice(1).sort((a, b) => a - b);
    let paid = 0;
    while (prices.length) {
      paid += prices.pop()!;
      paid += prices.pop() ?? 0;
      prices.pop();
    }
    return paid;
  },
  'spotlight-time': s => {
    const [, d, ...a] = numbers(s);
    let total = 0, end = 0;
    for (const t of a) {
      total += t + d - Math.max(end, t);
      end = t + d;
    }
    return total;
  },
  'relay-cards': s => {
    const [, k, ...a] = numbers(s);
    const route: number[] = [];
    let i = k;
    while (i !== 0 && !route.includes(i)) {
      route.push(i);
      i = a[i - 1];
    }
    return [route.length, i].join(' ');
  },
  'ring-banners': s => {
    let total = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '.') continue;
      const other = (s.slice(i+1) + s.slice(0, i)).match(/[A-Z]/);
      if (other?.[0] === s[i]) total++;
    }
    return total;
  },
  'even-replays': s => {
    let count = 0;
    for (let i = 0; i < s.length; i++) for (let j = i+1; j <= s.length; j++) {
      const sub = s.slice(i, j);
      if (sub.includes('A') && sub.split('A').length === sub.split('B').length) count++;
    }
    return count;
  },
  'signal-hop': s => {
    const a = numbers(s).slice(1);
    return sum(a.map((h, i) => 1 + a.slice(i+1).findIndex(x => x > h)));
  },
  'transfer-slot': s => {
    const [n, h, ...a] = numbers(s);
    if (2*n-1 > h) return -1;
    if (2*n-1 === h) return Math.max(...a);
    assert.ok(Math.max(...a) <= 1000);
    for (let speed = 1; speed <= Math.max(...a); speed++) {
      if (sum(a.map(v => Math.ceil(v / speed))) + n - 1 <= h) return speed;
    }
    throw Error('No feasible speed');
  },
  'single-access': s => {
    // Try removing each gate separately and then run an ordinary flood fill.
    const [dims, ...rows] = s.split('\n');
    const [r, c] = numbers(dims);
    const cells = rows.join('');
    assert.equal(cells.length, r*c);
    let best = Infinity;
    for (let pass = -1; pass < cells.length; pass++) {
      if (pass >= 0 && cells[pass] !== '#') continue;
      const dist = Array<number>(cells.length).fill(Infinity);
      dist[0] = 0;
      const queue = [0];
      for (const i of queue) {
        const next = [i+c, i-c];
        if (i % c) next.push(i-1);
        if (i % c !== c-1) next.push(i+1);
        for (const j of next) {
          if (dist[j] === Infinity && (j === pass || cells[j] === '.')) {
            dist[j] = dist[i]+1;
            queue.push(j);
          }
        }
      }
      best = Math.min(best, dist[cells.length-1]);
    }
    return isFinite(best) ? best : -1;
  },
  'ribbon-budget': s => {
    const [budget, panels] = s.split('\n');
    for (let size = panels.length; size > 0; size--) {
      for (let i = 0; i + size <= panels.length; i++) {
        const section = Array.from(panels.slice(i, i + size));
        if (['R', 'G', 'B'].some(ch => section.filter(x => x !== ch).length <= Number(budget))) {
          return [size, i+1].join(' ');
        }
      }
    }
    throw Error('No section found');
  },
  'stream-slots': s => {
    const [[, gap], ...shows] = s.split('\n').map(numbers);
    // Longest path ending at each show, considering all earlier shows.
    shows.sort(([a], [b]) => a - b);
    const best: number[] = [];
    for (const [i, [start, , score]] of shows.entries()) {
      best[i] = score;
      for (let j = 0; j < i; j++) {
        if (shows[j][1] + gap <= start) best[i] = Math.max(best[i], best[j] + score);
      }
    }
    return Math.max(...best);
  },
  'split-hall': s => {
    const [[n], weights, ...edges] = s.split('\n').map(numbers);
    const differences = edges.map(edge => {
      const group = new Set([1]);
      for (const i of group) {
        for (const e of edges) {
          if (e !== edge && e.includes(i)) group.add(e[0] + e[1] - i);
        }
      }
      assert.ok(group.size < n);
      return Math.abs(sum(weights.map((x,i) => group.has(i+1) ? x : -x)));
    });
    const best = Math.min(...differences);
    return [best, differences.filter(x => x === best).length].join(' ');
  },
  'two-seat-lift': s => {
    const [, low, high, ...a] = numbers(s);
    let count = 0;
    for (let i = 0; i < a.length; i++) {
      for (const b of a.slice(i+1)) if (low <= a[i] + b && a[i] + b <= high) count++;
    }
    return count;
  },
};

function numbers(s: string) {
  return s.split(/\s+/).map(Number);
}

function sum(a: number[]) {
  return a.reduce((x, y) => x+y, 0);
}

const stress: Record<string, number | string> = {
  'reserve-lights': 1e9 + 5000 * 1e6,
  'echo-window': (11999 + 6000) * 6000 / 2,
  'rally-reel': '1 50000',
  'patch-kits': '0 20000',
  'finish-camera': 12000 - 1,
  'badge-desk': 'B',
  'silent-caption': 'za',
  'tuning-gap': '1 2',
  'team-tab': 4000 * (8+1+2) - (1333*8 + 1333*2 + 1334),
  'spotlight-time': 9 + 5,
  'relay-cards': '10000 5000',
  'ring-banners': 50000 / 2,
  'even-replays': 25000 ** 2,
  'signal-hop': 11999 * 12000 / 2,
  'transfer-slot': Math.ceil(999 / 2),
  'single-access': 219 + 219,
  'ribbon-budget': '48000 1',
  'stream-slots': 3000 * 999999,
  'split-hall': '0 1',
  'two-seat-lift': 4000 * 4000 + 4000 * 3999 / 2,
};

for (const p of problems) {
  test(p.id + ' fits the judge limits and agrees with independent answers', () => {
    assert.match(p.id, /^[a-z]+(?:-[a-z]+)*$/);
    assert.equal(p.version, 1);
    assert.equal(p.samples.length, 2);
    assert.equal(p.hidden.length, 6);
    assert.ok(p.constraints.length && p.tags.length);
    assert.ok(p.input && p.output && p.statement && p.reference);
    assert.match(p.starter.cpp, /int main\(\)/);
    assert.match(p.starter.python, /input\(\)/);
    assert.equal(p.cpuSeconds, 2);
    assert.equal(p.memoryKb, 131072);
    const cases = [...p.samples, ...p.hidden];
    assert.equal(new Set(cases.map(c => c.input)).size, cases.length);
    for (const [i, c] of cases.entries()) {
      assert.ok(Buffer.byteLength(c.input) <= 60 * 1024);
      assert.ok(Buffer.byteLength(c.output) <= 128);
      assert.ok(c.input.endsWith('\n') && c.output.endsWith('\n'));
      if (i !== cases.length - 1) assert.ok(c.input.length <= 128);
      const expected = i === cases.length - 1 ? stress[p.id] : solve[p.id](c.input.trim());
      assert.equal(c.output.trim(), String(expected), 'case ' + (i+1));
    }
  });
}
