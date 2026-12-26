import { easy } from './easy';
import { medium } from './medium';
import type { Problem } from './model';

export type { Problem } from './model';

// Server-only fixtures. API responses must explicitly select public fields.
export const problems: Problem[] = [...easy, ...medium];
