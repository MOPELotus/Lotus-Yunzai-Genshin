import { createTranslator as createTextTranslator } from "../../../packages/i18n/index.ts";
import messageCatalog from "../i18n/zh-CN.json";
const $t = createTextTranslator("genshin", messageCatalog.messages);
import { miaoTemplateFont } from "../../../lib/game-template-fonts.ts";
import { renderGenshinCardForChat } from "../card-render.ts";
import { readPanelTheme } from "./theme.ts";

const help = /^#(?:原神)?(?:角色|换|更换)?面[板版]帮助$/u;
const width = 797, assetHeight = 1050, height = 1480;
const font = miaoTemplateFont();

const sections = [
  { y: 160, title: "#更新面板、#展板更新面板",
    lines: [$t("panel.help-card.text_30a9213943"), $t("panel.help-card.text_763489e5d9"), $t("panel.help-card.text_d88611068d")], size: 22 },
  { y: 340, title: $t("panel.help-card.public_title"),
    lines: [$t("panel.help-card.public_update"), $t("panel.help-card.public_character"),
      $t("panel.help-card.public_replace"), $t("panel.help-card.public_scope"),
      $t("panel.help-card.public_no_login"), $t("panel.help-card.public_count"),
      $t("panel.help-card.public_count_only"), $t("panel.help-card.public_genshin_only")], size: 21 },
  { y: 690, title: "#面板",
    lines: [$t("panel.help-card.text_f4d8f84e9f")], size: 24 },
  { y: 810, title: "#胡桃面板、#胡桃伤害、#圣遗物列表",
    lines: [$t("panel.help-card.text_d187980200"), $t("panel.help-card.text_d5cd64ed31")], size: 24 },
  { y: 979, title: "#心海排行、#心海圣遗物排行",
    lines: [$t("panel.help-card.text_07417558b1"), $t("panel.help-card.text_5e393587d6")], size: 24 },
  { y: 1150, title: $t("panel.help-card.text_9f3b92d629"),
    lines: ["#胡桃面板换钟离武器", "#胡桃换90级精1灭辰", "#胡桃换95级换天赋91312",
      "#胡桃伤害2换90级精1灭辰", "#胡桃换精1灭辰换神里绫华杯+头"], size: 19 },
] as const;
const note = $t("panel.help-card.text_483df68a10");

export function matchGenshinPanelHelp(message: string) {
  return help.test(message.trim().replace(/^＃/u, "#"));
}

export async function renderGenshinPanelHelp({
  signal, inlineImageByteLimit, theme = readPanelTheme, mode = "auto",
}: { readonly signal?: AbortSignal; readonly inlineImageByteLimit?: number; readonly theme?: typeof readPanelTheme;
  readonly mode?: Parameters<typeof renderGenshinCardForChat>[3] } = {}) {
  if (signal?.aborted) return;
  const asset = await theme().then(value => value.picture("character", "imgs", "help.jpg")).catch(() => undefined);
  if (signal?.aborted) return;
  if (asset?.width === width && asset.height === assetHeight) {
    try {
      const { png } = await renderGenshinCardForChat(width, height, ctx => {
        ctx.fillStyle = "#f0ece3";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(asset, 0, 0, width, 115, 0, 0, width, 115);
        ctx.drawImage(asset, 0, 115, 26, 850, 0, 115, 26, height - 115);
        ctx.drawImage(asset, 771, 115, 26, 850, 771, 115, 26, height - 115);
        // Keep the original frame and headline while replacing the obsolete instruction raster.
        ctx.fillStyle = "#f0ece3";
        ctx.fillRect(26, 115, 746, height - 115);
        for (const y of [126, 306, 656, 776, 945, 1116]) {
          ctx.drawImage(asset, 26, 126, 746, 21, 26, y, 746, 21);
        }
        ctx.textBaseline = "top";
        sections.forEach(section => {
          ctx.fillStyle = "#bb843e";
          ctx.font = `bold 27px ${font}`;
          ctx.fillText(section.title, 40, section.y - 10, 712);
          ctx.fillStyle = "#75665a";
          ctx.font = `600 ${section.size}px ${font}`;
          section.lines.forEach((line, i) => ctx.fillText(line, 40,
            section.y + (section.size === 19 ? 45 + 31 * i : 39 + 34 * i), 712));
        });
        ctx.fillStyle = "#b51b29"; ctx.font = `600 19px ${font}`;
        ctx.fillText(note, 40, 1360, 712);
        ctx.fillText($t("panel.help-card.guide"), 40, 1395, 712);
        ctx.fillText("Lotus-Yunzai · 原神", width / 2, height - 10, 712);
      }, mode, { signal, inlineImageByteLimit });
      if (!signal?.aborted) return { type: "image", file: png } as const;
    } catch {
      if (signal?.aborted) return;
    }
  }
  return [$t("panel.help-card.text_43f0939090"), ...sections.flatMap(({ title, lines }) => [title, ...lines]), note, $t("panel.help-card.guide")].join("\n");
}
