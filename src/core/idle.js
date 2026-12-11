export function waitForIdle() {
  return new Promise((resolve) => {
    if (globalThis.requestIdleCallback) requestIdleCallback(resolve, { timeout: 1500 });
    else setTimeout(resolve, 50);
  });
}
