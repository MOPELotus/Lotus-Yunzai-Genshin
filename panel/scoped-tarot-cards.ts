import { MAX_PROFILE_ID, ProfileError } from "@lotus-yunzai/account";
import type { QqBotGroupProfile, QqBotGroupProfileProvider } from "../../../lib/adapters/qqbot-group-profiles.ts";
import type { ScopedBusinessIdentity } from "../../../lib/scoped-business-identity.ts";
import { genshinScope, genshinScopedSignal } from "../scoped-context.ts";
import { ownedGenshinRole } from "../owned-role.ts";
import { genshinCnRecordRegion, HoyoRequestError } from "@lotus-yunzai/hoyo-client";
import { withCaptchaInteraction } from "../../../packages/hoyo-client/captcha.ts";
import { matchTarotTrade, readTarotCollection, tradeCards, type TarotMatch } from "./tarot-cards-model.ts";
import { renderTarotCards, type TarotCardPage } from "./tarot-cards-card.ts";
import type { TarotCommand, TarotContext, TarotProfiles, TarotClient } from "./tarot-cards.ts";

const subject = (row: QqBotGroupProfile) => JSON.stringify([row.owner,row.profileId,row.role.uid,row.role.region,row.role.gameBiz,row.revision]);
/** Public theater records authenticate only the caller. Roster membership never grants member credentials. */
export function createScopedGenshinTarotCards(scope: ScopedBusinessIdentity, profiles: TarotProfiles, client: TarotClient,
  provider: QqBotGroupProfileProvider | undefined, lifecycle: AbortSignal,
  { render = renderTarotCards, maxPeerRequests = 200, scanTimeoutMs = 45_000, peerTimeoutMs = 12_000 }:
  { readonly render?: typeof renderTarotCards; readonly maxPeerRequests?: number;
    readonly scanTimeoutMs?: number; readonly peerTimeoutMs?: number } = {}) {
  let running = false;
  return async (command: TarotCommand, context: TarotContext) => {
    if (context.profileOwner !== scope || genshinScope(context) !== scope || context.isDelegated) return;
    const signal = genshinScopedSignal(context, AbortSignal.any([lifecycle,scope.signal]));
    if (signal.aborted) return;
    if (command.profileId < 1 || command.profileId > MAX_PROFILE_ID) return "档案编号无效。";
    if (command.exchange && (context.message_type !== "group" || !provider || provider.conversationKey !== scope.conversationKey)) return "当前会话无法核对群成员，暂不能匹配月谕圣牌。";
    if (running) return "月谕圣牌正在读取，请稍后再试。";
    running = true;
    const deadline = AbortSignal.timeout(Math.max(1,Math.min(45_000,scanTimeoutMs)));
    const active = AbortSignal.any([signal,deadline]);
    try {
      if (command.exchange) {
        await provider!.verify();
        if (!await provider!.groupEnabled("gs","tarot")) return "当前会话的月谕圣牌匹配已关闭。";
        if (!await provider!.isVisible("gs",scope.owner)) return "你已从当前会话的原神群业务隐藏，请先恢复可见性。";
      }
      const initial = await ownedGenshinRole(profiles,scope.owner,command.profileId);
      const originalRole = initial.source.role;
      let revision = initial.source.revision;
      let caller = initial.source;
      if (!genshinCnRecordRegion(originalRole)) return "月谕圣牌当前仅支持已绑定的原神国服角色。";
      if (command.uid && command.uid !== originalRole.uid) return "请查询本人当前档案的角色。";
      const verify = async () => {
        active.throwIfAborted(); await scope.verify();
        if (genshinScope(context) !== scope) throw new DOMException("scoped-tarot-context-changed","AbortError");
        const latest = await ownedGenshinRole(profiles,scope.owner,command.profileId);
        if (latest.accountId !== initial.accountId || latest.source.revision !== revision || latest.source.role.uid !== originalRole.uid ||
            latest.source.role.region !== originalRole.region || latest.source.role.gameBiz !== originalRole.gameBiz) throw new ProfileError("changed","tarot-caller-changed");
        caller = latest.source;
        active.throwIfAborted();
      };
      await verify();
      const own = await client.fetchGenshinTarotCollection(initial.source,{signal:active});
      revision = own.revision; await verify();
      const album = readTarotCollection(own.collection);
      if (!album) return "官方战绩暂未提供本人月谕圣牌收藏。";
      let page:TarotCardPage = {uid:originalRole.uid,album};
      const selected:{row:QqBotGroupProfile;match:TarotMatch<string>;identity:string}[]=[];
      if (command.exchange) {
        const readPublic = client.fetchPublicGenshinTarotCollection;
        if (!readPublic) return "当前环境尚未提供公开月谕圣牌读取能力。";
        const group = provider!;
        await group.verify();
        if (!await group.groupEnabled("gs","tarot")) return "当前会话的月谕圣牌匹配已关闭。";
        if (!await group.isVisible("gs",scope.owner)) return "你已从当前会话的原神群业务隐藏，请先恢复可见性。";
        const listed = await group.list("gs",{signal:active});
        await verify();
        if (!listed) return "当前会话暂时无法读取成员名单，请稍后再试。";
        const seen = new Set<string>();
        const candidates:QqBotGroupProfile[]=[];
        for(const row of listed){
          if(row.owner===scope.owner||row.role.uid===originalRole.uid||row.role.gameBiz!=="hk4e_cn"||
              !genshinCnRecordRegion({...row.role,nickname:row.role.nickname??"",chosen:false})||seen.has(row.role.uid))continue;
          seen.add(row.role.uid);candidates.push(row);
        }
        const eligible = candidates.slice(0,Math.max(1,Math.min(200,maxPeerRequests)));
        let scanned = 0,failed = candidates.length-eligible.length,cursor = 0;
        const ownTrade = tradeCards(album);
        if (!ownTrade.needs.size) return "你的月谕圣牌已全部收集，无需交换。";
        if (!command.cardName && !ownTrade.extras.length) return "你当前没有可交换的重复月谕圣牌。";
        await Promise.all(Array.from({length:Math.min(3,eligible.length)},async()=>{
          while(cursor<eligible.length && !active.aborted){
            const row = eligible[cursor++]!;
            const requestSignal = AbortSignal.any([active,AbortSignal.timeout(Math.max(1,Math.min(12_000,peerTimeoutMs)))]);
            try {
              await verify(); await group.verify(); await row.verify();
              if (!await group.groupEnabled("gs","tarot") || !await group.isVisible("gs",row.owner)) continue;
              // Keep the caller context intact; the shared public reader selects the target role only at the endpoint.
              const target = {...originalRole,...row.role,nickname:row.role.nickname??""};
              const verifyRequest = async()=>{requestSignal.throwIfAborted();await verify();await group.verify();await row.verify();
                if(!await group.groupEnabled("gs","tarot")||!await group.isVisible("gs",row.owner))throw new DOMException("tarot-peer-hidden","AbortError");};
              const publicResult = await withCaptchaInteraction(()=>false,()=>readPublic(caller,target,{signal:requestSignal,verifyTarget:verifyRequest}));
              if(publicResult.revision!==revision){if(publicResult.refreshedCookie!==true)throw new Error("tarot-caller-revision-changed");revision=publicResult.revision;}
              await verifyRequest();
              const peerAlbum = readTarotCollection(publicResult.collection);
              if (!peerAlbum) { failed++; continue; }
              scanned++;
              const match = matchTarotTrade(ownTrade,peerAlbum,{uid:row.role.uid,qq:row.owner,name:row.role.nickname||`UID ${row.role.uid}`},command.cardName,album);
              if(match)selected.push({row,match,identity:subject(row)});
            } catch {active.throwIfAborted(); failed++;}
          }
        }));
        active.throwIfAborted();
        await verify(); await group.verify();
        if (!await group.groupEnabled("gs","tarot")) return "当前会话的月谕圣牌匹配已关闭。";
        const matches = selected.sort((a,b)=>b.match.score-a.match.score||a.match.uid.localeCompare(b.match.uid)).slice(0,8);
        if(!matches.length)return `当前会话暂无可互相交换的月谕圣牌用户。\n公开战绩：已读取 ${scanned}，未提供或失败 ${failed}${group.complete?"":"；成员名单尚不完整"}。`;
        selected.splice(0,selected.length,...matches);
        page={uid:originalRole.uid,group:`${group.membership?.kind === "guild" ? "服务器成员" : "当前会话"}${group.complete ? "" : " · 名单尚不完整"}`,matches:matches.map(row=>row.match),scan:{total:candidates.length,scanned,failed}};
      }
      const image = await render(page,active,{inlineImageByteLimit:context.inlineImageByteLimit}).catch(()=>undefined);
      await verify();
      if(command.exchange){
        const group=provider!;await group.verify();if(!await group.isVisible("gs",scope.owner))return "你已从当前会话的原神群业务隐藏。";if(!await group.groupEnabled("gs","tarot"))return "当前会话的月谕圣牌匹配已关闭。";
        const current=await group.list("gs",{signal:active});if(!current)return "成员名单已变化，请重新查询。";
        const keys=new Set(current.map(subject));
        for(const entry of selected){await entry.row.verify();if(!keys.has(entry.identity)||!await group.isVisible("gs",entry.row.owner))return "成员、档案或可见性已变化，请重新查询。";}
      }
      active.throwIfAborted();
      if(image)return {type:"image" as const,file:image.png};
      return "album"in page ? [`UID ${page.uid} · 月谕圣牌 ${page.album.collected}/${page.album.total}`,...page.album.cards.map(card=>`${card.name} × ${card.copies}`)].join("\n") :
        ["月谕圣牌交换匹配",...page.matches.map(row=>`${row.name} · UID ${row.uid}\n可获得：${row.takes.map(card=>`${card.name} × ${card.number}`).join("、")}\n可提供：${row.gives.map(card=>`${card.name} × ${card.number}`).join("、")}`)].join("\n");
    }catch(error){
      if(!scope.current()||signal.aborted||command.exchange&&provider&&!provider.current())return;
      if(error instanceof HoyoRequestError && error.retcode===10102)return "官方战绩设置为不公开，无法读取月谕圣牌。";
      return deadline.aborted ? "月谕圣牌读取超时，请稍后再试。" : "月谕圣牌读取失败，请检查本人档案和战绩公开设置后重试。";
    }finally{running=false;}
  };
}
