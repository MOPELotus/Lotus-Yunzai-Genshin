import { readOptionalLocalConfig } from "../../../lib/config.ts";
import { createTranslator } from "../../../packages/i18n/index.ts";
import catalog from "../i18n/zh-CN.json";

const t = createTranslator("genshin", catalog.messages);
type Document = Readonly<Record<string, unknown>>;
export interface GenshinSnapshotSettings { readonly autoSaveEnabled: boolean }
export interface SnapshotFeatureContext { readonly featureAllowed?: (names: readonly string[]) => boolean }
export type GenshinSnapshotSettingEdit = { readonly path: readonly ["genshin", "auto_snapshot"]; readonly value: boolean };
const object = (value: unknown): Document | undefined => value !== null && typeof value === "object" && !Array.isArray(value)
  ? value as Document : undefined;

export function genshinSnapshotFeatureEnabled(context: SnapshotFeatureContext): boolean {
  return context.featureAllowed?.([t("panel.snapshot.title")]) ?? true;
}

export function resolveGenshinSnapshotSettings(raw: unknown): GenshinSnapshotSettings {
  if (raw != null && !object(raw)) throw new TypeError(t("panel.snapshot.settings.invalid"));
  const section = object(raw);
  const value = section?.auto_snapshot;
  if (value !== undefined && typeof value !== "boolean") throw new TypeError(t("panel.snapshot.settings.invalid"));
  return { autoSaveEnabled: value ?? true };
}

export async function readGenshinSnapshotSettings(root = new URL("../../../", import.meta.url)): Promise<GenshinSnapshotSettings> {
  const config = await readOptionalLocalConfig(root, "global");
  return resolveGenshinSnapshotSettings(config?.genshin);
}

/** Game-owned fields and edits consumed by the host's generic settings editor. */
export function createGenshinSnapshotSettingsSchema(root: URL) {
  return {
    fields: [{ key: "genshinSnapshotAutoSave", type: "boolean",
      label: t("panel.snapshot.settings.autoSaveLabel"), hint: t("panel.snapshot.settings.autoSaveHint") }] as const,
    async read() { return { genshinSnapshotAutoSave: (await readGenshinSnapshotSettings(root)).autoSaveEnabled }; },
    edits(previous: Document, values: Document): readonly GenshinSnapshotSettingEdit[] | undefined {
      const before = previous.genshinSnapshotAutoSave, after = values.genshinSnapshotAutoSave;
      if (typeof before !== "boolean" || typeof after !== "boolean") return;
      return before === after ? [] : [{ path: ["genshin", "auto_snapshot"], value: after }];
    },
  };
}
