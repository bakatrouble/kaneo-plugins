import type { SettingsSchema } from "@kaneo/plugin-sdk/server";

export const settings = {
  baseUrl: {
    type: "text",
    label: "Outline URL",
    placeholder: "https://app.getoutline.com",
    description:
      "Base URL of your Outline instance. Outline Cloud is https://app.getoutline.com. Leave blank to use the operator's defaultBaseUrl from kaneo.config.ts.",
  },
  apiToken: {
    type: "secret",
    label: "Outline API token",
    required: true,
    placeholder: "ol_api_...",
    description:
      "API token for Outline. Stored as a secret and only ever sent to your Outline instance from the server.",
  },
  defaultCollectionId: {
    type: "text",
    label: "Default collection ID",
    description:
      "Collection new documents are created in when the create form does not pick one. Leave blank to create drafts without a collection.",
  },
} as const satisfies SettingsSchema;
