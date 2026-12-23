const axios = require('axios');
const { config } = require('../../config');
const { OPENAI_SOL_MODEL, isAlwaysReasoningModel, acceptsTemperature, supportsProReasoning } = require('./openaiModels');


const OPENAI_RESPONSES_API_URL = config.openai.responsesUrl || 'https://api.openai.com/v1/responses';

function resolveOpenAIModel(requestedModel) {
  if (requestedModel) return requestedModel;
  return OPENAI_SOL_MODEL;
}

/**
 * openaiChat: wrapper around the OpenAI Responses API
 * @param {Object} params
 * @param {Array<{role: 'system'|'user'|'assistant', content: string}>} params.messages
 * @param {string} [params.model]
 * @param {'none'|'low'|'medium'|'high'|'xhigh'|'max'} [params.reasoningLevel] Reasoning effort
 * @param {'pro'} [params.reasoningMode] Optional reasoning mode
 * @param {number} [params.temperature]
 * @param {number} [params.maxTokens] Mapped to max_output_tokens
 * @param {Array<string>} [params.stop]
 * @param {boolean} [params.webSearch] Enable built-in web search tool via Responses API
 * @returns {Promise<{ text: string, raw: any, modelUsed: string }>}
 */
async function openaiChat({
  messages,
  model,
  reasoningLevel,
  reasoningMode,
  temperature = (config.openai?.defaultTemperature ?? 1),
  maxTokens = (config.openai?.defaultMaxTokens ?? 80000),
  stop,
  webSearch = false,
  imageGeneration = false,
  referenceImage
}) {
  const apiKey = config.openai.apiKey;

  if (!apiKey) {
    const err = new Error('OpenAI API key missing');
    err.status = 400;
    throw err;
  }

  const modelToUse = resolveOpenAIModel(model);

  // Convert chat messages into a single transcript for Responses API input
  function toTranscript(msgs) {
    const arr = Array.isArray(msgs) ? msgs : [];
    return arr.map(m => {
      const role = (m && m.role) || 'user';
      const label = role === 'system' ? 'System' : (role === 'assistant' ? 'Assistant' : 'User');
      const content = (m && typeof m.content === 'string') ? m.content : '';
      return `${label}: ${content}`.trim();
    }).filter(Boolean).join('\n\n');
  }

  try {
    // Always use the Responses API (no more Chat Completions)
    const transcript = toTranscript(messages);
    const effectiveReasoning = reasoningLevel === 'none' && isAlwaysReasoningModel(modelToUse) ? 'low' : reasoningLevel;
    const reasoningPayload = { effort: effectiveReasoning };
    const useProMode = reasoningMode === 'pro' && supportsProReasoning(modelToUse);
    if (useProMode) reasoningPayload.mode = 'pro';

    const payload = {
      model: modelToUse,
      input: transcript,
      max_output_tokens: maxTokens,
      reasoning: reasoningPayload
    };

    if (acceptsTemperature(modelToUse, effectiveReasoning) && Number.isFinite(temperature)) {
      payload.temperature = temperature;
    }

    if (stop && Array.isArray(stop) && stop.length) {
      payload.stop = stop;
    }

    if (webSearch) {
      payload.tools = [{ type: 'web_search' }];
      payload.tool_choice = 'auto';
    }
    if (imageGeneration) {
      if (referenceImage) {
        payload.input = [{
          role: 'user',
          content: [
            { type: 'input_text', text: messages[messages.length - 1].content },
            { type: 'input_image', image_url: referenceImage }
          ]
        }];
      }
      payload.tools = [{ type: 'image_generation', ...(referenceImage ? { action: 'edit' } : {}) }];
      payload.tool_choice = { type: 'image_generation' };
    } else {
      const latest = messages[messages.length - 1];
      if (latest?.attachments?.length) {
        payload.input = [{ role: 'user', content: [
          { type: 'input_text', text: toTranscript(messages.slice(0, -1)) + `\n\nUser: ${latest.content}` },
          ...latest.attachments.map(file => file.type === 'application/pdf'
            ? { type: 'input_file', filename: file.name, file_data: file.dataUrl }
            : { type: 'input_image', image_url: file.dataUrl })
        ] }];
      }
    }

    console.log(
      `[openaiChat] POST ${OPENAI_RESPONSES_API_URL} model=${modelToUse} webSearch=${!!webSearch} ` +
      `reasoning=${effectiveReasoning}${useProMode ? '/pro' : ''} ` +
      `keys=${Object.keys(payload).join(',')}${webSearch && payload.tools ? ' tools=' + payload.tools.map(t => t.type).join(',') : ''}`
    );
    const startedResp = Date.now();

    const res = await axios.post(
      OPENAI_RESPONSES_API_URL,
      payload,
      {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: (config.openai?.timeoutMs || 300000)
      }
    );

    console.log(`[openaiChat] Responses API completed in ${Date.now() - startedResp}ms`);

    const data = res.data || {};
    let text = '';

    if (typeof data.output_text === 'string' && data.output_text.trim()) {
      text = data.output_text.trim();
    } else if (Array.isArray(data.output)) {
      try {
        text = data.output.map(item => {
          if (!item || !Array.isArray(item.content)) return '';
          return item.content.map(part => {
            if (!part) return '';
            if (typeof part.text === 'string') return part.text;
            if (typeof part.output_text === 'string') return part.output_text;
            if (typeof part.content === 'string') return part.content;
            return '';
          }).join('');
        }).join('\n').trim();
      } catch {}
    }

    // Fallback to chat-like shape if present (defensive)
    if (!text && data.choices && data.choices[0] && data.choices[0].message && typeof data.choices[0].message.content === 'string') {
      text = data.choices[0].message.content.trim();
    }

    const image = imageGeneration && Array.isArray(data.output)
      ? data.output.find(item => item?.type === 'image_generation_call' && typeof item.result === 'string')?.result
      : null;
    return { text, image, raw: data, modelUsed: modelToUse };

  } catch (error) {
    // Normalize error
    const status = error.response ? error.response.status : 500;
    const msg = error.response && error.response.data ? JSON.stringify(error.response.data) : error.message;
    const err = new Error(`OpenAI request failed: ${msg}`);
    err.status = status;
    throw err;
  }
}

module.exports = {
  openaiChat,
  resolveOpenAIModel
};
