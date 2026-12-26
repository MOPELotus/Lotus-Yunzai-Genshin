import fixture from "./synthetic-national.fixture.json";
import type { PanelAvatar } from "../model.ts";
import type { PanelTheme } from "../theme.ts";

export const syntheticNationalAvatars: PanelAvatar[] = fixture;
export const syntheticNationalTheme: PanelTheme = {
  characters: Object.fromEntries(syntheticNationalAvatars.map(avatar => [avatar.id, { name: avatar.name,
    talentCons: avatar.id === 10000032 ? { e: 3, q: 5 } : { e: 5, q: 3 } }])),
  artifacts: new Map(), artifactSets: new Map(syntheticNationalAvatars.flatMap(avatar => Object.values(avatar.artis).map(item => [item.name, item.set!]))),
  async picture() { return undefined; },
};
