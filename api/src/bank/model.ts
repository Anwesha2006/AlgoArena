export type Example = { input: string; output: string };

export type Problem = {
  id: string;
  version: number;
  title: string;
  difficulty: 'easy' | 'medium';
  tags: string[];
  statement: string;
  input: string;
  output: string;
  constraints: string[];
  samples: Example[];
  starter: { python: string; cpp: string };
  hidden: Example[];
  /** Trusted, offline reference in Python 3. Never run by the API. */
  reference: string;
  cpuSeconds: number;
  memoryKb: number;
};

type Draft = Omit<Problem, 'samples' | 'hidden' | 'starter' | 'memoryKb' | 'cpuSeconds'> & {
  cases: [string, string | number][];
  read: [python: string, cpp: string];
};

// The first two fixtures double as worked input/output examples. Expected
// answers are part of the frozen data, never calculated by running code here.
export function define({ cases, read, ...metadata }: Draft): Problem {
  const fixtures = cases.map(([input, expected]) => ({
    input: input.trim() + '\n',
    output: String(expected) + '\n',
  }));
  return {
    ...metadata,
    cpuSeconds: 2,
    memoryKb: 131072,
    samples: fixtures.slice(0, 2),
    hidden: fixtures.slice(2),
    starter: {
      python: read[0] + '\n\n# Write your solution here.\n',
      cpp: [
        '#include <bits/stdc++.h>',
        'using namespace std;',
        '',
        'int main() {',
        '    ios::sync_with_stdio(false);',
        '    cin.tie(nullptr);',
        '',
        ...read[1].split('\n').map((line) => '    ' + line),
        '',
        '    // Write your solution here.',
        '',
        '    return 0;',
        '}',
        '',
      ].join('\n'),
    },
  };
}

export const readString: [string, string] = ['s = input()', 'string s; cin >> s;'];

export function readList(...parameters: string[]): [string, string] {
  const names = ['n', ...parameters];
  return [
    (parameters.length ? names.join(', ') + ' = map(int, input().split())' : 'n = int(input())')
      + '\na = list(map(int, input().split()))',
    'int ' + names.join(', ') + '; cin >> ' + names.join(' >> ') + ';\n'
      + 'vector<int> a(n);\nfor (int& value : a) cin >> value;',
  ];
}
