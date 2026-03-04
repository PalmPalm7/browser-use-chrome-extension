# Browser User – Chrome Extension

AI agent that navigates browser pages using the **accessibility snapshot + ref pattern** (inspired by [OpenClaw](https://github.com/openclaw/openclaw) / [browserclaw](https://github.com/idan-rubin/browserclaw)).

Built as a Chrome extension — no external servers, no Playwright dependency. Uses `chrome.debugger` API for direct CDP access.

## How it works

```
1. chrome.debugger attaches to the active tab
2. CDP Accessibility.getFullAXTree → builds a numbered ref map
3. Text snapshot sent to Claude API
4. Claude returns: "click e7" / "type e3 'software engineer'" / etc.
5. Action executed via CDP Input events
6. Wait for page stability, repeat
```

## Supported Platforms

- **LinkedIn** — Job search, candidate search
- **Indeed** — Job search with filters
- **BOSS直聘 (Zhipin)** — Job search (Chinese market)
- **Custom** — Any page with your own instructions

## Setup

1. Clone this repo
2. Open `chrome://extensions` → Enable "Developer mode"
3. Click "Load unpacked" → Select this folder
4. Click the extension icon to open the side panel
5. Go to **Settings** tab → Enter your [Anthropic API key](https://console.anthropic.com/)
6. Select a platform, fill in search criteria, click **Start Agent**

## Architecture

```
manifest.json              # MV3 extension config
background.js              # Service worker — orchestrates agent
core/
  snapshot.js              # AX tree → ref map (the key algorithm)
  actions.js               # click/type/scroll via CDP Input events
  wait.js                  # Auto-wait: network idle + AX tree stability
agent/
  loop.js                  # snapshot → LLM → action → repeat
  llm.js                   # Claude API client
  prompts.js               # System prompt + action parser
tasks/
  linkedin.js              # LinkedIn-specific task definitions
  indeed.js                # Indeed-specific task definitions
  zhipin.js                # Zhipin-specific task definitions
  index.js                 # Task registry
sidepanel/
  panel.html               # Side panel UI
  panel.js                 # UI controller
```

## Key Design Decisions

- **No Playwright** — Uses `chrome.debugger` API directly for CDP commands. This means the extension works entirely inside Chrome with no external dependencies.
- **Accessibility snapshots, not screenshots** — The agent reads a text representation of the page's accessibility tree. This is faster, cheaper (no vision model needed), and more reliable than screenshot-based approaches.
- **Ref-based targeting** — Each interactive element gets a stable ref ID (`e1`, `e2`, ...). The LLM picks a ref, and the extension resolves it to the exact DOM element via `backendDOMNodeId`. No brittle CSS/XPath selectors.
- **Auto-wait** — After each action, waits for network idle + AX tree stability before taking the next snapshot. Replaces Playwright's built-in auto-wait.

## Security Notes

- Your API key is stored in `chrome.storage.local` (encrypted at rest by Chrome)
- The debugger only attaches to the tab you're viewing — never background tabs
- All communication is between the extension and the Anthropic API — no other external services
- The agent operates on your authenticated sessions — be mindful of what actions you authorize

## License

MIT
