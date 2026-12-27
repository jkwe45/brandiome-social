// Upstream's AI features that call a provider directly and cannot be metered:
// the agent and copilot, autopost writing, clipping, AI video and slides, AI
// generation over MCP, the post generator. They stay closed whatever keys are
// set. Opening one means moving it behind AiUsageService first
export const UPSTREAM_AI_OPEN: boolean = false;

// what upstream's provider clients are built with, so that a path nobody
// noticed is refused by the provider instead of spending money
export const CLOSED_AI_KEY = 'closed-unmetered-ai-path';
