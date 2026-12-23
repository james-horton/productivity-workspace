/**
 * Client session state (in-memory) + lightweight persistence for preferences.
 *
 * Mode and a model cache are stored in localStorage (per-browser UI prefs).
 * The OpenAI model, theme, city, state, reddit subreddits, and UI options are stored server-side in secrets.json
 * via /api/settings and cached here in-memory after `loadUserSettings()`.
 */

import { fetchSettings, saveSettings } from './services/settingsService.js';

const LS_KEYS = {
  model: 'pw.model',
  mode: 'pw.mode',
  selectedAgentRun: 'pw.agent.selectedRun'
};

const DEFAULT_OPENAI_MODEL = 'gpt-6.2-sol';
const OPENAI_MODEL_KEYS = {
  'gpt-6.2-sol': 'openai:gpt-5',
  'gpt-6.3-astra': 'openai:gpt-6-astra'
};

function normalizeOpenAIModel(value) {
  const model = String(value || '').trim();
  return OPENAI_MODEL_KEYS[model] ? model : DEFAULT_OPENAI_MODEL;
}

function openAIModelForKey(modelKey) {
  return Object.keys(OPENAI_MODEL_KEYS).find(model => OPENAI_MODEL_KEYS[model] === modelKey) || '';
}

export const THEMES = ['matrix', 'dark', 'dark-black', 'aurora', 'light', 'bright-white', 'nyan-cat', 'rainbow', 'bumblebee', 'orangeade', 'sky-blue', 'usa', '90s'];

// Reasoning levels exposed in the UI for the "Basic Info" chat mode only.
// Other modes use their server-side fixed reasoning value (see server/routes/chat.js MODE_SPECS).
export const BASIC_REASONING_LEVELS = ['none', 'low', 'medium', 'high', 'xhigh'];
export const DEFAULT_BASIC_REASONING = 'medium';

export const UI_CONFIG = {
  mobileMaxWidthPx: 600,        // Mobile breakpoint (px) used for truncation logic
  redditBodyCharCap: 240,       // Max chars for Reddit post body in mobile view
  subredditBtnCharCap: 5        // Max chars for subreddit tab labels in mobile when all 10 are set
};

export const MODES = {
  doctor: {
    id: 'doctor',
    label: 'Medical Doctor',
    starter: 'What health issue are you dealing with today, and what symptoms have you noticed?',
    disclaimer: 'Not medical advice. For urgent symptoms, contact a licensed clinician or emergency services.',
    defaultSearch: false
  },
  therapist: {
    id: 'therapist',
    label: 'Therapist',
    starter: 'What’s on your mind today, and how would you like to feel by the end of this chat?',
    disclaimer: 'Supportive conversation only, not a substitute for professional care. If in crisis, contact local emergency services or a crisis hotline.',
    defaultSearch: false
  },
  web: {
    id: 'web',
    label: 'Web Search',
    starter: 'What do you want to look up right now?',
    disclaimer: '',
    defaultSearch: true
  },
  basic: {
    id: 'basic',
    label: 'Basic Info',
    starter: 'What quick info do you need right now?',
    disclaimer: '',
    defaultSearch: false
  },
  excuse: {
    id: 'excuse',
    label: 'Excuse Generator',
    starter: 'What do you need an excuse for, and how believable should it be?',
    disclaimer: '',
    defaultSearch: false
  },
  grammar: {
    id: 'grammar',
    label: 'Grammar Corrector',
    starter: 'Paste text to correct. I will return only the corrected text.',
    disclaimer: '',
    defaultSearch: false
  },
  eli5: {
    id: 'eli5',
    label: "ELI5",
    starter: 'What do you want explained simply?',
    disclaimer: '',
    defaultSearch: false
  },
  debate_lord: {
    id: 'debate_lord',
    label: 'Debate Lord',
    starter: 'State mode ("train" or "debate"), your side ("for" or "against"), and the topic.',
    disclaimer: '',
    defaultSearch: false
  },
  big_brain: {
    id: 'big_brain',
    label: 'Big Brain',
    starter: 'What complex problem should we think through with deep reasoning?',
    disclaimer: 'High-reasoning mode. No web search and no code interpreter are available.',
    defaultSearch: false
  },
  coder: {
    id: 'coder',
    label: 'Coder',
    starter: 'Whatcha wanna code?',
    disclaimer: '',
    defaultSearch: false
  },
  image: {
    id: 'image',
    label: 'Image Generator',
    starter: 'Describe an image, then follow up to edit the latest result. For OpenRouter edits, select a model marked [Image edit].',
    disclaimer: 'Image generation uses the selected model and may incur a separate image charge.',
    defaultSearch: false
  }
};

