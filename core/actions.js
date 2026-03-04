/**
 * Action executor — translates agent commands into CDP input events.
 *
 * Actions:
 *   click(ref)       - click an element by ref
 *   type(ref, text)  - focus an element and type text
 *   select(ref, val) - select an option in a dropdown
 *   scroll(dir, amt) - scroll the page
 *   navigate(url)    - go to a URL
 *   back()           - browser back
 *   enter(ref)       - press Enter on an element
 */

/**
 * Resolve a ref to a DOM node and get its center coordinates.
 * Uses backendDOMNodeId from the snapshot refs map.
 */
async function resolveRefPosition(debuggee, ref, refs) {
  const refInfo = refs[ref];
  if (!refInfo) throw new Error(`Unknown ref: ${ref}`);

  const { backendDOMNodeId } = refInfo;
  if (!backendDOMNodeId) {
    throw new Error(`Ref ${ref} has no backendDOMNodeId — retake snapshot`);
  }

  // Resolve to a RemoteObject so we can get the box model
  const { object } = await chrome.debugger.sendCommand(
    debuggee,
    'DOM.resolveNode',
    { backendNodeId: backendDOMNodeId }
  );

  // Get bounding box via JS
  const { result } = await chrome.debugger.sendCommand(
    debuggee,
    'Runtime.callFunctionOn',
    {
      objectId: object.objectId,
      functionDeclaration: `function() {
        const rect = this.getBoundingClientRect();
        return JSON.stringify({
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2,
          width: rect.width,
          height: rect.height
        });
      }`,
      returnByValue: true,
    }
  );

  // Release the object
  await chrome.debugger.sendCommand(debuggee, 'Runtime.releaseObject', {
    objectId: object.objectId,
  });

  return JSON.parse(result.value);
}

/**
 * Scroll element into view if needed.
 */
async function scrollIntoView(debuggee, refInfo) {
  const { backendDOMNodeId } = refInfo;
  if (!backendDOMNodeId) return;

  const { object } = await chrome.debugger.sendCommand(
    debuggee,
    'DOM.resolveNode',
    { backendNodeId: backendDOMNodeId }
  );

  await chrome.debugger.sendCommand(debuggee, 'Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration: `function() {
      this.scrollIntoView({ block: 'center', behavior: 'instant' });
    }`,
    returnByValue: true,
  });

  await chrome.debugger.sendCommand(debuggee, 'Runtime.releaseObject', {
    objectId: object.objectId,
  });

  // Brief pause for scroll to settle
  await sleep(200);
}

/**
 * Dispatch a mouse click at coordinates.
 */
async function dispatchClick(debuggee, x, y) {
  await chrome.debugger.sendCommand(debuggee, 'Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
  await chrome.debugger.sendCommand(debuggee, 'Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
}

/**
 * Type text character by character with realistic timing.
 */
async function dispatchType(debuggee, text) {
  for (const char of text) {
    await chrome.debugger.sendCommand(debuggee, 'Input.dispatchKeyEvent', {
      type: 'keyDown',
      text: char,
      key: char,
      unmodifiedText: char,
    });
    await chrome.debugger.sendCommand(debuggee, 'Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: char,
    });
    // Small delay between characters
    await sleep(30 + Math.random() * 50);
  }
}

/**
 * Press a special key (Enter, Tab, Escape, etc.)
 */
async function pressKey(debuggee, key) {
  const keyMap = {
    Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 },
    Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
    Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
    Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
    ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
    ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  };

  const keyInfo = keyMap[key] || { key, code: key, windowsVirtualKeyCode: 0 };

  await chrome.debugger.sendCommand(debuggee, 'Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    ...keyInfo,
  });
  await chrome.debugger.sendCommand(debuggee, 'Input.dispatchKeyEvent', {
    type: 'keyUp',
    ...keyInfo,
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ── Public action executors ──

export async function click(debuggee, ref, refs) {
  await scrollIntoView(debuggee, refs[ref]);
  const pos = await resolveRefPosition(debuggee, ref, refs);
  await dispatchClick(debuggee, pos.x, pos.y);
}

export async function type(debuggee, ref, text, refs) {
  // Click to focus
  await click(debuggee, ref, refs);
  await sleep(100);

  // Clear existing content
  await chrome.debugger.sendCommand(debuggee, 'Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key: 'a',
    code: 'KeyA',
    windowsVirtualKeyCode: 65,
    modifiers: 2, // Ctrl
  });
  await chrome.debugger.sendCommand(debuggee, 'Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'a',
    code: 'KeyA',
    windowsVirtualKeyCode: 65,
  });
  await pressKey(debuggee, 'Backspace');
  await sleep(50);

  // Type new text
  await dispatchType(debuggee, text);
}

export async function enter(debuggee, ref, refs) {
  await click(debuggee, ref, refs);
  await sleep(50);
  await pressKey(debuggee, 'Enter');
}

export async function scroll(debuggee, direction = 'down', amount = 400) {
  const deltaY = direction === 'down' ? amount : -amount;
  await chrome.debugger.sendCommand(debuggee, 'Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x: 400,
    y: 300,
    deltaX: 0,
    deltaY,
  });
}

export async function navigate(debuggee, url) {
  await chrome.debugger.sendCommand(debuggee, 'Page.navigate', { url });
}

export async function back(debuggee) {
  const { entries, currentIndex } = await chrome.debugger.sendCommand(
    debuggee,
    'Page.getNavigationHistory'
  );
  if (currentIndex > 0) {
    await chrome.debugger.sendCommand(debuggee, 'Page.navigateToHistoryEntry', {
      entryId: entries[currentIndex - 1].id,
    });
  }
}

/**
 * Execute a parsed action object.
 *
 * @param {Object} debuggee
 * @param {Object} action - { type, ref, text, url, direction, amount }
 * @param {Object} refs - Current snapshot refs
 */
export async function executeAction(debuggee, action, refs) {
  switch (action.type) {
    case 'click':
      await click(debuggee, action.ref, refs);
      break;
    case 'type':
      await type(debuggee, action.ref, action.text, refs);
      break;
    case 'enter':
      await enter(debuggee, action.ref, refs);
      break;
    case 'scroll':
      await scroll(debuggee, action.direction, action.amount);
      break;
    case 'navigate':
      await navigate(debuggee, action.url);
      break;
    case 'back':
      await back(debuggee);
      break;
    default:
      throw new Error(`Unknown action type: ${action.type}`);
  }
}
