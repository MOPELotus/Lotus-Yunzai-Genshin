import { samePath } from "../../packages/storage/private-path.ts";
import { createTranslator as createTextTranslator } from "../../packages/i18n/index.ts";
import messageCatalog from "./i18n/zh-CN.json";
const $t = createTextTranslator("genshin", messageCatalog.messages);
import { builtinResourceDirectory } from "../../lib/builtin-resources.ts";
import { reportResourceProgress, type ResourceProgressCallback } from "../../lib/resource-progress.ts";
import { createHash } from "node:crypto";
import { lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readLiteralArrayExport } from "@lotus-yunzai/gacha/literal-exports";

const installedCheckout = new URL("../../", import.meta.url);
const defaultTheme = builtinResourceDirectory("games/miao");
const calendarPath = "data/genshin/wish-calendar/pool.js";
const themeCalendarPath = "meta-gs/info/pool.js";
const revision = "d0048a0ac0459fc2739279fb020cd977f3afbdbe";
const original = "https://raw.githubusercontent.com/yoimiya-kokomi/miao-plugin/" + revision + "/resources/" + themeCalendarPath;
const expectedSize = 40_791;
const expectedSha256 = "88cb362786c94ef9d37e1360df30c0803141ab2fa5dfd27b1881e087da4697de";
type CalendarFetch = (url: string, init: RequestInit) => Promise<Response>;

export function genshinGachaThemeDirectory() {
  return Bun.env.LOTUS_GENSHIN_GACHA_THEME_DIR?.trim() || defaultTheme;
}

function readLiteralCalendar(source: string) {
  return { regular: readLiteralArrayExport(source, "poolDetail"), mixed: readLiteralArrayExport(source, "mixPoolDetail") };
}

async function optionalFile(path: string) {
  try { return await readFile(path, "utf8"); }
  catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code !== "ENOENT" && code !== "ENOTDIR") throw error;
  }
}

function checkedCalendar(bytes: Buffer) {
  if (bytes.length !== expectedSize || createHash("sha256").update(bytes).digest("hex") !== expectedSha256) return;
  const calendar = readLiteralCalendar(bytes.toString("utf8"));
  if (calendar.regular.length && calendar.mixed.length) return calendar;
}

async function entry(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
  });
}

async function readManaged(path: string) {
  const file = await entry(path);
  if (file?.isFile() && file.size === expectedSize) return checkedCalendar(await readFile(path));
}

export async function readGenshinWishCalendar(themeDirectory = genshinGachaThemeDirectory(), {
  checkout = installedCheckout,
}: { readonly checkout?: URL } = {}) {
  const local = await optionalFile(join(themeDirectory, themeCalendarPath));
  if (local !== undefined) return readLiteralCalendar(local);
  return await readManaged(fileURLToPath(new URL(calendarPath, checkout))) ?? { regular: [], mixed: [] };
}

async function downloadCalendar(request: CalendarFetch, signal: AbortSignal) {
  const response = await request(original, { signal, redirect: "error", credentials: "omit" });
  if (response.status !== 200 || response.redirected || !response.body ||
      Number(response.headers.get("content-length")) > expectedSize) {
    await response.body?.cancel().catch(() => {});
    return;
  }
  const bytes = Buffer.alloc(expectedSize);
  const reader = response.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const part = await reader.read();
      if (part.done) break;
      if (offset + part.value.length > expectedSize) return;
      bytes.set(part.value, offset);
      offset += part.value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (offset === expectedSize && checkedCalendar(bytes)) return bytes;
}

export async function prepareGenshinWishCalendar(checkout: URL, {
  themeDirectory = Bun.env.LOTUS_GENSHIN_GACHA_THEME_DIR?.trim(), download, signal, onProgress,
}: {
  readonly themeDirectory?: string;
  readonly download?: boolean | CalendarFetch;
  readonly signal?: AbortSignal;
  readonly onProgress?: ResourceProgressCallback;
} = {}) {
  const report = (message: string, completed?: number, total?: number) => reportResourceProgress(onProgress, signal, "wish-calendar", message, completed, total);
  report($t("wish-calendar.text_ad6b8d3dfd"));
  signal?.throwIfAborted();
  if (themeDirectory) return "local";
  const root = await realpath(fileURLToPath(checkout));
  if (await optionalFile(join(root, "data/genshin/miao-theme", themeCalendarPath)) !== undefined) return "local";
  const destination = join(root, calendarPath);
  if (await readManaged(destination)) return "available";
  if (!download) return "missing";

  const deadline = AbortSignal.timeout(12_000);
  const downloadSignal = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const request = typeof download === "function" ? download : fetch;
  report($t("wish-calendar.text_d610567482"));
  const contents = await downloadCalendar(request, downloadSignal).catch((error: NodeJS.ErrnoException) => {
    if (!downloadSignal.aborted && (error?.code === "ECONNRESET" || error?.code === "ETIMEDOUT")) {
      return downloadCalendar(request, downloadSignal).catch(() => undefined);
    }
  });
  signal?.throwIfAborted();
  if (!contents) return "missing";
  for (const relative of ["data", "data/genshin", "data/genshin/wish-calendar"]) {
    const directory = join(root, relative);
    await mkdir(directory, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
    if (!(await lstat(directory)).isDirectory() || !samePath(await realpath(directory), directory)) return "missing";
  }
  const prior = await entry(destination);
  if (prior && !prior.isFile()) return "missing";
  const stage = await mkdtemp(join(dirname(destination), ".wish-calendar-"));
  try {
    const temporary = join(stage, "pool.js");
    await writeFile(temporary, contents, { mode: 0o600, flag: "wx", signal });
    signal?.throwIfAborted();
    await rename(temporary, destination);
    report($t("wish-calendar.text_f398dd81ac"), 1, 1);
    return "installed";
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}
