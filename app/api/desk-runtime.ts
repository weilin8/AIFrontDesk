import { deskDatabase } from "../../src/adapters/desk-database.ts";
import { modelEnvironment } from "../../src/adapters/model-environment.ts";
import { openAIHours } from "../../src/adapters/openai-hours.ts";
import type { HoursModel } from "../../src/application/hours-question.ts";

let database: ReturnType<typeof deskDatabase> | undefined;

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Database configuration missing");
  database ??= deskDatabase(url);
  return database;
}

export function configuredModel(): HoursModel {
  const { apiKey, model, baseURL } = modelEnvironment(process.env);
  if (apiKey && model) return openAIHours(apiKey, model, baseURL);
  return {
    version: model || "unconfigured",
    classify() {
      return Promise.reject(new Error("Provider configuration missing"));
    },
  };
}
