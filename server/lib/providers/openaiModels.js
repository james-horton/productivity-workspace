'use strict';

const OPENAI_SOL_MODEL = 'gpt-6.2-sol';
const OPENAI_ASTRA_MODEL = 'gpt-6.3-astra';
const SELECTABLE_OPENAI_MODELS = new Set([OPENAI_SOL_MODEL, OPENAI_ASTRA_MODEL]);

// Previously selectable IDs that may still be stored in secrets.json.
const SUPERSEDED_OPENAI_MODELS = new Map([
  ['gpt-5.6-sol', OPENAI_SOL_MODEL],
  ['gpt-6-astra', OPENAI_ASTRA_MODEL]
]);

/** Resolve a saved model setting to a currently selectable model, defaulting to Sol. */
function normalizeOpenAIModel(value) {
  const model = String(value == null ? '' : value).trim();
  const current = SUPERSEDED_OPENAI_MODELS.get(model) || model;
  return SELECTABLE_OPENAI_MODELS.has(current) ? current : OPENAI_SOL_MODEL;
}

/** GPT-6.x Sol and Astra always reason, so they do not take effort "none". */
function isAlwaysReasoningModel(model) {
  return /^gpt-6(?:\.\d+)?-(?:sol|astra)$/.test(String(model || ''));
}

/** GPT-6 models take a custom temperature only when reasoning effort is "none". */
function acceptsTemperature(model, effort) {
  return !/^gpt-6[.-]/.test(String(model || '')) || effort === 'none';
}

/** Astra has no pro reasoning mode. */
function supportsProReasoning(model) {
  return model !== OPENAI_ASTRA_MODEL;
}

module.exports = {
  OPENAI_SOL_MODEL,
  OPENAI_ASTRA_MODEL,
  SELECTABLE_OPENAI_MODELS,
  normalizeOpenAIModel,
  isAlwaysReasoningModel,
  acceptsTemperature,
  supportsProReasoning
};
