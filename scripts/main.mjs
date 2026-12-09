import {ID,VERSION,level,faces,dc,enabled,has,item,sourceFromDamage,turnStamp} from "./rules.mjs";
import {createResources} from "./resources.mjs";
import {createEffects,ownEffects,change,riteFormula,durationData} from "./effects.mjs";
import {createRites,RITES} from "./rites.mjs";
import {createConfiguration} from "./configure.mjs";
import {createMidiBridge} from "./midi-bridge.mjs";

const queues=new Map(),busySacrifice=new Set();
const escape=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const primaryGM=()=>game.users.find(u=>u.active&&u.isGM);
const isGM=()=>primaryGM()?.id===game.user.id;
const compatible=()=>Number(game.release.generation)===13&&game.system.id==="dnd5e"&&game.system.version==="5.3.3";
const actors=()=>[...new Map([...game.actors,...(canvas?.scene?.tokens??[])].map(a=>a.actor??a).filter(a=>a?.documentName==="Actor").map(a=>[a.uuid,a])).values()];
const error=err=>{console.error(`${ID} |`,err);ui.notifications.error(err.message??String(err));};
const queue=(actor,fn)=>{const previous=queues.get(actor.uuid)??Promise.resolve();const next=previous.catch(()=>{}).then(fn);queues.set(actor.uuid,next);void next.finally(()=>{if(queues.get(actor.uuid)===next)queues.delete(actor.uuid);}).catch(()=>{});return next;};
async function choose({title,options,content=""}) {
  if(!options?.length)throw new Error(`${title}: no valid options are available.`);
  return new Promise(resolve=>new Dialog({title,content:`${content}<form><select name="choice" style="width:100%">${options.map(o=>`<option value="${escape(o.value)}">${escape(o.label)}</option>`).join("")}</select></form>`,buttons:{ok:{label:"Continue",callback:html=>resolve(html.find('[name="choice"]').val())},cancel:{label:"Cancel",callback:()=>resolve(null)}},default:"ok",close:()=>resolve(null)}).render(true));
}
async function confirm({title,content}) {return Dialog.confirm({title,content:`<p>${content}</p>`,defaultYes:false});}
async function chat(actor,text,{gm=false}={}) {return ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:`<div class="llabh-automation"><b>${escape(actor.name)} — Blood Hunter</b><p>${escape(text)}</p></div>`,...(gm?{whisper:ChatMessage.getWhisperRecipients("GM").map(u=>u.id)}:{})});}
function token(actor){return actor.getActiveTokens()[0]??null;}
function distance(a,b){
  const t1=token(a),t2=token(b);if(a.uuid===b.uuid)return 0;
  if(!t1||!t2)return Infinity;
  const size=canvas.dimensions.size,units=canvas.scene.grid.distance;
  const measured=canvas.grid.measurePath([t1.center,t2.center]).distance;
  const extraRadius=(Math.max(t1.w,t1.h)+Math.max(t2.w,t2.h)-2*size)/size*units/2;
  const dz=Math.abs((t1.document.elevation??0)-(t2.document.elevation??0));
  const conversion=/^(m|meters|metres|metros)$/i.test(canvas.scene.grid.units)?3.280839895:1;
  return Math.max(0,measured-extraRadius,dz)*conversion;
}
const api={ID,VERSION,escape,choose,confirm,chat,compatible,actors,distance,queue};
api.resources=createResources(api);api.effects=createEffects(api);api.rites=createRites(api);api.configuration=createConfiguration(api);
api.configureActor=actor=>api.configuration.configure(actor);

