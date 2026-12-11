import '@testing-library/jest-dom';

interface NodeLikeGlobal {
  process?: {
    env?: Record<string, string | undefined>;
  };
}

const env = (globalThis as NodeLikeGlobal).process?.env;
if (env && !env.DEBUG_PRINT_LIMIT) {
  env.DEBUG_PRINT_LIMIT = '1500';
}
