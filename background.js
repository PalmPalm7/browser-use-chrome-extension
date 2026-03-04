/**
 * Background service worker — orchestrates the agent.
 *
 * Receives messages from the side panel, runs the agent loop,
 * and sends status updates back.
 */

import { runAgentLoop } from './agent/loop.js';
import { PLATFORMS, buildCustomTask } from './tasks/index.js';

let currentAbortController = null;

// Open side panel on extension icon click
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Handle messages from the side panel
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'START_AGENT') {
    startAgent(msg.task);
    sendResponse({ ok: true });
  } else if (msg.type === 'STOP_AGENT') {
    stopAgent();
    sendResponse({ ok: true });
  }
  return true;
});

/**
 * Start the agent for a given task config.
 */
async function startAgent(taskConfig) {
  // Build the task definition
  let task;
  if (taskConfig.platform === 'custom') {
    task = buildCustomTask(taskConfig.params.instructions, taskConfig.params.startUrl);
  } else {
    const platform = PLATFORMS[taskConfig.platform];
    if (!platform) {
      broadcastStatus({ type: 'error', message: `Unknown platform: ${taskConfig.platform}` });
      return;
    }
    const actionDef = platform.actions[taskConfig.action];
    if (!actionDef) {
      broadcastStatus({ type: 'error', message: `Unknown action: ${taskConfig.action}` });
      return;
    }
    task = actionDef.builder(taskConfig.params);
  }

  // Get the active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) {
    broadcastStatus({ type: 'error', message: 'No active tab found' });
    return;
  }

  // Run the agent loop
  currentAbortController = new AbortController();

  try {
    const result = await runAgentLoop(tab.id, task, (status) => {
      broadcastStatus(status);
    });

    if (result.success) {
      broadcastStatus({ type: 'done', data: result.data, step: result.steps });
    } else {
      broadcastStatus({ type: 'error', message: result.data.reason });
      broadcastStatus({ type: 'done', data: result.data, step: result.steps });
    }
  } catch (err) {
    broadcastStatus({ type: 'error', message: err.message });
  }

  currentAbortController = null;
}

/**
 * Stop the currently running agent.
 */
function stopAgent() {
  if (currentAbortController) {
    currentAbortController.abort();
    currentAbortController = null;
  }
  broadcastStatus({ type: 'stopped' });
}

/**
 * Broadcast a status update to all extension views (side panel).
 */
function broadcastStatus(status) {
  chrome.runtime.sendMessage({ type: 'AGENT_STATUS', status }).catch(() => {
    // Side panel might not be open — ignore
  });
}