// Per-mode chat histories (in-memory for session only)
const chatHistories = {
  doctor: [],
  therapist: [],
  web: [],
  basic: [],
  excuse: [],
  grammar: [],
  eli5: [],
  big_brain: [],
  coder: [],
  image: []
};

const state = {
  theme: 'matrix',
  modelKey: 'openai:gpt-5', // populated by modelRegistry defaults
  mode: 'basic',
  // Session-only reasoning level for Basic Info mode. Not persisted to localStorage.
  basicReasoning: DEFAULT_BASIC_REASONING,
  selectedAgentRunId: ''
};

function loadPersisted() {
  const m = localStorage.getItem(LS_KEYS.model);
  const md = localStorage.getItem(LS_KEYS.mode);
  const agentRunId = localStorage.getItem(LS_KEYS.selectedAgentRun);
  if (m) state.modelKey = m;
  if (md && MODES[md]) {
    state.mode = md;
  }
  if (agentRunId) state.selectedAgentRunId = String(agentRunId).trim();
}

function loadRenderedTheme() {
  const renderedTheme = document.body?.dataset?.theme;
  if (THEMES.includes(renderedTheme)) {
    state.theme = renderedTheme;
    userSettings.theme = renderedTheme;
  }
}

export function initState() {
  loadPersisted();
  loadRenderedTheme();
  // Ensure histories exist for all modes
  Object.keys(MODES).forEach(k => { if (!chatHistories[k]) chatHistories[k] = []; });
  dispatch('pw:state:init', { ...state });
}

export function getState() {
  return { ...state };
}

export function setTheme(theme) {
  if (!THEMES.includes(theme)) return;
  state.theme = theme;
  userSettings.theme = theme;
  void persistUserSettings();
  dispatch('pw:theme:changed', { theme });
}

export function setModelKey(modelKey, { persistOpenAIModel = true } = {}) {
  state.modelKey = modelKey;
  localStorage.setItem(LS_KEYS.model, modelKey);
  const openAIModel = openAIModelForKey(modelKey);
  if (openAIModel && persistOpenAIModel) {
    userSettings.openaiModel = openAIModel;
    if (settingsPersistenceReady) {
      void persistUserSettings();
    } else {
      openAIModelChangedBeforeSettingsLoad = true;
    }
  }
  dispatch('pw:model:changed', { modelKey });
}

export function getOpenAIModelKey() {
  return OPENAI_MODEL_KEYS[userSettings.openaiModel] || OPENAI_MODEL_KEYS[DEFAULT_OPENAI_MODEL];
}

export function setMode(mode) {
  if (!MODES[mode]) return;
  state.mode = mode;
  localStorage.setItem(LS_KEYS.mode, mode);
  dispatch('pw:mode:changed', { mode });
}

export function getSelectedAgentRunId() {
  return state.selectedAgentRunId || '';
}

export function setSelectedAgentRunId(runId) {
  const value = String(runId || '').trim();
  state.selectedAgentRunId = value;
  if (value) localStorage.setItem(LS_KEYS.selectedAgentRun, value);
  else localStorage.removeItem(LS_KEYS.selectedAgentRun);
  dispatch('pw:agent-run:changed', { runId: value });
}