async function insight(actor,target,{automatic=false,three=false}={}){
  if(distance(actor,target)>30)throw new Error("Sinister Insight requires a visible target within 30 feet.");
  const failed=actor.getFlag(ID,"insightFailures")??{};
  if(failed[target.uuid]&&!automatic)throw new Error("Sinister Insight failed on this creature. Retry after a Long Rest or after damaging it with a weapon attack/Blood Rite.");
  const type=String(target.system.details.type?.value??target.system.details.type??"").toLowerCase();
  const skill=["aberration","dragon","monstrosity"].includes(type)?"arc":["beast","elemental","ooze","plant"].includes(type)?"nat":["celestial","fey","fiend","undead"].includes(type)?"rel":null;
  if(!skill&&!automatic)throw new Error("The target's creature type is not on the Sinister Insight table.");
  if(!automatic){
    const extra=type==="undead"&&level(actor)>=3?await api.resources.rollRite(actor):0;
    const advantage=ownEffects(target,"brand").some(e=>e.getFlag(ID,"sourceUuid")===actor.uuid);
    const rolls=await actor.rollSkill({skill,ability:"wis",advantage},{configure:true});if(!rolls?.length)return;
    if(Number(rolls[0].total)+extra<8+Number(target.system.details.cr??0)){failed[target.uuid]=true;await actor.setFlag(ID,"insightFailures",failed);await chat(actor,"Sinister Insight failed. A retry on this target is locked until a Long Rest or qualifying damage.");return;}
  }
  const fields=["Armor Class","Highest Ability Score","Lowest Ability Score","All Special Senses","Resistances / Immunities / Vulnerabilities","One Trait or Action"];
  for(let n=0;n<(three?3:1);n++){
    const selection=await choose({title:"Sinister Insight — reveal one characteristic",options:fields.map(x=>({value:x,label:x}))});if(selection===null)return;
    let answer;
    if(selection==="Armor Class")answer=`AC ${target.system.attributes.ac.value}`;
    else if(selection.includes("Ability Score")){
      const values=Object.entries(target.system.abilities),best=Math[selection.startsWith("Highest")?"max":"min"](...values.map(([,v])=>v.value));
      answer=values.filter(([,v])=>v.value===best).map(([a,v])=>`${a.toUpperCase()} ${v.value}`).join(", ");
    }else if(selection==="All Special Senses")answer=JSON.stringify(target.system.attributes.senses);
    else if(selection.startsWith("Resistances"))answer=["dr","di","dv"].map(k=>`${k.toUpperCase()}: ${[...target.system.traits[k].value].join(", ")}; ${target.system.traits[k].custom??""}`).join(" | ");
    else {await chat(actor,`Sinister Insight on ${target.name}: the GM reveals one applicable Trait or Action, or another characteristic if this choice does not apply.`);continue;}
    // Only the characteristic legally earned is posted, not a whole NPC stat block.
    await chat(actor,`Sinister Insight — ${target.name}: ${answer}`);
  }
}
api.insight=insight;

