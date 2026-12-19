/**
 * @module bedrock/modelId
 * The model a Bedrock id names, without a cross-region inference profile's prefix (0.24.0 Design 4). Pure; no I/O.
 */

/**
 * The model a Bedrock model or system profile id names: an id of three or
 * more dot-separated parts loses its first (the profile's geography), so
 * `us.cohere.embed-v4:0` and `cohere.embed-v4:0` are the same model.
 *
 * @param modelId - A Bedrock model id or system inference profile id.
 * @returns The model id without a cross-region prefix.
 */
export function normalizeBedrockModelId(modelId: string): string {
  const parts = modelId.split('.');
  return parts.length >= 3 ? parts.slice(1).join('.') : modelId;
}
