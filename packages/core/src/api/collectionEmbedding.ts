/**
 * @module api/collectionEmbedding
 * Zod schema of the embedding a collection was built with (0.24.0 Design 4): recorded as Qdrant collection metadata, checked at start, shown in `GET /status`. No I/O.
 */

import { z } from 'zod';

/**
 * The embedding a collection's vectors were made with: written to the
 * collection's metadata (`metadata.embedding`) when the collection is created
 * or adopted, and compared with the config at every start.
 */
export const collectionEmbeddingSchema = z
  .object({
    /** Embedding provider (`embedding.provider`). */
    provider: z.string().min(1).describe('Embedding provider.'),
    /** Embedding model, without a Bedrock cross-region prefix. */
    model: z
      .string()
      .min(1)
      .describe(
        'Embedding model. For "bedrock", a cross-region profile\'s leading segment is dropped (us.cohere.embed-v4:0 is recorded as cohere.embed-v4:0).',
      ),
    /** Vector dimensions. */
    dimensions: z.number().int().positive().describe('Vector dimensions.'),
  })
  .describe(
    'The embedding the collection was built with, as recorded in its metadata.',
  );

/** The embedding a collection was built with. */
export type CollectionEmbedding = z.infer<typeof collectionEmbeddingSchema>;
