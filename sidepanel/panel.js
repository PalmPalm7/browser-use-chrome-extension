/**
 * Side panel UI controller.
 * Communicates with the background service worker via chrome.runtime messages.
 */

// ── State ──
let selectedPlatform = null;
let isRunning = false;
let results = [];

// ── DOM refs ──
const statusBar = document.getElementById('statusBar');
const statusText = document.getElementById('statusText');
const spinner = document.getElementById('spinner');
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const logArea = document.getElementById('logArea');
const resultsArea = document.getElementById('resultsArea');
const resultsBadge = document.getElementById('resultsBadge');
const exportBtn = document.getElementById('exportBtn');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');

// ── Tabs ──
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
  });
});

// ── Platform selection ──
document.querySelectorAll('.platform-card').forEach(card => {
  card.addEventListener('click', () => {
    document.querySelectorAll('.platform-card').forEach(c => c.classList.remove('selected'));
    card.classList.add('selected');
    selectedPlatform = card.dataset.platform;

    // Show the right form
    document.querySelectorAll('.platform-form').forEach(f => f.classList.add('hidden'));
    const form = document.getElementById(`form-${selectedPlatform}`);
    if (form) form.classList.remove('hidden');

    startBtn.disabled = false;
  });
});

// ── Start agent ──
startBtn.addEventListener('click', async () => {
  if (!selectedPlatform) return;

  const task = buildTask();
  if (!task) return;

  // Check API key
  const { apiKey } = await chrome.storage.local.get('apiKey');
  if (!apiKey) {
    showStatus('Set your API key in Settings first', 'error');
    return;
  }

  isRunning = true;
  results = [];
  updateUI();
  clearLog();
  clearResults();

  // Send to background
  chrome.runtime.sendMessage({ type: 'START_AGENT', task });
});

// ── Stop agent ──
stopBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'STOP_AGENT' });
  isRunning = false;
  updateUI();
  showStatus('Stopped by user', 'error');
});

// ── Save settings ──
saveSettingsBtn.addEventListener('click', async () => {
  const apiKey = document.getElementById('apiKey').value.trim();
  const model = document.getElementById('modelSelect').value;

  await chrome.storage.local.set({ apiKey, model });
  showStatus('Settings saved', 'success');
  setTimeout(() => hideStatus(), 2000);
});

// ── Load settings on open ──
(async () => {
  const { apiKey, model } = await chrome.storage.local.get(['apiKey', 'model']);
  if (apiKey) document.getElementById('apiKey').value = apiKey;
  if (model) document.getElementById('modelSelect').value = model;
})();

// ── Export ──
exportBtn.addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `browser-user-results-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

// ── Listen for messages from background ──
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'AGENT_STATUS') {
    handleAgentStatus(msg.status);
  }
});

function handleAgentStatus(status) {
  switch (status.type) {
    case 'attached':
      showStatus('Debugger attached, starting...', 'active');
      addLog('Attached to tab');
      break;

    case 'navigated':
      addLog(`Navigated to ${status.url}`);
      break;

    case 'snapshot':
      showStatus(`Step ${status.step}: Taking snapshot...`, 'active');
      break;

    case 'thinking':
      showStatus(`Step ${status.step}: Agent thinking...`, 'active');
      addLog(`Step ${status.step}: Thinking...`);
      break;

    case 'action':
      const desc = describeAction(status.action);
      showStatus(`Step ${status.step}: ${desc}`, 'active');
      addLog(`Step ${status.step}: ${desc}`, 'action');
      break;

    case 'waiting':
      showStatus(`Step ${status.step}: Waiting for page...`, 'active');
      break;

    case 'extracted':
      results.push(status.data);
      addLog(`Extracted item #${status.total}`, 'extract');
      renderResults();
      break;

    case 'done':
      isRunning = false;
      showStatus('Task complete!', 'success');
      addLog('Task complete');
      if (status.data?.extracted) {
        results = status.data.extracted;
        renderResults();
      }
      updateUI();
      break;

    case 'error':
      addLog(`Error: ${status.message}`, 'error');
      if (!isRunning) {
        showStatus(`Error: ${status.message}`, 'error');
      }
      break;

    case 'maxSteps':
      isRunning = false;
      showStatus(`Stopped: reached ${status.steps} steps`, 'error');
      updateUI();
      break;

    case 'stopped':
      isRunning = false;
      showStatus('Agent stopped', 'error');
      updateUI();
      break;
  }
}

// ── Helpers ──

