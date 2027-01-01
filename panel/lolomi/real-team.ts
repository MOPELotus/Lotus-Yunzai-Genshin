import type { PanelAvatar, PanelSnapshot, Json } from '../model.ts';
import { apply } from './real-team-rules.ts';
import { getEngName } from './rules/util.ts';
export type RealTeamBinding = Readonly<{ uid: string; version: number }>;
type Bound = { snapshot: PanelSnapshot; main: PanelAvatar; simulation?: PanelAvatar; fingerprint: string; verify: () => Promise<void> };
const bindings = new WeakMap<RealTeamBinding, Bound>();
export function bindRealTeam(snapshot: PanelSnapshot, main: PanelAvatar, uid: string, verify: () => Promise<void>, simulation?: PanelAvatar): RealTeamBinding | undefined {
  if (simulation && (simulation.id !== main.id || simulation.elem !== main.elem || simulation._source !== "change")) return;
  if (snapshot.uid !== uid || snapshot.avatars[main.id] !== main || !snapshot._profile) return;
  const binding = Object.freeze({uid, version:snapshot._profile});
  bindings.set(binding, {snapshot,main,simulation,fingerprint:JSON.stringify(snapshot),verify});
  return binding;
}
export async function prepareRealTeam(binding: RealTeamBinding | undefined, main: PanelAvatar,
  read: (avatar: PanelAvatar) => Promise<{ attr: Record<string,number>; detail: Json; talent?: PanelAvatar["talent"] } | undefined>, wanted?: ReadonlySet<string>) {
  const bound = binding && bindings.get(binding);
  if (!bound || (bound.main !== main && bound.simulation !== main) || binding!.uid !== bound.snapshot.uid || binding!.version !== bound.snapshot._profile || bound.fingerprint !== JSON.stringify(bound.snapshot)) return;
  await bound.verify();
  const profiles = new Map<string, unknown>(), sources: Record<string,unknown> = {};
  for (const avatar of Object.values(bound.snapshot.avatars)) {
    if (avatar.id === main.id || avatar.cons === undefined || !avatar.weapon || ['change','customize','share'].includes(avatar._source)) continue;
    try {
      const eng = getEngName(avatar.name); if (!eng || wanted && !wanted.has(eng)) continue;
      const data = await read(avatar); if (!data) continue;
      if (Object.values(data.attr).some(value => !Number.isFinite(value))) continue;
      const sets: Record<string,number> = {};
      for (const piece of Object.values(avatar.artis)) if (piece.set) sets[piece.set]=(sets[piece.set]??0)+1;
      profiles.set(eng, {...avatar, ...data, artis:{sets}});
      sources[eng]={mode:'curated',cn:avatar.name};
    } catch { /* Missing numerical data preserves this teammate's preset. */ }
  }
  await bound.verify();
  if (bound.fingerprint !== JSON.stringify(bound.snapshot)) return;
  return {profiles,sources};
}
export function applyRealTeam(params: Json, context: Awaited<ReturnType<typeof prepareRealTeam>>): Json {
  if (!context) return params;
  return apply({...params},context);
}
