export function modelEnvironment(env: Record<string, string | undefined>) {
  const { AI_GATEWAY_API_KEY, AI_GATEWAY_MODEL, AI_GATEWAY_BASE_URL } = env;
  if (AI_GATEWAY_API_KEY || AI_GATEWAY_MODEL || AI_GATEWAY_BASE_URL) {
    return {
      apiKey: AI_GATEWAY_API_KEY,
      model: AI_GATEWAY_MODEL,
      baseURL: AI_GATEWAY_BASE_URL || "https://ai-gateway.vercel.sh/v1",
    };
  }

  return { apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL, baseURL: env.OPENAI_BASE_URL };
}
