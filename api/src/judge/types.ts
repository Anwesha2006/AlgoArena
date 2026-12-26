import type { Problem } from '../bank';

/** Private data loaded by the worker from the immutable submission + problem. */
export type Task = {
  id: string;
  source: string;
  language: 'python' | 'cpp';
  kind: 'run' | 'submit';
  customInput?: string;
  problem: Problem;
};

export type Outcome = {
  verdict:
    | 'accepted'
    | 'wrong_answer'
    | 'compile_error'
    | 'runtime_error'
    | 'time_limit'
    | 'memory_limit'
    | 'infra_error'
    | 'success';
  output?: string;
  error?: string;
};
