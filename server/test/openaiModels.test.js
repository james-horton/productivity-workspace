'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const axios = require('axios');
const { config } = require('../config');
const { openaiChat } = require('../lib/providers/openai');
const { normalizeOpenAIModel } = require('../lib/providers/openaiModels');

test('saved OpenAI model settings move to the current version of the same model', () => {
  assert.equal(normalizeOpenAIModel('gpt-6-astra'), 'gpt-6.3-astra');
  assert.equal(normalizeOpenAIModel('gpt-5.6-sol'), 'gpt-6.2-sol');
  assert.equal(normalizeOpenAIModel('gpt-6.3-astra'), 'gpt-6.3-astra');
  assert.equal(normalizeOpenAIModel('unknown'), 'gpt-6.2-sol');
  assert.equal(normalizeOpenAIModel(undefined), 'gpt-6.2-sol');
});

test('openaiChat sends only parameters each model accepts', async t => {
  const originalPost = axios.post;
  const originalKey = config.openai.apiKey;
  config.openai.apiKey = 'test-openai';
  let payload;
  axios.post = async (url, body) => {
    payload = body;
    return { data: { output_text: 'ok' } };
  };
  t.after(() => {
    axios.post = originalPost;
    config.openai.apiKey = originalKey;
  });
  const send = (model, reasoningLevel, reasoningMode) => openaiChat({
    model, reasoningLevel, reasoningMode, temperature: 0.5, messages: [{ role: 'user', content: 'hi' }]
  });

  await send('gpt-6.2-sol', 'none');
  assert.deepEqual(payload.reasoning, { effort: 'low' });
  assert.equal('temperature' in payload, false);

  await send('gpt-6.2-sol', 'xhigh', 'pro');
  assert.deepEqual(payload.reasoning, { effort: 'xhigh', mode: 'pro' });

  await send('gpt-6.3-astra', 'xhigh', 'pro');
  assert.deepEqual(payload.reasoning, { effort: 'xhigh' });
  assert.equal('temperature' in payload, false);

  await send('gpt-6.1-terra', 'low');
  assert.deepEqual(payload.reasoning, { effort: 'low' });
  assert.equal('temperature' in payload, false);

  await send('gpt-6-luna', 'none');
  assert.deepEqual(payload.reasoning, { effort: 'none' });
  assert.equal(payload.temperature, 0.5);
});
