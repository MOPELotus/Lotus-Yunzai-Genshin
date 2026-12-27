import type { PanelAvatar } from "./model.ts";
import { normalizePublicServiceName } from "../../../packages/http/public-service-url.ts";

export function genshinPanelSourceName(avatar: PanelAvatar, fallback: string) {
  return avatar._source === "customGs" ? normalizePublicServiceName(avatar._lotus?.sourceName, fallback) : fallback;
}
