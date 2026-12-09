import { deskDatabase } from "../../src/adapters/desk-database.ts";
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
  const key = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL;
  if (key && model) return openAIHours(key, model);
  return {
    version: model || "unconfigured",
    classify() {
      return Promise.reject(new Error("Provider configuration missing"));
    },
  };
}