async function placeBrand(actor,target){
  if(level(actor)<6)throw new Error("Crimson Brand requires Blood Hunter level 6.");
  const hit=actor.getFlag(ID,"offeringHits")?.[target.uuid];
  if(!hit||game.time.worldTime-hit.time>12){
    if(!await confirm({title:"Crimson Brand — qualifying hit",content:`The native damage hook has not recorded a recent Offering hit on ${escape(target.name)}. Has this creature just taken damage from your Crimson Offering weapon?`}))return;
  }
  await api.resources.pay(actor,item(actor,"Crimson Brand"));
  for(const a of actors())for(const e of ownEffects(a,"brand"))if(e.getFlag(ID,"sourceUuid")===actor.uuid)await e.delete();
  await api.effects.put(target,"brand",`Crimson Brand — ${actor.name}`,[],{origin:actor.uuid,flags:{[ID]:{key:"brand",sourceUuid:actor.uuid}}});
  await actor.setFlag(ID,"brandTarget",target.uuid);await chat(actor,`${target.name} bears your Crimson Brand. Retaliation uses native attributed damage; tracking and teleport checks are available on the feature activities.`);
}
async function anchor(actor,target){
  if(level(actor)<14)throw new Error("Crimson Anchor requires Blood Hunter level 14.");
  if(!target)throw new Error("No branded target was found.");
  if(!ownEffects(target,"brand").some(e=>e.getFlag(ID,"sourceUuid")===actor.uuid))throw new Error("This creature does not bear your Brand.");
  const saved=await api.rites.save(target,"cha",actor);
  if(!saved)await api.rites.damage(actor,target,4,"necrotic",{bloodRite:false});
  await chat(actor,`${target.name}: ${saved?"teleportation/magical movement can proceed":"teleportation/magical movement fails"}. Resolve only the pending magical movement; ordinary movement is unaffected.`);return saved;
}
async function locate(actor){
  const uuid=actor.getFlag(ID,"brandTarget"),target=uuid?await fromUuid(uuid):null;
  if(!target||!ownEffects(target,"brand").some(e=>e.getFlag(ID,"sourceUuid")===actor.uuid))throw new Error("No active Crimson Brand.");
  if(!token(actor)||!token(target))return chat(actor,"The GM tells you the exact direction to your branded creature on the same plane, or that it is on another plane. Off-scene placement and planar travel are not inferred from missing tokens.");
  const dx=token(target).center.x-token(actor).center.x,dy=token(target).center.y-token(actor).center.y;
  const angle=(Math.atan2(dx,-dy)*180/Math.PI+360)%360;
  await chat(actor,`Crimson Brand direction on this scene: ${angle.toFixed(1)}° clockwise from map north. Map orientation and planes are adjudicated by the GM.`);
}
async function exorcist(actor,target){
  if(level(actor)<13||distance(actor,target)>30)throw new Error("Warrior Exorcist requires level 13 and a willing target within 30 feet that can hear you.");
  const choices=[...target.effects].filter(e=>e.statuses.has("charmed")||e.statuses.has("frightened")||e.getFlag(ID,"magicalControl"));
  const selected=await choose({title:"Warrior Exorcist — end one effect (mark other magical control with the module flag)",options:choices.map(e=>({value:e.id,label:e.name}))});if(selected===null)return;
  const effect=target.effects.get(selected),origin=effect.origin?await fromUuid(effect.origin):null,controller=origin?.actor??origin?.parent?.actor??(origin?.documentName==="Actor"?origin:null);
  await api.resources.pay(actor,item(actor,"Warrior Exorcist"));await effect.delete();
  if(controller&&distance(actor,controller)<=30){const saved=await api.rites.save(controller,"wis",actor);await api.rites.damage(actor,controller,4,"radiant",{half:saved,bloodRite:false});}
  else await chat(actor,"One effect ended. If its source is within 30 feet but its Actor cannot be resolved from the effect origin, the GM resolves that source's Wisdom save and four Rite Dice of radiant damage (half on success).");
}
async function panel(actor,targets){
  const options=[{value:"die",label:"Roll a Rite Die / situational bonus"},{value:"repeat",label:"Repeat a conditional Rite saving throw"},{value:"locate",label:"Locate the branded creature"},{value:"anchor",label:"Resolve branded teleportation"},{value:"shunt",label:"Apply spectral shunting damage"},{value:"offering-end",label:"End an Offering"},{value:"spectral-end",label:"End Spectral State"}];
  const action=await choose({title:"Blood Hunter Automation",options});if(action!==null)return perform(actor,action,null,targets);
}
async function perform(actor,action,feature,targets){
  if(!compatible()||!enabled(actor))throw new Error("Configure an eligible Salt & Iron character in Foundry v13 / dnd5e 5.3.3 first.");
  const binding=actor.getFlag(ID,"binding");if(binding&&(binding.worldId!==game.world.id||binding.host!==location.host))throw new Error("This actor was configured for a different server/world. Run the configuration macro in this campaign first.");
  switch(action){
    case "die":return api.resources.rollRite(actor);
    case "passive":return chat(actor,"Dark Augmentation and Hardened Soul bonuses are included in native eligible rolls. Vital Control prompts when a sacrifice is required. Sanguine Mastery rolls two dice and offers a choice for module-managed Rite Dice; inline/native passive and weapon formulas default to the higher result. Use the Rite Die helper if choosing the lower result matters.");
    case "identify":return chat(actor,"Grim Psychometry: cast Identify as a ritual using alchemist's supplies in place of its material components. The GM also reveals whether the object is cursed and the nature of its curse.");
    case "legend":if(level(actor)<9)throw new Error("Improved Psychometry requires level 9.");await api.resources.sacrifice(actor,{reason:"Improved Psychometry — Legend Lore"});return chat(actor,"Improved Psychometry: cast Legend Lore on a touched creature/object or your location. Alchemist's supplies replace material components; the Vital Sacrifice replaces the spell slot. Evil, violent, or cursed history can replace legendary importance.");
    case "sacrifice":if(level(actor)<2)throw new Error("Vital Sacrifice requires level 2.");return api.resources.sacrifice(actor);
    case "offering":if(level(actor)<2)throw new Error("Crimson Offering requires level 2.");return api.effects.offering(actor);
    case "offering-end":return api.effects.offering(actor,true);
    case "spectral":return api.effects.spectral(actor);
    case "spectral-end":return api.effects.remove(actor,"spectral").then(()=>api.effects.refresh(actor));
    case "brand":requireTarget(targets);return placeBrand(actor,targets[0]);
    case "anchor":return anchor(actor,targets[0]??await fromUuid(actor.getFlag(ID,"brandTarget")??""));
    case "locate":return locate(actor);
    case "insight":requireTarget(targets);return insight(actor,targets[0]);
    case "exorcist":requireTarget(targets);return exorcist(actor,targets[0]);
    case "specialist":return api.configuration.specialist(actor);
    case "rite":if(!feature||!RITES[feature.name.replace(/^Rite of /,"")])throw new Error("Use a known Blood Rite feature.");return api.rites.invoke(actor,feature,targets);
    case "repeat":requireTarget(targets);return api.rites.repeat(actor,targets[0]);
    case "shunt":{
      const feet=await choose({title:"Spectral shunting distance — nearest unoccupied space",options:Array.from({length:20},(_,i)=>({value:String((i+1)*5),label:`${(i+1)*5} feet`}))});if(feet===null)return;
      const roll=await new Roll(`${Number(feet)/5}d10`).evaluate();await roll.toMessage({speaker:ChatMessage.getSpeaker({actor}),flavor:"Spectral shunting — force damage"});return actor.applyDamage([{value:roll.total,type:"force",properties:new Set()}]);
    }
    case "panel":return panel(actor,targets);
    default:throw new Error("Unknown automation action.");
  }
}
function requireTarget(targets){if(targets.length!==1)throw new Error("Target exactly one creature before using this activity.");}

