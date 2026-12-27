import { UPSTREAM_AI_OPEN } from '@gitroom/helpers/utils/ai.closed';
import { aiRefused } from './ai.errors';

// for the services behind the upstream paths that are closed
export const assertUpstreamAi = () => {
  if (!UPSTREAM_AI_OPEN) {
    throw aiRefused('AI_OFF');
  }
};
