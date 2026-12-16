import type { SettingsValues } from "@kaneo/plugin-sdk/server";
import type { Kaneo } from "./context.js";
import {
  createOutlineClient,
  OutlineError,
  type OutlineClient,
} from "./outline-client.js";
import type { settings } from "./settings.js";

export type OutlineConfig = {
  baseUrl: string;
  apiToken: string;
  defaultCollectionId?: string;
};

type WorkspaceSettings = SettingsValues<typeof settings>;

export function resolveOutlineConfig(
  kaneo: Kaneo,
  workspaceSettings: WorkspaceSettings,
): OutlineConfig {
  const apiToken = workspaceSettings.apiToken.trim();
  if (!apiToken) {
    throw new OutlineError(
      "Outline is not configured for this workspace. An admin needs to add the Outline URL and API token under Settings > Workspace > Plugins.",
      503,
      "not_configured",
    );
  }

  const baseUrl =
    workspaceSettings.baseUrl?.trim() || kaneo.options.defaultBaseUrl;
  const defaultCollectionId =
    workspaceSettings.defaultCollectionId?.trim() || undefined;

  return { baseUrl, apiToken, defaultCollectionId };
}

export async function outlineClientFor(
  kaneo: Kaneo,
  workspaceId: string,
): Promise<{ client: OutlineClient; defaultCollectionId?: string }> {
  const workspaceSettings = await kaneo.settings(workspaceId);
  const config = resolveOutlineConfig(kaneo, workspaceSettings);
  return {
    client: createOutlineClient(config),
    defaultCollectionId: config.defaultCollectionId,
  };
}