async function use(actor,action,feature=null,targets=[...game.user.targets].map(t=>t.actor).filter(Boolean)){
  if(!actor.isOwner)throw new Error("You must own the Blood Hunter.");
  if(primaryGM()&&!game.user.isGM){
    const requestId=foundry.utils.randomID();
    game.socket.emit(`module.${ID}`,{kind:"request",requestId,userId:game.user.id,actorUuid:actor.uuid,featureId:feature?.id??null,action,targets:targets.map(a=>a.uuid)});
    ui.notifications.info("Blood Hunter request sent to the active GM. The GM resolves choices and effects.");return;
  }
  if(!game.user.isGM&&targets.some(t=>!t.isOwner))throw new Error("An active GM is required to automate effects on creatures you do not own.");
  return queue(actor,()=>perform(actor,action,feature,targets));
}
api.use=use;

async function nativeDamage(target,amount,options={}) {
  if(amount<=0||options[ID]?.reflected)return;
  const associated=sourceFromDamage(options),source=associated.actor??(options[ID]?.sourceUuid?await fromUuid(options[ID].sourceUuid):null);
  const stamp=turnStamp(game.combat);
  if(source?.isOwner){await source.setFlag(ID,"damagedThisTurn",stamp);}
  if(enabled(source)){
    const recent=source.getFlag(ID,"recentDamage")??{};recent[target.uuid]={combatId:game.combat?.id,round:game.combat?.round??0,turn:game.combat?.turn??0,epoch:source.getFlag(ID,"hunterTurnEpoch")??0,time:game.time.worldTime};
    await source.setFlag(ID,"recentDamage",recent);
    if(associated.item?.type==="weapon"||options[ID]?.rite){const failures=source.getFlag(ID,"insightFailures")??{};if(failures[target.uuid]){delete failures[target.uuid];await source.setFlag(ID,"insightFailures",failures);}}
    if(associated.item?.effects?.some(e=>e.getFlag(ID,"offering")&&!e.disabled)){
      const hits=source.getFlag(ID,"offeringHits")??{};hits[target.uuid]={time:game.time.worldTime};await source.setFlag(ID,"offeringHits",hits);
    }
  }
  for(const branded of source?ownEffects(source,"brand"):[]){
    const hunter=await fromUuid(branded.getFlag(ID,"sourceUuid"));if(!hunter||!enabled(hunter))continue;
    if(target.uuid!==hunter.uuid){
      if(distance(hunter,target)>15)continue;
      const ownToken=token(hunter),friendToken=token(target);
      const friendly=ownToken&&friendToken&&ownToken.document.disposition===friendToken.document.disposition&&friendToken.document.disposition!==0;
      if(!friendly&&!await confirm({title:"Crimson Brand",content:`Is ${escape(target.name)} friendly to ${escape(hunter.name)}? The creature is within 15 feet.`}))continue;
    }
    await api.rites.damage(hunter,source,level(hunter)>=14?2:1,"necrotic",{bloodRite:false});
  }
  const bond=ownEffects(target,"rite-bonding")[0];
  if(bond){const hunter=await fromUuid(bond.getFlag(ID,"sourceUuid"));if(hunter&&distance(hunter,target)<=60)await hunter.applyDamage([{value:amount,type:"none"}],{ignore:true,[ID]:{reflected:true}});}
  for(const effect of ownEffects(target,"rite-dread"))if(effect.getFlag(ID,"empowered")&&target.system.attributes.hp.value>0){
    const hunter=await fromUuid(effect.getFlag(ID,"sourceUuid"));
    if(hunter&&await confirm({title:"Empowered Dread",content:`${escape(target.name)} took damage. Repeat the Wisdom saving throw?`})&&await api.rites.save(target,"wis",hunter))await effect.delete();
  }
  if(target.system.attributes.hp.value===0){
    for(const e of [...target.effects])if(["rite-beast","rite-thralldom","rite-bonding"].includes(e.getFlag(ID,"key")))await e.delete();
    for(const a of actors())for(const e of ownEffects(a,"rite-bonding"))if(e.getFlag(ID,"sourceUuid")===target.uuid)await e.delete();
  }
  if(target.statuses.has("dead"))for(const e of ownEffects(target,"brand"))await e.delete();
}

