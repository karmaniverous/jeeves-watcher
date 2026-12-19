/**
 * @module embedding/bedrockFormats
 * Request and response shapes of Bedrock embedding models, by `embedding.format` (0.24.0 Design 2): Cohere Embed v4 today. Pure; no I/O.
 */

import type { EmbeddingConfig } from '../config/types';
import type { EmbedInputType } from './types';

/** The request and response shape of one Bedrock embedding model family. */
export interface BedrockEmbeddingFormat {
  /**
   * The JSON body of one `InvokeModel` request.
   *
   * @param texts - The texts of this request.
   * @param inputType - Documents or a query.
   * @param dimensions - The vector size to ask for.
   */
  request(
    texts: string[],
    inputType: EmbedInputType,
    dimensions: number,
  ): Record<string, unknown>;
  /**
   * The vectors of a parsed response body, in order.
   *
   * @throws When the body holds no vectors.
   */
  vectors(body: unknown): number[][];
}

/** Whether `value` is an array of number arrays. */
function isVectorList(value: unknown): value is number[][] {
  return (
    Array.isArray(value) &&
    value.every(
      (v) => Array.isArray(v) && v.every((n) => typeof n === 'number'),
    )
  );
}

/**
 * Cohere Embed v4: `input_type`, `texts`, float vectors of
 * `output_dimension`, over-long texts cut on the right. The answer holds
 * `embeddings.float` (B0); a plain array of vectors is accepted too.
 */
const cohere: BedrockEmbeddingFormat = {
  request: (texts, inputType, dimensions) => ({
    input_type: inputType === 'query' ? 'search_query' : 'search_document',
    texts,
    embedding_types: ['float'],
    output_dimension: dimensions,
    truncate: 'RIGHT',
  }),
  vectors: (body) => {
    const embeddings =
      typeof body === 'object' && body !== null && 'embeddings' in body
        ? body.embeddings
        : undefined;
    const float =
      typeof embeddings === 'object' &&
      embeddings !== null &&
      'float' in embeddings
        ? embeddings.float
        : embeddings;
    if (!isVectorList(float)) {
      throw new Error('Bedrock embedding response holds no float vectors');
    }
    return float;
  },
};

/** The formats this release implements, by `embedding.format`. */
export const BEDROCK_EMBEDDING_FORMATS = { cohere } as const;

/**
 * The format of the configured model: `embedding.format`, else `cohere`
 * when the model id contains `cohere.embed`.
 *
 * @param config - The embedding section.
 * @returns The format.
 * @throws When no format is set and the model is not a known family.
 */
export function resolveBedrockFormat(
  config: Pick<EmbeddingConfig, 'format' | 'model'>,
): BedrockEmbeddingFormat {
  if (config.format) return BEDROCK_EMBEDDING_FORMATS[config.format];
  if (config.model.includes('cohere.embed')) return cohere;
  throw new Error(
    `embedding.format is required for model "${config.model}"; this release implements: ${Object.keys(BEDROCK_EMBEDDING_FORMATS).join(', ')}`,
  );
}
