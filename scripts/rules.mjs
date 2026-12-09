export const ID = "llabh-salt-iron-automation";
export const VERSION = "5.0.0";
export const names = {
  sacrifice:"Blood Rites",offering:"Crimson Offering",brand:"Crimson Brand",control:"Vital Control",
  spectral:"Spectral Nature",exorcist:"Warrior Exorcist",lore:"Hunter's Bane"
};
export const slug = value => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
export const level = actor => Number(actor.items.find(i=>i.type==="class" &&
  (i.system.identifier==="alternate-blood-hunter" || /alternate blood hunter/i.test(i.name)))?.system.levels ?? 0);
export const faces = actor => level(actor)>=17?10:level(actor)>=11?8:level(actor)>=5?6:4;
export const dc = actor => 8+Number(actor.system.attributes.prof??2)+Number(actor.system.abilities.wis.mod??0);
export const wisdom = actor => Math.max(1,Number(actor.system.abilities.wis.mod??0));
export const has = (actor,name) => actor.items.some(i=>i.name===name);
export const item = (actor,name) => actor.items.find(i=>i.name===name);
export const saltIron = actor => actor.items.some(i=>i.type==="subclass" && /salt\s*(?:&|and|-)?\s*iron/i.test(i.name));
export function enabled(actor) {
  if(!actor?.getFlag?.(ID,"enabled")||level(actor)<1||!saltIron(actor))return false;
  const binding=actor.getFlag(ID,"binding");
  if(binding&&typeof game!=="undefined"&&binding.worldId!==game.world?.id)return false;
  if(binding&&typeof location!=="undefined"&&binding.host!==location.host)return false;
  return true;
}
export const effectiveMax = hp => Math.max(0,Number(hp.max??0)+Number(hp.tempmax??0));
export function spectralDuration(lvl) {
  return lvl>=18?{kind:"indefinite"}:lvl>=13?{kind:"seconds",seconds:3600}:lvl>=7?{kind:"seconds",seconds:60}:{kind:"current-turn"};
}
export function sacrificePlan({hp,sourceTempMax,amount,useTemporary=true,maxOnly=false}) {
  amount=Math.max(0,Math.trunc(amount));
  const tempCost=maxOnly?0:(useTemporary?Math.min(Number(hp.temp??0),amount):0);
  const nextTempMax=Number(sourceTempMax??hp.tempmax??0)-amount;
  const maximum=Math.max(0,Number(hp.max??0)+nextTempMax);
  const current=maxOnly?Math.min(1,maximum):Math.min(maximum,Math.max(0,Number(hp.value??0)-(amount-tempCost)));
  return {amount,tempCost,effectiveMax:maximum,updates:{
    "system.attributes.hp.tempmax":nextTempMax,
    "system.attributes.hp.value":current,
    "system.attributes.hp.temp":Math.max(0,Number(hp.temp??0)-tempCost)
  }};
}
export function attackProperties(value) {
  const properties=new Set(value instanceof Set?[...value]:Array.isArray(value)?value:[]);
  return {magical:properties.has("mgc")||properties.has("magical"),silvered:properties.has("sil")||properties.has("silvered")};
}
export function conditionalPhysicalResistance(damage) {
  const p=attackProperties(damage.properties);
  return ["bludgeoning","piercing","slashing"].includes(damage.type)&&!p.magical&&!p.silvered;
}
export const turnStamp = combat => combat?`${combat.id}:${combat.round}:${combat.turn}`:null;
export const plainCollection = value => value?.contents??[...(value??[])];
export function readSourceHp(actor) { return actor._source?.system?.attributes?.hp ?? actor.system._source?.attributes?.hp ?? actor.system.attributes.hp; }
export function sourceFromDamage(options) {
  const message=options?.originatingMessage;
  const resolve=uuid=>uuid&&typeof fromUuidSync==="function"?fromUuidSync(uuid):null;
  return {message,actor:message?.getAssociatedActor?.()??resolve(options?.[ID]?.sourceUuid),item:message?.getAssociatedItem?.()??resolve(options?.[ID]?.itemUuid)};
}