function actorSubject(config){const s=config.subject;return s?.documentName==="Actor"?s:s?.actor??s?.item?.actor;}
function addPart(roll,formula,label){roll.parts??=[];const token=`[LLABH:${label}]`;roll.parts=roll.parts.filter(p=>!String(p).includes(token));roll.parts.push(`${formula}${token}`);}
function passiveRoll(kind,config,roll){
  const actor=actorSubject(config);if(!actor)return;
  const ability=config.ability??roll.data?.ability;
  if(enabled(actor)){
    if(level(actor)>=10&&["str","dex","con"].includes(ability))addPart(roll,riteFormula(actor),"DarkAugmentation");
    if(kind==="save"&&level(actor)>=15&&["int","wis","cha"].includes(ability))addPart(roll,riteFormula(actor),"HardenedSoul");
  }
  if(kind==="save"&&["int","wis","cha"].includes(ability)){
    const anxiety=ownEffects(actor,"rite-anxiety").find(e=>e.getFlag(ID,"anxietyPenalty"));
    if(anxiety){const source=fromUuidSync(anxiety.getFlag(ID,"sourceUuid"));if(source)addPart(roll,`-(${riteFormula(source)})`,"Anxiety");}
  }
}
function attackRoll(config,roll){
  const activity=config.subject,actor=activity?.actor,weapon=activity?.item;if(!actor||!weapon)return;
  const ranged=activity.attack?.type?.value==="ranged"||activity.system?.attack?.type?.value==="ranged"||config.attackMode==="ranged";
  if(enabled(actor)&&weapon.type==="weapon"){
    if(has(actor,"Archery")&&ranged)addPart(roll,"1","Archery");
    const equipped=actor.items.filter(i=>i.type==="weapon"&&i.system.equipped),shield=actor.items.some(i=>i.type==="equipment"&&i.system.equipped&&i.system.type?.value==="shield");
    if(has(actor,"Versatile Fighting")&&equipped.length===1&&!shield&&weapon.system.properties?.has("ver"))addPart(roll,"1","Versatile");
  }
  for(const e of ownEffects(actor,"rite-blindness")){const source=fromUuidSync(e.getFlag(ID,"sourceUuid"));if(source)addPart(roll,`-(${riteFormula(source)})`,"Blindness");}
  const target=[...game.user.targets][0]?.actor;
  for(const e of target?ownEffects(target,"rite-marking"):[]){if(e.getFlag(ID,"sourceUuid")!==actor.uuid)continue;roll.options.advantage=true;if(e.getFlag(ID,"empowered")&&weapon.type==="weapon")addPart(roll,riteFormula(actor),"Marking");}
}
function damageRoll(config,roll,index){
  const activity=config.subject,actor=activity?.actor,weapon=activity?.item;if(!enabled(actor)||weapon?.type!=="weapon")return;
  const weapons=actor.items.filter(i=>i.type==="weapon"&&i.system.equipped),shield=actor.items.some(i=>i.type==="equipment"&&i.system.equipped&&i.system.type?.value==="shield");
  const ranged=activity.attack?.type?.value==="ranged"||config.attackMode==="ranged";
  if(index===0&&has(actor,"Balanced Fighting")&&!ranged&&weapons.length===1&&!weapon.system.properties?.has("two")&&config.attackMode!=="twoHanded")addPart(roll,"2","Balanced");
  if(index===0&&has(actor,"Polearm Fighting")&&weapons.length===1&&!shield&&/glaive|halberd|pike|quarterstaff|spear/i.test(weapon.name))addPart(roll,"1","Polearm");
  const lightOnly=weapons.every(i=>i.system.properties?.has("lgt")),armored=actor.items.some(i=>i.type==="equipment"&&i.system.equipped&&["medium","heavy","shield"].includes(i.system.type?.value));
  if(index===0&&has(actor,"Featherweight Fighting")&&lightOnly&&!armored&&(weapon.system.properties?.has("lgt")||weapon.system.type?.value==="natural"))addPart(roll,"1","Featherweight");
  if(has(actor,"Great Weapon Fighting")&&weapon.system.properties?.has("hvy")&&!ranged)roll.parts=roll.parts.map(p=>String(p).replace(/\b(\d*)d(\d+)(?!\d|min)/g,(all,n,d)=>`${n||1}d${d}min${Math.floor(Number(d)/2)}`));
  if(index===0&&has(actor,"Dual Wielding")&&config.attackMode?.endsWith("offhand")&&!roll.parts.some(p=>p.includes("@mod")))addPart(roll,String(Math.max(0,roll.data?.mod??actor.system.abilities[activity.ability]?.mod??0)),"DualWielding");
}

