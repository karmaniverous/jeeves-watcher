/**
 * @module test/wire/departures024
 * The 0.24.0 config-schema departure (Design 5): `vcs.commitMessage` gains region, inferenceProfileArn, maxTokens and requestFields, and its provider and apiKey descriptions name Bedrock. Strips the keys and restores the 0.20.0 descriptions. Pure.
 */

/** A JSON value. */
type Json = unknown;

/** The keys 0.24.0 adds to `vcs.commitMessage`. */
const NEW_COMMIT_MESSAGE_KEYS = [
  'region',
  'inferenceProfileArn',
  'maxTokens',
  'requestFields',
];

/** The 0.20.0 descriptions of the commit-message keys 0.24.0 rewords. */
const OLD_DESCRIPTIONS: Partial<Record<string, string>> = {
  provider: 'AI provider for commit message generation. Default: "anthropic".',
  apiKey:
    'API key for commit message provider. Supports env var substitution (e.g., "${ANTHROPIC_API_KEY}").',
};

/** Whether a schema's `properties` are those of `vcs.commitMessage`. */
function isCommitMessage(properties: Record<string, Json>): boolean {
  return ['enabled', 'provider', 'model', 'apiKey'].every(
    (k) => k in properties,
  );
}

/**
 * Deep-copy `value`, undoing 0.24.0's `vcs.commitMessage` changes in every
 * commit-message schema. Counts one per key removed and per description
 * restored.
 *
 * @param value - A config JSON schema (or part).
 * @param counter - Incremented per change undone.
 * @returns The 0.20.0 shape.
 */
export function stripCommitMessage024(
  value: Json,
  counter: { n: number },
): Json {
  if (Array.isArray(value)) {
    return value.map((v) => stripCommitMessage024(v, counter));
  }
  if (typeof value !== 'object' || value === null) return value;
  const out: Record<string, Json> = {};
  for (const [k, v] of Object.entries(value)) {
    out[k] = stripCommitMessage024(v, counter);
  }
  const properties: Json = out.properties;
  if (
    typeof properties !== 'object' ||
    properties === null ||
    !isCommitMessage(properties as Record<string, Json>)
  ) {
    return out;
  }
  const kept: Record<string, Json> = {};
  for (const [key, schema] of Object.entries(properties)) {
    if (NEW_COMMIT_MESSAGE_KEYS.includes(key)) {
      counter.n++;
      continue;
    }
    const old = OLD_DESCRIPTIONS[key];
    const description = (schema as { description?: Json }).description;
    if (old !== undefined && description !== old) {
      kept[key] = { ...(schema as object), description: old };
      counter.n++;
    } else {
      kept[key] = schema;
    }
  }
  out.properties = kept;
  return out;
}
