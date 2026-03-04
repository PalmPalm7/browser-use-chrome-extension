/**
 * Accessibility tree snapshot → ref map engine.
 * Inspired by OpenClaw/browserclaw's snapshot + ref pattern.
 *
 * Takes the raw AX tree from CDP and produces:
 *   - text: human/AI-readable indented text with [ref=eN] markers
 *   - refs: map of ref id → { role, name, backendDOMNodeId, boundingBox }
 */

// Roles that are interactive and worth labeling with refs
const INTERACTIVE_ROLES = new Set([
  'button', 'link', 'textbox', 'searchbox', 'combobox',
  'checkbox', 'radio', 'switch', 'slider', 'spinbutton',
  'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'option', 'treeitem', 'row', 'gridcell',
]);

// Roles to skip entirely (decorative / structural noise)
const SKIP_ROLES = new Set([
  'none', 'presentation', 'generic', 'InlineTextBox',
  'LineBreak', 'StaticText',
]);

// Landmark / structural roles to keep for context but not assign refs
const STRUCTURAL_ROLES = new Set([
  'banner', 'navigation', 'main', 'contentinfo', 'complementary',
  'region', 'article', 'section', 'form', 'list', 'listitem',
  'table', 'rowgroup', 'columnheader', 'rowheader',
  'heading', 'paragraph', 'group', 'toolbar', 'dialog',
  'alertdialog', 'alert', 'status', 'log', 'marquee', 'timer',
  'tree', 'treegrid', 'grid', 'menu', 'menubar', 'tablist',
  'tabpanel', 'separator',
]);

/**
 * Build a ref map from the raw CDP Accessibility.getFullAXTree response.
 *
 * @param {Array} nodes - The `nodes` array from CDP Accessibility.getFullAXTree
 * @param {Object} options
 * @param {boolean} options.interactiveOnly - If true, only include interactive elements
 * @param {number} options.maxDepth - Maximum tree depth to traverse
 * @returns {{ text: string, refs: Object, stats: Object }}
 */
export function buildRefMap(nodes, options = {}) {
  const { interactiveOnly = false, maxDepth = Infinity } = options;

  // Build a lookup by nodeId
  const nodeMap = new Map();
  for (const node of nodes) {
    nodeMap.set(node.nodeId, node);
  }

  // Find root (first node, or node with no parent)
  const childSet = new Set();
  for (const node of nodes) {
    if (node.childIds) {
      for (const cid of node.childIds) childSet.add(cid);
    }
  }
  const rootNode = nodes.find(n => !childSet.has(n.nodeId)) || nodes[0];
  if (!rootNode) return { text: '(empty page)', refs: {}, stats: { lines: 0, refs: 0, interactive: 0 } };

  let refCounter = 0;
  const refs = {};
  const lines = [];

  function getProperty(node, propName) {
    if (!node.properties) return undefined;
    const prop = node.properties.find(p => p.name === propName);
    return prop ? prop.value?.value : undefined;
  }

  function getName(node) {
    if (node.name?.value) return node.name.value;
    return '';
  }

  function getRole(node) {
    return node.role?.value || '';
  }

  function walk(nodeId, depth) {
    if (depth > maxDepth) return;
    const node = nodeMap.get(nodeId);
    if (!node) return;

    const role = getRole(node);
    const name = getName(node);

    // Skip invisible / ignored nodes
    if (node.ignored) return;
    const hidden = getProperty(node, 'hidden');
    if (hidden === true) return;

    // Skip pure noise roles
    if (SKIP_ROLES.has(role)) {
      // Still walk children — StaticText children of a button etc.
      if (node.childIds) {
        for (const cid of node.childIds) walk(cid, depth);
      }
      return;
    }

    const isInteractive = INTERACTIVE_ROLES.has(role);
    const isStructural = STRUCTURAL_ROLES.has(role);

    // In interactive-only mode, skip non-interactive non-structural
    if (interactiveOnly && !isInteractive && !isStructural) {
      if (node.childIds) {
        for (const cid of node.childIds) walk(cid, depth);
      }
      return;
    }

    const indent = '  '.repeat(depth);

    if (isInteractive) {
      refCounter++;
      const refId = `e${refCounter}`;
      const focused = getProperty(node, 'focused') || false;
      const checked = getProperty(node, 'checked');
      const disabled = getProperty(node, 'disabled') || false;
      const expanded = getProperty(node, 'expanded');
      const value = node.value?.value;

      refs[refId] = {
        role,
        name,
        nodeId: node.nodeId,
        backendDOMNodeId: node.backendDOMNodeId,
        focused,
        disabled,
      };

      // Build descriptive line
      let line = `${indent}[ref=${refId}] ${role}`;
      if (name) line += ` "${name}"`;
      if (value) line += ` value="${value}"`;
      if (checked !== undefined) line += ` checked=${checked}`;
      if (disabled) line += ' (disabled)';
      if (focused) line += ' (focused)';
      if (expanded !== undefined) line += ` expanded=${expanded}`;
      lines.push(line);
    } else if (isStructural || name) {
      let line = `${indent}${role}`;
      if (name) line += ` "${name}"`;
      lines.push(line);
    }

    // Recurse children
    if (node.childIds) {
      for (const cid of node.childIds) {
        walk(cid, depth + 1);
      }
    }
  }

  walk(rootNode.nodeId, 0);

  const text = lines.join('\n');
  return {
    text,
    refs,
    stats: {
      lines: lines.length,
      chars: text.length,
      refs: refCounter,
      interactive: refCounter,
    },
  };
}

/**
 * Take an accessibility snapshot of the current page via chrome.debugger.
 *
 * @param {Object} debuggee - { tabId } for chrome.debugger
 * @param {Object} options - Passed to buildRefMap
 * @returns {Promise<{ text: string, refs: Object, stats: Object, url: string, title: string }>}
 */
export async function takeSnapshot(debuggee, options = {}) {
  // Enable accessibility if not already
  await chrome.debugger.sendCommand(debuggee, 'Accessibility.enable');

  // Get the full AX tree
  const { nodes } = await chrome.debugger.sendCommand(
    debuggee,
    'Accessibility.getFullAXTree'
  );

  // Get page info
  const { root: { documentURL } } = await chrome.debugger.sendCommand(
    debuggee,
    'DOM.getDocument',
    { depth: 0 }
  );

  const result = buildRefMap(nodes, options);

  // Get page title from the tree
  const titleNode = nodes.find(
    n => n.role?.value === 'RootWebArea' && n.name?.value
  );

  return {
    ...result,
    url: documentURL || '',
    title: titleNode?.name?.value || '',
  };
}
