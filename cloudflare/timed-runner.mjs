// Bounded, sequential scheduler; the injected tick retains its own STOP gate.
export async function runTimed({tick, intervalMs = 10000, maxTicks = 2, signal, sleep = ms => new Promise(resolve => setTimeout(resolve, ms))} = {}) {
  if (typeof tick !== 'function' || !Number.isSafeInteger(intervalMs) || intervalMs < 1 || intervalMs > 300000 || !Number.isSafeInteger(maxTicks) || maxTicks < 1 || maxTicks > 100) throw new TypeError('Invalid bounded scheduler options');
  let completed = 0;
  while (completed < maxTicks) {
    if (signal?.aborted) return {state:'STOP', completed};
    await sleep(intervalMs);
    if (signal?.aborted) return {state:'STOP', completed};
    const result = await tick();
    if (result?.state === 'STOP' || result?.state === 'HOLD') return {state:result.state, completed};
    if (result?.state === 'idle' || result?.state === 'IDLE') return {state:'IDLE', completed};
    if (!result || typeof result.state !== 'string') return {state:'HOLD', completed};
    completed++;
  }
  return {state:'COMPLETE', completed};
}
