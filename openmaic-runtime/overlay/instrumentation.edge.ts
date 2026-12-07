/**
 * Edge compilation replacement for the Node-only instrumentation entry.
 *
 * `instrumentation.ts` returns before this is ever executed on Edge. Keeping
 * an explicit no-op export also prevents webpack from tracing the Node-only
 * persistence graph (`pg`, `fs`, streams) while compiling that entry.
 */
export async function registerNodeInstrumentation(): Promise<void> {}
