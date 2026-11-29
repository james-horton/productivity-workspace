import { applyTheme } from './theme.js';
import { initState, getState, THEMES, MODES, setTheme, setMode, setModelKey, getOpenAIModelKey, getChatHistory, appendChatMessage, clearChat, getLocation, setLocation, getRedditSubreddit, setRedditSubreddit, getRedditSubredditAt, setRedditSubredditAt, UI_CONFIG, loadUserSettings, getShowInspirationQuote, setShowInspirationQuote, getShowCalculator, setShowCalculator, getShowClock, setShowClock, getClockView, setClockView, getShowAnalogClockFrame, setShowAnalogClockFrame, getAnalogClockFrameWidth, setAnalogClockFrameWidth, getShowWebSearch, setShowWebSearch, getShowNews, setShowNews, getShowAgent, setShowAgent, getShowReddit, setShowReddit, getRoundedBorders, setRoundedBorders, BASIC_REASONING_LEVELS, DEFAULT_BASIC_REASONING, setBasicReasoning } from './state.js';
import { getModels, loadModels, providerFor, modelIdFor, getDefaultModelKey, getFavoriteModelIds, saveFavoriteModels } from './services/modelRegistry.js';
import { fetchQuote } from './services/quoteService.js';
import { sendChat } from './services/chatService.js';
import { fetchNews } from './services/newsService.js';
import { fetchReddit } from './services/redditService.js';
import { setDisclaimer, setBusy, renderChat, showAssistantTyping, hideAssistantTyping } from './ui/chatUI.js';
import { setNewsBusy, setActiveTab, renderNewsItems, renderNewsLoading, initNewsModalUI } from './ui/newsUI.js';
import { setRedditBusy, renderRedditItems, renderRedditLoading, updateRedditSummariesForViewport } from './ui/redditUI.js';
import { webSearch } from './services/webSearchService.js';
import { setWebSearchBusy, renderWebSearchResults, renderWebSearchLoading } from './ui/webSearchUI.js';
import { initMatrixRain, setMatrixRainEnabled } from './ui/matrixRain.js';
import { initNyanCat, setNyanCatEnabled } from './ui/nyanCat.js';
import { initUsaFlag, setUsaFlagEnabled } from './ui/usaFlag.js';
import { $, isMobileView } from './utils/helpers.js';
import { REDDIT, NEWS, UI_DEFAULTS } from './config.js';
import { initCalculatorUI } from './ui/calculatorUI.js';
import { initSpreadsheetUI } from './ui/spreadsheetUI.js';
import { initAgentUI } from './ui/agentUI.js';
import { fetchApiKeys, saveApiKeys } from './services/apiKeyService.js';

const REDDIT_MAX_POSTS = REDDIT.maxPosts;
const ASSISTANT_TOP_ANCHOR_GAP_PX = UI_DEFAULTS.assistantTopAnchorGapPx || 0;

// Elements
const themeSelect = () => $('#themeSelect');
const modelSelect = () => $('#modelSelect');
const modelSelectLabel = () => $('#modelSelectLabel');
const modelCombobox = () => $('#modelCombobox');
const modelOptionsPanel = () => $('#modelOptionsPanel');
const modelFilterInput = () => $('#modelFilterInput');
const modelOptions = () => $('#modelOptions');
const modeSelect = () => $('#modeSelect');
const reasoningSelect = () => $('#reasoningSelect');
const reasoningControl = () => $('#reasoningControl');
const chatForm = () => $('#chatForm');
const chatInput = () => $('#chatInput');
const chatMessages = () => $('#chatMessages');
const chatCopy = () => $('#chatCopy');
const chatDownload = () => $('#chatDownload');
const chatReset = () => $('#chatReset');
const quoteText = () => $('#quoteText');
const quoteRefresh = () => $('#quoteRefresh');
const newsTabs = () => $('#newsTabs');
const newsRefresh = () => $('#newsRefresh');
const newsItems = () => $('#newsItems');
const webSearchForm = () => $('#webSearchForm');
const webSearchInput = () => $('#webSearchInput');
const webSearchItems = () => $('#webSearchItems');
const webSearchReset = () => $('#webSearchReset');
const redditTabs = () => $('#redditTabs');
const redditRefresh = () => $('#redditRefresh');
const redditItems = () => $('#redditItems');
const redditTitle = () => $('#redditTitle');
const clockTime = () => $('#clockTime');
const clockDate = () => $('#clockDate');
const clockStatus = () => $('#clockStatus');
const clockContainer = () => document.querySelector('.clock');
const clockCard = () => document.querySelector('.clock-card');
const clockControls = () => document.querySelector('.clock-card .card-head');
const clockViewToggle = () => $('#clockViewToggle');
const clockFrameControls = () => $('#clockFrameControls');
const clockFrameToggle = () => $('#clockFrameToggle');
const clockFrameWidth = () => $('#clockFrameWidth');
const digitalClock = () => $('#digitalClock');
const analogClock = () => $('#analogClock');
const clockHourHand = () => $('#clockHourHand');
const clockMinuteHand = () => $('#clockMinuteHand');
const clockSecondHand = () => $('#clockSecondHand');
let availableModels = [];
let modelFilterText = '';
let highlightedModelIndex = -1;
let modelDragState = null;
let clockControlsVisible = false;
let chatResetVersion = 0;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  initState();
  const s = getState();

  // Apply saved theme
  applyTheme(s.theme);
  applyRoundedBorders(getRoundedBorders());
  hydrateThemeSelect(s.theme);

  // Init header animations and toggle based on theme
  initMatrixRain(); initNyanCat(); initUsaFlag();
  setMatrixRainEnabled(s.theme === 'matrix'); setNyanCatEnabled(s.theme === 'nyan-cat'); setUsaFlagEnabled(s.theme === 'usa');
 
  // Populate model list and select
  void populateModelSelect(s.modelKey || getDefaultModelKey());

  // Mode select + disclaimer + chat starter
  hydrateModeSelect(s.mode);
  hydrateReasoningSelect(s.basicReasoning);
  syncReasoningControlVisibility(s.mode);
  syncDisclaimerForMode(s.mode);
  showStarterIfEmpty(s.mode);

  // Set the initial news tab; content loads after persisted UI settings.
  setActiveTab(NEWS.defaultCategory);

  // Collapsible toggles are rendered inline below summaries in News and Web Search.

  // Update subreddit tab labels when viewport crosses mobile threshold
  window.addEventListener('resize', () => { hydrateRedditTabs(); updateRedditSummariesForViewport(); });

  // Clock + date
  startClock();
  syncClockControlsVisibility();

  // Wire listeners (safe before settings load — none depend on city/subreddits)
  wireControls();
  wireStateEvents();
  initSettingsUI();
  initNewsModalUI();
  initCalculatorUI();
  initAgentUI();
  if (!isMobileView()) initSpreadsheetUI();
  window.addEventListener('resize', () => {
    if (!isMobileView()) initSpreadsheetUI();
  });

  // Render initial chat from state (starter added above if needed)
  renderChat(getChatHistory(s.mode), { mode: s.mode });

  // Load user settings from server before initializing settings-dependent widgets.
  loadUserSettings().finally(() => {
    syncClockView();
    syncAnalogClockFrame();
    syncInspirationSection();
    syncCalculatorSection();
    syncClockSection();
    syncWebSearchSection();
    syncNewsSection();
    syncAgentSection();
    syncRedditSection();
    document.body.dataset.userSettingsReady = 'true';
    applyRoundedBorders(getRoundedBorders());
    if (getShowNews()) void loadNews(NEWS.defaultCategory);
    if (getShowInspirationQuote()) void refreshQuote();
    if (getShowReddit()) {
      hydrateRedditTabs();
      setActiveRedditTab(1);
      setRedditHeaderFromIndex(1);
      void loadReddit(1);
    }
  });
});

