// @ts-nocheck — Fixed upstream numeric rules; typed adapter validates snapshot and numbers.
import { getEngName } from "./rules/util.ts";
const noop = () => {};
const noteLogged = () => false;
// 终末嗟叹之诗「千年的大乐章」全队精通（只有终末有）
const ELEGY_MASTERY_TABLE = [100, 125, 150, 175, 200]
// 苍古自由之誓「抗争之歌」全队普攻/重击/下落增伤
const ELEGY_CANGGU_DMG_TABLE = [16, 20, 24, 28, 32]
// 三把「千年的大乐章」武器的全队加攻档一致，共用 _elegyRefine 取数
const ELEGY_WEAPONS = ['终末嗟叹之诗', '苍古自由之誓', '松籁响起之时']
// 可能佩戴千年的大乐章系列武器的角色
const ELEGY_CHARS = ['Sara', 'Gorou', 'Faruzan', 'Venti', 'YeLan', 'Kazuha', 'Jean', 'Valeriy']

// 队友圣遗物4件套
const ARTI_SET_FLAGS = {
  '昔日宗室之仪': 'zongshi',
  '烬城勇者绘卷': 'jincheng',
  '纺月的夜歌': 'yege',
  '千岩牢固': 'qianyan',
  '悠古的磐岩': 'panyan',
  '翠绿之影': 'fengtao',
  '深林的记忆': 'caotao',
  '炉火融炼之心': 'luhuo',
  '遥天奉翠华引': 'yaotian',
  '教官': 'jiaoguan',
  '天之美赐': 'tianmei'
}

const round1 = (v) => Math.round(v * 10) / 10

// 天赋等级
const talentLevel = (profile, key) => {
  const talent = profile?.talent?.[key]
  const level = typeof talent === 'number' ? talent : talent?.level
  if (level == null) return null
  const value = Math.floor(level * 1)
  if (!Number.isFinite(value)) return null
  return Math.max(1, Math.min(value, 15))
}

