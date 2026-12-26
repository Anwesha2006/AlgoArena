import { define, readList, readString } from './model';

export const medium = [
  define({
    id: 'even-replays',
    version: 1,
    title: 'Even Replays',
    difficulty: 'medium',
    tags: ['prefix sums', 'hashing'],
    statement: 'A replay desk tracks points by team A or B and pauses marked with a dot. Count consecutive clips with an equal, positive number of A and B points. Pauses may appear anywhere in a clip, even at its ends. Two clips are different if either endpoint differs.',
    input: 'One string of A, B and . characters.',
    output: 'Print the number of qualifying clips.',
    constraints: ['1 ≤ string length ≤ 50,000'],
    read: readString,
    cases: [
      ['.AB.', 4],
      ['ABAB', 4],
      ['A', 0],
      ['......', 0],
      ['.A.B.A.', 8],
      ['AAABBB', 3],
      ['BB..BA.A', 7],
      ['AB'.repeat(25000), 625000000],
    ],
    reference: `from collections import Counter
freq = Counter({0: 1})
balance = pauses = result = 0
for ch in input():
    balance += (ch == "A") - (ch == "B")
    pauses = pauses + 1 if ch == "." else 0
    result += freq[balance] - pauses
    freq[balance] += 1
print(result)`,
  }),
  define({
    id: 'signal-hop',
    version: 1,
    title: 'Signal Hop',
    difficulty: 'medium',
    tags: ['monotonic stack', 'arrays'],
    statement: 'Signal towers stand at unit intervals along a straight track. Each tower sends a single pulse to the first strictly taller tower to its right. A tower with no such receiver sends nothing. The cost of a pulse is the distance between its sender and receiver. Add up the cost for the full track.',
    input: 'The first line contains n. The second line contains n heights in order from left to right.',
    output: 'Print the total cost.',
    constraints: ['1 ≤ n ≤ 12,000', '1 ≤ height ≤ 10⁹'],
    read: readList(),
    cases: [
      ['5\n4 2 2 5 1', 6],
      ['4\n1 2 3 4', 3],
      ['1\n8', 0],
      ['5\n5 4 3 2 1', 0],
      ['5\n1 1 1 1 1', 0],
      ['5\n2 1 3 2 4', 6],
      ['8\n7 1 3 6 7 4 5 1000000000', 15],
      ['12000\n' + '1 '.repeat(11999) + '2', 71994000],
    ],
    reference: `n = int(input())
a = list(map(int, input().split()))
waiting = []
cost = 0
for i, height in enumerate(a):
    while waiting and a[waiting[-1]] < height:
        cost += i - waiting.pop()
    waiting.append(i)
print(cost)`,
  }),
  define({
    id: 'transfer-slot',
    version: 1,
    title: 'Transfer Slot',
    difficulty: 'medium',
    tags: ['binary search', 'arithmetic'],
    statement: 'A camera uploads n clips one by one. A link of integer speed s sends up to s units of data per second. Each clip starts on a new second. After finishing each clip except the last, the camera must spend one full second switching files. Find the smallest positive speed that finishes all uploads within h seconds.',
    input: 'The first line contains n and h. The second line contains n clip sizes in data units.',
    output: 'Print the minimum speed, or -1 if no speed can meet the deadline.',
    constraints: ['1 ≤ n ≤ 12,000', '1 ≤ h ≤ 10⁹', '1 ≤ clip size ≤ 10⁹'],
    read: readList('h'),
    cases: [
      ['3 8\n7 4 10', 4],
      ['3 4\n1 2 3', -1],
      ['1 1\n1000000000', 1000000000],
      ['2 3\n1 100', 100],
      ['3 1000000000\n1 2 3', 1],
      ['4 10\n3 4 5 6', 3],
      ['3 5\n1000000000 1000000000 1000000000', 1000000000],
      ['12000 35999\n' + '999 '.repeat(12000), 500],
    ],
    reference: `n, h = map(int, input().split())
a = list(map(int, input().split()))
lo, hi = 1, max(a)
while lo < hi:
    s = (lo + hi) // 2
    if sum((v + s - 1) // s for v in a) + n - 1 <= h:
        hi = s
    else:
        lo = s + 1
print(lo if h >= 2 * n - 1 else -1)`,
  }),
  define({
    id: 'single-access',
    version: 1,
    title: 'Single Access',
    difficulty: 'medium',
    tags: ['breadth-first search', 'grids'],
    statement: 'A courier starts in the top-left of a rectangular arena and must reach the bottom-right. Each move goes to one side-adjacent cell, never diagonally. A dot is open floor. Each # is a locked gate. The courier has a pass that allows entry to one locked cell once during the entire trip. Entering it takes one move, just like open floor.',
    input: 'The first line contains rows r and columns c. Next come r lines of c characters each, with no spaces.',
    output: 'Print the minimum number of moves, or -1 if the destination is unreachable.',
    constraints: ['1 ≤ r, c ≤ 220', 'Both start and destination are open.', 'Cells contain only . or #.'],
    read: ['r, c = map(int, input().split())\ngrid = [input() for _ in range(r)]',
      'int r, c; cin >> r >> c;\nvector<string> grid(r);\nfor (auto& row : grid) cin >> row;'],
    cases: [
      ['3 4\n..#.\n####\n....', 5],
      ['2 4\n.##.\n.##.', -1],
      ['1 1\n.', 0],
      ['1 5\n..#..', 4],
      ['4 1\n.\n#\n#\n.', -1],
      ['4 6\n.#...#\n...#.#\n####.#\n####..', 8],
      ['5 7\n..#..#.\n#.#..#.\n#.#..#.\n#.#..#.\n....##.', 12],
      ['220 220\n' + ('.'.repeat(220) + '\n').repeat(109) + '#'.repeat(220) + '\n' +
        ('.'.repeat(220) + '\n').repeat(110), 438],
    ],
    reference: `from collections import deque
r, c = map(int, input().split())
grid = [input() for _ in range(r)]
queue = deque([(0, 0, 0, 0)])
seen = {(0, 0, 0)}
while queue:
    i, j, used, d = queue.popleft()
    if (i, j) == (r - 1, c - 1):
        print(d)
        break
    for x, y in ((i+1, j), (i-1, j), (i, j+1), (i, j-1)):
        if 0 <= x < r and 0 <= y < c:
            u = used + (grid[x][y] == "#")
            if u <= 1 and (x, y, u) not in seen:
                seen.add((x, y, u))
                queue.append((x, y, u, d+1))
else:
    print(-1)`,
  }),
  define({
    id: 'ribbon-budget',
    version: 1,
    title: 'Ribbon Budget',
    difficulty: 'medium',
    tags: ['sliding window', 'strings'],
    statement: 'A ribbon of panels displays red, green or blue. A technician may repaint up to k individual panels to any of the three colors. Find the longest consecutive section that can be made a single color. When several sections tie, choose the earliest start.',
    input: 'The first line contains the repaint budget k. The next line contains a string of R, G and B characters.',
    output: 'Print the length of the chosen section followed by its 1-based start.',
    constraints: ['1 ≤ panel count ≤ 48,000', '0 ≤ k ≤ panel count'],
    read: ['k = int(input())\ns = input()', 'int k; cin >> k;\nstring s; cin >> s;'],
    cases: [
      ['1\nRRBGRRG', '3 1'],
      ['0\nRGBBBB', '4 3'],
      ['1\nG', '1 1'],
      ['5\nRGGBR', '5 1'],
      ['0\nRGBRGB', '1 1'],
      ['2\nGRRRBBRRRG', '8 2'],
      ['1\nGBBRRRR', '5 3'],
      ['32000\n' + 'RGB'.repeat(16000), '48000 1'],
    ],
    reference: `k = int(input())
s = input()
best = start = 0
for color in "RGB":
    left = cost = 0
    for right, ch in enumerate(s):
        cost += ch != color
        while cost > k:
            cost -= s[left] != color
            left += 1
        size = right - left + 1
        if (size, -left) > (best, -start):
            best, start = size, left
print(best, start + 1)`,
  }),
  define({
    id: 'stream-slots',
    version: 1,
    title: 'Stream Slots',
    difficulty: 'medium',
    tags: ['dynamic programming', 'binary search', 'sorting'],
    statement: 'An arena has one broadcast channel. Each proposed show has a fixed starting time, ending time and audience score. Accepting a show requires broadcasting all of it. After a show ends, wait at least g minutes before another starts. Choose shows to maximize the sum of their scores. A start exactly g minutes after an end is allowed.',
    input: 'The first line contains n and g. Each of the following n lines contains start, end and score, in no particular show order.',
    output: 'Print the maximum total audience score.',
    constraints: ['1 ≤ n ≤ 3,000', '0 ≤ g ≤ 10⁹', '0 ≤ start < end ≤ 10⁹', '1 ≤ score ≤ 10⁹'],
    read: ['n, g = map(int, input().split())\nshows = [tuple(map(int, input().split())) for _ in range(n)]',
      'int n, g; cin >> n >> g;\nvector<array<int, 3>> shows(n);\nfor (auto& show : shows) cin >> show[0] >> show[1] >> show[2];'],
    cases: [
      ['3 1\n0 8 10\n4 8 6\n0 3 5', 11],
      ['2 2\n1 3 4\n4 5 8', 8],
      ['1 1000000000\n0 1 8', 8],
      ['3 0\n0 1 4\n0 1 6\n1 2 5', 11],
      ['4 0\n3 4 1000000000\n2 3 1000000000\n1 2 1000000000\n0 1 1000000000', 4000000000],
      ['4 1\n1 8 20\n0 4 7\n3 5 9\n6 9 8', 20],
      ['5 0\n0 5 12\n0 2 8\n2 9 13\n5 10 8\n9 10 4', 25],
      ['3000 0\n' + Array.from({length: 3000}, (_, i) => [i, i + 1, 999999].join(' ')).join('\n'), 2999997000],
    ],
    reference: `from bisect import bisect_right
n, g = map(int, input().split())
shows = [tuple(map(int, input().split())) for _ in range(n)]
dp, ends = [0], []
for start, end, score in sorted(shows, key=lambda x: x[1]):
    compatible = bisect_right(ends, start - g)
    dp.append(max(dp[-1], dp[compatible] + score))
    ends.append(end)
print(dp[-1])`,
  }),
  define({
    id: 'split-hall',
    version: 1,
    title: 'Split Hall',
    difficulty: 'medium',
    tags: ['trees', 'traversal', 'subtree sums'],
    statement: 'A venue has n halls linked by two-way corridors. Exactly one simple path connects each pair of halls. Close exactly one corridor to form two groups of halls. Minimize the absolute difference between the total numbers of fans in the two groups, and count how many corridors achieve that minimum.',
    input: 'The first line contains n. The second line gives fan counts in halls 1 through n. Each of the following n − 1 lines contains two halls joined by a corridor.',
    output: 'Print the smallest difference followed by the number of optimal corridors.',
    constraints: ['2 ≤ n ≤ 4,000', '0 ≤ fans per hall ≤ 10⁹', 'Hall numbers are from 1 to n.'],
    read: ['n = int(input())\nfans = list(map(int, input().split()))\nedges = [tuple(map(int, input().split())) for _ in range(n-1)]',
      'int n; cin >> n;\nvector<long long> fans(n);\nfor (auto& count : fans) cin >> count;\nvector<pair<int, int>> edges(n - 1);\nfor (auto& e : edges) cin >> e.first >> e.second;'],
    cases: [
      ['4\n1 1 1 1\n1 2\n2 3\n3 4', '0 1'],
      ['4\n1 1 1 1\n1 2\n1 3\n1 4', '2 3'],
      ['2\n0 0\n2 1', '0 1'],
      ['2\n3 10\n1 2', '7 1'],
      ['4\n1000000000 1000000000 1000000000 1000000000\n3 1\n3 4\n2 3', '2000000000 3'],
      ['5\n5 0 0 0 5\n2 1\n3 2\n3 4\n4 5', '0 4'],
      ['6\n2 1 0 5 4 3\n2 3\n3 1\n1 4\n1 6\n6 5', '1 1'],
      ['4000\n' + '1 '.repeat(3999) + '1\n' +
        Array.from({length: 3999}, (_, i) => [i + 1, i + 2].join(' ')).join('\n'), '0 1'],
    ],
    reference: `n = int(input())
fans = list(map(int, input().split()))
total = sum(fans)
adj = [[] for _ in range(n)]
for _ in range(n - 1):
    a, b = map(int, input().split())
    adj[a-1].append(b-1)
    adj[b-1].append(a-1)
parent, order = [-1] * n, [0]
for i in order:
    for j in adj[i]:
        if j != parent[i]:
            parent[j] = i
            order.append(j)
for i in reversed(order[1:]):
    fans[parent[i]] += fans[i]
diff = [abs(total - 2 * x) for x in fans[1:]]
best = min(diff)
print(best, diff.count(best))`,
  }),
  define({
    id: 'two-seat-lift',
    version: 1,
    title: 'Two-Seat Lift',
    difficulty: 'medium',
    tags: ['sorting', 'two pointers'],
    statement: 'A two-seat lift can carry exactly two equipment bags when their combined weight lies between low and high, inclusive. Count the different pairs that could be taken on a single trip. Bags at different positions in the input are distinct, even if their weights are equal. The order of the two bags does not matter.',
    input: 'The first line contains n, low and high. The second line contains n bag weights.',
    output: 'Print the number of valid unordered pairs.',
    constraints: ['1 ≤ n ≤ 12,000', '1 ≤ low ≤ high ≤ 2 × 10⁹', '1 ≤ weight ≤ 10⁹'],
    read: readList('low', 'high'),
    cases: [
      ['5 4 6\n1 2 2 3 5', 5],
      ['3 4 4\n2 2 2', 3],
      ['1 1 10\n5', 0],
      ['2 2000000000 2000000000\n1000000000 1000000000', 1],
      ['3 1 1\n1 1 1', 0],
      ['4 10 11\n1 9 9 2', 4],
      ['5 1 50\n5 4 3 1 2', 10],
      ['12000 4 4\n' + '1 2 3 '.repeat(4000), 23998000],
    ],
    reference: `n, low, high = map(int, input().split())
a = sorted(map(int, input().split()))
def at_most(limit):
    i, j, count = 0, n - 1, 0
    while i < j:
        if a[i] + a[j] <= limit:
            count += j - i
            i += 1
        else:
            j -= 1
    return count
print(at_most(high) - at_most(low - 1))`,
  }),
];
