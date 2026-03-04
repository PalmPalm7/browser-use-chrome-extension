/**
 * Auto-wait / stability detection.
 *
 * After every action we wait for the page to stabilize before taking
 * the next snapshot. "Stable" means:
 *   1. No pending network requests (Resource loading settled)
 *   2. The AX tree structure hasn't changed for N ms
 *
 * This replaces Playwright's auto-wait without pulling in the library.
 */

const DEFAULT_TIMEOUT = 10000;   // Max wait before giving up
const SETTLE_DELAY = 600;        // AX tree must be unchanged for this long
const POLL_INTERVAL = 300;       // How often to check

/**
 * Wait for network idle — no inflight requests for a brief window.
 */
export async function waitForNetworkIdle(debuggee, timeout = DEFAULT_TIMEOUT) {
  await chrome.debugger.sendCommand(debuggee, 'Network.enable');

  return new Promise((resolve) => {
    let pending = 0;
    let idleTimer = null;
    let overallTimer = null;

    function tryResolve() {
      cleanup();
      resolve();
    }

    function cleanup() {
      if (idleTimer) clearTimeout(idleTimer);
      if (overallTimer) clearTimeout(overallTimer);
      chrome.debugger.onEvent.removeListener(handler);
    }

    function resetIdle() {
      if (idleTimer) clearTimeout(idleTimer);
      if (pending <= 0) {
        idleTimer = setTimeout(tryResolve, 400);
      }
    }

    function handler(source, method) {
      if (source.tabId !== debuggee.tabId) return;
      if (method === 'Network.requestWillBeSent') {
        pending++;
        if (idleTimer) clearTimeout(idleTimer);
      } else if (
        method === 'Network.loadingFinished' ||
        method === 'Network.loadingFailed'
      ) {
        pending = Math.max(0, pending - 1);
        resetIdle();
      }
    }

    chrome.debugger.onEvent.addListener(handler);

    // Start the idle check immediately (page might already be idle)
    resetIdle();

    // Hard timeout
    overallTimer = setTimeout(tryResolve, timeout);
  });
}

/**
 * Wait for the AX tree to stabilize (stop changing).
 * Compares a rough hash of the tree at intervals.
 */
export async function waitForAXStable(debuggee, timeout = DEFAULT_TIMEOUT) {
  const start = Date.now();
  let lastHash = '';
  let stableSince = 0;

  while (Date.now() - start < timeout) {
    try {
      const { nodes } = await chrome.debugger.sendCommand(
        debuggee,
        'Accessibility.getFullAXTree'
      );
      const hash = quickHash(nodes);

      if (hash === lastHash) {
        if (!stableSince) stableSince = Date.now();
        if (Date.now() - stableSince >= SETTLE_DELAY) return;
      } else {
        lastHash = hash;
        stableSince = 0;
      }
    } catch {
      // Tab might be navigating, ignore and retry
    }

    await sleep(POLL_INTERVAL);
  }
}

/**
 * Combined wait: network idle + AX tree stable.
 */
export async function waitForStable(debuggee, timeout = DEFAULT_TIMEOUT) {
  // Run both in parallel, resolve when both done or timeout
  await Promise.all([
    waitForNetworkIdle(debuggee, timeout),
    waitForAXStable(debuggee, timeout),
  ]);
}

// ── Helpers ──

function quickHash(nodes) {
  // Fast structural hash: count + concatenated roles + names
  let h = String(nodes.length);
  for (let i = 0; i < nodes.length; i += 3) {
    const n = nodes[i];
    h += (n.role?.value || '') + (n.name?.value || '').slice(0, 20);
  }
  return h;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