// Session-only setter for the Basic Info reasoning level. Invalid values are ignored.
export function setBasicReasoning(level) {
  if (!BASIC_REASONING_LEVELS.includes(level)) return;
  state.basicReasoning = level;
  dispatch('pw:basic-reasoning:changed', { level });
}


// Chat history ops
export function getChatHistory(mode) {
  return [...(chatHistories[mode] || [])];
}

export function appendChatMessage(mode, message) {
  if (!MODES[mode]) return;
  const arr = chatHistories[mode];
  arr.push({
    role: message.role,
    content: String(message.content || '').slice(0, 8000),
    ...(mode === 'image' && message.image ? { image: message.image } : {}),
    ...(message.role === 'user' && message.attachments?.length ? { attachments: message.attachments } : {})
  });
  dispatch('pw:chat:updated', { mode, messages: [...arr] });
}

export function clearChat(mode) {
  if (!MODES[mode]) return;
  chatHistories[mode] = [];
  dispatch('pw:chat:updated', { mode, messages: [] });
}

function dispatch(type, detail) {
  document.dispatchEvent(new CustomEvent(type, { detail }));
}

// ---------------------------------------------------------------------------
// User settings (theme/city/state/subreddits/UI options) — persisted on the server in secrets.json.
// Cached in-memory so getters can stay synchronous for callers throughout the UI.
// ---------------------------------------------------------------------------

const SUBREDDIT_SLOTS = 10;

const userSettings = {
  theme: state.theme,
  openaiModel: DEFAULT_OPENAI_MODEL,
  city: '',
  state: '',
  subreddits: ['', '', '', '', '', '', '', '', '', ''],
  showInspirationQuote: true,
  showCalculator: true,
  showClock: true,
  clockView: 'digital',
  showAnalogClockFrame: true,
  analogClockFrameWidth: 10,
  showWebSearch: true,
  showNews: true,
  showAgent: true,
  showReddit: false,
  roundedBorders: true
};

let settingsLoaded = false;
let settingsPersistenceReady = false;
let openAIModelChangedBeforeSettingsLoad = false;

function clampSlotIndex(index) {
  const i = parseInt(index, 10);
  if (!Number.isFinite(i)) return 0;
  return Math.max(0, Math.min(SUBREDDIT_SLOTS - 1, i - 1));
}

