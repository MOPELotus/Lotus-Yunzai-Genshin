import { createTranslator as createTextTranslator } from "../../../packages/i18n/index.ts";
import messageCatalog from "../i18n/zh-CN.json";
const $t = createTextTranslator("genshin", messageCatalog.messages);
import { readOptionalLocalConfig } from "../../../lib/config.ts";
import { object } from "./model.ts";
import { GenshinShowcaseError } from "./showcase-client.ts";
import { normalizePublicServiceName, normalizePublicServiceUrl } from "../../../packages/http/public-service-url.ts";

export interface GenshinShowcaseSettings {
  readonly selector: string;
  readonly url: string;
  readonly name: string;
}
export type GenshinShowcaseSelection = string | GenshinShowcaseSettings;
export type GenshinShowcaseSettingsReader = () => Promise<GenshinShowcaseSelection>;

export async function readGenshinShowcaseServer(
  root = new URL("../../../", import.meta.url),
  override = Bun.env.LOTUS_GENSHIN_SHOWCASE_SERVER?.trim(),
) {
  const config = override ? undefined : await readOptionalLocalConfig(root, "global");
  const choice = override || (object(config?.genshin)?.showcase_server ?? "0");
  const selector = typeof choice === "string" ? choice.trim() : typeof choice === "number" ? String(choice) : "";
  if (!/^[0-5]{1,3}$/u.test(selector)) throw new GenshinShowcaseError($t("panel.showcase-config.text_33ea42b794"));
  return selector;
}

export async function readGenshinShowcaseSettings(root = new URL("../../../", import.meta.url)): Promise<GenshinShowcaseSettings> {
  const selector = await readGenshinShowcaseServer(root);
  const config = await readOptionalLocalConfig(root, "global").catch(error => {
    if (!selector.includes("5") && Bun.env.LOTUS_GENSHIN_SHOWCASE_SERVER?.trim()) return;
    throw error;
  });
  const game = object(config?.genshin);
  const url = normalizePublicServiceUrl(Bun.env.LOTUS_GENSHIN_SHOWCASE_URL?.trim() || game?.showcase_url || "");
  const name = Bun.env.LOTUS_GENSHIN_SHOWCASE_NAME?.trim() || game?.showcase_name || "";
  if (url === undefined || typeof name !== "string" || !name.isWellFormed()) {
    throw new GenshinShowcaseError($t("panel.showcase-config.text_33ea42b794"));
  }
  return { selector, url, name: name.trim() ? normalizePublicServiceName(name) : "" };
}

export function createGenshinCustomShowcaseSettingsSchema() {
  const fields = [
    { key: "genshinShowcaseUrl", label: $t("panel.showcase-config.customUrlLabel"), type: "text" as const,
      readonly: !!Bun.env.LOTUS_GENSHIN_SHOWCASE_URL?.trim(),
      hint: $t("panel.showcase-config.customUrlHint", { uid: "{uid}" }) },
    { key: "genshinShowcaseName", label: $t("panel.showcase-config.customNameLabel"), type: "text" as const,
      readonly: !!Bun.env.LOTUS_GENSHIN_SHOWCASE_NAME?.trim(), hint: $t("panel.showcase-config.customNameHint") },
  ];
  return {
    fields,
    values(settings: GenshinShowcaseSettings) { return { genshinShowcaseUrl: settings.url, genshinShowcaseName: settings.name }; },
    edits(current: Readonly<Record<string, unknown>>, values: Readonly<Record<string, unknown>>) {
      const url = normalizePublicServiceUrl(values.genshinShowcaseUrl), name = values.genshinShowcaseName;
      if (url === undefined || url !== values.genshinShowcaseUrl || typeof name !== "string" ||
          name !== "" && name !== normalizePublicServiceName(name) || typeof values.genshinSource !== "string" ||
          values.genshinSource.includes("5") && !url) return;
      const edits: { readonly path: readonly ["genshin", "showcase_url" | "showcase_name"]; readonly value: string }[] = [];
      for (const [field, key, value, env] of [
        ["genshinShowcaseUrl", "showcase_url", url, "LOTUS_GENSHIN_SHOWCASE_URL"],
        ["genshinShowcaseName", "showcase_name", name, "LOTUS_GENSHIN_SHOWCASE_NAME"],
      ] as const) {
        if (value === current[field]) continue;
        if (Bun.env[env]?.trim()) return;
        edits.push({ path: ["genshin", key], value });
      }
      return edits;
    },
  };
}
