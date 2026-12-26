import type { Match, Problem } from '@/lib/api';

type Language = Match['language'];
const prefix = 'algoarena:draft:';
const key = (match: Match) => prefix + match.meId + ':' + match.id;

export function readDraft(match: Match, problem: Problem, language: Language) {
  try {
    return localStorage.getItem(key(match) + ':' + language) ?? problem.starter[language];
  } catch {
    return problem.starter[language];
  }
}

export function preferredLanguage(match: Match) {
  try {
    const previous = sessionStorage.getItem(key(match));
    if (previous === 'python' || previous === 'cpp') return previous;
  } catch {
    /* Storage can be blocked. */
  }
  return match.language;
}

export function rememberLanguage(match: Match, language: Language) {
  try {
    sessionStorage.setItem(key(match), language);
  } catch {
    /* In-memory language selection is still available. */
  }
}

export function saveDraft(match: Match, language: Language, text: string) {
  const base = key(match);
  localStorage.setItem(base + ':expires', match.deadlineAt!);
  localStorage.setItem(base + ':' + language, text);
}

function clear(base: string) {
  localStorage.removeItem(base + ':python');
  localStorage.removeItem(base + ':cpp');
  localStorage.removeItem(base + ':expires');
  sessionStorage.removeItem(base);
}

export function cleanDrafts(match: Match) {
  try {
    if (match.status === 'completed' || match.status === 'cancelled') clear(key(match));
    const now = Date.parse(match.serverTime);
    for (const name of Object.keys(localStorage)) {
      if (!name.startsWith(prefix) || !name.endsWith(':expires')) continue;
      const expires = Date.parse(localStorage.getItem(name) || '');
      if (expires <= now) clear(name.slice(0, -8));
    }
  } catch {
    /* Storage can be blocked. */
  }
}
