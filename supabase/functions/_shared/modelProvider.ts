/** One call to a language model: the instructions, the material, and how long an answer may be. */
export interface ModelRequest {
  system: string;
  user: string;
  maxTokens: number;
}

/** What came back: the reply text, and, when the provider says, what it cost and why it stopped. */
export interface ModelReply {
  text: string;
  usage?: { inputTokens: number; outputTokens: number };
  /** Why the model stopped. `max_tokens` means the reply was cut off at the limit. */
  stopReason?: string;
  /** How many calls it took, when a retry wrapper made them. */
  attempts?: number;
}

/**
 * The one place the code talks to a model. The real adapter calls Anthropic;
 * `mockModelProvider` answers from the test. Nothing else imports an SDK.
 */
export interface ModelProvider {
  complete(request: ModelRequest): Promise<ModelReply>;
}
