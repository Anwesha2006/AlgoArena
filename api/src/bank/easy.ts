import { define, readList, readString } from './model';

export const easy = [
  define({
    id: 'reserve-lights',
    version: 1,
    title: 'Reserve Lights',
    difficulty: 'easy',
    tags: ['arrays', 'prefix sums'],
    statement: "An arena battery gains or loses charge after each round. It must hold at least k units at opening and after every round. Find the smallest opening charge that keeps the lights on. There is no upper capacity.",
    input: 'The first line contains n and k. The next line contains n signed changes in round order.',
    output: 'Print the minimum opening charge in units.',
    constraints: ['1 ≤ n ≤ 12,000', '0 ≤ k ≤ 10⁹', '−10⁶ ≤ change ≤ 10⁶'],
    read: readList('k'),
    cases: [
      ['5 3\n2 -5 1 -4 7', 9],
      ['3 7\n5 -2 -3', 7],
      ['1 0\n0', 0],
      ['1 1000000000\n-1000000', 1001000000],
      ['6 1\n-3 -2 0 2 -2 5', 6],
      ['4 0\n10 -11 -2 -3', 6],
      ['4 12\n1000000 1 2 3', 12],
      ['12000 1000000000\n' + '-1000000 '.repeat(5000) + '1 '.repeat(7000), 6000000000],
    ],
    reference: `n, k = map(int, input().split())
balance = low = 0
for change in map(int, input().split()):
    balance += change
    low = min(low, balance)
print(k - low)`,
  }),
  define({
    id: 'echo-window',
    version: 1,
    title: 'Echo Window',
    difficulty: 'easy',
    tags: ['hashing', 'sliding window'],
    statement: 'A sound desk logs one channel ID per beat. Two beats form an echo if their IDs match and their positions differ by at most d. Count all pairs of distinct beats that form echoes. A beat can appear in more than one pair.',
    input: 'The first line contains n and d. The second line contains n channel IDs in beat order.',
    output: 'Print the number of unordered echo pairs.',
    constraints: ['1 ≤ n ≤ 12,000', '0 ≤ d ≤ n', '1 ≤ channel ID ≤ 10⁹'],
    read: readList('d'),
    cases: [
      ['6 3\n1 2 1 1 2 1', 6],
      ['4 1\n3 3 3 2', 2],
      ['1 1\n2', 0],
      ['3 0\n7 7 7', 0],
      ['5 1\n1000000000 3 1000000000 3 1000000000', 0],
      ['5 5\n1 1 1 1 1', 10],
      ['8 2\n9 2 9 2 9 9 9 2', 6],
      ['12000 6000\n' + '1 '.repeat(12000), 53997000],
    ],
    reference: `from collections import Counter
n, d = map(int, input().split())
a = list(map(int, input().split()))
recent = Counter()
pairs = 0
for i, channel in enumerate(a):
    if i > d:
        recent[a[i - d - 1]] -= 1
    pairs += recent[channel]
    recent[channel] += 1
print(pairs)`,
  }),
  define({
    id: 'rally-reel',
    version: 1,
    title: 'Rally Reel',
    difficulty: 'easy',
    tags: ['strings', 'scanning'],
    statement: 'Each point goes to team A or B. A dot marks a break in play. Cut a longest consecutive clip of points in which the scorer changes on every point after the first. No break may occur in the clip. If clips tie, keep the earliest.',
    input: 'One string of A, B and . characters in chronological order.',
    output: 'Print the 1-based starting position and length of the clip. Print 0 0 if no point was scored.',
    constraints: ['1 ≤ string length ≤ 50,000'],
    read: readString,
    cases: [
      ['AABAB.BABA', '2 4'],
      ['..BBAABAB', '6 4'],
      ['.', '0 0'],
      ['A', '1 1'],
      ['BBBBA', '4 2'],
      ['.A.B.A.', '2 1'],
      ['BAB.ABABABA.BAB', '5 7'],
      ['AB'.repeat(25000), '1 50000'],
    ],
    reference: `best = start = length = 0
last = "."
for i, ch in enumerate(input(), 1):
    if ch == ".":
        length = 0
    else:
        length = length + 1 if ch != last else 1
        if length > best:
            start, best = i - length + 1, length
    last = ch
print(start, best)`,
  }),
  define({
    id: 'patch-kits',
    version: 1,
    title: 'Patch Kits',
    difficulty: 'easy',
    tags: ['strings', 'hashing'],
    statement: 'A jersey kit needs one patch for each letter of its design, including repeated letters. A bin contains loose patches. Each patch can be used once, in any order. Make as many complete kits as possible, then work out how many extra individual patches you need for one more kit.',
    input: 'The design on one line and the contents of the bin on the next. Each character is one patch.',
    output: 'Print the maximum number of kits and the minimum number of extra patches needed for the next kit.',
    constraints: ['1 ≤ length of each line ≤ 25,000', 'Only lowercase English letters appear.'],
    read: ['design = input()\nbin_patches = input()', 'string design, patches; cin >> design >> patches;'],
    cases: [
      ['aba\naaabbbaa', '2 1'],
      ['xyzz\nxxyy', '0 2'],
      ['a\nb', '0 1'],
      ['ab\nbaba', '2 2'],
      ['aaaa\nbaaaaaaaaa', '2 3'],
      ['xyzzy\nzzzyyyyx', '1 2'],
      ['abcc\nacacbbx', '1 2'],
      ['abcde'.repeat(5000) + '\n' + 'a'.repeat(25000), '0 20000'],
    ],
    reference: `from collections import Counter
need, stock = Counter(input()), Counter(input())
kits = min(stock[c] // k for c, k in need.items())
print(kits, sum(max(0, (kits + 1) * k - stock[c]) for c, k in need.items()))`,
  }),
  define({
    id: 'finish-camera',
    version: 1,
    title: 'Finish Camera',
    difficulty: 'easy',
    tags: ['arrays', 'scanning'],
    statement: 'A finish camera records the signed lead of the red team over the blue team at consecutive checkpoints. Positive means red leads, negative means blue leads and zero means tied. Count changes of leader. A tie preserves the last known leader. The first team to take a lead never counts as a change.',
    input: 'The first line contains n. The second line contains n signed leads in order.',
    output: 'Print the number of changes of leader.',
    constraints: ['1 ≤ n ≤ 12,000', '−10⁹ ≤ lead ≤ 10⁹'],
    read: readList(),
    cases: [
      ['7\n3 0 0 -1 -4 0 2', 2],
      ['4\n0 -2 0 -1', 0],
      ['1\n0', 0],
      ['2\n-1 1', 1],
      ['6\n0 0 0 8 0 0', 0],
      ['4\n-1000000000 1000000000 -1000000000 1000000000', 3],
      ['10\n0 0 1 -3 0 2 -1 -1 0 0', 3],
      ['12000\n' + '1 -1 '.repeat(6000), 11999],
    ],
    reference: `n = int(input())
leaders = [x > 0 for x in map(int, input().split()) if x]
print(sum(x != y for x, y in zip(leaders, leaders[1:])))`,
  }),
  define({
    id: 'badge-desk',
    version: 1,
    title: 'Badge Desk',
    difficulty: 'easy',
    tags: ['queues', 'simulation'],
    statement: 'Players line up at an empty badge desk. Each uppercase letter adds one player of that team to the back. A dash serves the front player, while a plus sends the front player to the back to fetch a photo. Both commands do nothing when the line is empty. Track the teams served, in order.',
    input: 'One string of uppercase English letters, + and -.',
    output: 'Print the sequence of served team letters with no spaces. If nobody was served, print 0.',
    constraints: ['1 ≤ command count ≤ 50,000'],
    read: readString,
    cases: [
      ['ABC+-D--', 'BCA'],
      ['-+ZZ+', 0],
      ['-', 0],
      ['A+--', 'A'],
      ['AB++--', 'AB'],
      ['-A-B-C--', 'ABC'],
      ['XY+Z++----', 'ZYX'],
      ['A'.repeat(24999) + 'B' + '+'.repeat(24999) + '-', 'B'],
    ],
    reference: `from collections import deque
q, served = deque(), []
for ch in input():
    if ch == "-":
        if q:
            served.append(q.popleft())
    elif ch == "+":
        q.rotate(-1)
    else:
        q.append(ch)
print("".join(served) or "0")`,
  }),
  define({
    id: 'silent-caption',
    version: 1,
    title: 'Silent Caption',
    difficulty: 'easy',
    tags: ['stacks', 'strings'],
    statement: 'A caption starts empty with typing enabled. A # switches between enabled and muted. Lowercase letters append to the caption only while enabled. An exclamation mark deletes the last character of the caption even while muted. Deleting from an empty caption does nothing.',
    input: 'One string of lowercase English letters, # and !.',
    output: 'Print the final caption or EMPTY if no characters remain.',
    constraints: ['1 ≤ string length ≤ 50,000'],
    read: readString,
    cases: [
      ['ab#cd!#e', 'ae'],
      ['!a!#b', 'EMPTY'],
      ['#', 'EMPTY'],
      ['a', 'a'],
      ['a##b#c#d!!z', 'az'],
      ['#ab!#x#!!!y#z', 'z'],
      ['!!!a!!!b#c##z#', 'b'],
      ['z'.repeat(25000) + '!'.repeat(24999) + 'a', 'za'],
    ],
    reference: `caption = []
enabled = True
for ch in input():
    if ch == "#":
        enabled = not enabled
    elif ch == "!":
        if caption:
            caption.pop()
    elif enabled:
        caption.append(ch)
print("".join(caption) or "EMPTY")`,
  }),
  define({
    id: 'tuning-gap',
    version: 1,
    title: 'Tuning Gap',
    difficulty: 'easy',
    tags: ['sorting', 'sets'],
    statement: 'The sound crew can tune a pair of microphones only if their recorded frequencies differ. Pick two distinct frequencies as close together as possible. If several pairs tie, choose the pair with the smallest lower frequency.',
    input: 'The first line contains n. The second line contains n frequencies.',
    output: 'Print the lower and higher frequencies, or a single -1 if there is no valid pair.',
    constraints: ['1 ≤ n ≤ 10,000', '1 ≤ frequency ≤ 10⁹'],
    read: readList(),
    cases: [
      ['6\n24 7 24 2 10 21', '7 10'],
      ['2\n33 33', -1],
      ['1\n1', -1],
      ['2\n1000000000 1', '1 1000000000'],
      ['4\n5 3 1 3', '1 3'],
      ['6\n3 82 83 1 86 9', '82 83'],
      ['4\n4 4 4 4', -1],
      ['10000\n' + Array.from({length: 10000}, (_, i) => 10000 - i).join(' '), '1 2'],
    ],
    reference: `n = int(input())
f = sorted(set(map(int, input().split())))
if len(f) < 2:
    print(-1)
else:
    gap, lo = min((y - x, x) for x, y in zip(f, f[1:]))
    print(lo, lo + gap)`,
  }),
  define({
    id: 'team-tab',
    version: 1,
    title: 'Team Tab',
    difficulty: 'easy',
    tags: ['sorting', 'greedy'],
    statement: 'A team buys every item on its list. It can arrange the items into any number of disjoint groups of exactly three. The cheapest item in each group is free. Leftovers cost full price. Find the smallest possible bill.',
    input: 'The first line contains n. The second line contains n item prices.',
    output: 'Print the minimum total price.',
    constraints: ['1 ≤ n ≤ 12,000', '1 ≤ price ≤ 10⁹'],
    read: readList(),
    cases: [
      ['7\n5 1 4 6 2 8 3', 22],
      ['2\n1 3', 4],
      ['1\n1000000000', 1000000000],
      ['3\n3 3 3', 6],
      ['4\n3 10 50 20', 73],
      ['5\n1000000000 1000000000 1000000000 1000000000 1000000000', 4000000000],
      ['6\n4 8 3 8 8 3', 23],
      ['12000\n' + '8 1 2 '.repeat(4000), 29336],
    ],
    reference: `n = int(input())
a = sorted(map(int, input().split()), reverse=True)
print(sum(a) - sum(a[2::3]))`,
  }),
  define({
    id: 'spotlight-time',
    version: 1,
    title: 'Spotlight Time',
    difficulty: 'easy',
    tags: ['intervals', 'arrays'],
    statement: 'A spotlight turns on for d seconds whenever a point is scored. If another point comes while it is on, the light stays on until d seconds after that new point. Simultaneous points have the same effect as one point. Count the total time lit, including the time after the last point.',
    input: 'The first line contains n and d. The second line contains n nondecreasing point times in seconds.',
    output: 'Print the total number of seconds lit.',
    constraints: ['1 ≤ n ≤ 12,000', '1 ≤ d ≤ 10⁹', '0 ≤ time ≤ 10⁹'],
    read: readList('d'),
    cases: [
      ['4 5\n2 4 9 16', 17],
      ['3 2\n5 5 5', 2],
      ['1 1000000000\n1000000000', 1000000000],
      ['2 1\n0 1', 2],
      ['5 10\n0 2 4 6 8', 18],
      ['4 4\n0 0 5 7', 10],
      ['4 10\n0 11 22 33', 40],
      ['12000 5\n' + '0 '.repeat(5999) + '4 6 ' + '9 '.repeat(5999), 14],
    ],
    reference: `n, d = map(int, input().split())
a = list(map(int, input().split()))
print(d + sum(min(d, y - x) for x, y in zip(a, a[1:])))`,
  }),
  define({
    id: 'relay-cards',
    version: 1,
    title: 'Relay Cards',
    difficulty: 'easy',
    tags: ['traversal', 'sets'],
    statement: 'Cards numbered 1 to n pass a relay baton. Start on card k. Each card points to another card or to 0, which ends the relay. Stop just before visiting a card for the second time, or on reaching 0. Count the distinct cards visited and identify where the baton was headed when you stopped.',
    input: 'The first line contains n and k. The next line contains n destinations in card order.',
    output: 'Print the number of distinct cards visited followed by the repeated card number, or 0 in place of a repeated number if the relay ended.',
    constraints: ['1 ≤ k ≤ n ≤ 10,000', '0 ≤ destination ≤ n'],
    read: readList('k'),
    cases: [
      ['5 2\n5 4 0 1 4', '4 4'],
      ['4 4\n0 1 2 3', '4 0'],
      ['1 1\n1', '1 1'],
      ['1 1\n0', '1 0'],
      ['3 1\n0 3 2', '1 0'],
      ['5 5\n2 3 4 5 1', '5 5'],
      ['5 3\n2 3 5 5 5', '2 5'],
      ['10000 1\n' + Array.from({length: 9999}, (_, i) => i + 2).join(' ') + ' 5000', '10000 5000'],
    ],
    reference: `n, k = map(int, input().split())
a = list(map(int, input().split()))
seen = set()
while k and k not in seen:
    seen.add(k)
    k = a[k - 1]
print(len(seen), k)`,
  }),
  define({
    id: 'ring-banners',
    version: 1,
    title: 'Ring Banners',
    difficulty: 'easy',
    tags: ['strings', 'circular arrays'],
    statement: 'Arena seats form a ring in clockwise order. Each occupied seat shows one team letter. Each fan looks clockwise past all empty seats to the next other fan. Count fans who see their own team letter. With fewer than two fans, nobody sees another fan.',
    input: 'One string in clockwise order. Uppercase English letters are teams and a dot is an empty seat.',
    output: 'Print the number of fans who see their own team letter.',
    constraints: ['1 ≤ seat count ≤ 50,000'],
    read: readString,
    cases: [
      ['.A.BBA.', 2],
      ['R..R', 2],
      ['.', 0],
      ['.B..', 0],
      ['ABAB', 0],
      ['AAA..A', 4],
      ['...ABCA...', 1],
      ['A.'.repeat(25000), 25000],
    ],
    reference: `s = input().replace(".", "")
print(sum(c == s[i-1] for i, c in enumerate(s)) if len(s) >= 2 else 0)`,
  }),
];