function buildTask() {
  switch (selectedPlatform) {
    case 'linkedin': {
      const action = document.getElementById('linkedin-action').value;
      const keywords = document.getElementById('linkedin-keywords').value.trim();
      if (!keywords) { showStatus('Enter keywords', 'error'); return null; }
      const params = {
        keywords,
        location: document.getElementById('linkedin-location').value.trim(),
        remote: document.getElementById('linkedin-remote').checked,
        postedWithin: document.getElementById('linkedin-posted').value,
      };
      if (action === 'searchCandidates') {
        return { platform: 'linkedin', action: 'searchCandidates', params: { title: keywords, location: params.location } };
      }
      return { platform: 'linkedin', action: 'searchJobs', params };
    }

    case 'indeed': {
      const keywords = document.getElementById('indeed-keywords').value.trim();
      if (!keywords) { showStatus('Enter keywords', 'error'); return null; }
      return {
        platform: 'indeed',
        action: 'searchJobs',
        params: {
          keywords,
          location: document.getElementById('indeed-location').value.trim(),
          jobType: document.getElementById('indeed-jobtype').value,
          postedWithin: document.getElementById('indeed-posted').value,
        },
      };
    }

    case 'zhipin': {
      const keywords = document.getElementById('zhipin-keywords').value.trim();
      if (!keywords) { showStatus('Enter keywords', 'error'); return null; }
      return {
        platform: 'zhipin',
        action: 'searchJobs',
        params: {
          keywords,
          city: document.getElementById('zhipin-city').value.trim(),
          salary: document.getElementById('zhipin-salary').value.trim(),
          experience: document.getElementById('zhipin-experience').value.trim(),
        },
      };
    }

    case 'custom': {
      const instructions = document.getElementById('custom-instructions').value.trim();
      if (!instructions) { showStatus('Enter instructions', 'error'); return null; }
      return {
        platform: 'custom',
        action: 'custom',
        params: {
          instructions,
          startUrl: document.getElementById('custom-url').value.trim(),
        },
      };
    }

    default:
      return null;
  }
}

function showStatus(text, type = 'active') {
  statusBar.className = `status-bar ${type}`;
  statusText.textContent = text;
  spinner.style.display = type === 'active' ? 'block' : 'none';
}

function hideStatus() {
  statusBar.className = 'status-bar';
}

function updateUI() {
  startBtn.classList.toggle('hidden', isRunning);
  stopBtn.classList.toggle('hidden', !isRunning);
  startBtn.disabled = !selectedPlatform || isRunning;
}

function addLog(text, type = '') {
  const entry = document.createElement('div');
  entry.className = `log-entry ${type}`;
  entry.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
  logArea.appendChild(entry);
  logArea.scrollTop = logArea.scrollHeight;
}

function clearLog() {
  logArea.innerHTML = '';
}

function clearResults() {
  resultsArea.innerHTML = '<p style="color: #888; text-align: center; padding: 20px;">Collecting data...</p>';
  resultsBadge.classList.add('hidden');
  exportBtn.disabled = true;
}

function renderResults() {
  if (results.length === 0) return;

  resultsBadge.textContent = results.length;
  resultsBadge.classList.remove('hidden');
  exportBtn.disabled = false;

  resultsArea.innerHTML = '';
  for (const item of results) {
    const card = document.createElement('div');
    card.className = 'result-card';

    const title = item.title || item.jobTitle || item.name || item.fullName || 'Item';
    const company = item.company || item.companyName || '';
    const location = item.location || '';
    const salary = item.salary || item.salaryRange || '';
    const desc = item.description || item.summary || item.headline || '';

    card.innerHTML = `
      <div class="title">${escapeHtml(title)}</div>
      <div class="meta">${escapeHtml([company, location, salary].filter(Boolean).join(' · '))}</div>
      ${desc ? `<div class="desc">${escapeHtml(desc.slice(0, 150))}${desc.length > 150 ? '...' : ''}</div>` : ''}
    `;
    resultsArea.appendChild(card);
  }
}

function describeAction(action) {
  switch (action.type) {
    case 'click': return `Click ${action.ref}`;
    case 'type': return `Type "${action.text?.slice(0, 30)}" into ${action.ref}`;
    case 'enter': return `Press Enter on ${action.ref}`;
    case 'scroll': return `Scroll ${action.direction}`;
    case 'navigate': return `Navigate to ${action.url?.slice(0, 40)}`;
    case 'back': return 'Go back';
    default: return action.type;
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