function normalizeSubredditName(name) {
  return String(name || '').replace(/^\/?r\//i, '').trim();
}

function normalizeClockView(value) {
  if (value === 'analog') return 'analog-marks';
  return ['analog-marks', 'analog-quarters', 'analog-numerals', 'analog-roman-numerals'].includes(value)
    ? value
    : 'digital';
}

function normalizeAnalogClockFrameWidth(value) {
  const width = Math.round(Number(value));
  return Number.isFinite(width) ? Math.max(1, Math.min(10, width)) : 10;
}

/**
 * Fetch persisted user settings from the server and populate the in-memory cache.
 * Should be awaited once during app startup before widgets that depend on
 * theme/city/state/subreddits initialize. Safe to call multiple times.
 */
export async function loadUserSettings() {
  let loadedTheme = state.theme;
  try {
    const data = await fetchSettings();
    loadedTheme = THEMES.includes(data?.theme) ? data.theme : state.theme;
    userSettings.theme = loadedTheme;
    state.theme = loadedTheme;
    if (!openAIModelChangedBeforeSettingsLoad) {
      userSettings.openaiModel = normalizeOpenAIModel(data?.openaiModel);
    }
    if (String(state.modelKey || '').startsWith('openai:')) {
      state.modelKey = OPENAI_MODEL_KEYS[userSettings.openaiModel];
      localStorage.setItem(LS_KEYS.model, state.modelKey);
      dispatch('pw:model:changed', { modelKey: state.modelKey });
    }
    userSettings.city = String(data?.city || '').trim();
    userSettings.state = String(data?.state || '').trim().toUpperCase();
    userSettings.showInspirationQuote = data?.showInspirationQuote !== false;
    userSettings.showCalculator = data?.showCalculator !== false;
    userSettings.showClock = data?.showClock !== false;
    userSettings.clockView = normalizeClockView(data?.clockView);
    userSettings.showAnalogClockFrame = data?.showAnalogClockFrame !== false;
    userSettings.analogClockFrameWidth = normalizeAnalogClockFrameWidth(data?.analogClockFrameWidth);
    userSettings.showWebSearch = data?.showWebSearch !== false;
    userSettings.showNews = data?.showNews !== false;
    userSettings.showAgent = data?.showAgent !== false;
    userSettings.showReddit = data?.showReddit === true;
    userSettings.roundedBorders = data?.roundedBorders !== false;
    const subs = Array.isArray(data?.subreddits) ? data.subreddits : [];
    for (let i = 0; i < SUBREDDIT_SLOTS; i += 1) {
      userSettings.subreddits[i] = normalizeSubredditName(subs[i]);
    }
    settingsPersistenceReady = true;
  } catch (err) {
    console.warn('[settings] failed to load from server:', err && err.message);
  } finally {
    settingsLoaded = true;
    dispatch('pw:settings:loaded', {
      theme: userSettings.theme,
      openaiModel: userSettings.openaiModel,
      city: userSettings.city,
      state: userSettings.state,
      subreddits: [...userSettings.subreddits],
      showInspirationQuote: userSettings.showInspirationQuote,
      showCalculator: userSettings.showCalculator,
      showClock: userSettings.showClock,
      clockView: userSettings.clockView,
      showAnalogClockFrame: userSettings.showAnalogClockFrame,
      analogClockFrameWidth: userSettings.analogClockFrameWidth,
      showWebSearch: userSettings.showWebSearch,
      showNews: userSettings.showNews,
      showAgent: userSettings.showAgent,
      showReddit: userSettings.showReddit,
      roundedBorders: userSettings.roundedBorders
    });
    dispatch('pw:theme:changed', { theme: loadedTheme });
    if (openAIModelChangedBeforeSettingsLoad && settingsPersistenceReady) {
      openAIModelChangedBeforeSettingsLoad = false;
      void persistUserSettings();
    }
  }
}

export function isUserSettingsLoaded() {
  return settingsLoaded;
}

// Debounce persistence so that multiple rapid setters (e.g. the settings
// form submitting theme, city, state, and 10 subreddits in succession) collapse into
// a single PUT carrying the latest cached state. Avoids races where
// out-of-order requests could clobber newer values.
const PERSIST_DEBOUNCE_MS = 50;
let persistTimer = null;
let persistPending = null;
let resolvePersistPending = null;
let persistWriteChain = Promise.resolve();

function persistUserSettings() {
  // Until settings have loaded successfully the cache holds defaults; saving it would
  // overwrite the user's stored city/state/subreddits/etc. on the server.
  if (!settingsPersistenceReady) {
    console.warn('[settings] not saved: settings have not been loaded from the server');
    return Promise.resolve();
  }
  if (!persistPending) {
    persistPending = new Promise((resolve) => { resolvePersistPending = resolve; });
  }
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const resolver = resolvePersistPending;
    persistPending = null;
    resolvePersistPending = null;
    const settings = {
      theme: userSettings.theme,
      openaiModel: userSettings.openaiModel,
      city: userSettings.city,
      state: userSettings.state,
      subreddits: [...userSettings.subreddits],
      showInspirationQuote: userSettings.showInspirationQuote,
      showCalculator: userSettings.showCalculator,
      showClock: userSettings.showClock,
      clockView: userSettings.clockView,
      showAnalogClockFrame: userSettings.showAnalogClockFrame,
      analogClockFrameWidth: userSettings.analogClockFrameWidth,
      showWebSearch: userSettings.showWebSearch,
      showNews: userSettings.showNews,
      showAgent: userSettings.showAgent,
      showReddit: userSettings.showReddit,
      roundedBorders: userSettings.roundedBorders
    };
    persistWriteChain = persistWriteChain
      .then(() => saveSettings(settings))
      .catch(err => {
        console.warn('[settings] failed to save to server:', err && err.message);
      })
      .finally(() => {
        if (resolver) resolver();
      });
  }, PERSIST_DEBOUNCE_MS);
  return persistPending;
}

