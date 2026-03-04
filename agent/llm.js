/**
 * LLM client — calls the Anthropic Claude API.
 * Uses the API key stored in chrome.storage.local.
 */

const API_URL = 'https://api.anthropic.com/v1/messages';
const DEFAULT_MODEL = 'claude-sonnet-4-20250514';
const MAX_TOKENS = 4096;

/**
 * Get the API key from extension storage.
 */
async function getApiKey() {
  const { apiKey } = await chrome.storage.local.get('apiKey');
  if (!apiKey) throw new Error('No API key configured. Open the side panel to set your Anthropic API key.');
  return apiKey;
}

/**
 * Get the model from extension storage, with fallback.
 */
async function getModel() {
  const { model } = await chrome.storage.local.get('model');
  return model || DEFAULT_MODEL;
}

/**
 * Send a message to Claude and get a text response.
 *
 * @param {Object} params
 * @param {string} params.system - System prompt
 * @param {Array} params.messages - Conversation messages [{role, content}]
 * @param {number} params.maxTokens - Max response tokens
 * @returns {Promise<string>} The assistant's text response
 */
export async function chat({ system, messages, maxTokens = MAX_TOKENS }) {
  const apiKey = await getApiKey();
  const model = await getModel();

  const response = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      system,
      messages,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Claude API error ${response.status}: ${err}`);
  }

  const data = await response.json();
  const textBlock = data.content.find(b => b.type === 'text');
  if (!textBlock) throw new Error('No text in Claude response');
  return textBlock.text;
}
