/**
 * @module vcs/commitMessage/bedrockClient
 * The Amazon Bedrock Converse call behind commit messages (0.24.0 Design 5): system prompt, one user message, `inferenceConfig.maxTokens`, `requestFields` as `additionalModelRequestFields`; the reply's first text block. Network I/O (AWS SDK).
 */

import {
  type BedrockRuntimeClient,
  ConverseCommand,
  type ConverseCommandInput,
} from '@aws-sdk/client-bedrock-runtime';

import { classifyBedrockError } from '../../bedrock/errors';
import { CommitMessageCallError, type CommitMessageClient } from './client';

/** What the Converse call is built from. */
export interface BedrockClientOptions {
  /** The shared Bedrock client (region and 15 s timeout set). */
  client: BedrockRuntimeClient;
  /** The model id: the profile ARN when set, else the model. */
  modelId: string;
  /** `inferenceConfig.maxTokens`. */
  maxTokens: number;
  /** `additionalModelRequestFields`, sent as is. */
  requestFields?: Record<string, unknown>;
}

/**
 * A Bedrock Converse client for commit messages. An SDK error becomes a
 * {@link CommitMessageCallError} with the response's status.
 *
 * @param options - Client, model id, budget, extra fields.
 * @returns The client.
 */
export function createBedrockConverseClient(
  options: BedrockClientOptions,
): CommitMessageClient {
  return {
    complete: async (system, user) => {
      const input: ConverseCommandInput = {
        modelId: options.modelId,
        system: [{ text: system }],
        messages: [{ role: 'user', content: [{ text: user }] }],
        inferenceConfig: { maxTokens: options.maxTokens },
        ...(options.requestFields
          ? {
              additionalModelRequestFields:
                options.requestFields as ConverseCommandInput['additionalModelRequestFields'],
            }
          : {}),
      };
      let output;
      try {
        output = await options.client.send(new ConverseCommand(input));
      } catch (error) {
        const failure = classifyBedrockError(error);
        throw new CommitMessageCallError(
          failure.status,
          failure.message,
          error,
        );
      }
      return output.output?.message?.content?.find(
        (block) => typeof block.text === 'string' && block.text !== '',
      )?.text;
    },
  };
}
