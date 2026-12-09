import {ID,level,faces,has,enabled,spectralDuration,conditionalPhysicalResistance,sourceFromDamage} from "./rules.mjs";

export const effectData = (name,key,changes=[],extra={}) => ({name,img:"icons/magic/death/undead-ghost-scream-teal.webp",transfer:false,disabled:false,changes,flags:{[ID]:{key}},...extra});
export const change = (key,value,mode=2) => ({key,value:String(value),mode,priority:20});
export const ownEffects = (actor,key,{includeDisabled=false}={}) => [...actor.effects].filter(e=>e.getFlag(ID,"key")===key&&(includeDisabled||(!e.disabled&&!e.isSuppressed)));
export const riteFormula = actor => level(actor)>=20?`{1d${faces(actor)},1d${faces(actor)}}kh1`:`1d${faces(actor)}`;
export function durationData(actor,seconds,{currentTurn=false,nextTurn=false}={}) {
  const combat=game.combat;
  const expiry={seconds:seconds??null,worldTime:game.time.worldTime,sourceUuid:actor.uuid};
  if(currentTurn||nextTurn){
    expiry.kind=currentTurn?"current-turn":"next-turn";
    expiry.combatId=combat?.id??null;expiry.round=combat?.round??0;expiry.turn=combat?.turn??0;
    expiry.sourceTurn=combat?.combatant?.actor?.uuid===actor.uuid;
    if(!combat) {expiry.seconds=6;expiry.kind="seconds";}
  }else expiry.kind=seconds===null?"indefinite":"seconds";
  return expiry;
}

