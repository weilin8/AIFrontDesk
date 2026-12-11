import { deskDatabase } from "../../src/adapters/desk-database.ts";
import { modelEnvironment } from "../../src/adapters/model-environment.ts";
import { openAIFrontDesk } from "../../src/adapters/openai-front-desk.ts";
import type { FrontDeskModel } from "../../src/application/front-desk-model.ts";

let database: ReturnType<typeof deskDatabase> | undefined;

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Database configuration missing");
  database ??= deskDatabase(url, process.env.DATABASE_CA_CERT);
  return database;
}

export function configuredModel(): FrontDeskModel {
  const { apiKey, model, baseURL } = modelEnvironment(process.env);
  if (apiKey && model) return openAIFrontDesk(apiKey, model, baseURL);
  return {
    version: model || "unconfigured",
    classify() {
      return Promise.reject(new Error("Provider configuration missing"));
    },
  };
}

export function deskClock() {
  const configured = Date.parse(process.env.DESK_DEMO_CLOCK ?? "");
  return {
    now: () => Number.isNaN(configured) ? new Date() : new Date(configured),
    milliseconds: () => Math.trunc(performance.now()),
  };
}

export function deskAvailability() {
  return { accepting: process.env.DESK_STAFF_AVAILABILITY !== "unavailable", now: deskClock().now() };
}
