import "dotenv/config";

export interface AppConfig {
  anthropicApiKey: string;
  appBaseUrl: string;
  claudeModel: string;
  explorationBudget: number;
  headless: boolean;
}

export const config: AppConfig = {
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  appBaseUrl: process.env.APP_BASE_URL ?? "http://localhost:4000",
  claudeModel: process.env.CLAUDE_MODEL ?? "claude-sonnet-5",
  explorationBudget: Number(process.env.EXPLORATION_BUDGET ?? 8),
  headless: process.env.HEADLESS !== "false",
};