function installHooks(){
  Hooks.on("dnd5e.preUseActivity",activity=>{
    if(activity.activation?.type==="reaction"&&[...(activity.actor?.effects??[])].some(e=>!e.disabled&&e.getFlag(ID,"noReactions"))){ui.notifications.warn("A Blood Rite prevents this creature from taking reactions.");return false;}
    const action=activity.item?.getFlag(ID,"actions")?.[activity.id];if(!action)return;
    if(!activity.actor){ui.notifications.warn("Use this Blood Hunter feature from a character sheet.");return false;}
    void use(activity.actor,action,activity.item).catch(error);return false;
  });
  Hooks.on("dnd5e.preRestCompleted",api.resources.preRest);
  Hooks.on("dnd5e.preLongRest",(actor,config)=>{if(enabled(actor)&&level(actor)>=18&&(config.duration??480)>=480)config.duration=360;});
  Hooks.on("dnd5e.restCompleted",(actor,result)=>{
    if(!enabled(actor)||!(result.longRest||result.type==="long")||!actor.isOwner)return;
    void queue(actor,async()=>{
      for(const target of actors())for(const e of [...target.effects])if(e.getFlag(ID,"sourceUuid")===actor.uuid&&e.getFlag(ID,"untilLongRest")&&target.isOwner)await e.delete();
      if(!game.user.isGM&&primaryGM())game.socket.emit(`module.${ID}`,{kind:"longRest",userId:game.user.id,actorUuid:actor.uuid});
      if(level(actor)>=7)await api.configuration.specialist(actor);
    }).catch(error);
  });
  Hooks.on("dnd5e.preCalculateDamage",api.effects.preDamage);
  Hooks.on("dnd5e.calculateDamage",api.effects.calculate);
  Hooks.on("dnd5e.applyDamage",(target,amount,options)=>{
    if(game.user.isGM)void queue(target,()=>nativeDamage(target,amount,options)).catch(error);
    else if(primaryGM()&&amount>0){
      const message=options?.originatingMessage;if(message)game.socket.emit(`module.${ID}`,{kind:"damage",userId:game.user.id,targetUuid:target.uuid,messageId:message.id,amount});
    }else if(!primaryGM()&&target.isOwner)void nativeDamage(target,amount,options).catch(error);
  });
  Hooks.on("dnd5e.preApplyDamage",(actor,amount,updates,options)=>{
    if(!enabled(actor)||level(actor)<18||options[ID]?.offeringResolved||amount<=0||updates["system.attributes.hp.value"]!==0||actor.system.attributes.hp.value<=0||busySacrifice.has(actor.uuid))return;
    const hp=actor.system.attributes.hp,maximum=hp.effectiveMax??hp.max+hp.tempmax;
    if(amount-(hp.temp??0)-hp.value>=maximum)return; // Outright death is ineligible.
    busySacrifice.add(actor.uuid);
    void queue(actor,async()=>{
      try{
        const accept=await confirm({title:"Sacrificial Offering",content:"Make a special Vital Sacrifice to fall to 1 HP instead of 0? Only maximum HP is reduced."});
        if(accept){
          const plan=await api.resources.prepareSacrifice(actor,{maxOnly:true,reason:"Sacrificial Offering"});
          if(plan.effectiveMax<1)throw new Error("The sacrifice would leave maximum HP at 0. It cannot preserve 1 HP.");
          plan.updates["system.attributes.hp.temp"]=updates["system.attributes.hp.temp"];
          await api.resources.commit(actor,plan);
        }else await actor.update(updates);
        Hooks.callAll("dnd5e.applyDamage",actor,amount,{...options,[ID]:{...options[ID],offeringResolved:true}});
      }catch(err){await actor.update(updates);error(err);}finally{busySacrifice.delete(actor.uuid);}
    });return false;
  });
  Hooks.on("dnd5e.postBuildAbilityCheckRollConfig",(c,r)=>passiveRoll("check",c,r));
  Hooks.on("dnd5e.postBuildSavingThrowRollConfig",(c,r)=>passiveRoll("save",c,r));
  Hooks.on("dnd5e.postBuildAttackRollConfig",attackRoll);
  Hooks.on("dnd5e.postBuildDamageRollConfig",damageRoll);
  Hooks.on("dnd5e.rollSavingThrow",(rolls,{subject,ability})=>{
    if(["int","wis","cha"].includes(ability))for(const e of ownEffects(subject,"rite-anxiety"))if(e.getFlag(ID,"anxietyPenalty")&&e.isOwner)void e.setFlag(ID,"anxietyPenalty",false);
  });
  Hooks.on("dnd5e.rollAttack",(_rolls,{subject})=>{
    const target=subject?.actor;if(!target)return;
    for(const e of ownEffects(target,"rite-agony")){const hunter=fromUuidSync(e.getFlag(ID,"sourceUuid"));if(hunter&&game.user.isGM)void api.rites.damage(hunter,target,1,"necrotic").catch(error);else if(hunter)ui.notifications.warn("Rite of Agony: the GM must apply one Rite Die of necrotic damage for this attack.");}
  });
  Hooks.on("dnd5e.preRollDeathSave",(config)=>{
    const actor=actorSubject(config);if(!actor||!ownEffects(actor,"rite-open-grave").length)return;
    const minimum=ownEffects(actor,"rite-open-grave").filter(e=>e.getFlag(ID,"permanentDeathFailure")).length;
    if(actor.system.attributes.death.failure<minimum){void actor.update({"system.attributes.death.failure":minimum});ui.notifications.warn("Open Grave permanent death-save failure restored. Roll the death save again.");return false;}
  });
  Hooks.on("updateWorldTime",()=>{if(isGM())void api.effects.tick().catch(error);});
  Hooks.on("updateCombat",(combat,changes)=>{
    if(!isGM()||!("turn" in changes||"round" in changes))return;
    const previous=combat.previous,old=combat.combatants.get(previous?.combatantId)?.actor;
    const current=combat.combatant?.actor;if(enabled(current))void current.setFlag(ID,"hunterTurnEpoch",Number(current.getFlag(ID,"hunterTurnEpoch")??0)+1);
    if(old)void queue(old,async()=>{await api.rites.endTurn(old);await api.effects.turnEnd(old,combat,previous);await api.effects.tick();}).catch(error);
  });
  Hooks.on("updateItem",(document,changes)=>{
    if(!document.actor||!enabled(document.actor)||!isGM())return;
    if(document.type==="class"&&JSON.stringify(changes).includes("levels"))void api.configuration.refreshUses(document.actor).catch(error);
    if(document.type==="weapon"||document.type==="equipment")void queue(document.actor,()=>api.effects.refresh(document.actor)).catch(error);
  });
  Hooks.on("deleteActiveEffect",effect=>{const actor=effect.parent?.documentName==="Actor"?effect.parent:effect.parent?.actor;if(actor&&isGM()&&enabled(actor))void queue(actor,()=>api.effects.refresh(actor)).catch(error);});
  Hooks.on("createToken",doc=>{if(isGM()&&enabled(doc.actor))void api.effects.refresh(doc.actor).catch(error);});
}