// Location persistence
export function getLocation() {
  return { city: userSettings.city, state: userSettings.state };
}

export function setLocation({ city, state } = {}) {
  const c = String(city || '').trim();
  const s = String(state || '').trim().toUpperCase();
  userSettings.city = c;
  userSettings.state = s;
  void persistUserSettings();
  dispatch('pw:location:changed', { city: c, state: s });
}

export function getShowInspirationQuote() {
  return userSettings.showInspirationQuote !== false;
}

export function setShowInspirationQuote(show) {
  const value = show !== false;
  userSettings.showInspirationQuote = value;
  void persistUserSettings();
  dispatch('pw:ui-settings:changed', {
    showInspirationQuote: value,
    showCalculator: getShowCalculator(),
    showClock: getShowClock(),
    showWebSearch: getShowWebSearch(),
    showNews: getShowNews(),
    showAgent: getShowAgent(),
    showReddit: getShowReddit(),
    roundedBorders: getRoundedBorders()
  });
}

export function getShowCalculator() {
  return userSettings.showCalculator !== false;
}

export function setShowCalculator(show) {
  const value = show !== false;
  userSettings.showCalculator = value;
  void persistUserSettings();
  dispatch('pw:ui-settings:changed', {
    showInspirationQuote: getShowInspirationQuote(),
    showCalculator: value,
    showClock: getShowClock(),
    showWebSearch: getShowWebSearch(),
    showNews: getShowNews(),
    showAgent: getShowAgent(),
    showReddit: getShowReddit(),
    roundedBorders: getRoundedBorders()
  });
}

export function getShowClock() {
  return userSettings.showClock !== false;
}

export function setShowClock(show) {
  const value = show !== false;
  userSettings.showClock = value;
  void persistUserSettings();
  dispatch('pw:ui-settings:changed', {
    showInspirationQuote: getShowInspirationQuote(),
    showCalculator: getShowCalculator(),
    showClock: value,
    showWebSearch: getShowWebSearch(),
    showNews: getShowNews(),
    showAgent: getShowAgent(),
    showReddit: getShowReddit(),
    roundedBorders: getRoundedBorders()
  });
}

export function getClockView() {
  return normalizeClockView(userSettings.clockView);
}

export function setClockView(clockView) {
  const value = normalizeClockView(clockView);
  if (userSettings.clockView === value) return;
  userSettings.clockView = value;
  void persistUserSettings();
  dispatch('pw:clock-view:changed', { clockView: value });
}

export function getShowAnalogClockFrame() {
  return userSettings.showAnalogClockFrame !== false;
}

export function setShowAnalogClockFrame(show) {
  const value = show !== false;
  if (userSettings.showAnalogClockFrame === value) return;
  userSettings.showAnalogClockFrame = value;
  void persistUserSettings();
  dispatch('pw:analog-clock-frame:changed', {
    visible: value,
    width: getAnalogClockFrameWidth()
  });
}

export function getAnalogClockFrameWidth() {
  return normalizeAnalogClockFrameWidth(userSettings.analogClockFrameWidth);
}

export function setAnalogClockFrameWidth(width) {
  const value = normalizeAnalogClockFrameWidth(width);
  if (userSettings.analogClockFrameWidth === value) return;
  userSettings.analogClockFrameWidth = value;
  void persistUserSettings();
  dispatch('pw:analog-clock-frame:changed', {
    visible: getShowAnalogClockFrame(),
    width: value
  });
}

