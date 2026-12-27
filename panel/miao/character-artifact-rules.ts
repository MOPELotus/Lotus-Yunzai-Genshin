import { createTranslator as createTextTranslator } from "../../../../packages/i18n/index.ts";
import messageCatalog from "../../i18n/zh-CN.json";
const $t = createTextTranslator("genshin", messageCatalog.messages);
// From resources/meta-gs/artifact/artis-mark.js and character/*/artis.js.
/**
 * 角色的默认评分规则
 * 如character/${name}/artis.js下有角色自定义规则优先使用自定义
 */
export const usefulAttr = {
  芭芭拉: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 55, heal: 100 },
  甘雨: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  雷电将军: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 75, phy: 0, recharge: 90, heal: 0 },
  神里绫人: { hp: 50, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  八重神子: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 75, phy: 0, recharge: 55, heal: 0 },
  申鹤: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  云堇: { hp: 0, atk: 0, def: 100, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 80, heal: 0 },
  荒泷一斗: { hp: 0, atk: 50, def: 100, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  五郎: { hp: 0, atk: 0, def: 75, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  班尼特: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  枫原万叶: { hp: 0, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 100, dmg: 0, phy: 0, recharge: 75, heal: 0 },
  行秋: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 100, heal: 0 },
  钟离: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 55, heal: 0 },
  神里绫华: { hp: 0, atk: 85, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  香菱: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 100, heal: 0 },
  胡桃: { hp: 80, atk: 50, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  温迪: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 45, heal: 0 },
  珊瑚宫心海: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 75, dmg: 100, phy: 0, recharge: 55, heal: 100 },
  莫娜: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 75, heal: 0 },
  阿贝多: { hp: 0, atk: 0, def: 75, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  迪奥娜: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  优菈: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 40, phy: 100, recharge: 55, heal: 0 },
  达达利亚: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  魈: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  宵宫: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  九条裟罗: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 100, heal: 0 },
  琴: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  菲谢尔: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 50, heal: 0 },
  罗莎莉亚: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  可莉: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  凝光: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  北斗: { hp: 75, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  刻晴: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  托马: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  迪卢克: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  诺艾尔: { hp: 0, atk: 0, def: 100, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 0, heal: 99 },
  旅行者: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  重云: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  七七: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 75, heal: 100 },
  凯亚: { hp: 0, atk: 75, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  烟绯: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  早柚: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  安柏: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  丽莎: { hp: 0, atk: 75, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  埃洛伊: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  辛焱: { hp: 0, atk: 75, def: 75, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 100, recharge: 0, heal: 0 },
  砂糖: { hp: 0, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 100, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  雷泽: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 100, recharge: 0, heal: 0 },
  夜兰: { hp: 80, atk: 0, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 100, heal: 0 },
  久岐忍: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 100, dmg: 0, phy: 0, recharge: 55, heal: 100 },
  鹿野院平藏: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 30, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  提纳里: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 90, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  柯莱: { hp: 0, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  赛诺: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  坎蒂丝: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  妮露: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 80, dmg: 0, phy: 0, recharge: 30, heal: 0 },
  纳西妲: { hp: 0, atk: 55, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  多莉: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  莱依拉: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 75, heal: 0 },
  流浪者: { hp: 0, atk: 80, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 35, heal: 0 },
  珐露珊: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 100, heal: 0 },
  瑶瑶: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 75, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  艾尔海森: { hp: 0, atk: 55, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 100, phy: 0, recharge: 35, heal: 0 },
  迪希雅: { hp: 75, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  米卡: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  白术: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 50, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  卡维: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 75, heal: 0 },
  绮良良: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 75, heal: 0 },
  林尼: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  琳妮特: { hp: 0, atk: 75, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  菲米尼: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 100, recharge: 55, heal: 0 },
  那维莱特: { hp: 100, atk: 0, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  莱欧斯利: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 45, heal: 0 },
  芙宁娜: { hp: 100, atk: 0, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 95, phy: 0, recharge: 100, heal: 95 },
  夏洛蒂: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  娜维娅: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  夏沃蕾: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 55, heal: 55 },
  闲云: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 75 },
  嘉明: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  千织: { hp: 0, atk: 50, def: 75, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  阿蕾奇诺: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  赛索斯: { hp: 0, atk: 30, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  克洛琳德: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 30, dmg: 100, phy: 0, recharge: 35, heal: 0 },
  希格雯: { hp: 100, atk: 0, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 95, phy: 0, recharge: 30, heal: 100 },
  艾梅莉埃: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 30, dmg: 100, phy: 0, recharge: 55, heal: 0 },
  卡齐娜: { hp: 0, atk: 0, def: 75, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 75, heal: 0 },
  玛拉妮: { hp: 100, atk: 0, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 100, phy: 0, recharge: 45, heal: 0 },
  基尼奇: { hp: 0, atk: 85, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 50, heal: 0 },
  希诺宁: { hp: 0, atk: 0, def: 100, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  恰斯卡: { hp: 0, atk: 85, def: 0, cpct: 100, cdmg: 100, mastery: 30, dmg: 85, phy: 0, recharge: 40, heal: 0 },
  欧洛伦: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 50, dmg: 100, phy: 0, recharge: 75, heal: 0 },
  玛薇卡: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 85, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  茜特菈莉: { hp: 0, atk: 50, def: 0, cpct: 50, cdmg: 50, mastery: 100, dmg: 80, phy: 0, recharge: 100, heal: 0 },
  蓝砚: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 30, dmg: 0, phy: 0, recharge: 75, heal: 0 },
  梦见月瑞希: { hp: 0, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 100, dmg: 0, phy: 0, recharge: 75, heal: 95 },
  伊安珊: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  瓦雷莎: { hp: 0, atk: 90, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 40, heal: 0 },
  爱可菲: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 99, phy: 0, recharge: 75, heal: 95 },
  伊法: { hp: 0, atk: 75, def: 0, cpct: 0, cdmg: 0, mastery: 100, dmg: 0, phy: 0, recharge: 35, heal: 100 },
  丝柯克: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 0, heal: 0 },
  塔利雅: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  伊涅芙: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 0, phy: 0, recharge: 40, heal: 0 },
  菈乌玛: { hp: 0, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 100, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  爱诺: { hp: 0, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 100, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  菲林斯: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 50, dmg: 0, phy: 0, recharge: 50, heal: 0 },
  奈芙尔: { hp: 0, atk: 0, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 0, phy: 0, recharge: 20, heal: 0 },
  杜林: { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 20, heal: 0 },
  雅珂达: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 100 },
  哥伦比娅: { hp: 100, atk: 0, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  兹白: { hp: 0, atk: 0, def: 100, cpct: 100, cdmg: 100, mastery: 60, dmg: 0, phy: 0, recharge: 40, heal: 0 },
  叶洛亚: { hp: 0, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 100, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  法尔伽: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 99, phy: 0, recharge: 20, heal: 0 },
  莉奈娅: { hp: 0, atk: 0, def: 100, cpct: 100, cdmg: 100, mastery: 50, dmg: 0, phy: 0, recharge: 50, heal: 99 },
  尼可: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 0, heal: 0 },
  布伦妮: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  洛恩: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 30, heal: 0 },
  桑多涅: { hp: 0, atk: 85, def: 0, cpct: 100, cdmg: 100, mastery: 60, dmg: 0, phy: 0, recharge: 50, heal: 0 },
  奥黛塔: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 0, phy: 0, recharge: 20, heal: 0 },
  阿罗夏: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 99 },
  沃雅妮莎: { hp: 100, atk: 0, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 0, heal: 75 },
  薇斯纳: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 0, phy: 0, recharge: 50, heal: 0 },
  米提亚: { hp: 0, atk: 0, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 0, phy: 0, recharge: 50, heal: 0 },
  瓦列里: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  达妮卡: { hp: 0, atk: 100, def: 0, cpct: 0, cdmg: 0, mastery: 0, dmg: 0, phy: 0, recharge: 100, heal: 0 },
  安娜丝塔夏: { hp: 0, atk: 100, def: 0, cpct: 100, cdmg: 100, mastery: 100, dmg: 0, phy: 0, recharge: 50, heal: 0 }
}