// 按实际天赋等级读取数值表，缺失时返回 null
const talentValue = (profile, talentData, slot, key) => {
  const level = talentLevel(profile, slot)
  const table = talentData?.[slot]?.[key]
  if (level == null || !Array.isArray(table) || table.length === 0) return null
  const value = table[Math.min(level, table.length) - 1]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

const consLevel = (profile) => Math.max(0, Math.min(6, Math.floor(profile?.cons * 1 || 0)))

// 队友数值：无效时返回 null
const NUMERIC_DERIVERS = {
  Bennett: (profile, talentData) => {
    const ret = { Bennett_fireDmg: consLevel(profile) >= 6 ? 15 : 0 }
    const ratio = talentValue(profile, talentData, 'q', '攻击力加成比例')
    const base = profile.attr?.atkBase
    if (ratio != null && base != null) ret.Bennett_atkPlus = round1(ratio * base / 100)
    return ret
  },
  Sara: (profile, talentData) => {
    const ret = { Sara_cdmg: consLevel(profile) >= 6 ? 60 : 0 }
    const ratio = talentValue(profile, talentData, 'e', '攻击力加成比例')
    const base = profile.attr?.atkBase
    if (ratio != null && base != null) ret.Sara_atkPlus = round1(ratio * base / 100)
    return ret
  },
  Furina: (profile, talentData) => {
    const ret = { Furina_cons: consLevel(profile) }
    const ratio = talentValue(profile, talentData, 'q', '气氛值转化提升伤害比例')
    if (ratio != null) ret.Furina_dmgRatio = ratio
    return ret
  },
  Xilonen: (profile, talentData) => {
    const ret = {}
    const kx = talentValue(profile, talentData, 'e', '元素抗性降低')
    if (kx != null) ret.Xilonen_kx = kx
    // C4「荣花之赐」：普攻/重击/下落基础值提升 = 防御力 × 65%
    if (consLevel(profile) >= 4) {
      const def = profile.attr?.def
      if (def != null) ret.Xilonen_aPlus = Math.round(def * 0.65)
    }
    return Object.keys(ret).length ? ret : null
  },
  Lauma: (profile, talentData) => {
    const ret = {}
    const kx = talentValue(profile, talentData, 'e', '元素抗性降低')
    if (kx != null) ret.Lauma_kx = kx
    // Q「苍色祷歌」：月绽放基础提升 = 元素精通 × Q表比例；2命额外提供400%精通
    const ratio = talentValue(profile, talentData, 'q', '月绽放反应伤害提升')
    const mastery = profile.attr?.mastery
    if (ratio != null && mastery != null) {
      const consPlus = consLevel(profile) >= 2 ? 400 : 0
      ret.Lauma_fyplus = Math.round(mastery * (ratio + consPlus) / 100)
    }
    return Object.keys(ret).length ? ret : null
  },
  Columbina: (profile, talentData) => {
    const ret = {}
    const lunarDmg = talentValue(profile, talentData, 'q', '月曜反应伤害提升')
    if (lunarDmg != null) ret.Columbina_lunarDmg = lunarDmg
    // C2：月感电加攻击/月结晶加防御 = 生命×1%，月绽放加精通 = 生命×0.35%
    if (consLevel(profile) >= 2) {
      const hp = profile.attr?.hp
      if (hp != null) {
        ret.Columbina_atkPlus = Math.round(hp * 0.01)
        ret.Columbina_defPlus = Math.round(hp * 0.01)
        ret.Columbina_mastery = round1(hp * 0.0035)
      }
    }
    return Object.keys(ret).length ? ret : null
  },
  Vodyanitsa: (profile, talentData) => {
    const ret = {}
    const kx = talentValue(profile, talentData, 'e', '水元素/冰元素抗性降低')
    if (kx != null) ret.Vodyanitsa_kx = kx
    // 十二弦的泪歌：基于生命加攻 1命加攻击 = 生命×0.8%
    const hp = profile.attr?.hp
    if (hp != null) {
      ret.Vodyanitsa_hp = Math.round(hp)
      if (consLevel(profile) >= 1) ret.Vodyanitsa_atkPlus = Math.round(hp * 0.008)
    }
    return Object.keys(ret).length ? ret : null
  },
  Anastasya: (profile, talentData) => {
    const cons = consLevel(profile)
    const ret = { Anastasya_c1: cons >= 1, Anastasya_c2: cons >= 2, Anastasya_c4: cons >= 4, Anastasya_c6: cons >= 6 }
    const dmg = talentValue(profile, talentData, 'q', '致新世界星烁反应伤害提升')
    if (dmg != null) ret.Anastasya_stellarDmg = dmg
    return ret
  },
  Mitya: (profile) => ({ Mitya_c1: consLevel(profile) >= 1 }),
  Alyosha: (profile, talentData) => {
    const cons = consLevel(profile)
    const ret = { Alyosha_mastery: cons >= 6 ? 100 : 0 }
    const ratio = talentValue(profile, talentData, 'e', '猎者之准攻击力提升')
    if (ratio != null) ret.Alyosha_atkPct = round1(ratio * (cons >= 6 ? 2 : 1))
    return ret
  },
  Faruzan: (profile, talentData) => {
    const ret = { Faruzan_cdmg: consLevel(profile) >= 6 ? 40 : 0 }
    const dmg = talentValue(profile, talentData, 'q', '风元素伤害加成')
    if (dmg != null) ret.Faruzan_dmg = dmg
    // 天赋「七窟遗智」：基于基础攻击力的32%提升风伤基础值
    const base = profile.attr?.atkBase
    if (base != null) ret.Faruzan_basePlus = Math.round(base * 0.32)
    return ret
  },
  XianYun: (profile) => {
    // 天赋「细想应是洞中仙」：基于攻击提升下落基础值
    const atk = profile.attr?.atk
    if (atk == null) return null
    const c2 = consLevel(profile) >= 2
    return { XianYun_a3Plus: Math.round(Math.min(atk * (c2 ? 4 : 2), c2 ? 18000 : 9000)) }
  },
  Mona: (profile, talentData) => {
    const dmg = talentValue(profile, talentData, 'q', '伤害加成')
    return dmg != null ? { Mona_dmg: dmg } : null
  },
  Gorou: (profile, talentData) => {
    const ret = { Gorou_cdmg: consLevel(profile) >= 6 ? 40 : 0 }
    const def = talentValue(profile, talentData, 'e', '防御力提升')
    if (def != null) ret.Gorou_defPlus = def
    return ret
  },
  Iansan: (profile, talentData) => {
    const ret = { Iansan_dmg: consLevel(profile) >= 6 ? 25 : 0 }
    const atk = talentValue(profile, talentData, 'q', '最大攻击力加成')
    if (atk != null) ret.Iansan_atkPlus = atk
    return ret
  },
  Illuga: (profile, talentData) => {
    const cons = consLevel(profile)
    const ret = {
      Illuga_cpct: cons >= 6 ? 10 : 5,
      Illuga_cdmg: cons >= 6 ? 30 : 10,
      Illuga_defPlus: cons >= 4 ? 200 : 0,
      Illuga_mastery: cons >= 6 ? 80 : 0
    }
    const mastery = profile.attr?.mastery
    if (mastery != null) ret.Illuga_qMastery = round1(mastery)
    const rockRatio = talentValue(profile, talentData, 'q', '岩元素伤害增加')
    const lunarRatio = talentValue(profile, talentData, 'q', '月结晶反应伤害增加')
    if (rockRatio != null) ret.Illuga_qRockRatio = rockRatio
    if (lunarRatio != null) ret.Illuga_qLunarRatio = lunarRatio
    return ret
  },
  ShenHe: (profile, talentData) => {
    const ratio = talentValue(profile, talentData, 'e', '伤害值提升')
    const atk = profile.attr?.atk
    if (ratio == null || atk == null) return null
    return { ShenHe_atkPlus: Math.round(ratio * atk / 100) }
  },
  Nicole: (profile, talentData) => {
    const ret = {}
    const ratio = talentValue(profile, talentData, 'e', '虚己之赐攻击力加成比例')
    const cap = talentValue(profile, talentData, 'e', '虚己之赐攻击力加成上限')
    const atk = profile.attr?.atk
    if (ratio != null && cap != null && atk != null) {
      const cons = consLevel(profile)
      // E基础加攻 = min(比例×尼可攻击, 上限)；2命额外+300，突破天赋「分有」再+300
      const ascended = profile.level == null || profile.level >= 70
      ret.Nicole_eAtkPlus = Math.round(Math.min(atk * ratio / 100, cap) + (cons >= 2 ? 300 : 0) + (ascended ? 300 : 0))
    }
    // 4命「先导之佑」：普攻/重击/下落/战技/爆发伤害值提升 = 基于攻击力×70%
    if (consLevel(profile) < 4) return Object.keys(ret).length ? ret : { Nicole_atkPlus: 0 }
    if (atk != null) ret.Nicole_atkPlus = Math.round(atk * 0.7)
    return Object.keys(ret).length ? ret : null
  },
  Kazuha: (profile) => {
    const mastery = profile.attr?.mastery
    if (mastery == null) return null
    // 天赋：每点元素精通提供0.04%对应元素伤害加成
    return { Kazuha_dmg: round1(mastery * 0.04) }
  },
  Valeriy: (profile, talentData) => {
    const ret = {}
    const atk = profile.attr?.atk
    if (atk != null) ret.Valeriy_atk = Math.round(atk)
    const electroRatio = talentValue(profile, talentData, 'a', '雷元素伤害增加')
    const stellarRatio = talentValue(profile, talentData, 'a', '星超导反应伤害增加')
    if (electroRatio != null) ret.Valeriy_electroRatio = electroRatio
    if (stellarRatio != null) ret.Valeriy_stellarRatio = stellarRatio
    return Object.keys(ret).length ? ret : null
  },
  Danica: (profile, talentData) => {
    const ret = {}
    const atk = profile.attr?.atk
    if (atk == null) return null
    ret.Danica_atk = Math.round(atk)
    // Q「净世卫仪」御前护卫：加攻
    const ratio = talentValue(profile, talentData, 'q', '攻击力加成比例')
    const cap = talentValue(profile, talentData, 'q', '攻击力加成上限')
    if (ratio != null && cap != null) {
      const mult = consLevel(profile) >= 1 ? 2 : 1
      ret.Danica_atkPlus = Math.round(Math.min(atk * ratio / 100, cap) * mult)
    }
    // 6命：每1000攻击使场上角色星超导伤害提升10%，上限40%
    if (consLevel(profile) >= 6) {
      ret.Danica_stellarConduct = Math.min(Math.round(atk / 1000 * 10), 40)
    }
    return ret
  },
  Pingmo: (profile, talentData) => {
    const ret = {}
    const atk = profile.attr?.atk
    if (atk != null) ret.Pingmo_atk = Math.round(atk)
    // 涤尘基础值：E表比例 × 攻击力；1命上限3000，2命效果×160%
    const ratio = talentValue(profile, talentData, 'e', '普攻重击下落攻击伤害提升')
    if (atk != null && ratio != null) {
      const cons = consLevel(profile)
      const cap = cons >= 1 ? 3000 : 2500
      const mult = cons >= 2 ? 1.6 : 1
      ret.Pingmo_dichenPlus = Math.round(Math.min(atk, cap) * ratio / 100 * mult)
    }
    return Object.keys(ret).length ? ret : null
  },
  Citlali: (profile) => {
    // C1「星刃」：场上角色普攻/重击/下落/战技/爆发基础值提升 = 元素精通 × 200%（限13次）
    if (consLevel(profile) < 1) return null
    const mastery = profile.attr?.mastery
    if (mastery == null) return null
    return { Citlali_aPlus: Math.round(mastery * 2) }
  },
  Escoffier: (profile) => {
    // C2「冷煮」：冰元素伤害基础值提升 = 攻击力 × 240%（限5次）
    if (consLevel(profile) < 2) return null
    const atk = profile.attr?.atk
    if (atk == null) return null
    return { Escoffier_atk: Math.round(atk) }
  },
  Ineffa: (profile) => {
    // 天赋「参数重构」：全队精通提升 = 伊涅芙攻击力 × 6%
    const atk = profile.attr?.atk
    if (atk == null) return null
    return { Ineffa_mastery: Math.round(atk * 0.06) }
  },
  Sucrose: (profile) => {
    // 精通加成 = 固定50 + 砂糖自身精通×20%
    const mastery = profile.attr?.mastery
    if (mastery == null) return null
    return { Sucrose_mastery: 50 + Math.round(mastery * 0.2) }
  },
  Linnea: (profile) => {
    // 天赋：前台月兆角色精通提升 = 莉奈娅防御力 × 5%
    const def = profile.attr?.def
    if (def == null) return null
    return { Linnea_mastery: Math.round(def * 0.05) }
  },
  Odette: (profile, talentData) => {
    const ret = {}
    // 4命：Q星烁增伤按50%提供给队友
    if (consLevel(profile) >= 4) {
      const dmg = talentValue(profile, talentData, 'q', '雪鹄之梦星烁反应伤害提升')
      if (dmg != null) ret.Odette_stellarDmg = round1(dmg * 0.5)
    }
    return Object.keys(ret).length ? ret : null
  }
}



/*
 * 队友实际数值来源（仅lolomi原生实现，不依赖外部来源）
 *  1. 精确推导（NUMERIC_DERIVERS，实际面板×实际天赋表）
 *  2. 命座档位 / 圣遗物套装 / 武器精炼（apply 注入）
 *  未命中实际面板 → 沿用原有高/中/低配预设
 *  档位对比条目（_isTierCompare）→ 预设标配与实际面板条目并存
 *  队友武器增益、buff 后续在 teambuffs.js 原生补充
 * */

// 面板数据是否足够参与实际队友计算
const profileUsable = (p) => {
  return !!p && p.cons != null
}

// 由队友实际命座决定档位（四星队友同样按实际命座，不再强制默认6命）
const tierByCons = (cons) => {
  const c = cons * 1 || 0
  return c >= 6 ? 'best' : c >= 2 ? 'mid' : 'low'
}

// 注入队友实际数值参数（cnName 优先：llm-data 天赋表按中文名组织）
const injectNumeric = (params, eng, profile, cnName = '') => {
  const deriver = NUMERIC_DERIVERS[eng]
  if (!deriver) return
  try {
    const detail = profile.detail || {}
    const ret = deriver(profile, detail.talentData || {})
    if (ret) {
      for (const [key, value] of Object.entries(ret)) {
        if (params[key] == null) params[key] = value
      }
    }
  } catch (e) {
    noop(`[RealTeam] ${eng} 数值推导失败: ${e.message}`)
  }
}

// type: fixed=固定值按精炼; scaled=按携带者面板缩放
// owner: 效果归属角色
const SIG_WEAPON_TEAM_BUFFS = {
  // --- 固定值型 ---
  '黑蚀':         { key: 'Durin_weaponAtkPct',     owner: 'Durin',     type: 'fixed', table: [16, 20, 24, 28, 32] },
  '鹤鸣余音':   { key: 'XianYun_weaponA3Dmg',    owner: 'XianYun',   type: 'fixed', table: [28, 41, 54, 67, 80] },
  '千夜浮梦':   { key: 'Nahida_weaponMastery',   owner: 'Nahida',    type: 'fixed', table: [40, 42, 44, 46, 48] },
  '纺夜天镜':   { key: 'Lauma_weaponLunarBloom', owner: 'Lauma',     type: 'fixed', table: [40, 50, 60, 70, 80] },
  '祭星者之望': { key: 'Citlali_weaponDmg',      owner: 'Citlali',   type: 'fixed', table: [28, 35, 42, 49, 56] },
  '香韵奏者':   { key: 'Escoffier_weaponAtkPct', owner: 'Escoffier', type: 'fixed', table: [32, 40, 48, 56, 64] },
  '支离轮光':   { key: 'Ineffa_lunarWeapon',     owner: 'Ineffa',    type: 'fixed', table: [40, 50, 60, 70, 80] },
  '霜结的誓金枝': { key: 'Linnea_sigDmg',          owner: 'Linnea',    type: 'fixed', table: [20, 25, 30, 35, 40] },
  // --- 面板缩放型（根据角色实际属性转换生效） ---
  '圣显之钥': { key: 'Nilou_mastery', owner: 'Nilou', type: 'scaled', stat: 'hp',
    formula: (v, r) => Math.round(v * [0.2, 0.25, 0.3, 0.35, 0.4][r - 1] / 100) },
  '岩峰巡歌': { key: 'Xilonen_weaponDmg', owner: 'Xilonen', type: 'scaled', stat: 'def',
    formula: (v, r) => { const rate=[8,10,12,14,16][r-1]; const cap=[25.6,32,38.4,44.8,51.2][r-1]; return round1(Math.min(Math.floor(v/1000)*rate,cap)) } },
  '尘光七谕': { key: 'Nicole_weaponDmg', owner: 'Nicole', type: 'scaled', stat: 'atk',
    formula: (v, r) => { const rate=[10,13,16,19,22][r-1]; const cap=[26,34,42,50,58][r-1]; return round1(Math.min(Math.floor(v/1000)*rate,cap)) } },
  '漩流颂歌': { key: 'Vodyanitsa_atkPct', owner: 'Vodyanitsa', type: 'scaled', stat: 'hp',
    formula: (v, r) => { const rate=[0.4,0.5,0.6,0.7,0.8][r-1]; const cap=[8,10,12,14,16][r-1]; return Math.round(Math.min(Math.floor(Math.max(0,v-40000)/1000)*rate,cap)*3*1.75) } },
}

// 千年的大乐章系列（终末/苍古/松籁）与吹葭的精炼注入
// 有真实面板的队友没带这把武器时必须显式归零
// 否则 teambuffs 拿不到键会 ?? 回落预设，等于白给一份并不存在的武器团队增益
// _elegyRefine 必须写为 -1 作为未携带标识（0代表精一）
const injectWeaponParams = (params, eng, profile) => {
  const weaponName = profile.weapon?.name || ''
  const affix = Math.max(1, Math.min(5, Math.floor((profile.weapon?.affix || profile.weapon?.refine || 1) * 1)))
  if (ELEGY_CHARS.includes(eng)) {
    const hasElegy = ELEGY_WEAPONS.includes(weaponName)
    params[`${eng}_elegyRefine`] = hasElegy ? affix - 1 : -1
    // 全队精通只有终末提供
    params[`${eng}_mastery`] = weaponName === '终末嗟叹之诗' ? ELEGY_MASTERY_TABLE[affix - 1] : 0
    // 全队增伤只有苍古提供，按实际精炼取档，未带归零
    params[`${eng}_cangguDmg`] = weaponName === '苍古自由之誓' ? ELEGY_CANGGU_DMG_TABLE[affix - 1] : 0
  }
  if (eng === 'Pingmo') {
    params.Pingmo_chuijiaRefine = ['吹葭', '萍末专武'].includes(weaponName) ? affix - 1 : -1
  }
}

const apply = (params, ctx) => {
  try {
    if (!ctx || !params || typeof params !== 'object') return params
    // 标配开关插入的档位对比条目保持纯预设队友
    if (params._isTierCompare) return params

    const teamKeys = Object.keys(params).filter(k => /_(best|mid|low)$/.test(k))
    if (teamKeys.length === 0) return params

    const hitEngs = [...new Set(teamKeys
      .map(k => k.replace(/_(best|mid|low)$/, ''))
      .filter(eng => ctx.profiles.has(eng) && profileUsable(ctx.profiles.get(eng))))]
    if (hitEngs.length === 0) {
      if (noteLogged('miss')) {
        const wanted = [...new Set(teamKeys.map(k => k.replace(/_(best|mid|low)$/, '')))]
        noop(`[RealTeam] 组队队友 ${wanted.join('、')} 在已保存面板中未命中，沿用预设`)
      }
      return params
    }

    params._realTeamApplied = true
    const hitSig = `hit_${hitEngs.sort().join(',')}`
    if (noteLogged(hitSig)) {
      noop(`[RealTeam] 队友面板命中: ${hitEngs.join('、')}`)
    }

    const wantedEngs = [...new Set(teamKeys.map(k => k.replace(/_(best|mid|low)$/, '')))]
    const allReal = wantedEngs.length > 0 && wantedEngs.every(e => hitEngs.includes(e))
    const realSetUnion = new Set()
    if (allReal) {
      for (const e of hitEngs) {
        const s = ctx.profiles.get(e)?.artis?.sets || {}
        for (const [setName, flagKey] of Object.entries(ARTI_SET_FLAGS)) {
          if ((s[setName] * 1 || 0) >= 4) realSetUnion.add(flagKey)
        }
      }
    }

    for (const eng of hitEngs) {
      const profile = ctx.profiles.get(eng)
      const cons = profile.cons * 1 || 0

      // 1. 按队友实际命座重设档位标记，并注入精确命座效果（无面板时不注入，走预设口径）
      delete params[`${eng}_best`]
      delete params[`${eng}_mid`]
      delete params[`${eng}_low`]
      params[`${eng}_${tierByCons(cons)}`] = true
      params[`${eng}_cons`] = consLevel(profile)

      // 2. 按队友实际圣遗物4件套设置队伍buff开关
      const sets = profile.artis?.sets || {}
      for (const [setName, flagKey] of Object.entries(ARTI_SET_FLAGS)) {
        if ((sets[setName] * 1 || 0) >= 4) {
          params[flagKey] = true
        }
      }

      // 3. 武器精炼相关参数
      injectWeaponParams(params, eng, profile)

      // 4. 精确数值推导：保留预设条目，注入实际面板参数
      const src = ctx.sources?.[eng]
      if (src && src.mode === 'curated') {
        injectNumeric(params, eng, profile, src.cn)
      }
    }

    // 武器团队增益被动按武器名扫全队
    const sigFound = new Map()
    for (const eng of hitEngs) {
      const p = ctx.profiles.get(eng)
      const wn = p.weapon?.name || ''
      if (SIG_WEAPON_TEAM_BUFFS[wn]) {
        const af = Math.max(1, Math.min(5, (p.weapon?.affix || 1) * 1))
        if (!sigFound.has(wn) || sigFound.get(wn).affix < af) sigFound.set(wn, { affix: af, profile: p })
      }
    }
    for (const [wn, { affix, profile }] of sigFound) {
      const cfg = SIG_WEAPON_TEAM_BUFFS[wn]
      if (cfg.type === 'fixed') {
        params[cfg.key] = cfg.table[affix - 1]
      } else { // scaled: 用携带者面板属性算实际值
        const sv = profile.attr?.[cfg.stat]
        if (sv) params[cfg.key] = cfg.formula(sv, affix)
        // 无 attr 时不注入，走预设兜底
      }
    }
    // 无人携带该武器且归属角色有实际面板时标识为0
    for (const [wn, cfg] of Object.entries(SIG_WEAPON_TEAM_BUFFS)) {
      if (!sigFound.has(wn) && hitEngs.includes(cfg.owner)) {
        params[cfg.key] = 0
      }
    }

    if (allReal) {
      const cleared = []
      for (const flagKey of new Set(Object.values(ARTI_SET_FLAGS))) {
        if (params[flagKey] && !realSetUnion.has(flagKey)) {
          params[flagKey] = false
          cleared.push(flagKey)
        }
      }
      if (cleared.length) {
        noop(`[RealTeam] 全员实际面板: ${cleared.join('、')}`)
      }
    }

    // 全部队友实际面板时标记，title 省略"高配/中配/低配"前缀
    if (allReal) params._realTeam = 'all'

    return params
  } catch (e) {
    noop(`[RealTeam] 参数富化失败，保持原有预设: ${e.message}`)
    return params
  }
}


export { apply, NUMERIC_DERIVERS };
