/**
 * @module embedding/bedrockFormats.test
 * Bedrock embedding formats (Design 2): the Cohere request body, the response shapes it reads, and format resolution.
 */

import { describe, expect, it } from 'vitest';

import {
  BEDROCK_EMBEDDING_FORMATS,
  resolveBedrockFormat,
} from './bedrockFormats';

const { cohere } = BEDROCK_EMBEDDING_FORMATS;

describe('cohere format', () => {
  it('asks for float vectors of the size, cut on the right', () => {
    expect(cohere.request(['a', 'b'], 'document', 1536)).toEqual({
      input_type: 'search_document',
      texts: ['a', 'b'],
      embedding_types: ['float'],
      output_dimension: 1536,
      truncate: 'RIGHT',
    });
    expect(cohere.request(['q'], 'query', 256).input_type).toBe('search_query');
  });

  it('reads embeddings.float, or a plain array', () => {
    expect(
      cohere.vectors({
        response_type: 'embeddings_by_type',
        embeddings: { float: [[1, 2]] },
        texts: ['x'],
      }),
    ).toEqual([[1, 2]]);
    expect(cohere.vectors({ embeddings: [[3, 4]] })).toEqual([[3, 4]]);
  });

  it.each([
    ['no embeddings', {}],
    ['not an object', 'text'],
    ['null', null],
    ['int8 only', { embeddings: { int8: [[1]] } }],
    ['strings', { embeddings: { float: [['1']] } }],
    ['flat numbers', { embeddings: { float: [1, 2] } }],
  ])('refuses %s', (_label, body) => {
    expect(() => cohere.vectors(body)).toThrow(
      'Bedrock embedding response holds no float vectors',
    );
  });
});

describe('resolveBedrockFormat', () => {
  it('takes the configured format', () => {
    expect(resolveBedrockFormat({ format: 'cohere', model: 'my.model' })).toBe(
      cohere,
    );
  });

  it('infers cohere from the model id', () => {
    expect(resolveBedrockFormat({ model: 'us.cohere.embed-v4:0' })).toBe(
      cohere,
    );
  });

  it('refuses an unknown model without a format, naming the formats', () => {
    expect(() =>
      resolveBedrockFormat({ model: 'amazon.titan-embed-text-v2:0' }),
    ).toThrow(
      'embedding.format is required for model "amazon.titan-embed-text-v2:0"; this release implements: cohere',
    );
  });
});
