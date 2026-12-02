/** One call to a language model: the instructions, the material, and how long an answer may be. */
export interface ModelRequest {
  system: string;
  user: string;
  maxTokens: number;
}

/** What came back: the reply text, and how many tokens it cost when the provider says. */
export interface ModelReply {
  text: string;
  usage?: { inputTokens: number; outputTokens: number };
}

/**
 * The one place the code talks to a model. The real adapter calls Anthropic;
 * `mockModelProvider` answers from the test. Nothing else imports an SDK.
 */
export interface ModelProvider {
  complete(request: ModelRequest): Promise<ModelReply>;
}
