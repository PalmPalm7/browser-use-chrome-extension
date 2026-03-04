/**
 * System prompts and action parsing for the agent.
 */

export const SYSTEM_PROMPT = `You are a browser automation agent embedded in a Chrome extension. You navigate web pages by reading accessibility snapshots and issuing actions.

## How you work
1. You receive an accessibility tree snapshot of the current page with [ref=eN] markers on interactive elements.
2. You analyze the page and decide what action to take next.
3. You respond with EXACTLY ONE action in the specified format.

## Available actions
- click ref        → Click an element (e.g., "click e5")
- type ref "text"  → Clear and type text into an input (e.g., type e3 "software engineer")
- enter ref        → Press Enter on an element (e.g., "enter e7")
- scroll down      → Scroll down the page
- scroll up        → Scroll up the page
- navigate url     → Go to a URL (e.g., navigate https://linkedin.com/jobs)
- back             → Go back to previous page
- extract {...}    → Extract structured data from the current page (JSON)
- done {...}       → Task complete, return final results (JSON)

## Rules
- ALWAYS respond with a single action on its own line, prefixed with "ACTION: "
- Before the action, you may include brief reasoning (1-2 sentences max).
- After extract, the loop continues. After done, the task ends.
- When you extract data, format it as valid JSON.
- Refs change after every navigation or major page update. Always use refs from the LATEST snapshot.
- If the page doesn't match expectations, adapt. Try alternative navigation paths.
- If you're stuck in a loop, try a different approach or use "done" with partial results.
- Do NOT hallucinate refs. Only use refs shown in the current snapshot.`;

/**
 * Build a task-specific system prompt.
 */
export function buildSystemPrompt(task) {
  return `${SYSTEM_PROMPT}

## Current task
${task.instructions}

## Output format
When you have gathered enough data, use:
ACTION: done ${task.outputHint || '{"results": [...]}'}
`;
}

/**
 * Parse the agent's response into an action object.
 *
 * @param {string} response - Raw LLM response text
 * @returns {{ type: string, ref?: string, text?: string, url?: string, direction?: string, data?: Object }}
 */
export function parseAction(response) {
  // Find the ACTION: line
  const lines = response.split('\n');
  const actionLine = lines.find(l => l.trim().startsWith('ACTION:'));
  if (!actionLine) {
    throw new Error(`No ACTION: found in response:\n${response.slice(0, 200)}`);
  }

  const action = actionLine.replace(/^.*ACTION:\s*/, '').trim();

  // click e5
  const clickMatch = action.match(/^click\s+(e\d+)$/i);
  if (clickMatch) return { type: 'click', ref: clickMatch[1] };

  // type e3 "some text"
  const typeMatch = action.match(/^type\s+(e\d+)\s+"([^"]*)"$/i);
  if (typeMatch) return { type: 'type', ref: typeMatch[1], text: typeMatch[2] };

  // enter e7
  const enterMatch = action.match(/^enter\s+(e\d+)$/i);
  if (enterMatch) return { type: 'enter', ref: enterMatch[1] };

  // scroll down/up
  const scrollMatch = action.match(/^scroll\s+(down|up)$/i);
  if (scrollMatch) return { type: 'scroll', direction: scrollMatch[1].toLowerCase() };

  // navigate url
  const navMatch = action.match(/^navigate\s+(\S+)$/i);
  if (navMatch) return { type: 'navigate', url: navMatch[1] };

  // back
  if (action.match(/^back$/i)) return { type: 'back' };

  // extract {...}
  const extractMatch = action.match(/^extract\s+(.+)$/is);
  if (extractMatch) {
    try {
      return { type: 'extract', data: JSON.parse(extractMatch[1]) };
    } catch {
      return { type: 'extract', data: { raw: extractMatch[1] } };
    }
  }

  // done {...}
  const doneMatch = action.match(/^done\s+(.+)$/is);
  if (doneMatch) {
    try {
      return { type: 'done', data: JSON.parse(doneMatch[1]) };
    } catch {
      return { type: 'done', data: { raw: doneMatch[1] } };
    }
  }

  // done (no data)
  if (action.match(/^done$/i)) return { type: 'done', data: {} };

  throw new Error(`Cannot parse action: ${action}`);
}