export function createEffects(api) {
  async function remove(actor,key) {const ids=ownEffects(actor,key,{includeDisabled:true}).map(e=>e.id);if(ids.length)await actor.deleteEmbeddedDocuments("ActiveEffect",ids);}
  async function put(actor,key,name,changes=[],extra={}) {
    const data=effectData(name,key,changes,extra),sourceUuid=extra.flags?.[ID]?.sourceUuid;
    const old=ownEffects(actor,key,{includeDisabled:true}).filter(e=>!sourceUuid||e.getFlag(ID,"sourceUuid")===sourceUuid);
    if(old.length){await old[0].update(data);if(old.length>1)await actor.deleteEmbeddedDocuments("ActiveEffect",old.slice(1).map(e=>e.id));return old[0];}
    return (await actor.createEmbeddedDocuments("ActiveEffect",[data]))[0];
  }
  async function spectral(actor,end=false) {
    if(end||ownEffects(actor,"spectral").length){await remove(actor,"spectral");await api.chat(actor,"Spectral State ended.");return;}
    if(level(actor)<3)throw new Error("Spectral Nature requires Blood Hunter level 3.");
    await api.resources.pay(actor,actor.items.find(i=>i.name==="Spectral Nature"));
    const duration=spectralDuration(level(actor));
    const expiry=durationData(actor,duration.seconds??null,{currentTurn:duration.kind==="current-turn"});
    await put(actor,"spectral","Spectral State",[],{flags:{[ID]:{key:"spectral",expiry}}});
    await refresh(actor);
    await api.chat(actor,"Spectral State active. Conditional physical resistance is applied by this module. Movement through creatures/objects is difficult terrain; the GM adjudicates occupied spaces and shunting.");
  }
  async function refresh(actor) {
    if(!enabled(actor))return;
    const spectralActive=ownEffects(actor,"spectral").length>0;
    if(spectralActive&&level(actor)>=18){
      const walk=Number(actor.system.attributes.movement.walk??0);
      await put(actor,"spectral-flight","Spectral Mastery — Flight",[change("system.attributes.movement.fly",walk,4),change("system.attributes.movement.hover",true,5)]);
    }else await remove(actor,"spectral-flight");
    const weapons=actor.items.filter(i=>i.type==="weapon"&&i.system.equipped);
    const armored=actor.items.some(i=>i.type==="equipment"&&i.system.equipped&&["medium","heavy","shield"].includes(i.system.type?.value));
    if(has(actor,"Featherweight Fighting")&&!armored&&weapons.every(w=>w.system.properties?.has("lgt")))await put(actor,"featherweight-speed","Featherweight Fighting — Speed",[change("system.attributes.movement.walk",10)]);
    else await remove(actor,"featherweight-speed");
    for(const weapon of actor.items.filter(i=>i.type==="weapon")){
      if(has(actor,"Hurler")&&weapon.system.properties?.has("thr"))await put(weapon,"hurler-range","Hurler — Thrown Range",[change("system.range.value",2,1),change("system.range.long",2,1)],{type:"enchantment",flags:{dnd5e:{type:"enchantment"},[ID]:{key:"hurler-range"}}});
      else await remove(weapon,"hurler-range");
    }
    const radiantWeapons=actor.items.filter(w=>w.type==="weapon"&&[...w.effects].some(e=>!e.disabled&&e.getFlag(ID,"offering")==="radiant"&&!expired(e)));
    const radiant=radiantWeapons.length>0,carriedLight=radiantWeapons.some(w=>w.system.equipped);
    if(radiant)await put(actor,"dawn-resistance","Warrior of the Dawn — Necrotic Resistance",[change("system.traits.dr.value","necrotic")]);
    else await remove(actor,"dawn-resistance");
    // An independently flagged token effect preserves each token's existing light.
    for(const token of actor.getActiveTokens(false,true)){
      const stored=token.getFlag(ID,"dawnLight");
      if(carriedLight&&!stored){
        const before={bright:token.light.bright,dim:token.light.dim};
        const after={bright:Math.max(30,before.bright),dim:Math.max(before.dim,30)};
        await token.update({"light.bright":after.bright,"light.dim":after.dim,[`flags.${ID}.dawnLight`]:{before,after}});
      }else if(!carriedLight&&stored){
        const update={[`flags.${ID}.-=dawnLight`]:null};
        if(token.light.bright===stored.after.bright)update["light.bright"]=stored.before.bright;
        if(token.light.dim===stored.after.dim)update["light.dim"]=stored.before.dim;
        await token.update(update);
      }
    }
  }
  function expired(effect) {
    const expiry=effect.getFlag(ID,"expiry");return expiry?.seconds!=null&&game.time.worldTime>=expiry.worldTime+expiry.seconds;
  }
  async function offering(actor,end=false) {
    const weapons=actor.items.filter(i=>i.type==="weapon"&&i.system.equipped);
    const chosen=await api.choose({title:end?"End Crimson Offering":"Crimson Offering — wielded weapon",options:weapons.map(w=>({value:w.id,label:w.name}))});
    if(chosen===null)return;
    const weapon=actor.items.get(chosen);if(!weapon)throw new Error("Choose an equipped weapon.");
    if(end){const ids=[...weapon.effects].filter(e=>e.getFlag(ID,"offering")).map(e=>e.id);if(ids.length)await weapon.deleteEmbeddedDocuments("ActiveEffect",ids);await refresh(actor);return;}
    if([...weapon.effects].some(e=>!e.disabled&&/^Crimson Offering\b/i.test(e.name)&&!e.getFlag(ID,"offering")))throw new Error("This weapon still has a previous Crimson Offering enchantment. End that existing enchantment before applying the upgraded Offering, to avoid duplicate damage.");
    const types=["acid","cold","fire","lightning","poison",...(level(actor)>=3?["radiant"]:[]),...(level(actor)>=11?["necrotic","psychic","thunder"]:[])];
    const type=await api.choose({title:"Crimson Offering — damage type",options:types.map(t=>({value:t,label:t}))});if(type===null)return;
    await api.resources.pay(actor,actor.items.find(i=>i.name==="Crimson Offering"));
    const ids=[...weapon.effects].filter(e=>e.getFlag(ID,"offering")).map(e=>e.id);if(ids.length)await weapon.deleteEmbeddedDocuments("ActiveEffect",ids);
    const part={number:1,denomination:faces(actor),bonus:"",types:[type],custom:{enabled:true,formula:riteFormula(actor)},scaling:{mode:""}};
    await weapon.createEmbeddedDocuments("ActiveEffect",[{
      name:`Crimson Offering (${type})`,img:"icons/magic/fire/dagger-rune-enchant-flame-strong-red.webp",type:"enchantment",transfer:false,
      origin:actor.items.find(i=>i.name==="Crimson Offering")?.uuid,
      changes:[change("system.damage.parts",JSON.stringify(part))],
      flags:{dnd5e:{type:"enchantment"},[ID]:{offering:type,casterUuid:actor.uuid,expiry:durationData(actor,3600)}}
    }]);
    await refresh(actor);await api.chat(actor,`${weapon.name}: Crimson Offering (${type}) for 1 hour. Reapplying replaces this module's previous Offering on this weapon.`);
  }
  function preDamage(actor,damages,options) {
    const midi=api.midiContext?.(actor,options);if(midi)options[ID]={...midi,...options[ID]};
    const activity=options.originatingMessage?.getAssociatedActivity?.();
    const associated=sourceFromDamage(options);
    const attack=activity?.type==="attack"||(!activity&&associated.item?.type==="weapon");
    options[ID]={...options[ID],attack:options[ID]?.attack??attack};
    const exposure=ownEffects(actor,"rite-exposure")[0];
    if(exposure){
      if(options.ignore!==true){options.ignore??={};options.ignore.resistance=true;options.downgrade=true;}
    }
    for(const effect of ownEffects(actor,"rite-revelation")){
      const altered=effect.getFlag(ID,"revelation");if(!altered||options.ignore===true)continue;
      options.ignore??={};
      if(altered.trait==="di"){
        if(options.downgrade!==true){const set=new Set(options.downgrade??[]);set.add(altered.type);options.downgrade=set;}
      }else{
        if(options.ignore.resistance!==true){const set=new Set(options.ignore.resistance??[]);set.add(altered.type);options.ignore.resistance=set;}
      }
    }
    const bond=ownEffects(actor,"rite-bonding")[0];
    if(bond){
      const source=fromUuidSync(bond.getFlag(ID,"sourceUuid"));
      if(source&&api.distance(source,actor)<=60)options[ID]={...options[ID],bondResistance:true};
    }
  }
  function calculate(actor,damages,options) {
    const spectralActive=enabled(actor)&&ownEffects(actor,"spectral").length>0;
    for(const damage of damages){
      if(damage.value<=0||damage.active?.type?.resistance||damage.active?.all?.resistance)continue;
      if(options.ignore===true||options.ignore?.resistance===true)continue;
      if(options.ignore?.resistance?.has?.(damage.type)||options.ignore?.resistance?.has?.("ALL"))continue;
      if((spectralActive&&options[ID]?.attack&&conditionalPhysicalResistance(damage))||options[ID]?.bondResistance){
        const old=damage.value;damage.value=Math.trunc(damage.value/2);damages.amount-=old-damage.value;
        damage.active??={};damage.active.type??={};damage.active.type.resistance=true;
        damage.active.multiplier=(damage.active.multiplier??1)/2;
      }
    }
    const threshold=actor.system.attributes.hp.dt;
    if(threshold&&damages.amount>0&&damages.amount<threshold&&!options.ignore?.threshold&&options.ignore!==true){damages.amount=0;for(const d of damages)d.value=0;}
  }
  let ticking=null;
  function tick(){return ticking??=tickInner().finally(()=>{ticking=null;});}
  async function tickInner() {
    for(const actor of api.actors()){
      for(const effect of [...actor.effects]){
        if(effect.getFlag(ID,"expiry")&&expired(effect)){
          if(effect.getFlag(ID,"rite")==="Rite of Aggression"){
            const source=await fromUuid(effect.getFlag(ID,"sourceUuid"));
            if(source&&!await api.rites.save(actor,"con",source))await api.rites.exhaust(actor);
          }
          await effect.delete();
        }
        if(effect.getFlag(ID,"key")==="rite-bonding"){
          const source=await fromUuid(effect.getFlag(ID,"sourceUuid"));if(!source)continue;
          const empowered=effect.getFlag(ID,"empowered"),limit=empowered?5280:60,grace=empowered?3600:60;
          if(api.distance(source,actor)>limit){const since=effect.getFlag(ID,"separatedAt");if(since==null)await effect.setFlag(ID,"separatedAt",game.time.worldTime);else if(game.time.worldTime-since>grace)await effect.delete();}
          else if(effect.getFlag(ID,"separatedAt")!=null)await effect.setFlag(ID,"separatedAt",null);
        }
      }
      for(const weapon of actor.items.filter(i=>i.type==="weapon"))for(const effect of [...weapon.effects])if(effect.getFlag(ID,"offering")&&expired(effect))await effect.delete();
      if(enabled(actor))await refresh(actor);
    }
  }
  async function turnEnd(actor,combat,previous) {
    for(const target of api.actors())for(const effect of [...target.effects]){
      const anxiety=effect.getFlag(ID,"anxietyExpiry");
      if(anxiety?.combatId===combat.id&&anxiety.sourceUuid===actor?.uuid){
        const same=anxiety.round===previous.round&&anxiety.turn===previous.turn;
        if(!same||!anxiety.sourceTurn)await effect.setFlag(ID,"anxietyPenalty",false);
      }
      const expiry=effect.getFlag(ID,"expiry");
      if(!expiry||expiry.combatId!==combat.id||expiry.sourceUuid!==actor?.uuid)continue;
      const sameStart=expiry.round===previous.round&&expiry.turn===previous.turn;
      if(expiry.kind==="current-turn"||(expiry.kind==="next-turn"&&(!sameStart||!expiry.sourceTurn)))await effect.delete();
    }
  }
  return {put,remove,spectral,offering,refresh,expired,preDamage,calculate,tick,turnEnd};
}