type Weights = Readonly<Record<string, number>>;
interface ArtifactRuleResult { readonly title: string; readonly attrWeight: Weights }
interface ArtifactRuleInputs {
  readonly attr: Readonly<Record<keyof typeof usefulAttr["七七"], number>> & Weights;
  readonly cons: number;
  readonly elem: string;
  readonly artis: { is(check: string, slot?: string | number): boolean };
  readonly weapon: { readonly name: string; readonly bonusKey: string };
  def(weight?: Weights, title?: string[]): ArtifactRuleResult;
  rule(title: string, weight: Weights): ArtifactRuleResult;
}
export const characterRules: Readonly<Record<string, (inputs: ArtifactRuleInputs) => ArtifactRuleResult>> = {
  "安娜丝塔夏": function ({ weapon, def }) {
    if (weapon.name === "银昼") {
      return def({ ...usefulAttr["安娜丝塔夏"], recharge: 40 },
        [$t("panel.miao.character-artifact-rules.text_2ab17bb8e1")]);
    }
    return def(usefulAttr["安娜丝塔夏"]);
  },
  "达妮卡": function ({ cons, attr, def }) {
    const title = [];
    const weight = { ...usefulAttr['达妮卡'] };
    if (cons > 0) {
      weight.recharge -= 50;
      title.push($t("panel.miao.character-artifact-rules.text_c63c900816"));
    }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.upstream-20261220.danicaCombat"));
      weight.atk = 75; weight.cpct = 100; weight.cdmg = 100; weight.mastery = 75;
    }
    return def(weight, title);
  },
  "七七": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['七七'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.phy = 95
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['七七'])
  },
  "丽莎": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['丽莎'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 30
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['丽莎'])
  },
  "久岐忍": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['久岐忍'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['久岐忍'])
  },
  "云堇": function ({ attr, artis, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['云堇'] }
    if (artis.is('cpct,cdmg,def', 5) && (attr.cpct * 2 + attr.cdmg >= 240)) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.def = 100
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['云堇'])
  },
  "五郎": function ({ attr, cons, artis, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['五郎'] }
    if (cons >= 4 && artis.is('heal', 5)) {
      title.push($t("panel.miao.character-artifact-rules.text_c81995fafd"))
      particularAttr.heal = 100
    }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.def = 100
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 55
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['五郎'])
  },
  "伊安珊": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['伊安珊'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['伊安珊'])
  },
  "伊法": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['伊法'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_bbf4ad35d9"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['伊法'])
  },
  "八重神子": function ({ artis, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['八重神子'] }
    if (artis.is($t("panel.miao.character-artifact-rules.text_d3d8ddc99a"))) {
      title.push($t("panel.miao.character-artifact-rules.text_6144f0511d"))
      particularAttr.atk = 100
      particularAttr.mastery = 100
      particularAttr.dmg = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['八重神子'])
  },
  "兹白": function ({ def, weapon }) {
    let title = []
    let particularAttr = { ...usefulAttr['兹白'] }
    if (weapon.name === '息燧之笛') {
      title.push($t("panel.miao.character-artifact-rules.text_c11f3065ce"))
      particularAttr.def = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['兹白'])
  },
  "凯亚": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['凯亚'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 75
      particularAttr.dmg = 100
      particularAttr.recharge = 30
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['凯亚'])
  },
  "刻晴": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['刻晴'] }
    if (attr.mastery >= 80) {
      title.push($t("panel.miao.character-artifact-rules.text_591f60433f"))
      particularAttr.mastery = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['刻晴'])
  },
  "北斗": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['北斗'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.hp = 0
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 45
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['北斗'])
  },
  "可莉": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['可莉'] }
    if (attr.mastery < 50) {
      title.push($t("panel.miao.character-artifact-rules.text_cd3f3c8b68"))
      particularAttr.atk = 85
      particularAttr.mastery = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['可莉'])
  },
  "哥伦比娅": function ({ cons, def, weapon }) {
    let title = []
    let particularAttr = { ...usefulAttr['哥伦比娅'] }
    let recharge = particularAttr.recharge
    if (weapon.name === '帷间夜曲') {
      title.push($t("panel.miao.character-artifact-rules.text_2ab17bb8e1"))
      recharge -= 15
    }
    if (cons >= 4) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      recharge -= 15
    }
    if (title.length > 0) {
      particularAttr.recharge = recharge
      return def(particularAttr, title)
    }
    return def(usefulAttr['哥伦比娅'])
  },
  "坎蒂丝": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['坎蒂丝'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 75
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['坎蒂丝'])
  },
  "基尼奇": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['基尼奇'] }
    if (cons >= 1) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.atk = 100
      if (cons >= 4) {
        particularAttr.recharge = 35
      }
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['基尼奇'])
  },
  "塔利雅": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['塔利雅'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['塔利雅'])
  },
  "夏沃蕾": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['夏沃蕾'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['夏沃蕾'])
  },
  "夏洛蒂": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['夏洛蒂'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 85
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['夏洛蒂'])
  },
  "多莉": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['多莉'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 75
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['多莉'])
  },
  "夜兰": function ({artis, cons, attr, weapon, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['夜兰'] }
    if (cons >= 1 && !artis.is($t("panel.miao.character-artifact-rules.text_8f5c8dab18"))) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.recharge = 55
    }
    if (attr.mastery > 80) {
      title.push($t("panel.miao.character-artifact-rules.text_591f60433f"))
      particularAttr.mastery = 75
    }
    if (weapon.name === '若水') {
      title.push($t("panel.miao.character-artifact-rules.text_c491a3aa16"))
      particularAttr.hp = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['夜兰'])
  },
  "奥黛塔": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['奥黛塔'] }
    if (cons >= 4) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.recharge = 50
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['奥黛塔'])
  },
  "妮露": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['妮露'] }
    if (cons === 6) {
      title.push($t("panel.miao.character-artifact-rules.text_dbf219e743"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['妮露'])
  },
  "娜维娅": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['娜维娅'] }
    let recharge = particularAttr.recharge
    if (cons >= 1) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      recharge -= 10
      if (cons == 6) {
        particularAttr.atk = 100
      }
    }
    if (title.length > 0) {
      particularAttr.recharge = recharge
      return def(particularAttr, title)
    }
    return def(usefulAttr['娜维娅'])
  },
  "宵宫": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['宵宫'] }
    if (attr.mastery < 50) {
      title.push($t("panel.miao.character-artifact-rules.text_cd3f3c8b68"))
      particularAttr.atk = 85
      particularAttr.mastery = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['宵宫'])
  },
  "布伦妮": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['布伦妮'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['布伦妮'])
  },
  "希格雯": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['希格雯'] }
    if (cons === 6) {
      title.push($t("panel.miao.character-artifact-rules.text_dbf219e743"))
      particularAttr.dmg = 100
      particularAttr.recharge = 100
      particularAttr.heal = 90
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['希格雯'])
  },
  "希诺宁": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['希诺宁'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_a642a31e11"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 55
      particularAttr.heal = 70
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['希诺宁'])
  },
  "托马": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['托马'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 75
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['托马'])
  },
  "旅行者": function ({ elem, attr, weapon, rule, def }) {
    switch (elem) {
      case 'anemo':
        return rule($t("panel.miao.character-artifact-rules.text_cab4b215b0"), { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 55, heal: 0 })
      case 'geo':
        return rule($t("panel.miao.character-artifact-rules.text_757578cfb0"), { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 0, dmg: 100, phy: 0, recharge: 55, heal: 0 })
      case 'electro':
        return rule($t("panel.miao.character-artifact-rules.text_ba17e49fa9"), { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 75, heal: 0 })
      case 'dendro':
        return rule($t("panel.miao.character-artifact-rules.text_f8e89aab20"), { hp: 0, atk: 75, def: 0, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, phy: 0, recharge: 55, heal: 0 })
      case 'hydro':
        return rule($t("panel.miao.character-artifact-rules.text_3ca9f8f408"), { hp: 75, atk: 75, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, recharge: 55 })
      case 'pyro':
        return rule($t("panel.miao.character-artifact-rules.text_6a4b997356"), { hp: 0, atk: 75, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, recharge: 55 })
      case 'cryo':
        return rule($t("panel.miao.character-artifact-rules.text_3ad7f3ae2c"), { hp: 0, atk: 75, cpct: 100, cdmg: 100, mastery: 75, dmg: 0, recharge: 55 })
      default:
        return rule($t("panel.miao.character-artifact-rules.text_4bf6868aa0"), { hp: 0, atk: 75, cpct: 100, cdmg: 100, mastery: 75, dmg: 100, recharge: 55 })
    }
  },
  "早柚": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['早柚'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 55
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['早柚'])
  },
  "杜林": function ({ artis, cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['杜林'] }
    if (cons > 0 && artis.is('atk', 4)) {
      title.push($t("panel.miao.character-artifact-rules.text_40d33aa115"))
      particularAttr.atk = 100
      particularAttr.mastery = 30
      particularAttr.dmg = 80
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['杜林'])
  },
  "枫原万叶": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['枫原万叶'] }
    if (cons === 6) {
      title.push($t("panel.miao.character-artifact-rules.text_dbf219e743"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 55
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['枫原万叶'])
  },
  "柯莱": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['柯莱'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 75
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['柯莱'])
  },
  "桑多涅": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['桑多涅'] }
    if (cons >= 2) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.atk = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['桑多涅'])
  },
  "梦见月瑞希": function ({ artis, attr, cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['梦见月瑞希'] }
    if (attr.cpct * 2 + attr.cdmg >= 200 || artis.is($t("panel.miao.character-artifact-rules.text_98d78fed4c"))) {
      title.push($t("panel.miao.character-artifact-rules.text_9c5554c0a5"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.recharge = 50
    }
    if (cons >= 4) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.recharge = 30
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['梦见月瑞希'])
  },
  "爱可菲": function ({ attr, cons, def, weapon }) {
    let title = []
    let particularAttr = { ...usefulAttr['爱可菲'] }
    if ((weapon.bonusKey !== 'recharge' && attr.recharge >= 200) || (weapon.bonusKey === 'recharge' && attr.recharge >= 220)) {
      title.push($t("panel.miao.character-artifact-rules.text_3a6800221e"))
      particularAttr.atk = 75
      particularAttr.cpct = 0
      particularAttr.cdmg = 0
      particularAttr.dmg = 0
      particularAttr.recharge = 100
      if (cons > 1) {
        title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
        particularAttr.atk = 100
      }
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['爱可菲'])
  },
  "爱诺": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['爱诺'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 75
      particularAttr.dmg = 100
      particularAttr.recharge = 40
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['爱诺'])
  },
  "玛拉妮": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['玛拉妮'] }
    if (cons >= 4) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.recharge = 30
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['玛拉妮'])
  },
  "玛薇卡": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['玛薇卡'] }
    if (attr.mastery < 50) {
      title.push($t("panel.miao.character-artifact-rules.text_8ba7a5da57"))
      particularAttr.atk = 85
      particularAttr.mastery = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['玛薇卡'])
  },
  "珊瑚宫心海": function ({ artis, attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['珊瑚宫心海'] }
    if (attr.mastery < 50) {
      title.push($t("panel.miao.character-artifact-rules.text_b97abfa953"))
      particularAttr.mastery = 0
    }
    if (artis.is('mastery', 3) || artis.is('mastery', 4) || artis.is('mastery', 5)) {
      title.push($t("panel.miao.character-artifact-rules.text_46f0692a12"))
      particularAttr.mastery = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['珊瑚宫心海'])
  },
  "班尼特": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['班尼特'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 100
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['班尼特'])
  },
  "琳妮特": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['琳妮特'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['琳妮特'])
  },
  "琴": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['琴'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['琴'])
  },
  "瑶瑶": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['瑶瑶'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['瑶瑶'])
  },
  "瓦雷莎": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['瓦雷莎'] }
    if (cons == 6) {
      title.push($t("panel.miao.character-artifact-rules.text_dbf219e743"))
      particularAttr.recharge = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['瓦雷莎'])
  },
  "甘雨": function ({ artis, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['甘雨'] }
    if (artis.is($t("panel.miao.character-artifact-rules.text_c770bd51c5"))) {
      title.push($t("panel.miao.character-artifact-rules.text_12ae4f87cb"))
      particularAttr.mastery = 0
      particularAttr.recharge = 55
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['甘雨'])
  },
  "申鹤": function ({ attr, cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['申鹤'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (cons > 0) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['申鹤'])
  },
  "白术": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['白术'] }
    if (cons === 6) {
      title.push($t("panel.miao.character-artifact-rules.text_dbf219e743"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 35
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['白术'])
  },
  "砂糖": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['砂糖'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['砂糖'])
  },
  "神里绫人": function ({ attr, rule, def }) {
    // 蒸发绫人，具体数值待定
    if (attr.mastery > 120) {
      return rule($t("panel.miao.character-artifact-rules.text_d6fb71405a"), { hp: 45, atk: 60, cpct: 100, cdmg: 100, mastery: 60, dmg: 100, recharge: 30 })
    }
    return def({ hp: 50, atk: 75, cpct: 100, cdmg: 100, dmg: 100, recharge: 30 })
  },
  "神里绫华": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['神里绫华'] }
    if (attr.mastery > 120) {
      title.push($t("panel.miao.character-artifact-rules.text_591f60433f"))
      particularAttr.mastery = 75
      return def(particularAttr, title)
    }
    return def(usefulAttr['神里绫华'])
  },
  "米卡": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['米卡'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.phy = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 55
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['米卡'])
  },
  "米提亚": function ({ cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['米提亚'] }
    if (cons >= 1) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.recharge = 40
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['米提亚'])
  },
  "绮良良": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['绮良良'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_a642a31e11"))
      particularAttr.hp = 50
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 30
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['绮良良'])
  },
  "罗莎莉亚": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['罗莎莉亚'] }
    if (attr.cpct * 2 + attr.cdmg >= 255) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.phy = 80
      particularAttr.recharge = 30
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['罗莎莉亚'])
  },
  "芙宁娜": function ({ attr, cons, weapon, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['芙宁娜'] }
    if (cons >= 4) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.recharge = 75
      if (cons == 6) {
        particularAttr.mastery = 45
      }
    }
    if (weapon.name === '西风剑' && attr.recharge >= 250) {
      title = []
      title.push($t("panel.miao.character-artifact-rules.text_ad6df483cd"))
      particularAttr.hp = 0
      particularAttr.mastery = 0
      particularAttr.cpct = 100
      particularAttr.cdmg = 0
      particularAttr.recharge = 100
      particularAttr.dmg = 0
    }
    if (weapon.name === '苍古自由之誓' && attr.recharge >= 220) {
      title = []
      title.push($t("panel.miao.character-artifact-rules.text_fa8371b388"))
      particularAttr.hp = 0
      particularAttr.mastery = 0
      particularAttr.cpct = 0
      particularAttr.cdmg = 0
      particularAttr.recharge = 100
      particularAttr.dmg = 0
    }
    if (weapon.name === '圣显之钥' && attr.recharge >= 220) {
      title = []
      title.push($t("panel.miao.character-artifact-rules.text_fc3e55aba4"))
      particularAttr.hp = 100
      particularAttr.mastery = 0
      particularAttr.cpct = 0
      particularAttr.cdmg = 0
      particularAttr.recharge = 100
      particularAttr.dmg = 0
    }
    if (weapon.name === '岩峰巡歌' && attr.recharge >= 220) {
      title = []
      title.push($t("panel.miao.character-artifact-rules.text_c3753978cb"))
      particularAttr.hp = 0
      particularAttr.def = 100
      particularAttr.mastery = 0
      particularAttr.cpct = 0
      particularAttr.cdmg = 0
      particularAttr.recharge = 100
      particularAttr.dmg = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['芙宁娜'])
  },
  "芭芭拉": function ({ attr, rule, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['芭芭拉'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_67aa918d76"))
      particularAttr.hp = 50
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 75
      particularAttr.dmg = 100
      particularAttr.recharge = 30
      particularAttr.heal = 50
    }
    if (title.length > 0) {
      return rule($t("panel.miao.character-artifact-rules.text_6fc1cb567d", { "value1": title.join('') }), particularAttr)
    }
    return def(usefulAttr['芭芭拉'])
  },
  "茜特菈莉": function ({ attr, cons, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['茜特菈莉'] }
    if (cons >= 4) {
      title.push($t("panel.miao.character-artifact-rules.text_2708328f1e"))
      particularAttr.recharge = 75
    }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_a642a31e11"))
      particularAttr.atk = 80
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['茜特菈莉'])
  },
  "莫娜": function ({ weapon, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['莫娜'] }
    if (weapon.name === '西风秘典') {
      title.push($t("panel.miao.character-artifact-rules.text_ece6f15b1e"))
      particularAttr.atk = 0
      particularAttr.mastery = 0
      particularAttr.cpct = 100
      particularAttr.cdmg = 0
      particularAttr.recharge = 100
      particularAttr.dmg = 0
    }
    if (weapon.name === '讨龙英杰谭') {
      title.push($t("panel.miao.character-artifact-rules.text_82c7047815"))
      particularAttr.atk = 0
      particularAttr.mastery = 0
      particularAttr.cpct = 0
      particularAttr.cdmg = 0
      particularAttr.recharge = 100
      particularAttr.dmg = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['莫娜'])
  },
  "莱依拉": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['莱依拉'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 35
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['莱依拉'])
  },
  "莱欧斯利": function ({ artis, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['莱欧斯利'] }
    if (artis.is($t("panel.miao.character-artifact-rules.text_d3d8ddc99a"))) {
      title.push($t("panel.miao.character-artifact-rules.text_6144f0511d"))
      particularAttr.atk = 100
      particularAttr.mastery = 100
      particularAttr.dmg = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['莱欧斯利'])
  },
  "菈乌玛": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['菈乌玛'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_a642a31e11"))
      particularAttr.atk = 50
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['菈乌玛'])
  },
  "菲林斯": function ({ weapon, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['菲林斯'] }
    let recharge = particularAttr.recharge
    if (weapon.name === '血染荒城') {
      title.push($t("panel.miao.character-artifact-rules.text_2ab17bb8e1"))
      recharge -= 5
    }
    if (title.length > 0) {
      particularAttr.recharge = recharge
      return def(particularAttr, title)
    }
    return def(usefulAttr['菲林斯'])
  },
  "蓝砚": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['蓝砚'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 80
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['蓝砚'])
  },
  "行秋": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['行秋'] }
    if (attr.mastery > 120) {
      title.push($t("panel.miao.character-artifact-rules.text_d8c812aa9f"))
      particularAttr.mastery = 75
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['行秋'])
  },
  "诺艾尔": function ({ attr, artis, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['诺艾尔'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 50
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 70
      if (!artis.is('dmg', 4) && attr.mastery > 80) {
        title = []
        title.push($t("panel.miao.character-artifact-rules.text_1d1982c72c"))
        particularAttr.atk = 30
        particularAttr.dmg = 0
        particularAttr.mastery = 100
     }
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['诺艾尔'])
  },
  "赛诺": function ({ artis, weapon, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['赛诺'] }
    if (artis.is($t("panel.miao.character-artifact-rules.text_d3d8ddc99a"))) {
      title.push($t("panel.miao.character-artifact-rules.text_6144f0511d"))
      particularAttr.mastery = 100
      particularAttr.dmg = 0
      particularAttr.recharge = 40
      if (weapon.name === '赤沙之杖') {
        title.push($t("panel.miao.character-artifact-rules.text_2ab17bb8e1"))
        particularAttr.atk = 50
      }
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['赛诺'])
  },
  "迪奥娜": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['迪奥娜'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.mastery = 85
      particularAttr.recharge = 90
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['迪奥娜'])
  },
  "迪希雅": function ({ attr, artis, rule, def }) {
    if (artis.is('hp', '3,4,5') && attr.hp > 40000 && attr.cpct * 2 + attr.cdmg < 100) {
      // 血牛迪希雅，其余词缀权重不高于41.84，确保小生命命中副词缀最高权重
      return rule($t("panel.miao.character-artifact-rules.text_e0f056b86a"), { hp: 100, atk: 30, cpct: 41, cdmg: 41, recharge: 30 })
    }
    return def({ hp: 75, atk: 75, cpct: 100, cdmg: 100, dmg: 100, phy: 0, recharge: 75 })
  },
  "那维莱特": function ({ weapon, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['那维莱特'] }
    if (weapon.name === '万世流涌大典') {
      title.push($t("panel.miao.character-artifact-rules.text_2ab17bb8e1"))
      particularAttr.recharge = 40
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['那维莱特'])
  },
  "钟离": function ({ attr, weapon, rule, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['钟离'] }
    if (weapon.name === '西风长枪') {
      title.push($t("panel.miao.character-artifact-rules.text_ece6f15b1e"))
      particularAttr.cpct = 100
    }
    if (attr.cpct * 2 + attr.cdmg > 240) {
      particularAttr.hp = 80
      particularAttr.atk = 75
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.recharge = 30
      if (attr.mastery > 100) {
        title.push($t("panel.miao.character-artifact-rules.text_f807b68425"))
        particularAttr.mastery = 100
      }
      title.push($t("panel.miao.character-artifact-rules.text_7bb8908e14"))
    }
    if (title.length > 0) {
      return rule($t("panel.miao.character-artifact-rules.text_e3507685e2", { "value1": title.join('') }), particularAttr)
    }
    return def(usefulAttr['钟离'])
  },
  "闲云": function ({ cons, def, weapon }) {
    let title = []
    let particularAttr = {...usefulAttr['闲云']}
    let recharge = particularAttr.recharge
    if (weapon.name === '鹤鸣余音') {
      recharge -= 30
    }
    if (cons > 0) {
      recharge -= 30
    }
    if (recharge != particularAttr.recharge) {
      title.push($t("panel.miao.character-artifact-rules.text_c63c900816"))
      particularAttr.recharge = recharge
    }
    if (cons === 6) {
      title.push($t("panel.miao.character-artifact-rules.text_a642a31e11"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
      particularAttr.heal = 95
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['闲云'])
  },
  "阿罗夏": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['阿罗夏'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['阿罗夏'])
  },
  "阿蕾奇诺": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['阿蕾奇诺'] }
    if (attr.mastery < 50) {
      title.push($t("panel.miao.character-artifact-rules.text_cd3f3c8b68"))
      particularAttr.atk = 85
      particularAttr.mastery = 0
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['阿蕾奇诺'])
  },
  "雅珂达": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['雅珂达'] }
    if (attr.cpct * 2 + attr.cdmg >= 240) {
      title.push($t("panel.miao.character-artifact-rules.text_fb04addb4c"))
      particularAttr.cpct = 100
      particularAttr.cdmg = 100
      particularAttr.mastery = 75
      particularAttr.dmg = 100
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['雅珂达'])
  },
  "雷电将军": function ({ attr, def }) {
    let title = []
    let particularAttr = { ...usefulAttr['雷电将军'] }
    if (attr.mastery > 500) {
      title.push($t("panel.miao.character-artifact-rules.text_591f60433f"))
      particularAttr.atk = 50
      particularAttr.cpct = 50
      particularAttr.cdmg = 50
      particularAttr.mastery = 100
      particularAttr.dmg = 50
      particularAttr.recharge = 50
    }
    if (title.length > 0) {
      return def(particularAttr, title)
    }
    return def(usefulAttr['雷电将军'])
  },
}
