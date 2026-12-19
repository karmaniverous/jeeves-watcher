/**
 * @module bedrock/modelId.test
 * Model id normalisation (Design 4): a cross-region prefix is dropped, a plain id kept.
 */

import { describe, expect, it } from 'vitest';

import { normalizeBedrockModelId } from './modelId';

describe('normalizeBedrockModelId', () => {
  it.each([
    ['us.cohere.embed-v4:0', 'cohere.embed-v4:0'],
    ['global.anthropic.claude-haiku-5-5', 'anthropic.claude-haiku-5-5'],
    ['cohere.embed-v4:0', 'cohere.embed-v4:0'],
    ['gemini-embedding-001', 'gemini-embedding-001'],
  ])('%s → %s', (id, expected) => {
    expect(normalizeBedrockModelId(id)).toBe(expected);
  });
});