function wireControls() {
  const selectedFiles = [];
  const fileInput = $('#chatFiles');
  const attachmentList = $('#chatAttachments');
  const attachButton = $('#chatAttach');
  let fileSelectionVersion = 0;
  let readingFiles = false;
  const renderAttachments = (error = '') => {
    attachmentList.replaceChildren();
    selectedFiles.forEach((file, index) => {
      const chip = document.createElement('div');
      chip.className = 'chat-attachment';
      if (file.type.startsWith('image/')) {
        const image = document.createElement('img');
        image.src = file.dataUrl;
        image.alt = '';
        chip.appendChild(image);
      }
      const name = document.createElement('span');
      name.textContent = file.name;
      chip.appendChild(name);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${file.name}`);
      remove.addEventListener('click', () => { selectedFiles.splice(index, 1); renderAttachments(); });
      chip.appendChild(remove);
      attachmentList.appendChild(chip);
    });
    if (error) {
      const warning = document.createElement('span');
      warning.setAttribute('role', 'alert');
      warning.textContent = error;
      attachmentList.appendChild(warning);
    }
    attachmentList.hidden = !selectedFiles.length && !error;
  };
  const clearAttachments = () => {
    fileSelectionVersion += 1;
    readingFiles = false;
    attachButton.disabled = false;
    selectedFiles.length = 0;
    fileInput.value = '';
    renderAttachments();
  };
  attachButton.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const files = [...fileInput.files];
    fileInput.value = '';
    const version = ++fileSelectionVersion;
    readingFiles = true;
    attachButton.disabled = true;
    try {
      for (const file of files) {
        if (version !== fileSelectionVersion) return;
        const type = ({ 'application/json': 'text/plain', 'application/javascript': 'text/plain', 'application/xml': 'text/plain' }[file.type] || file.type) || ({ md: 'text/markdown', json: 'text/plain', js: 'text/plain', css: 'text/plain', html: 'text/plain', xml: 'text/plain' }[file.name.split('.').pop().toLowerCase()] || '');
        if (!(/^image\/(?:png|jpeg|webp|gif)$/.test(type) || type === 'application/pdf' || type.startsWith('text/')) || (getState().mode === 'image' && !type.startsWith('image/'))) {
          renderAttachments('Choose an image for image mode, or an image, PDF, or text file for chat.');
          continue;
        }
        if (selectedFiles.length >= (getState().mode === 'image' ? 1 : 3) || file.size > 4 * 1024 * 1024 || selectedFiles.reduce((sum, item) => sum + item.size, 0) + file.size > 8 * 1024 * 1024) {
          renderAttachments(getState().mode === 'image' ? 'Attach one image at a time in image mode (4 MB maximum).' : 'Limit: 3 files, 4 MB each and 8 MB total.');
          continue;
        }
        if (type.startsWith('text/') && file.size > 100_000) {
          renderAttachments('Text files must be 100 KB or smaller.');
          continue;
        }
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
          reader.readAsDataURL(new Blob([file], { type }));
        });
        if (version !== fileSelectionVersion) return;
        selectedFiles.push({ name: file.name, type, size: file.size, dataUrl });
        renderAttachments();
      }
    } catch (error) {
      renderAttachments(error.message);
    } finally {
      if (version === fileSelectionVersion) {
        readingFiles = false;
        attachButton.disabled = false;
      }
    }
  });
  // Model
  wireModelCombobox();

  // Mode
  modeSelect().addEventListener('change', (e) => {
    clearAttachments();
    const m = e.target.value;
    setMode(m);
    syncDisclaimerForMode(m);
    showStarterIfEmpty(m);
    renderChat(getChatHistory(m), { mode: m });
  });

  // Reasoning level (only effective for Basic Info mode; server ignores it for other modes)
  const reasoningEl = reasoningSelect();
  if (reasoningEl) {
    reasoningEl.addEventListener('change', (e) => {
      setBasicReasoning(e.target.value);
    });
  }


  // Copy chat to clipboard
  const copyBtn = chatCopy && chatCopy();
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      const s = getState();
      const history = getChatHistory(s.mode);
      const text = formatChatForCopy(history, s.mode);
      const btn = copyBtn;
      const originalTitle = btn.title;
      const originalAria = btn.getAttribute('aria-label') || originalTitle || 'Copy';

      function resetLabel() {
        btn.title = originalTitle;
        btn.setAttribute('aria-label', originalAria);
      }

      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          ta.style.left = '-9999px';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          const ok = document.execCommand('copy');
          document.body.removeChild(ta);
          if (!ok) throw new Error('execCommand copy failed');
        }
        btn.title = 'Copied!';
        btn.setAttribute('aria-label', 'Copied!');
        btn.classList.add('copied');
        setTimeout(() => { btn.classList.remove('copied'); resetLabel(); }, UI_DEFAULTS.copySuccessDelayMs);
      } catch (_) {
        btn.title = 'Copy failed';
        btn.setAttribute('aria-label', 'Copy failed');
        setTimeout(() => { resetLabel(); }, UI_DEFAULTS.copyFailDelayMs);
      }
    });
  }
 
  // Download chat or coder files
  const downloadBtn = chatDownload && chatDownload();
  if (downloadBtn) {
    downloadBtn.addEventListener('click', async () => {
      const s = getState();
      const history = getChatHistory(s.mode);

      if (s.mode === 'coder') {
        const files = collectCoderFiles(history);
        try {
          if (files && files.length) {
            try {
              await downloadCoderZip(files);
            } catch (err) {
              // Fallback: single text file when zipping is not available
              downloadCoderText(files, s.mode);
            }
          } else {
            // No code files parsed; fallback to conversation text export (JSON excluded by formatter)
            const text = formatChatForCopy(history, s.mode);
            const modeName = (MODES[s.mode]?.label || s.mode || 'chat');
            const modeSlug = String(modeName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
            const now = new Date();
            const pad = (n) => String(n).padStart(2, '0');
            const ts = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
            const filename = `${modeSlug}_${ts}.txt`;
            const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
            triggerBlobDownload(blob, filename);
          }
        } finally {
          // Button feedback
          const btn = downloadBtn;
          const originalTitle = btn.title;
          const originalAria = btn.getAttribute('aria-label') || originalTitle || 'Download';
          btn.title = 'Downloaded';
          btn.setAttribute('aria-label', 'Downloaded');
          setTimeout(() => {
            btn.title = originalTitle;
            btn.setAttribute('aria-label', originalAria);
          }, UI_DEFAULTS.copySuccessDelayMs);
        }
        return;
      }

      // Non-coder modes: download plain text export
      const text = formatChatForCopy(history, s.mode);

      const modeName = (MODES[s.mode]?.label || s.mode || 'chat');
      const modeSlug = String(modeName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const ts = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
      const filename = `${modeSlug}_${ts}.txt`;

      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      triggerBlobDownload(blob, filename);

      const btn = downloadBtn;
      const originalTitle = btn.title;
      const originalAria = btn.getAttribute('aria-label') || originalTitle || 'Download';
      btn.title = 'Downloaded';
      btn.setAttribute('aria-label', 'Downloaded');
      setTimeout(() => {
        btn.title = originalTitle;
        btn.setAttribute('aria-label', originalAria);
      }, UI_DEFAULTS.copySuccessDelayMs);
    });
  }
 
  // Reset all chats
  const resetBtn = chatReset && chatReset();
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      const s = getState();
      const btn = resetBtn;
      const originalTitle = btn.title;
      const originalAria = btn.getAttribute('aria-label') || originalTitle || 'Reset';
      try {
        // Clear all mode histories
        chatResetVersion += 1;
        clearAttachments();
        Object.keys(MODES).forEach((m) => clearChat(m));
        // Reset disclaimer + starter for current mode and re-render
        syncDisclaimerForMode(s.mode);
        showStarterIfEmpty(s.mode);
        renderChat(getChatHistory(s.mode), { mode: s.mode });
        btn.title = 'Reset';
        btn.setAttribute('aria-label', 'Reset');
      } finally {
        setTimeout(() => {
          btn.title = originalTitle;
          btn.setAttribute('aria-label', originalAria);
        }, UI_DEFAULTS.copySuccessDelayMs);
      }
    });
  }
 
  // Chat submit
  chatForm().addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = chatInput();
    const text = (input.value || '').trim();
    if (!text || input.disabled || readingFiles) return;

    // Scroll anchoring handled after assistant typing bubble is inserted.

    const s = getState();
    const resetVersion = chatResetVersion;
    // Append user message to history
    const attachments = selectedFiles.map(({ name, type, dataUrl }) => ({ name, type, dataUrl }));
    appendChatMessage(s.mode, { role: 'user', content: text, attachments });
    clearAttachments();
    input.value = '';
    // If textarea, trigger auto-resize shrink after clearing
    if (input.tagName && input.tagName.toLowerCase() === 'textarea') {
      input.dispatchEvent(new Event('input'));
    }

    // Render pending
    setBusy(true);
    renderChat(getChatHistory(s.mode), { mode: s.mode });
    showAssistantTyping();

    // Anchor the assistant typing message to the top of the viewport
    (() => {
      const row = document.querySelector('#chatMessages .msg.assistant.loading');
      if (!row) return;
      let headerOffset = 0;
      const header = document.getElementById('top');
      if (header) {
        const pos = window.getComputedStyle(header).position;
        if (pos === 'fixed' || pos === 'sticky') {
          headerOffset = header.getBoundingClientRect().height || 0;
        }
      }
      const rect = row.getBoundingClientRect();
      const y = window.scrollY + rect.top - headerOffset - ASSISTANT_TOP_ANCHOR_GAP_PX;
      window.scrollTo({ top: Math.max(0, y), left: 0, behavior: 'auto' });
    })();

    // Helper: keep the latest assistant message aligned to the top (avoids bottom-scrolling)
    const anchorLatestAssistantToTop = () => {
      const rows = document.querySelectorAll('#chatMessages .msg.assistant');
      const el = rows[rows.length - 1];
      if (!el) return;
      let headerOffset = 0;
      const header = document.getElementById('top');
      if (header) {
        const pos = window.getComputedStyle(header).position;
        if (pos === 'fixed' || pos === 'sticky') {
          headerOffset = header.getBoundingClientRect().height || 0;
        }
      }
      const rect = el.getBoundingClientRect();
      const y = window.scrollY + rect.top - headerOffset - ASSISTANT_TOP_ANCHOR_GAP_PX;
      window.scrollTo({ top: Math.max(0, y), left: 0, behavior: 'auto' });
    };

    chatForm().querySelector('button[type="submit"]').disabled = true;
    input.disabled = true;

    try {
      const modelKey = s.modelKey || getDefaultModelKey();
      const provider = providerFor(modelKey);
      const modelId = modelIdFor(modelKey);

      const imageHistory = s.mode === 'image' ? getChatHistory(s.mode) : [];
      const previousImage = attachments.length ? null : imageHistory.slice().reverse().find(message => message.image)?.image;
      const resp = await sendChat({
        mode: s.mode,
        messages: s.mode === 'image'
          ? [...(previousImage ? [{ role: 'assistant', content: 'Previous generated image', image: previousImage }] : []), { role: 'user', content: text, attachments }]
          : getChatHistory(s.mode).map((message, index, history) => index === history.length - 1
            ? message
            : { role: message.role, content: message.content + (message.attachments?.length ? `\n[Previously attached: ${message.attachments.map(file => file.name).join(', ')}]` : '') }),
        provider,
        model: modelId,
        reasoning: s.mode === 'basic' ? s.basicReasoning : undefined
      });

      hideAssistantTyping();
      if (resetVersion !== chatResetVersion) return;

      if (resp?.disclaimer && getState().mode === s.mode) setDisclaimer(resp.disclaimer);
      // Append assistant reply
      appendChatMessage(s.mode, resp.message);
      // Re-render with sources (if any)
      if (getState().mode === s.mode) {
        renderChat(getChatHistory(s.mode), { sources: resp.sources || [], mode: s.mode });
        // Maintain top anchoring on the final assistant message (avoid bottom scrolling)
        requestAnimationFrame(() => { anchorLatestAssistantToTop(); });
      }
    } catch (err) {
      hideAssistantTyping();
      if (resetVersion !== chatResetVersion) return;
      // Surface error as assistant message
      appendChatMessage(s.mode, {
        role: 'assistant',
        content: `Error: ${err.message || 'Something went wrong.'}`
      });
      if (getState().mode === s.mode) {
        renderChat(getChatHistory(s.mode), { mode: s.mode });
        // Maintain top anchoring on the error assistant message as well
        requestAnimationFrame(() => { anchorLatestAssistantToTop(); });
      }
    } finally {
      hideAssistantTyping();
      setBusy(false);
      chatForm().querySelector('button[type="submit"]').disabled = false;
      input.disabled = false;
      if (input.tagName && input.tagName.toLowerCase() === 'textarea') {
        input.dispatchEvent(new Event('input'));
      }
      
      // Keep the viewport at the top of a newly received assistant message.
      // Only autofocus the input on desktop when the last message is NOT from the assistant.
      const last = (getChatHistory(getState().mode) || []).slice(-1)[0];
      if (!isMobileView() && (!last || last.role !== 'assistant')) {
        input.focus();
      }
    }
  });

  // Enhance chat input when using textarea: auto-grow and Enter-to-send (Shift+Enter for newline)
  const inputEl = chatInput && chatInput();
  if (inputEl && inputEl.tagName.toLowerCase() === 'textarea') {
    const autoGrow = () => {
      const el = inputEl;
      if (!el) return;
      el.style.height = 'auto';
      const cs = window.getComputedStyle(el);
      const maxH = parseFloat(cs.maxHeight || '0') || Infinity;
      const newH = Math.min(el.scrollHeight, maxH);
      el.style.height = newH + 'px';
    };
    inputEl.setAttribute('rows', '1');
    inputEl.style.height = 'auto';
    inputEl.addEventListener('input', autoGrow);
    inputEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        chatForm().dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      }
    });
    // Initialize height
    autoGrow();
  }

  // Web Search submit
  {
    const wsForm = webSearchForm && webSearchForm();
    if (wsForm) {
      let webSearchRequestId = 0;
      const wsResetBtn = webSearchReset && webSearchReset();
      if (wsResetBtn) {
        wsResetBtn.addEventListener('click', () => {
          const btn = wsResetBtn;
          const input = webSearchInput && webSearchInput();
          const box = webSearchItems && webSearchItems();
          const originalTitle = btn.title;
          const originalAria = btn.getAttribute('aria-label') || originalTitle || 'Reset';

          try {
            webSearchRequestId += 1;

            if (input) {
              input.value = '';
              input.disabled = false;
              if (input.tagName && input.tagName.toLowerCase() === 'textarea') {
                input.dispatchEvent(new Event('input'));
              }
            }

            if (box) {
              box.innerHTML = '';
              box.removeAttribute('data-collapsible');
              box.removeAttribute('aria-hidden');
            }

            setWebSearchBusy(false);

            const sourcesToggle = document.getElementById('webSearchSourcesToggle');
            if (sourcesToggle) sourcesToggle.remove();

            const submitBtn = wsForm.querySelector('button[type="submit"]');
            if (submitBtn) submitBtn.disabled = false;

            btn.title = 'Reset';
            btn.setAttribute('aria-label', 'Reset');
          } finally {
            setTimeout(() => {
              btn.title = originalTitle;
              btn.setAttribute('aria-label', originalAria);
            }, UI_DEFAULTS.copySuccessDelayMs);
          }
        });
      }

      wsForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const input = webSearchInput && webSearchInput();
        const text = (input && input.value || '').trim();
        if (!text) return;

        const requestId = webSearchRequestId + 1;
        webSearchRequestId = requestId;
        setWebSearchBusy(true);
        renderWebSearchLoading();

        const btnEl = wsForm.querySelector('button[type="submit"]');
        if (btnEl) btnEl.disabled = true;
        if (input) input.disabled = true;

        try {
          const data = await webSearch(text);
          if (requestId !== webSearchRequestId) return;
          renderWebSearchResults((data && data.items) || [], { answer: data && data.answer });
        } catch (err) {
          if (requestId !== webSearchRequestId) return;
          const box = webSearchItems && webSearchItems();
          if (box) {
            box.innerHTML = '<div class="news-item">Failed to search the web. Try again.</div>';
          }
        } finally {
          if (requestId !== webSearchRequestId) return;
          setWebSearchBusy(false);
          if (btnEl) btnEl.disabled = false;
          if (input) {
            input.disabled = false;
            if (input.tagName && input.tagName.toLowerCase() === 'textarea') {
              input.dispatchEvent(new Event('input'));
            }
          }
        }
      });

      // Enhance web search input: auto-grow and Enter-to-submit (Shift+Enter for newline)
      const inputEl = webSearchInput && webSearchInput();
      if (inputEl && inputEl.tagName.toLowerCase() === 'textarea') {
        const autoGrowWS = () => {
          const el = inputEl;
          if (!el) return;
          el.style.height = 'auto';
          const cs = window.getComputedStyle(el);
          const maxH = parseFloat(cs.maxHeight || '0') || Infinity;
          const newH = Math.min(el.scrollHeight, maxH);
          el.style.height = newH + 'px';
        };
        inputEl.setAttribute('rows', '1');
        inputEl.style.height = 'auto';
        inputEl.addEventListener('input', autoGrowWS);
        inputEl.addEventListener('focus', () => inputEl.select());
        inputEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            wsForm.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
          }
        });
        autoGrowWS();
      }
    }
  }

  // Quote refresh
  quoteRefresh().addEventListener('click', () => void refreshQuote());

  const toggleClockControls = () => {
    clockControlsVisible = !clockControlsVisible;
    syncClockControlsVisibility();
  };
  clockContainer().addEventListener('click', toggleClockControls);
  clockContainer().addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    toggleClockControls();
  });
  clockViewToggle().addEventListener('click', (e) => {
    const button = e.target.closest('[data-clock-view]');
    if (!button) return;
    setClockView(button.dataset.clockView);
  });
  clockFrameToggle().addEventListener('click', () => {
    setShowAnalogClockFrame(!getShowAnalogClockFrame());
  });
  clockFrameWidth().addEventListener('input', () => {
    setAnalogClockFrameWidth(clockFrameWidth().value);
  });

  // News tabs
  newsTabs().addEventListener('click', async (e) => {
    const btn = e.target.closest('.tab');
    if (!btn) return;
    const cat = btn.dataset.cat;
    setActiveTab(cat);
    await loadNews(cat);
  });

  // News refresh
  newsRefresh().addEventListener('click', async () => {
    const active = document.querySelector('#newsTabs .tab.active')?.dataset.cat || NEWS.defaultCategory;
    await loadNews(active);
  });

  // Reddit tabs
  const rt = redditTabs && redditTabs();
  if (rt) {
    rt.addEventListener('click', async (e) => {
      const btn = e.target.closest('.tab');
      if (!btn || !getShowReddit()) return;
      const index = parseInt(btn.dataset.index || '1', 10);
      setActiveRedditTab(index);
      setRedditHeaderFromIndex(index);
      await loadReddit(index);
    });
  }

  // Reddit refresh
  redditRefresh().addEventListener('click', async () => {
    if (!getShowReddit()) return;
    await loadReddit(getActiveRedditTabIndex(), { forceRefresh: true });
  });
}

function wireStateEvents() {
  document.addEventListener('pw:theme:changed', (e) => {
    const { theme } = e.detail || {};
    hydrateThemeSelect(theme);
    applyTheme(theme);
    setMatrixRainEnabled(theme === 'matrix'); setNyanCatEnabled(theme === 'nyan-cat'); setUsaFlagEnabled(theme === 'usa');
  });
  document.addEventListener('pw:model:changed', (e) => {
    const { modelKey } = e.detail || {};
    hydrateModelSelect(modelKey);
  });
  document.addEventListener('pw:settings:loaded', () => {
    renderModelOptions();
    hydrateModelSelect(getState().modelKey);
  });
  document.addEventListener('pw:mode:changed', (e) => {
    const { mode } = e.detail || {};
    hydrateModeSelect(mode);
    syncReasoningControlVisibility(mode);
    syncDisclaimerForMode(mode);
    showStarterIfEmpty(mode);
    renderChat(getChatHistory(mode), { mode });
  });
  document.addEventListener('pw:chat:updated', () => {
    const s = getState();
    renderChat(getChatHistory(s.mode), { mode: s.mode });
  });
  document.addEventListener('pw:reddit:changed', (e) => {
    if (!getShowReddit()) return;
    hydrateRedditTabs();
    const idx = getActiveRedditTabIndex();
    setRedditHeaderFromIndex(idx);
    // Do not auto-fetch here; API only on page load, refresh click, or tab click
  });
  document.addEventListener('pw:ui-settings:changed', () => {
    syncInspirationSection();
    syncCalculatorSection();
    syncClockSection();
    syncWebSearchSection();
    syncNewsSection();
    syncAgentSection();
    syncRedditSection();
    applyRoundedBorders(getRoundedBorders());
  });
  document.addEventListener('pw:clock-view:changed', syncClockView);
  document.addEventListener('pw:analog-clock-frame:changed', syncAnalogClockFrame);
}

function hydrateThemeSelect(theme) {
  if (!themeSelect()) return;
  themeSelect().value = theme;
}

async function populateModelSelect(selectedKey) {
  const button = modelSelect();
  button.disabled = true;
  let models = getModels();
  try {
    models = await loadModels();
  } catch (_) {
    models = getModels();
  }
  availableModels = models;
  renderModelOptions();
  hydrateModelSelect(getState().modelKey || selectedKey || getDefaultModelKey());
  button.disabled = false;
}

function hydrateModelSelect(modelKey) {
  if (!availableModels.length) return;
  const selected = availableModels.find(m => m.key === modelKey);
  const found = !!selected;
  const defaultKey = getDefaultModelKey();
  const fallbackKey = getOpenAIModelKey();
  const model = found
    ? selected
    : (availableModels.find(m => m.key === fallbackKey) || availableModels.find(m => m.key === defaultKey));
  if (modelSelectLabel()) modelSelectLabel().textContent = model ? model.label : 'Select model';
  if (modelSelect()) modelSelect().dataset.value = model ? model.key : '';
  syncSelectedModelOption(model ? model.key : '');
  if (!found && modelKey && modelKey !== model?.key) {
    setModelKey(model?.key || defaultKey, { persistOpenAIModel: false });
  }
}

function wireModelCombobox() {
  const button = modelSelect();
  const filter = modelFilterInput();
  const list = modelOptions();
  if (!button || !filter || !list) return;

  button.addEventListener('click', () => {
    if (button.disabled) return;
    isModelComboboxOpen() ? closeModelCombobox() : openModelCombobox();
  });

  button.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openModelCombobox();
    }
  });

  filter.addEventListener('input', (e) => {
    modelFilterText = e.target.value || '';
    renderModelOptions();
  });

  filter.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveModelHighlight(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveModelHighlight(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      selectHighlightedModel();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeModelCombobox();
      button.focus();
    }
  });

  list.addEventListener('click', (e) => {
    if (modelDragState?.suppressClick) {
      e.preventDefault();
      modelDragState.suppressClick = false;
      return;
    }

    const providerTrigger = e.target.closest('[data-model-provider-trigger="openai"]');
    if (providerTrigger) {
      e.preventDefault();
      setOpenAISubmenu(true);
      return;
    }

    const favoriteToggle = e.target.closest('[data-model-favorite-toggle]');
    if (favoriteToggle) {
      e.preventDefault();
      e.stopPropagation();
      void toggleModelFavorite(favoriteToggle.dataset.modelKey);
      return;
    }

    const option = e.target.closest('[data-model-key]');
    if (!option) return;
    selectModel(option.dataset.modelKey);
  });

  list.addEventListener('pointerdown', handleModelPointerDown);
  list.addEventListener('pointermove', handleModelPointerMove);
  list.addEventListener('pointerup', handleModelPointerUp);
  list.addEventListener('pointercancel', cancelModelDrag);
  list.addEventListener('pointerover', (e) => {
    if (e.target.closest('[data-model-provider-trigger="openai"]')) setOpenAISubmenu(true);
  });
  list.addEventListener('pointerout', (e) => {
    const group = e.target.closest('.model-provider-option');
    if (group && !group.contains(e.relatedTarget) && !group.contains(document.activeElement)) {
      setOpenAISubmenu(false);
    }
  });

  list.addEventListener('keydown', (e) => {
    const providerTrigger = e.target.closest('[data-model-provider-trigger="openai"]');
    if (providerTrigger && e.key === 'Escape') {
      e.preventDefault();
      if (providerTrigger.getAttribute('aria-expanded') === 'true') {
        setOpenAISubmenu(false);
      } else {
        closeModelCombobox();
        button.focus();
      }
      return;
    }
    if (providerTrigger && ['ArrowRight', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      setOpenAISubmenu(true, true);
      return;
    }

    const option = e.target.closest('[data-model-key]');
    if (!option || e.target.closest('[data-model-favorite-toggle]')) return;

    const submenu = option.closest('[data-model-provider-submenu="openai"]');
    if (submenu && (e.key === 'ArrowLeft' || e.key === 'Escape')) {
      e.preventDefault();
      setOpenAISubmenu(false);
      list.querySelector('[data-model-provider-trigger="openai"]')?.focus();
      return;
    }
    if (submenu && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const options = Array.from(submenu.querySelectorAll('[data-model-key]'));
      const index = options.indexOf(option);
      options[(index + (e.key === 'ArrowUp' ? -1 : 1) + options.length) % options.length]?.focus();
      return;
    }

    if ((e.altKey || e.ctrlKey) && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const direction = e.key === 'ArrowUp' ? -1 : 1;
      void reorderFavoriteModel(option.dataset.modelKey, direction);
    }
  });

  modelCombobox()?.addEventListener('focusout', (e) => {
    const root = modelCombobox();
    if (root && !root.contains(e.relatedTarget)) closeModelCombobox();
  });

  document.addEventListener('click', (e) => {
    const root = modelCombobox();
    if (root && !root.contains(e.target)) closeModelCombobox();
  });
}

function isModelComboboxOpen() {
  return modelSelect()?.getAttribute('aria-expanded') === 'true';
}

function openModelCombobox() {
  const button = modelSelect();
  const panel = modelOptionsPanel();
  const filter = modelFilterInput();
  if (!button || !panel || !filter) return;
  button.setAttribute('aria-expanded', 'true');
  panel.hidden = false;
  modelFilterText = '';
  filter.value = '';
  renderModelOptions();
  requestAnimationFrame(() => filter.focus());
}

function closeModelCombobox() {
  const button = modelSelect();
  const panel = modelOptionsPanel();
  if (!button || !panel) return;
  button.setAttribute('aria-expanded', 'false');
  panel.hidden = true;
  setOpenAISubmenu(false);
  highlightedModelIndex = -1;
  updateModelHighlight();
}

function renderModelOptions() {
  const list = modelOptions();
  if (!list) return;
  list.innerHTML = '';

  const query = normalizeModelSearch(modelFilterText);
  const modelMatchesQuery = model => {
    if (!query) return true;
    return normalizeModelSearch(`${model.label} ${model.model} ${model.provider} ${model.supportsImageGeneration ? 'image' : ''}`).includes(query);
  };
  const openAIModels = availableModels.filter(model => model.provider === 'openai');
  const matchingOpenAIModels = openAIModels.filter(modelMatchesQuery);
  const showOpenAI = matchingOpenAIModels.length > 0;
  const matches = availableModels.filter(model => model.provider !== 'openai' && modelMatchesQuery(model));

  const selectedKey = modelSelect()?.dataset.value || getState().modelKey || getDefaultModelKey();
  if (!showOpenAI && matches.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'model-combobox-empty';
    empty.textContent = 'No matching models';
    list.appendChild(empty);
    highlightedModelIndex = -1;
    modelFilterInput()?.removeAttribute('aria-activedescendant');
    return;
  }

  if (showOpenAI) {
    const visibleOpenAIModels = query ? matchingOpenAIModels : openAIModels;
    const selectedOpenAI = visibleOpenAIModels.find(model => model.key === selectedKey)
      || visibleOpenAIModels.find(model => model.key === getOpenAIModelKey())
      || visibleOpenAIModels[0];
    const group = document.createElement('div');
    group.className = 'model-provider-option';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.id = 'model-option-openai';
    trigger.className = 'model-combobox-option model-provider-trigger';
    trigger.dataset.modelKey = selectedOpenAI.key;
    trigger.dataset.modelProviderTrigger = 'openai';
    trigger.dataset.favorite = 'false';
    trigger.dataset.default = 'true';
    trigger.dataset.favoritable = 'false';
    trigger.setAttribute('role', 'option');
    trigger.setAttribute('aria-selected', selectedOpenAI.key === selectedKey ? 'true' : 'false');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'openaiModelSubmenu');

    const label = document.createElement('span');
    label.className = 'model-combobox-option-label';
    label.textContent = selectedOpenAI.label;
    const arrow = document.createElement('span');
    arrow.className = 'model-provider-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '‹';
    trigger.append(label, arrow);

    const submenu = document.createElement('div');
    submenu.id = 'openaiModelSubmenu';
    submenu.className = 'model-provider-submenu';
    submenu.dataset.modelProviderSubmenu = 'openai';
    submenu.setAttribute('role', 'listbox');
    submenu.setAttribute('aria-label', 'OpenAI models');
    visibleOpenAIModels.forEach((model, index) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.id = `openai-model-option-${index}`;
      option.className = 'model-combobox-option';
      option.dataset.modelKey = model.key;
      option.dataset.modelId = model.model;
      option.dataset.favorite = 'false';
      option.dataset.default = model.default ? 'true' : 'false';
      option.dataset.favoritable = 'false';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', model.key === selectedKey ? 'true' : 'false');

      const optionLabel = document.createElement('span');
      optionLabel.className = 'model-combobox-option-label';
      optionLabel.textContent = model.label.replace(/^OpenAI:\s*/, '');
      option.append(optionLabel);
      submenu.append(option);
    });

    group.append(trigger, submenu);
    list.append(group);

    if (matches.length) {
      const separator = document.createElement('div');
      separator.className = 'model-combobox-separator';
      separator.setAttribute('role', 'separator');
      list.append(separator);
    }
  }

  matches.forEach((model, index) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.id = `model-option-${index}`;
    option.className = 'model-combobox-option';
    option.dataset.modelKey = model.key;
    option.dataset.modelId = model.model;
    option.dataset.index = String(index);
    option.dataset.favorite = model.favorite ? 'true' : 'false';
    option.dataset.default = model.default ? 'true' : 'false';
    option.dataset.favoritable = canFavoriteModel(model) ? 'true' : 'false';
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', model.key === selectedKey ? 'true' : 'false');

    const label = document.createElement('span');
    label.className = 'model-combobox-option-label';
    label.textContent = model.label + (model.supportsImageInput && model.supportsImageGeneration ? ' [Image edit]' : model.supportsImageGeneration ? ' [Image]' : '');

    option.append(label);

    if (canFavoriteModel(model)) {
      const favoriteToggle = document.createElement('span');
      favoriteToggle.className = 'model-favorite-toggle';
      favoriteToggle.dataset.modelFavoriteToggle = 'true';
      favoriteToggle.dataset.modelKey = model.key;
      favoriteToggle.setAttribute('role', 'button');
      favoriteToggle.setAttribute('tabindex', '-1');
      favoriteToggle.setAttribute('aria-label', model.favorite ? `Unfavorite ${model.label}` : `Favorite ${model.label}`);
      favoriteToggle.setAttribute('aria-pressed', model.favorite ? 'true' : 'false');
      favoriteToggle.title = model.favorite ? 'Remove from favorites' : 'Add to favorites';
      favoriteToggle.textContent = model.favorite ? '★' : '☆';
      option.append(favoriteToggle);
    }

    list.appendChild(option);

    if (model.favorite && matches[index + 1] && !matches[index + 1].favorite) {
      const separator = document.createElement('div');
      separator.className = 'model-combobox-separator';
      separator.setAttribute('role', 'separator');
      list.appendChild(separator);
    }
  });

  const primaryOptions = getPrimaryModelOptions();
  const selectedIndex = primaryOptions.findIndex(option => option.getAttribute('aria-selected') === 'true');
  highlightedModelIndex = selectedIndex >= 0 ? selectedIndex : 0;
  updateModelHighlight();
}

function getPrimaryModelOptions() {
  return Array.from(modelOptions()?.querySelectorAll(
    ':scope > [data-model-key], :scope > .model-provider-option > [data-model-provider-trigger]'
  ) || []);
}

function setOpenAISubmenu(open, focusSubmenu = false) {
  const list = modelOptions();
  const trigger = list?.querySelector('[data-model-provider-trigger="openai"]');
  const submenu = list?.querySelector('[data-model-provider-submenu="openai"]');
  const group = trigger?.closest('.model-provider-option');
  if (!trigger || !submenu || !group) return;

  if (open) {
    const rect = trigger.getBoundingClientRect();
    const width = 240;
    const left = rect.left - width - 6 >= 8 ? rect.left - width - 6 : rect.right + 6;
    submenu.style.setProperty('--model-submenu-left', `${Math.max(8, left)}px`);
    submenu.style.setProperty('--model-submenu-top', `${Math.max(8, rect.top)}px`);
  }
  group.dataset.open = open ? 'true' : 'false';
  trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open && focusSubmenu) {
    const selected = submenu.querySelector('[aria-selected="true"]') || submenu.querySelector('[data-model-key]');
    selected?.focus();
  }
}

function normalizeModelSearch(value) {
  return String(value || '').trim().toLowerCase();
}

function modelByKey(modelKey) {
  return availableModels.find(model => model.key === modelKey);
}

function canFavoriteModel(model) {
  return model?.provider === 'openrouter';
}

function getFavoriteModelsInOrder() {
  const ids = getFavoriteModelIds();
  const presentFavorites = availableModels
    .filter(model => canFavoriteModel(model) && model.favorite && !model.default)
    .map(model => model.model);
  const ordered = [];

  [...ids, ...presentFavorites].forEach(modelId => {
    if (!modelId || ordered.includes(modelId)) return;
    ordered.push(modelId);
  });

  return ordered;
}

function applyFavoriteState(favoriteIds) {
  const favoriteSet = new Set(favoriteIds);
  const staticDefaultKey = getDefaultModelKey();
  availableModels = availableModels.map(model => ({
    ...model,
    favorite: canFavoriteModel(model) && favoriteSet.has(model.model),
    default: model.key === staticDefaultKey
  })).sort((a, b) => {
    if ((a.key === staticDefaultKey) !== (b.key === staticDefaultKey)) {
      return a.key === staticDefaultKey ? -1 : 1;
    }

    if (a.default !== b.default) return a.default ? -1 : 1;

    const ar = favoriteIds.indexOf(a.model);
    const br = favoriteIds.indexOf(b.model);
    if (ar !== br) {
      if (ar === -1) return 1;
      if (br === -1) return -1;
      return ar - br;
    }

    if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
    return a.label.localeCompare(b.label);
  });
}

async function persistFavoriteModels(favoriteIds) {
  const previousModels = availableModels.map(model => ({ ...model }));
  const normalizedFavorites = favoriteIds.filter((modelId, index, list) => modelId && list.indexOf(modelId) === index);
  applyFavoriteState(normalizedFavorites);
  renderModelOptions();
  const selectedKey = modelSelect()?.dataset.value || getState().modelKey || getDefaultModelKey();
  hydrateModelSelect(selectedKey);

  try {
    availableModels = await saveFavoriteModels(normalizedFavorites);
    renderModelOptions();
    hydrateModelSelect(selectedKey);
  } catch (err) {
    console.warn('[models] Favorite update failed:', err.message || err);
    availableModels = previousModels;
    renderModelOptions();
    hydrateModelSelect(selectedKey);
  }
}

async function toggleModelFavorite(modelKey) {
  const model = modelByKey(modelKey);
  if (!canFavoriteModel(model) || model.default) return;

  const favorites = getFavoriteModelsInOrder();
  const favoriteIndex = favorites.indexOf(model.model);
  if (favoriteIndex === -1) {
    favorites.push(model.model);
  } else if (!model.default) {
    favorites.splice(favoriteIndex, 1);
  }

  await persistFavoriteModels(favorites);
}

async function reorderFavoriteModel(modelKey, direction) {
  const model = modelByKey(modelKey);
  if (!canFavoriteModel(model) || !model.favorite || model.default) return;

  const favorites = getFavoriteModelsInOrder();
  const currentIndex = favorites.indexOf(model.model);
  if (currentIndex === -1) return;

  const movableStart = firstMovableFavoriteIndex(favorites);
  const nextIndex = Math.max(movableStart, Math.min(favorites.length - 1, currentIndex + direction));
  if (nextIndex === currentIndex) return;

  favorites.splice(currentIndex, 1);
  favorites.splice(nextIndex, 0, model.model);
  await persistFavoriteModels(favorites);
}

function firstMovableFavoriteIndex(favorites) {
  const index = favorites.findIndex(modelId => {
    const model = availableModels.find(item => item.model === modelId);
    return !model || (canFavoriteModel(model) && !model.default);
  });
  return index === -1 ? 0 : index;
}

function dragTargetFromPointer(clientY) {
  const favoriteOptions = Array.from(modelOptions()?.querySelectorAll('[data-model-key][data-favoritable="true"][data-favorite="true"]:not([data-default="true"])') || [])
    .filter(option => option !== modelDragState?.option);
  if (!favoriteOptions.length) return null;

  const target = favoriteOptions.find(option => {
    const rect = option.getBoundingClientRect();
    return clientY < rect.top + rect.height / 2;
  });

  return target
    ? { option: target, after: false }
    : { option: favoriteOptions[favoriteOptions.length - 1], after: true };
}

function startModelDrag() {
  if (!modelDragState || !modelDragState.option || modelDragState.dragging) return;
  modelDragState.dragging = true;
  modelDragState.suppressClick = true;
  modelDragState.option.classList.add('dragging');
  modelOptions()?.classList.add('is-reordering');
}

function handleModelPointerDown(e) {
  if (e.button !== 0 || e.target.closest('[data-model-favorite-toggle]')) return;

  const option = e.target.closest('[data-model-key]');
  if (!option || option.dataset.favoritable !== 'true' || option.dataset.favorite !== 'true' || option.dataset.default === 'true') return;

  modelDragState = {
    pointerId: e.pointerId,
    option,
    modelKey: option.dataset.modelKey,
    startX: e.clientX,
    startY: e.clientY,
    holdReady: false,
    dragging: false,
    suppressClick: false,
    holdTimer: window.setTimeout(() => {
      if (!modelDragState) return;
      modelDragState.holdReady = true;
      startModelDrag();
    }, 250)
  };

  option.setPointerCapture?.(e.pointerId);
}

function handleModelPointerMove(e) {
  if (!modelDragState || e.pointerId !== modelDragState.pointerId) return;

  const deltaX = Math.abs(e.clientX - modelDragState.startX);
  const deltaY = Math.abs(e.clientY - modelDragState.startY);

  if (!modelDragState.dragging) {
    if ((deltaX > 6 || deltaY > 6) && !modelDragState.holdReady) {
      window.clearTimeout(modelDragState.holdTimer);
      cancelModelDrag();
    }

    return;
  }

  e.preventDefault();
  const targetInfo = dragTargetFromPointer(e.clientY);
  Array.from(modelOptions()?.querySelectorAll('[data-model-key]') || []).forEach(option => {
    option.classList.remove('drag-over-before', 'drag-over-after');
  });

  if (targetInfo?.option && targetInfo.option !== modelDragState.option) {
    targetInfo.option.classList.add(targetInfo.after ? 'drag-over-after' : 'drag-over-before');
  }
}

function handleModelPointerUp(e) {
  if (!modelDragState || e.pointerId !== modelDragState.pointerId) return;

  window.clearTimeout(modelDragState.holdTimer);
  modelDragState.option.releasePointerCapture?.(e.pointerId);

  if (modelDragState.dragging) {
    e.preventDefault();
    const model = modelByKey(modelDragState.modelKey);
    const targetInfo = dragTargetFromPointer(e.clientY);
    const target = targetInfo?.option;
    const favorites = getFavoriteModelsInOrder();
    const currentIndex = model ? favorites.indexOf(model.model) : -1;

    if (model && currentIndex !== -1 && target) {
      const targetModel = modelByKey(target.dataset.modelKey);
      const nextIndex = targetModel ? favorites.indexOf(targetModel.model) : -1;
      const movableStart = firstMovableFavoriteIndex(favorites);
      const insertionIndex = Math.max(movableStart, nextIndex + (targetInfo.after ? 1 : 0));

      if (nextIndex !== -1 && insertionIndex !== currentIndex) {
        favorites.splice(currentIndex, 1);
        favorites.splice(insertionIndex > currentIndex ? insertionIndex - 1 : insertionIndex, 0, model.model);
        void persistFavoriteModels(favorites);
      }
    }
  }

  cancelModelDrag();
}

function cancelModelDrag() {
  if (!modelDragState) return;
  window.clearTimeout(modelDragState.holdTimer);
  modelDragState.option?.classList.remove('dragging');
  Array.from(modelOptions()?.querySelectorAll('[data-model-key]') || []).forEach(option => {
    option.classList.remove('drag-over-before', 'drag-over-after');
  });
  modelOptions()?.classList.remove('is-reordering');

  const suppressClick = modelDragState.suppressClick;
  modelDragState = suppressClick ? { suppressClick: true } : null;
  if (suppressClick) {
    window.setTimeout(() => {
      if (modelDragState?.suppressClick) modelDragState = null;
    }, 0);
  }
}

function moveModelHighlight(direction) {
  const options = getPrimaryModelOptions();
  if (!options.length) return;
  highlightedModelIndex = (highlightedModelIndex + direction + options.length) % options.length;
  updateModelHighlight();
}

function updateModelHighlight() {
  const filter = modelFilterInput();
  const options = getPrimaryModelOptions();
  options.forEach((option, index) => {
    const active = index === highlightedModelIndex;
    option.classList.toggle('active', active);
    if (active) {
      filter?.setAttribute('aria-activedescendant', option.id);
      option.scrollIntoView({ block: 'nearest' });
    }
  });
  if (!options.length) filter?.removeAttribute('aria-activedescendant');
}

function selectHighlightedModel() {
  const option = getPrimaryModelOptions()[highlightedModelIndex];
  if (!option) return;
  if (option.dataset.modelProviderTrigger === 'openai') {
    setOpenAISubmenu(true, true);
  } else {
    selectModel(option.dataset.modelKey);
  }
}

function selectModel(modelKey) {
  if (!availableModels.some(model => model.key === modelKey)) return;
  setModelKey(modelKey);
  closeModelCombobox();
  modelSelect()?.focus();
}

function syncSelectedModelOption(modelKey) {
  const options = Array.from(modelOptions()?.querySelectorAll('[data-model-key]') || []);
  options.forEach(option => {
    option.setAttribute('aria-selected', option.dataset.modelKey === modelKey ? 'true' : 'false');
  });
  const selected = modelByKey(modelKey);
  const trigger = modelOptions()?.querySelector('[data-model-provider-trigger="openai"]');
  if (trigger && selected?.provider === 'openai') {
    trigger.dataset.modelKey = selected.key;
    trigger.setAttribute('aria-selected', 'true');
    const label = trigger.querySelector('.model-combobox-option-label');
    if (label) {
      label.textContent = selected.label;
    }
  } else if (trigger) {
    trigger.setAttribute('aria-selected', 'false');
  }
}

function hydrateModeSelect(mode) {
  const sel = modeSelect();
  if (!MODES[mode]) mode = 'basic';
  sel.value = mode;
}

function hydrateReasoningSelect(level) {
  const sel = reasoningSelect();
  if (!sel) return;
  const val = BASIC_REASONING_LEVELS.includes(level) ? level : DEFAULT_BASIC_REASONING;
  sel.value = val;
}

function syncReasoningControlVisibility(mode) {
  const wrap = reasoningControl();
  if (!wrap) return;
  const show = mode === 'basic';
  wrap.hidden = !show;
  const sel = reasoningSelect();
  if (sel) sel.disabled = !show;
}

function syncDisclaimerForMode(mode) {
  const text = MODES[mode]?.disclaimer || '';
  setDisclaimer(text);
}

function showStarterIfEmpty(mode) {
  const history = getChatHistory(mode);
  if (!history || history.length === 0) {
    const starter = MODES[mode]?.starter || 'How can I help?';
    appendChatMessage(mode, { role: 'assistant', content: starter });
  }
}

function formatChatForCopy(messages, mode) {
  // Special formatting for coder mode: include messages and code by filename, but never include raw JSON
  if (mode === 'coder') {
    return formatChatForCoderCopy(messages);
  }
  const modeLabel = MODES[mode]?.label || mode || '';
  const ts = new Date().toLocaleString();
  const header = `Chat - ${modeLabel} (${ts})`;
  const sep = '\n' + '-'.repeat(header.length) + '\n\n';
  const body = (messages || []).map(m => {
    const role = m.role === 'user' ? 'User' : 'Assistant';
    const text = String(m.content || '') + (m.image ? '\n[Generated image: use the image download button to save it]' : '') + (m.attachments?.length ? `\n[Attached: ${m.attachments.map(file => file.name).join(', ')}]` : '');
    return `${role}:\n${text}`;
  }).join('\n\n');
  return header + sep + body + '\n';
}

// Build a copyable text for coder mode without including any JSON from the API
function formatChatForCoderCopy(messages) {
  const modeLabel = MODES['coder']?.label || 'Coder';
  const ts = new Date().toLocaleString();
  const header = `Chat - ${modeLabel} (${ts})`;
  const sep = '\n' + '-'.repeat(header.length) + '\n\n';
  const parts = [];
  (messages || []).forEach(m => {
    if (m.role === 'user') {
      parts.push(`User:\n${String(m.content || '')}`);
    } else {
      const blocks = tryParseCoderBlocks(String(m.content || ''));
      if (blocks) {
        blocks.forEach(b => {
          if (!b || typeof b !== 'object') return;
          if (b.type === 'paragraph') {
            parts.push(`Assistant:\n${String(b.text || '')}`);
          } else if (b.type === 'code') {
            const fname = sanitizeFilename(b.filename) || '(untitled)';
            const lang = (b.language || '').toString().trim();
            const label = `Assistant - File: ${fname}` + (lang ? ` [${lang}]` : '');
            parts.push(`${label}\n${String(b.code || '')}`);
          }
        });
      } else {
        // Not coder JSON; include as plain assistant text
        parts.push(`Assistant:\n${String(m.content || '')}`);
      }
    }
  });
  return header + sep + parts.join('\n\n') + '\n';
}

// Attempt to parse coder_blocks_v1 from assistant content; return blocks or null
function tryParseCoderBlocks(raw) {
  try {
    const obj = JSON.parse(String(raw || ''));
    if (obj && obj.format === 'coder_blocks_v1' && Array.isArray(obj.blocks)) {
      return obj.blocks;
    }
  } catch {}
  return null;
}

// Sanitize filenames for safe downloads
function sanitizeFilename(name) {
  const s = String(name || '').trim();
  if (!s) return '';
  return s.replace(/[/\\?%*:|"<>]/g, '').replace(/\s+/g, ' ').slice(0, 180);
}

// Collect the latest code block for each filename across the conversation (assistant messages only)
function collectCoderFiles(messages) {
  const map = new Map(); // filename -> { language, code }
  const order = [];
  (messages || []).forEach(m => {
    if (m.role !== 'assistant') return;
    const blocks = tryParseCoderBlocks(String(m.content || ''));
    if (!blocks) return;
    blocks.forEach(b => {
      if (!b || b.type !== 'code') return;
      const fname = sanitizeFilename(b.filename || '') || '';
      if (!fname) return;
      if (!map.has(fname)) order.push(fname);
      map.set(fname, {
        language: String(b.language || '').trim(),
        code: String(b.code || '')
      });
    });
  });
  return order.map(fname => ({ filename: fname, ...(map.get(fname) || { language: '', code: '' }) }));
}

// Derive a zip filename from the first code filename (exclude extension)
function fileBaseNameForZip(files) {
  const first = files && files[0] && files[0].filename;
  const base = sanitizeFilename(first || 'export');
  const name = base.replace(/\.[^.]+$/, '') || 'export';
  return name;
}

// Ensure JSZip is available (load from CDN if needed)
async function ensureJSZip() {
  if (window.JSZip) return window.JSZip;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
    s.onload = resolve;
    s.onerror = () => reject(new Error('Failed to load JSZip'));
    document.head.appendChild(s);
  });
  return window.JSZip;
}

// Generic blob download helper
function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 0);
}

// Build and download a zip of all code files (coder mode)
async function downloadCoderZip(files) {
  const JSZip = await ensureJSZip();
  const zip = new JSZip();
  files.forEach(f => {
    const name = f.filename || 'snippet.txt';
    zip.file(name, String(f.code || ''));
  });
  const blob = await zip.generateAsync({ type: 'blob' });
  const zipName = fileBaseNameForZip(files) + '.zip';
  triggerBlobDownload(blob, zipName);
}

// Fallback: download a single .txt containing all code files with headers
function downloadCoderText(files, mode) {
  const modeLabel = MODES[mode]?.label || mode || 'chat';
  const ts = new Date().toLocaleString();
  const header = `Chat - ${modeLabel} (${ts})`;
  const sep = '\n' + '-'.repeat(header.length) + '\n\n';
  const body = (files || []).map(f => {
    const fname = f.filename || '(untitled)';
    return `=== ${fname} ===\n${String(f.code || '')}`;
  }).join('\n\n');
  const text = header + sep + body + '\n';

  const modeName = (MODES[mode]?.label || mode || 'chat');
  const modeSlug = String(modeName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const ts2 = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const filename = `${modeSlug}_${ts2}.txt`;

  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, filename);
}

let quoteRequestId = 0;
async function refreshQuote() {
  if (!getShowInspirationQuote()) {
    syncInspirationSection();
    return;
  }
  const requestId = ++quoteRequestId;
  const box = quoteText();
  const currentTheme = getState().theme;
  if (box) {
    box.classList.add('is-loading');
    box.innerHTML = `
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line skeleton"></div>
      <div class="skeleton-line skeleton"></div>
    `;
  }
  try {
    const res = await fetchQuote(currentTheme);
    if (requestId !== quoteRequestId) return;
    if (!getShowInspirationQuote()) {
      syncInspirationSection();
      return;
    }
    if (box) {
      box.classList.remove('is-loading');
      box.textContent = res.quote || '…';
    }
  } catch (err) {
    if (requestId !== quoteRequestId) return;
    if (box) {
      box.classList.remove('is-loading');
      box.textContent = 'Could not load a quote right now. Try again.';
    }
  }
}

function syncInspirationSection() {
  const show = getShowInspirationQuote();
  const card = document.querySelector('.quote-card');
  if (card) {
    card.hidden = !show;
    card.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
  const btn = quoteRefresh && quoteRefresh();
  if (btn) btn.disabled = !show;
  if (!show) {
    const box = quoteText && quoteText();
    if (box) {
      box.classList.remove('is-loading');
      box.textContent = '';
    }
  }
}

function syncCalculatorSection() {
  const show = getShowCalculator();
  const card = document.getElementById('calculator');
  if (card) {
    card.hidden = !show;
    card.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
}

function syncClockSection() {
  const show = getShowClock();
  const card = clockCard();
  if (card) {
    card.hidden = !show;
    card.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
}

function syncClockControlsVisibility() {
  const card = clockCard();
  const controls = clockControls();
  const display = clockContainer();
  if (card) card.dataset.controlsVisible = clockControlsVisible ? 'true' : 'false';
  if (controls) controls.hidden = !clockControlsVisible;
  if (display) {
    display.setAttribute('aria-expanded', clockControlsVisible ? 'true' : 'false');
    const action = clockControlsVisible ? 'Hide' : 'Show';
    display.setAttribute('aria-label', `${action} Time card controls`);
    display.title = `${action} Time card controls`;
  }
}

function syncClockView() {
  const view = getClockView();
  const isAnalog = view !== 'digital';
  const container = clockContainer();
  const digital = digitalClock();
  const analog = analogClock();
  if (container) container.dataset.clockView = view;
  if (digital) digital.hidden = isAnalog;
  if (analog) {
    analog.hidden = !isAnalog;
    analog.dataset.clockStyle = isAnalog ? view : '';
  }
  document.querySelectorAll('#clockViewToggle [data-clock-view]').forEach(button => {
    const active = button.dataset.clockView === view;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  syncClockFrameControls();
}

function syncAnalogClockFrame() {
  const analog = analogClock();
  if (!analog) return;
  analog.dataset.clockFrameVisible = getShowAnalogClockFrame() ? 'true' : 'false';
  analog.style.setProperty('--analog-clock-frame-width', String(getAnalogClockFrameWidth()));
  syncClockFrameControls();
}

function syncClockFrameControls() {
  const controls = clockFrameControls();
  const toggle = clockFrameToggle();
  const width = clockFrameWidth();
  const isAnalog = getClockView() !== 'digital';
  const frameVisible = getShowAnalogClockFrame();
  if (controls) {
    controls.hidden = !isAnalog;
    controls.dataset.frameVisible = frameVisible ? 'true' : 'false';
  }
  if (toggle) {
    toggle.setAttribute('aria-pressed', frameVisible ? 'true' : 'false');
    toggle.setAttribute('aria-label', `${frameVisible ? 'Hide' : 'Show'} analog clock frame`);
    toggle.title = `${frameVisible ? 'Hide' : 'Show'} analog clock frame`;
  }
  if (width) {
    width.value = String(getAnalogClockFrameWidth());
    width.disabled = !isAnalog || !frameVisible;
  }
}

function syncWebSearchSection() {
  const show = getShowWebSearch();
  const card = document.getElementById('websearch');
  if (card) {
    card.hidden = !show;
    card.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
  const tab = document.querySelector('.menu-bar .tabs a[href="#websearch"]');
  if (tab) {
    tab.hidden = !show;
    tab.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
}

function syncNewsSection() {
  const show = getShowNews();
  const card = document.getElementById('news');
  if (card) {
    card.hidden = !show;
    card.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
  const tab = document.querySelector('.menu-bar .tabs a[href="#news"]');
  if (tab) {
    tab.hidden = !show;
    tab.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
}

function syncAgentSection() {
  const show = getShowAgent();
  const card = document.getElementById('agent');
  if (card) {
    card.hidden = !show;
    card.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
  const tab = document.querySelector('.menu-bar .tabs a[href="#agent"]');
  if (tab) {
    tab.hidden = !show;
    tab.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
}

function syncRedditSection() {
  const show = getShowReddit();
  const card = document.getElementById('reddit');
  if (card) {
    card.hidden = !show;
    card.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
  const tab = document.querySelector('.menu-bar .tabs a[href="#reddit"]');
  if (tab) {
    tab.hidden = !show;
    tab.setAttribute('aria-hidden', show ? 'false' : 'true');
  }
}

function applyRoundedBorders(rounded) {
  document.body.dataset.roundedBorders = rounded === false ? 'false' : 'true';
}

let newsRequestId = 0;
async function loadNews(category) {
  if (!getShowNews()) return;
  const requestId = ++newsRequestId;
  setNewsBusy(true);
  renderNewsLoading();

  try {
    let data;
    if (category === 'local') {
      const { city, state } = getLocation();
      if (!city || !state) {
        const msg = '<div class="news-item">Local news requires your city and state. Use the Settings (gear icon) to enter them.</div>';
        newsItems().innerHTML = msg;
      } else {
        data = await fetchNews(category, { city, state });
        if (requestId !== newsRequestId) return;
        renderNewsItems(data.items || [], { answer: data.answer });
      }
    } else {
      data = await fetchNews(category);
      if (requestId !== newsRequestId) return;
      renderNewsItems(data.items || [], { answer: data.answer });
    }
  } catch (err) {
    if (requestId !== newsRequestId) return;
    newsItems().innerHTML = '<div class="news-item">Failed to load news. Try refresh.</div>';
  } finally {
    if (requestId === newsRequestId) setNewsBusy(false);
  }
}

function getActiveRedditTabIndex() {
  const active = document.querySelector('#redditTabs .tab.active');
  const idx = parseInt(active?.dataset.index || '1', 10);
  return Number.isFinite(idx) ? idx : 1;
}

function setActiveRedditTab(index = 1) {
  const tabs = document.querySelectorAll('#redditTabs .tab');
  tabs.forEach(btn => {
    if (parseInt(btn.dataset.index || '1', 10) === index) btn.classList.add('active');
    else btn.classList.remove('active');
  });
}

function hydrateRedditTabs() {
  const tabs = document.querySelectorAll('#redditTabs .tab');
  const names = [];
  let allSet = true;
  for (let i = 1; i <= 10; i += 1) {
    const n = (getRedditSubredditAt(i) || '').trim();
    names[i] = n;
    if (!n) allSet = false;
  }
  const mobile = isMobileView();
  tabs.forEach(btn => {
    const idx = parseInt(btn.dataset.index || '1', 10);
    const name = names[idx] || '';
    let label = name || String(idx);
    if (mobile && allSet && name) {
      const cap = UI_CONFIG.subredditBtnCharCap;
      if (Number.isFinite(cap) && cap > 0 && label.length > cap) {
        label = label.slice(0, cap).replace(/\s+$/,'') + '\u2026';
      }
    }
    btn.textContent = label;
    if (name) btn.title = name;
  });
}

function setRedditHeaderFromIndex(index = getActiveRedditTabIndex()) {
  const h = redditTitle && redditTitle();
  if (!h) return;
  const name = (getRedditSubredditAt(index) || '').trim();
  h.textContent = name ? `Reddit - /r/${name}` : 'Reddit';
}

let redditRequestId = 0;
async function loadReddit(index = getActiveRedditTabIndex(), { forceRefresh = false } = {}) {
  if (!getShowReddit()) return;
  const requestId = ++redditRequestId;
  setRedditBusy(true);
  renderRedditLoading();

  try {
    const sub = (getRedditSubredditAt(index) || '').trim();
    if (!sub) {
      const msg = '<div class="news-item">Reddit requires a subreddit. Use the Settings (gear icon) to enter it.</div>';
      redditItems().innerHTML = msg;
      return;
    }
    const LIMIT = REDDIT_MAX_POSTS;
    const data = await fetchReddit(sub, { limit: LIMIT, forceRefresh });
    if (requestId !== redditRequestId) return;
    renderRedditItems(data.items || []);
    updateRedditSummariesForViewport();
  } catch (err) {
    if (requestId !== redditRequestId) return;
    redditItems().innerHTML = '<div class="news-item">Failed to load Reddit. Try refresh.</div>';
  } finally {
    if (requestId === redditRequestId) setRedditBusy(false);
  }
}


function initSettingsUI() {
  const btn = document.getElementById('settingsBtn');
  const modal = document.getElementById('settingsModal');
  const form = document.getElementById('settingsForm');
  const selectTheme = document.getElementById('themeSelect');
  const inputShowInspiration = document.getElementById('settingsShowInspiration');
  const inputShowCalculator = document.getElementById('settingsShowCalculator');
  const inputShowClock = document.getElementById('settingsShowClock');
  const inputShowWebSearch = document.getElementById('settingsShowWebSearch');
  const inputShowNews = document.getElementById('settingsShowNews');
  const inputShowAgent = document.getElementById('settingsShowAgent');
  const inputShowReddit = document.getElementById('settingsShowReddit');
  const inputRoundedBorders = document.getElementById('settingsRoundedBorders');
  const inputCity = document.getElementById('settingsCity');
  const selectState = document.getElementById('settingsState');
  const inputReddit = document.getElementById('settingsRedditSubreddit');
  const inputReddit2 = document.getElementById('settingsRedditSubreddit2');
  const inputReddit3 = document.getElementById('settingsRedditSubreddit3');
  const inputReddit4 = document.getElementById('settingsRedditSubreddit4');
  const inputReddit5 = document.getElementById('settingsRedditSubreddit5');
  const inputReddit6 = document.getElementById('settingsRedditSubreddit6');
  const inputReddit7 = document.getElementById('settingsRedditSubreddit7');
  const inputReddit8 = document.getElementById('settingsRedditSubreddit8');
  const inputReddit9 = document.getElementById('settingsRedditSubreddit9');
  const inputReddit10 = document.getElementById('settingsRedditSubreddit10');
  const inputOpenAiApiKey = document.getElementById('settingsOpenAiApiKey');
  const inputTavilyApiKey = document.getElementById('settingsTavilyApiKey');
  const inputOpenRouterApiKey = document.getElementById('settingsOpenRouterApiKey');
  const inputOpenAiApiKeyToggle = document.getElementById('settingsOpenAiApiKeyToggle');
  const inputTavilyApiKeyToggle = document.getElementById('settingsTavilyApiKeyToggle');
  const inputOpenRouterApiKeyToggle = document.getElementById('settingsOpenRouterApiKeyToggle');
  const btnClose = document.getElementById('settingsClose');
  const btnCancel = document.getElementById('settingsCancel');

  const settingsTabs = document.getElementById('settingsTabs');
  const panelGeneral = document.getElementById('settingsPanelGeneral');
  const panelReddit = document.getElementById('settingsPanelReddit');
  const panelUI = document.getElementById('settingsPanelUI');
  const panelApi = document.getElementById('settingsPanelApi');
  let apiKeysLoaded = false;
  let apiKeysLoading = false;
  let loadedApiKeys = null;
  const apiKeyVisibilityControls = [
    { input: inputOpenAiApiKey, button: inputOpenAiApiKeyToggle, provider: 'OpenAI' },
    { input: inputTavilyApiKey, button: inputTavilyApiKeyToggle, provider: 'Tavily' },
    { input: inputOpenRouterApiKey, button: inputOpenRouterApiKeyToggle, provider: 'OpenRouter' }
  ];

  if (!btn || !modal || !form || !selectTheme || !inputCity || !selectState) return;

  function setApiKeyVisibility(control, visible) {
    if (!control.input || !control.button) return;
    control.input.type = visible ? 'text' : 'password';
    control.button.setAttribute('aria-pressed', String(visible));
    const action = visible ? 'Hide' : 'Show';
    const label = `${action} ${control.provider} API key`;
    control.button.setAttribute('aria-label', label);
    control.button.title = label;
  }

  apiKeyVisibilityControls.forEach(control => {
    if (!control.input || !control.button) return;
    control.button.addEventListener('click', () => {
      setApiKeyVisibility(control, control.input.type === 'password');
      control.input.focus();
    });
  });

  function resetApiKeyVisibility() {
    apiKeyVisibilityControls.forEach(control => setApiKeyVisibility(control, false));
  }

  if (settingsTabs && panelGeneral && panelReddit && panelUI && panelApi) {
    const tabButtons = settingsTabs.querySelectorAll('.tab');
    tabButtons.forEach(button => {
      button.addEventListener('click', () => {
        tabButtons.forEach(btn => btn.classList.remove('active'));
        button.classList.add('active');

        const targetTab = button.dataset.tab;
        if (targetTab === 'general') {
          panelGeneral.classList.remove('hidden');
          panelReddit.classList.add('hidden');
          panelUI.classList.add('hidden');
          panelApi.classList.add('hidden');
        } else if (targetTab === 'reddit') {
          panelGeneral.classList.add('hidden');
          panelReddit.classList.remove('hidden');
          panelUI.classList.add('hidden');
          panelApi.classList.add('hidden');
        } else if (targetTab === 'ui') {
          panelGeneral.classList.add('hidden');
          panelReddit.classList.add('hidden');
          panelUI.classList.remove('hidden');
          panelApi.classList.add('hidden');
        } else if (targetTab === 'api') {
          panelGeneral.classList.add('hidden');
          panelReddit.classList.add('hidden');
          panelUI.classList.add('hidden');
          panelApi.classList.remove('hidden');
          void prefillApiKeys();
        }
      });
    });
  }

  function prefill() {
    selectTheme.value = getState().theme || 'matrix';
    if (inputShowInspiration) inputShowInspiration.checked = getShowInspirationQuote();
    if (inputShowCalculator) inputShowCalculator.checked = getShowCalculator();
    if (inputShowClock) inputShowClock.checked = getShowClock();
    if (inputShowWebSearch) inputShowWebSearch.checked = getShowWebSearch();
    if (inputShowNews) inputShowNews.checked = getShowNews();
    if (inputShowAgent) inputShowAgent.checked = getShowAgent();
    if (inputShowReddit) inputShowReddit.checked = getShowReddit();
    if (inputRoundedBorders) inputRoundedBorders.checked = getRoundedBorders();
    const { city, state } = getLocation();
    inputCity.value = city || '';
    selectState.value = state || '';
    if (inputReddit) inputReddit.value = getRedditSubreddit() || '';
    if (inputReddit2) inputReddit2.value = getRedditSubredditAt(2) || '';
    if (inputReddit3) inputReddit3.value = getRedditSubredditAt(3) || '';
    if (inputReddit4) inputReddit4.value = getRedditSubredditAt(4) || '';
    if (inputReddit5) inputReddit5.value = getRedditSubredditAt(5) || '';
    if (inputReddit6) inputReddit6.value = getRedditSubredditAt(6) || '';
    if (inputReddit7) inputReddit7.value = getRedditSubredditAt(7) || '';
    if (inputReddit8) inputReddit8.value = getRedditSubredditAt(8) || '';
    if (inputReddit9) inputReddit9.value = getRedditSubredditAt(9) || '';
    if (inputReddit10) inputReddit10.value = getRedditSubredditAt(10) || '';
  }

  async function prefillApiKeys() {
    if (apiKeysLoaded || apiKeysLoading) return;
    apiKeysLoading = true;
    try {
      const apiKeys = await fetchApiKeys();
      if (inputOpenAiApiKey) inputOpenAiApiKey.value = apiKeys.openaiApiKey || '';
      if (inputTavilyApiKey) inputTavilyApiKey.value = apiKeys.tavilyApiKey || '';
      if (inputOpenRouterApiKey) inputOpenRouterApiKey.value = apiKeys.openrouterApiKey || '';
      loadedApiKeys = {
        openaiApiKey: apiKeys.openaiApiKey || '',
        tavilyApiKey: apiKeys.tavilyApiKey || '',
        openrouterApiKey: apiKeys.openrouterApiKey || ''
      };
      apiKeysLoaded = true;
    } catch (err) {
      apiKeysLoaded = false;
      loadedApiKeys = null;
      console.error('Failed to load API keys:', err);
    } finally {
      apiKeysLoading = false;
    }
  }

  function open() {
    prefill();
    resetApiKeyVisibility();
    apiKeysLoaded = false;
    loadedApiKeys = null;
    void prefillApiKeys();
    if (settingsTabs && panelGeneral && panelReddit && panelUI && panelApi) {
      const tabButtons = settingsTabs.querySelectorAll('.tab');
      tabButtons.forEach(btn => {
        if (btn.dataset.tab === 'ui') {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });
      panelGeneral.classList.add('hidden');
      panelReddit.classList.add('hidden');
      panelUI.classList.remove('hidden');
      panelApi.classList.add('hidden');
    }
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    setTimeout(() => {
      if (selectTheme) selectTheme.focus();
    }, 0);
  }

  function close() {
    resetApiKeyVisibility();
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
  }

  btn.addEventListener('click', open);
  if (btnClose) btnClose.addEventListener('click', close);
  if (btnCancel) btnCancel.addEventListener('click', close);

  // Click on backdrop closes
  modal.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-backdrop') || e.target.dataset.close === 'true') {
      close();
    }
  });

  // Esc closes while open
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.getAttribute('aria-hidden') === 'false') {
      close();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!panelApi?.classList.contains('hidden') && !apiKeysLoaded) return;
    const apiKeys = {
      openaiApiKey: (inputOpenAiApiKey?.value || '').trim(),
      tavilyApiKey: (inputTavilyApiKey?.value || '').trim(),
      openrouterApiKey: (inputOpenRouterApiKey?.value || '').trim()
    };
    const apiKeysChanged = apiKeysLoaded && Object.keys(apiKeys)
      .some(key => apiKeys[key] !== loadedApiKeys?.[key]);
    if (apiKeysChanged) {
      try {
        await saveApiKeys(apiKeys);
        loadedApiKeys = apiKeys;
      } catch (err) {
        console.error('Failed to save API keys:', err);
        return;
      }
    }
    const theme = (selectTheme.value || '').trim();
    if (THEMES.includes(theme)) setTheme(theme);
    const wasShowingInspiration = getShowInspirationQuote();
    if (inputShowInspiration) setShowInspirationQuote(inputShowInspiration.checked);
    if (inputShowCalculator) setShowCalculator(inputShowCalculator.checked);
    if (inputShowClock) setShowClock(inputShowClock.checked);
    if (inputShowWebSearch) setShowWebSearch(inputShowWebSearch.checked);
    if (inputShowNews) setShowNews(inputShowNews.checked);
    if (inputShowAgent) setShowAgent(inputShowAgent.checked);
    if (inputShowReddit) setShowReddit(inputShowReddit.checked);
    if (inputRoundedBorders) setRoundedBorders(inputRoundedBorders.checked);
    const city = (inputCity.value || '').trim();
    const state = (selectState.value || '').trim().toUpperCase();
    setLocation({ city, state });

    if (inputReddit) {
      const subreddit = (inputReddit.value || '').trim();
      setRedditSubreddit(subreddit);
    }
    if (inputReddit2) {
      const subreddit2 = (inputReddit2.value || '').trim();
      setRedditSubredditAt(2, subreddit2);
    }
    if (inputReddit3) {
      const subreddit3 = (inputReddit3.value || '').trim();
      setRedditSubredditAt(3, subreddit3);
    }
    if (inputReddit4) {
      const subreddit4 = (inputReddit4.value || '').trim();
      setRedditSubredditAt(4, subreddit4);
    }
    if (inputReddit5) {
      const subreddit5 = (inputReddit5.value || '').trim();
      setRedditSubredditAt(5, subreddit5);
    }
    if (inputReddit6) {
      const subreddit6 = (inputReddit6.value || '').trim();
      setRedditSubredditAt(6, subreddit6);
    }
    if (inputReddit7) {
      const subreddit7 = (inputReddit7.value || '').trim();
      setRedditSubredditAt(7, subreddit7);
    }
    if (inputReddit8) {
      const subreddit8 = (inputReddit8.value || '').trim();
      setRedditSubredditAt(8, subreddit8);
    }
    if (inputReddit9) {
      const subreddit9 = (inputReddit9.value || '').trim();
      setRedditSubredditAt(9, subreddit9);
    }
    if (inputReddit10) {
      const subreddit10 = (inputReddit10.value || '').trim();
      setRedditSubredditAt(10, subreddit10);
    }

    close();

    syncInspirationSection();
    syncCalculatorSection();
    syncClockSection();
    syncWebSearchSection();
    syncNewsSection();
    syncAgentSection();
    syncRedditSection();
    applyRoundedBorders(getRoundedBorders());
    if (!wasShowingInspiration && getShowInspirationQuote()) void refreshQuote();

    // Refresh sections dependent on settings
    const active = document.querySelector('#newsTabs .tab.active')?.dataset.cat;
    if (active === 'local') {
      // Refresh local news with newly saved location
      void loadNews('local');
    }

    if (getShowReddit()) {
      hydrateRedditTabs();
      setRedditHeaderFromIndex(getActiveRedditTabIndex());
    }
    // no automatic Reddit fetch on settings save
  });
}
function startClock() {
  const update = () => {
    const now = new Date();
    if (clockTime()) clockTime().textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (clockDate()) clockDate().textContent = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    if (clockStatus()) clockStatus().textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });

    const seconds = now.getSeconds();
    const minutes = now.getMinutes();
    const hours = now.getHours() % 12;
    if (clockSecondHand()) clockSecondHand().setAttribute('transform', `rotate(${seconds * 6} 80 80)`);
    if (clockMinuteHand()) clockMinuteHand().setAttribute('transform', `rotate(${(minutes + seconds / 60) * 6} 80 80)`);
    if (clockHourHand()) clockHourHand().setAttribute('transform', `rotate(${(hours + minutes / 60 + seconds / 3600) * 30} 80 80)`);
  };
  update();
  setInterval(update, UI_DEFAULTS.clockTickMs);
}