Hooks.once("ready",()=>{
  game.modules.get(ID).api=api;
  if(!compatible()){ui.notifications.warn("Blood Hunter automation is inactive: this package targets Foundry v13 / dnd5e 5.3.3.");return;}
  installHooks();
  api.midiStatus=createMidiBridge(api).install();
  if(game.user.isGM&&api.midiStatus.active&&!api.midiStatus.supported)ui.notifications.warn(`Blood Hunter: Midi-QOL ${api.midiStatus.version} has not been source-checked for reactive damage attribution. Validate that integration before relying on Spectral/Brand reactions in Midi workflows.`);
  game.socket.on(`module.${ID}`,async message=>{
    if(!isGM()||!message||!["request","damage","longRest"].includes(message.kind))return;
    try{
      const user=game.users.get(message.userId);if(!user?.active||user.isGM)return;
      if(message.kind==="longRest"){
        const hunter=await fromUuid(message.actorUuid);if(!hunter?.testUserPermission(user,"OWNER")||!enabled(hunter))return;
        if(!await confirm({title:"Blood Hunter — Long Rest",content:`${escape(user.name)} completed a Long Rest with ${escape(hunter.name)}. End that character's Rites that last until a Long Rest?`}))return;
        for(const target of actors())for(const e of [...target.effects])if(e.getFlag(ID,"sourceUuid")===hunter.uuid&&e.getFlag(ID,"untilLongRest"))await e.delete();
        return;
      }
      if(message.kind==="damage"){
        const target=await fromUuid(message.targetUuid),origin=game.messages.get(message.messageId);
        if(!target||!origin||!target.testUserPermission(user,"OWNER")||!Number.isFinite(message.amount)||message.amount<=0)return;
        if(!await confirm({title:"Blood Hunter — player damage notification",content:`${escape(user.name)} reports ${message.amount} damage applied to ${escape(target.name)}. Resolve linked Blood Hunter retaliation/bond effects?`}))return;
        return queue(target,()=>nativeDamage(target,message.amount,{originatingMessage:origin}));
      }
      const actor=await fromUuid(message.actorUuid);if(!actor?.testUserPermission(user,"OWNER")||!enabled(actor))return;
      if(!Array.isArray(message.targets)||message.targets.length>100)return;
      const feature=message.featureId?actor.items.get(message.featureId):null;
      if(!feature||!Object.values(feature.getFlag(ID,"actions")??{}).includes(message.action))return;
      const targets=(await Promise.all(message.targets.map(uuid=>fromUuid(uuid)))).filter(a=>a?.documentName==="Actor");
      if(!await confirm({title:"Blood Hunter — player request",content:`${escape(user.name)} requests <b>${escape(feature.name)} / ${escape(message.action)}</b> for ${escape(actor.name)}.<p>Targets: ${escape(targets.map(t=>t.name).join(", ")||"none")}</p><p>The GM resolves the requested choices and effects.</p>`}))return;
      await queue(actor,()=>perform(actor,message.action,feature,targets));
    }catch(err){error(err);}
  });
  if(isGM())void api.effects.tick().catch(error);
});

// Public pure hook handlers are exposed for local integration tests, not remote RPC.
export const testHooks={passiveRoll,attackRoll,damageRoll,actorSubject};