export function getShowWebSearch() {
  return userSettings.showWebSearch !== false;
}

export function setShowWebSearch(show) {
  const value = show !== false;
  userSettings.showWebSearch = value;
  void persistUserSettings();
  dispatch('pw:ui-settings:changed', {
    showInspirationQuote: getShowInspirationQuote(),
    showCalculator: getShowCalculator(),
    showClock: getShowClock(),
    showWebSearch: value,
    showNews: getShowNews(),
    showAgent: getShowAgent(),
    showReddit: getShowReddit(),
    roundedBorders: getRoundedBorders()
  });
}

export function getShowNews() {
  return userSettings.showNews !== false;
}

export function setShowNews(show) {
  const value = show !== false;
  userSettings.showNews = value;
  void persistUserSettings();
  dispatch('pw:ui-settings:changed', {
    showInspirationQuote: getShowInspirationQuote(),
    showCalculator: getShowCalculator(),
    showClock: getShowClock(),
    showWebSearch: getShowWebSearch(),
    showNews: value,
    showAgent: getShowAgent(),
    showReddit: getShowReddit(),
    roundedBorders: getRoundedBorders()
  });
}

export function getShowAgent() {
  return userSettings.showAgent !== false;
}

export function setShowAgent(show) {
  const value = show !== false;
  userSettings.showAgent = value;
  void persistUserSettings();
  dispatch('pw:ui-settings:changed', {
    showInspirationQuote: getShowInspirationQuote(),
    showCalculator: getShowCalculator(),
    showClock: getShowClock(),
    showWebSearch: getShowWebSearch(),
    showNews: getShowNews(),
    showAgent: value,
    showReddit: getShowReddit(),
    roundedBorders: getRoundedBorders()
  });
}

export function getShowReddit() {
  return userSettings.showReddit === true;
}

export function setShowReddit(show) {
  const value = show === true;
  userSettings.showReddit = value;
  void persistUserSettings();
  dispatch('pw:ui-settings:changed', {
    showInspirationQuote: getShowInspirationQuote(),
    showCalculator: getShowCalculator(),
    showClock: getShowClock(),
    showWebSearch: getShowWebSearch(),
    showNews: getShowNews(),
    showAgent: getShowAgent(),
    showReddit: value,
    roundedBorders: getRoundedBorders()
  });
}

export function getRoundedBorders() {
  return userSettings.roundedBorders !== false;
}

export function setRoundedBorders(rounded) {
  const value = rounded !== false;
  userSettings.roundedBorders = value;
  void persistUserSettings();
  dispatch('pw:ui-settings:changed', {
    showInspirationQuote: getShowInspirationQuote(),
    showCalculator: getShowCalculator(),
    showClock: getShowClock(),
    showWebSearch: getShowWebSearch(),
    showNews: getShowNews(),
    showAgent: getShowAgent(),
    showReddit: getShowReddit(),
    roundedBorders: value
  });
}

// Reddit subreddit persistence (up to 10 slots)
export function getRedditSubredditAt(index = 1) {
  return userSettings.subreddits[clampSlotIndex(index)] || '';
}

/**
 * Backwards-compatible getter for the first subreddit.
 */
export function getRedditSubreddit() {
  return getRedditSubredditAt(1);
}

/**
 * Set the preferred subreddit name at a specific slot (1-10).
 * Accepts values like "news" or "/r/news" and normalizes to "news".
 */
export function setRedditSubredditAt(index = 1, name) {
  const n = normalizeSubredditName(name);
  const slot = clampSlotIndex(index);
  userSettings.subreddits[slot] = n;
  void persistUserSettings();
  dispatch('pw:reddit:changed', { subreddit: n, index: slot + 1 });
}

/**
 * Backwards-compatible setter for the first subreddit.
 */
export function setRedditSubreddit(name) {
  setRedditSubredditAt(1, name);
}
