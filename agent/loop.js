/**
 * Agent loop — the core orchestration engine.
 *
 * snapshot → LLM → action → wait → repeat
 */

import { takeSnapshot } from '../core/snapshot.js';
import { executeAction } from '../core/actions.js';
import { waitForStable } from '../core/wait.js';
import { chat } from './llm.js';
import { buildSystemPrompt, parseAction } from './prompts.js';

const MAX_STEPS = 50;     // Safety limit
const MAX_ERRORS = 3;     // Consecutive errors before abort

/**
 * Run the agent loop on a tab.
 *
 * @param {number} tabId - The Chrome tab to control
 * @param {Object} task - Task definition { name, instructions, outputHint, startUrl }
 * @param {Function} onStatus - Callback for status updates: (status) => void
 * @returns {Promise<{ success: boolean, data: Object, steps: number, log: Array }>}
 */
export async function runAgentLoop(tabId, task, onStatus = () => {}) {
  const debuggee = { tabId };
  const systemPrompt = buildSystemPrompt(task);
  const messages = [];
  const log = [];
  const extracted = [];
  let steps = 0;
  let consecutiveErrors = 0;

  try {
    // Attach debugger
    await chrome.debugger.attach(debuggee, '1.3');
    await chrome.debugger.sendCommand(debuggee, 'Page.enable');
    await chrome.debugger.sendCommand(debuggee, 'Network.enable');
    await chrome.debugger.sendCommand(debuggee, 'Accessibility.enable');

    onStatus({ type: 'attached', tabId });

    // Navigate to start URL if provided
    if (task.startUrl) {
      await chrome.debugger.sendCommand(debuggee, 'Page.navigate', {
        url: task.startUrl,
      });
      await waitForStable(debuggee);
      onStatus({ type: 'navigated', url: task.startUrl });
    }

    // Main loop
    while (steps < MAX_STEPS) {
      steps++;

      // 1. Take snapshot
      onStatus({ type: 'snapshot', step: steps });
      let snapshot;
      try {
        snapshot = await takeSnapshot(debuggee);
      } catch (err) {
        log.push({ step: steps, error: `Snapshot failed: ${err.message}` });
        consecutiveErrors++;
        if (consecutiveErrors >= MAX_ERRORS) break;
        await sleep(1000);
        continue;
      }

      // Build the user message with page context
      const userMessage = [
        `Page: ${snapshot.title}`,
        `URL: ${snapshot.url}`,
        `Snapshot (${snapshot.stats.refs} interactive elements):`,
        '',
        snapshot.text,
      ].join('\n');

      messages.push({ role: 'user', content: userMessage });

      // 2. Ask the LLM
      onStatus({ type: 'thinking', step: steps });
      let response;
      try {
        response = await chat({ system: systemPrompt, messages });
      } catch (err) {
        log.push({ step: steps, error: `LLM error: ${err.message}` });
        onStatus({ type: 'error', message: err.message, step: steps });
        consecutiveErrors++;
        if (consecutiveErrors >= MAX_ERRORS) break;
        // Remove the last user message so we can retry
        messages.pop();
        await sleep(2000);
        continue;
      }

      messages.push({ role: 'assistant', content: response });
      consecutiveErrors = 0;

      // 3. Parse action
      let action;
      try {
        action = parseAction(response);
      } catch (err) {
        log.push({ step: steps, error: `Parse error: ${err.message}`, response });
        onStatus({ type: 'error', message: `Could not parse action: ${err.message}`, step: steps });
        // Tell the LLM about the error
        messages.push({
          role: 'user',
          content: `Error: Could not parse your action. ${err.message}. Please respond with a valid ACTION: line.`,
        });
        continue;
      }

      log.push({ step: steps, action, url: snapshot.url });
      onStatus({ type: 'action', action, step: steps });

      // 4. Handle terminal actions
      if (action.type === 'done') {
        onStatus({ type: 'done', data: action.data, step: steps });
        return {
          success: true,
          data: { ...action.data, extracted },
          steps,
          log,
        };
      }

      if (action.type === 'extract') {
        extracted.push(action.data);
        onStatus({ type: 'extracted', data: action.data, total: extracted.length, step: steps });
        // Tell the agent what was extracted and to continue
        messages.push({
          role: 'user',
          content: `Data extracted (item #${extracted.length}). Continue with the task.`,
        });
        continue;
      }

      // 5. Execute action
      try {
        await executeAction(debuggee, action, snapshot.refs);
      } catch (err) {
        log.push({ step: steps, error: `Action failed: ${err.message}` });
        onStatus({ type: 'error', message: `Action failed: ${err.message}`, step: steps });
        // Tell the LLM about the failure
        messages.push({
          role: 'user',
          content: `Error: Action "${action.type}" failed: ${err.message}. Take a new snapshot and try a different approach.`,
        });
        continue;
      }

      // 6. Wait for page to stabilize
      onStatus({ type: 'waiting', step: steps });
      await waitForStable(debuggee);

      // Trim conversation if getting long (keep system context fresh)
      if (messages.length > 30) {
        // Keep first 2 and last 20 messages
        const trimmed = [...messages.slice(0, 2), ...messages.slice(-20)];
        messages.length = 0;
        messages.push(...trimmed);
      }
    }

    // Reached max steps
    onStatus({ type: 'maxSteps', steps });
    return {
      success: false,
      data: { extracted, reason: `Reached max steps (${MAX_STEPS})` },
      steps,
      log,
    };
  } catch (err) {
    onStatus({ type: 'error', message: err.message });
    return {
      success: false,
      data: { extracted, reason: err.message },
      steps,
      log,
    };
  } finally {
    // Always detach debugger
    try {
      await chrome.debugger.detach(debuggee);
    } catch {
      // Already detached
    }
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
