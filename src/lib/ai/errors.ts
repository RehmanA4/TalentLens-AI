export const analysisErrors = {
  CONFIG_MISSING: "The live provider needs its API key and model configuration. Ask your workspace operator to configure it.",
  FIXTURE_UNAVAILABLE: "Synthetic analysis is available for the supplied sample description. Use the sample or configure a live provider in a private rehearsal.",
  PROVIDER_UNAVAILABLE: "The AI provider is temporarily unavailable. Try again later.",
  PROVIDER_AUTH: "The provider rejected authentication. Check the configured API key and access permissions.",
  PROVIDER_MODEL: "The provider could not find the configured model. Check the identifier and access permissions.",
  PROVIDER_REQUEST: "The provider rejected the analysis request. Check the model identifier and its structured-output settings.",
  PROVIDER_RATE_LIMIT: "The provider is rate-limiting requests. Wait before retrying.",
  TIMEOUT: "The analysis did not finish within the time limit. Try again.",
  CANCELLED: "The analysis request was cancelled. You can start it again.",
  INVALID_OUTPUT: "The provider returned invalid structured output or an excerpt that could not be verified. Try again.",
} as const;

export type AnalysisErrorCode = keyof typeof analysisErrors;

export class AnalysisError extends Error {
  constructor(public readonly code: AnalysisErrorCode, public readonly retryAfterMs?: number) {
    super(analysisErrors[code]);
  }
}
