// What every app's ask.mjs shares (its answers for the AI apps' door: deploy/ask-worker.mjs runs them,
// mcp/read.js asks). Nothing here touches a page.

// A sentence for the person (not a fault): the door passes it on as it is.
export const say = message => Object.assign(new Error(message), { say: true });
const has = v => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
// An answer without its empty parts.
export const tidy = o => Object.fromEntries(Object.entries(o).filter(([, v]) => has(v)));
