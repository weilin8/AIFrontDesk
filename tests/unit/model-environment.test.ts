import { expect, test } from "vitest";
import { modelEnvironment } from "../../src/adapters/model-environment.ts";

const openAI = { OPENAI_API_KEY: "direct-fixture", OPENAI_MODEL: "direct-model", OPENAI_BASE_URL: "https://direct.example/v1" };

test("Gateway settings take precedence as a group and default to Vercel", () => {
  expect(modelEnvironment({ ...openAI, AI_GATEWAY_API_KEY: "gateway-fixture", AI_GATEWAY_MODEL: "openai/model" })).toEqual({
    apiKey: "gateway-fixture", model: "openai/model", baseURL: "https://ai-gateway.vercel.sh/v1",
  });
  expect(modelEnvironment({ ...openAI, AI_GATEWAY_API_KEY: "gateway-fixture", AI_GATEWAY_BASE_URL: "https://fixture.example/v1" })).toEqual({
    apiKey: "gateway-fixture", model: undefined, baseURL: "https://fixture.example/v1",
  });
});

test("existing direct OpenAI settings remain available", () => {
  expect(modelEnvironment(openAI)).toEqual({ apiKey: "direct-fixture", model: "direct-model", baseURL: "https://direct.example/v1" });
});
