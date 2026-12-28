import {ID,level,faces,dc,slug} from "./rules.mjs";
import {change,durationData,ownEffects,riteFormula} from "./effects.mjs";
import {riteUses} from "./resources.mjs";

export const RITES = {
  "Agony":{save:"con",level:2},"Anxiety":{level:2},"Binding":{save:"str",level:2},
  "Blindness":{level:2,reaction:true},"Confusion":{save:"wis",level:2},"Knowledge":{level:2},
  "Revelation":{level:2},"Siphoning":{save:"cha",level:2,touch:true},
  "the Beast":{save:"cha",level:5,touch:true},"Bonding":{level:5,touch:true},
  "Corrosion":{save:"con",level:5},"Exposure":{level:5},"Marking":{level:5},"the Puppet":{level:5,reaction:true},
  "Aggression":{level:9,touch:true},"Dread":{save:"wis",level:9},"the Open Grave":{level:9,touch:true},
  "the Senseless":{save:"con",level:9},"Decay":{save:"con",level:13},
  "Nightmares":{save:"wis",level:13},"Thralldom":{save:"cha",level:13,touch:true},
  "Exsanguination":{save:"con",level:17,hard:true},"Reaping":{save:"con",level:17,hard:true},
  "Rejuvenation":{level:17,hard:true,touch:true}
};
const riteKeys = new Map(Object.keys(RITES).map(short=>[slug(short),short]));
export function riteName(feature) {
  if(feature?.type&&feature.type!=="feat")return null;
  const flags=feature?.flags?.[ID];
  const name=slug(typeof feature==="string"?feature:flags?.riteKey??feature?.name);
  // A bare name like "Confusion" can also be an unrelated feat or spell.
  if(typeof feature!=="string"&&!/^(blood-rites?|rite-of)-/.test(name)
     &&!flags?.riteKey&&!flags?.createdByVersion&&!Object.values(flags?.actions??{}).includes("rite"))return null;
  return riteKeys.get(name.replace(/^blood-rites?-/,"").replace(/^rite-of-/,""))??null;
}
export function riteOptions(actor,{specialist=false}={}) {
  const lvl=level(actor),options=[],items=new Map();
  for(const item of actor.items){
    const key=riteName(item);
    if(key&&!items.has(key))items.set(key,item);
  }
  for(const [short,rule] of Object.entries(RITES)){
    if(rule.level>lvl||(specialist&&short==="Knowledge"))continue;
    const value=`Rite of ${short}`,linked=items.get(short);
    let label=linked?`${value} (on sheet)`:value;
    if(!specialist){
      const {max,spent}=riteUses(actor,short,linked);
      const cost=short==="Knowledge"||spent>=max?"Vital Sacrifice":`${max-spent}/${max} free`;
      label+=` — ${rule.hard&&spent>=max?"Rest required":cost}`;
    }
    options.push({value,label,linked:Boolean(linked)});
  }
  return options.sort((a,b)=>Number(b.linked)-Number(a.linked));
}

export function createRites(api) {
  async function save(target,ability,source,{subtract=0,disadvantage=false}={}) {
    const rolls=await target.rollSavingThrow({ability,disadvantage,target:dc(source)},{configure:false});
    if(!rolls?.length)throw new Error("Saving throw cancelled.");
    const total=Number(rolls[0].total)-subtract;
    await api.chat(source,`${target.name}: ${ability.toUpperCase()} save ${total} vs DC ${dc(source)} — ${total>=dc(source)?"success":"failure"}.`);
    return total>=dc(source);
  }
  async function damage(source,target,count,type,{half=false,maximum=false,piercing=false,bloodRite=true}={}) {
    let value=maximum?count*faces(source):await api.resources.rollRite(source,{count});
    if(half)value=Math.floor(value/2);
    const options={[ID]:{sourceUuid:source.uuid,rite:bloodRite},ignore: piercing?{resistance:new Set([type])}:undefined,downgrade:piercing?new Set([type]):undefined};
    const description=[{value,type,properties:new Set(["mgc"])}];
    const calculated=target.calculateDamage(description,structuredClone(options));
    await target.applyDamage(description,options);
    await api.chat(source,`${target.name}: ${value} ${type} damage before defenses.`);
    return Math.max(0,Number(calculated?.amount??0));
  }
  async function apply(source,target,name,{seconds=60,nextTurn=false,changes=[],statuses=[],repeat=null,empowered=false,extra={}}={}) {
    const key=`rite-${slug(riteName(name)).replace(/^the-/,"")}`;
    return api.effects.put(target,key,name,changes,{
      statuses,origin:source.uuid,
      flags:{[ID]:{key,sourceUuid:source.uuid,rite:name,empowered,repeat,dc:dc(source),expiry:durationData(source,seconds,{nextTurn}),...extra}}
    });
  }
  async function exhaust(target,count=1){await target.update({"system.attributes.exhaustion":Math.max(0,Number(target.system.attributes.exhaustion??0)+count)});}
  async function invoke(source,feature,targets=[]) {
    let short=riteName(feature);
    if(!short){
      if(level(source)<2)throw new Error("Blood Rites require Blood Hunter level 2.");
      const choice=await api.choose({title:"Invoke Blood Rite",content:"Choose a Rite you know. No sheet item is required.",options:riteOptions(source)});
      if(choice===null)return;
      short=riteName(choice);
    }
    const rule=RITES[short],name=`Rite of ${short}`;
    if(!rule)throw new Error("Unsupported Blood Rite.");
    if(level(source)<rule.level)throw new Error(`This Rite requires Blood Hunter level ${rule.level}.`);
    if(rule.reaction&&[...(source.effects??[])].some(e=>!e.disabled&&e.getFlag(ID,"noReactions")))throw new Error("A Blood Rite prevents this creature from taking reactions.");
    if(short==="Knowledge"){
      const rituals=source.items.filter(i=>i.type==="spell"&&i.system.properties?.has("ritual")&&i.system.level<=source.system.attributes.prof);
      const ritualId=await api.choose({title:"Rite of Knowledge — one of your four granted rituals",options:[
        ...rituals.map(i=>({value:i.id,label:i.name})),
        {value:"manual",label:"Resolve a granted ritual manually (costs a Vital Sacrifice)"}
      ]});
      if(ritualId===null)return;
      await api.resources.sacrifice(source,{reason:"Rite of Knowledge"});
      const spell=ritualId==="manual"?"a granted ritual":source.items.get(ritualId).name;
      await api.chat(source,`Rite of Knowledge: paid Vital Sacrifice for ${spell}. Cast that spell as a ritual; ritual time and spell-specific choices are resolved normally.`);return;
    }
    if(!targets.length)throw new Error("Target at least one creature before using this activity.");
    if(short!=="Reaping"&&targets.length!==1)throw new Error("This Rite targets one creature.");
    const range=rule.touch?5:short==="Reaping"?60:30;
    for(const t of targets)if(api.distance(source,t)>range)throw new Error(`${t.name} is outside ${range} feet. Visibility, hearing, and willingness must also satisfy the feature.`);
    const empowered=["Aggression","Rejuvenation"].includes(short)?false:await api.confirm({title:name,content:"Empower this Rite? Empowering requires one additional Vital Sacrifice."});
    if(level(source)<7&&!empowered&&!await api.confirm({title:"Blood Rite — valid target",content:"Does every selected target have blood? An unempowered Rite requires blood before Curse Specialist at level 7."}))return;
    const target=targets[0];
    if(short==="Revelation"&&source.getFlag(ID,"insightFailures")?.[target.uuid])throw new Error("Sinister Insight is locked on this target until a Long Rest or qualifying damage.");
    if(short==="Binding"&&!empowered&&["huge","grg"].includes(target.system.traits.size))throw new Error("Unempowered Binding requires a Large or smaller creature.");
    if(short==="the Beast"&&String(target.system.details.type?.value??target.system.details.type).toLowerCase()!=="beast")throw new Error("Rite of the Beast requires a living Beast.");
    if(short==="Thralldom"&&String(target.system.details.type?.value??target.system.details.type).toLowerCase()!=="humanoid")throw new Error("Rite of Thralldom requires a living Humanoid.");
    if(["the Beast","Thralldom","Rejuvenation"].includes(short)&&target.system.attributes.hp.value<=0)throw new Error("Select a living eligible target above 0 HP.");
    if(short==="Rejuvenation"&&target.uuid===source.uuid)throw new Error("Rite of Rejuvenation targets another creature.");
    if(short==="the Open Grave"&&!await api.confirm({title:"Open Grave — eligibility",content:"Has this creature died within the past minute from a cause other than old age, and is its body eligible? This Rite cannot restore missing body parts."}))return;
    // Sheet activities and the chooser must spend the same use on this actor.
    const linked=source.items.find(i=>riteName(i)===short);
    await api.resources.pay(source,linked,{rite:short,reason:name,empowered,allowRepeat:!rule.hard});
    const key=`rite-${slug(short).replace(/^the-/,"")}`;
    for(const t of targets){
      const recent=source.getFlag(ID,"recentDamage")?.[t.uuid];
      const disadvantage=Boolean(recent&&game.combat&&recent.combatId===game.combat.id&&Number(recent.epoch??-Infinity)>=Number(source.getFlag(ID,"hunterTurnEpoch")??0)-1);
      let success=false;
      if(rule.save)success=await save(t,rule.save,source,{subtract:short==="Confusion"&&empowered?await api.resources.rollRite(source):0,disadvantage:["Exsanguination","Reaping"].includes(short)&&disadvantage});
      if(short==="Siphoning"){
        const dealt=await damage(source,t,2,"necrotic",{half:success,maximum:empowered});
        await source.update({"system.attributes.hp.temp":Math.max(source.system.attributes.hp.temp??0,dealt)});continue;
      }
      if(["Exsanguination","Reaping"].includes(short)){
        await damage(source,t,short==="Exsanguination"?12:5,"necrotic",{half:success,piercing:empowered});continue;
      }
      if(success)continue;
      switch(short){
        case "Agony":await apply(source,t,name,{seconds:empowered?60:null,nextTurn:!empowered,changes:[...['str','dex'].flatMap(a=>[change(`system.abilities.${a}.check.roll.mode`,-1,5),change(`system.abilities.${a}.save.roll.mode`,-1,5)])],repeat:empowered?"con":null,empowered});break;
        case "Anxiety":await apply(source,t,name,{empowered,extra:{anxietyPenalty:empowered,anxietyExpiry:durationData(source,null,{nextTurn:true})}});await api.chat(source,"Influence checks against this creature gain one Rite Die. Use the Automation panel to roll the situational bonus.");break;
        case "Binding":await apply(source,t,name,{seconds:empowered?60:null,nextTurn:!empowered,changes:movementZero(),repeat:empowered?"str":null,empowered,extra:{noReactions:true}});break;
        case "Blindness":{
          const penalty=await api.resources.rollRite(source);
          await api.chat(source,`Subtract ${penalty} from the triggering attack roll and compare it to AC again. The GM applies the corrected hit/miss to that already rolled attack.`);
          if(empowered)await apply(source,t,name,{seconds:null,nextTurn:true,extra:{attackPenalty:true,expiry:durationData(t,null,{nextTurn:true})}});break;
        }
        case "Confusion":{const e=[...t.effects].filter(e=>e.statuses.has("concentrating"));for(const x of e)await x.delete();if(t.endConcentration)await t.endConcentration();break;}
        case "Revelation":{
          await api.insight(source,t,{automatic:true,three:empowered&&!t.system.traits.di.value.size&&!t.system.traits.dr.value.size});
          if(empowered){
            const choices=[...[...t.system.traits.di.value].map(type=>({value:`di:${type}`,label:`Immunity → Resistance: ${type}`})),...[...t.system.traits.dr.value].map(type=>({value:`dr:${type}`,label:`Dispel Resistance: ${type}`}))];
            if(choices.length){const selected=await api.choose({title:"Empowered Revelation",options:choices});if(selected){const [trait,type]=selected.split(":");await apply(source,t,name,{extra:{revelation:{trait,type}}});}}
          }break;
        }
        case "Corrosion":await damage(source,t,empowered?2:1,"poison");await apply(source,t,name,{seconds:empowered?null:60,statuses:["poisoned"],repeat:"con",empowered});break;
        case "Exposure":await apply(source,t,name,{seconds:null,nextTurn:true,empowered});break;
        case "Marking":await apply(source,t,name,{seconds:null,nextTurn:true,empowered});break;
        case "Bonding":{
          for(const a of api.actors())for(const e of ownEffects(a,"rite-bonding"))if(e.getFlag(ID,"sourceUuid")===source.uuid)await e.delete();
          await apply(source,t,name,{seconds:empowered?28800:3600,empowered,extra:{separatedAt:null}});break;
        }
        case "the Beast":case "Thralldom":{
          for(const a of api.actors())for(const e of ownEffects(a,key))if(e.getFlag(ID,"sourceUuid")===source.uuid)await e.delete();
          await apply(source,t,name,{seconds:short==="the Beast"?(empowered?null:3600):(empowered?3600:60),empowered,extra:{enthralled:true,untilLongRest:short==="the Beast"&&empowered}});
          await api.chat(source,`${t.name} is enthralled. The GM controls initiative, commands, and any mount behavior under the full Rite description.`);break;
        }
        case "the Puppet":await api.chat(source,"Choose the slain creature's legal movement and weapon attack with the GM. This Rite does not revive the creature. Empowered: add one Rite Die to that attack and its damage.");break;
        case "Aggression":await apply(source,t,name,{changes:[change("system.attributes.ac.bonus",2),change("system.abilities.dex.bonuses.save",2)]});break;
        case "Dread":{
          const visible=empowered&&await api.confirm({title:"Empowered Dread — line of sight",content:`Can ${api.escape(t.name)} see ${api.escape(source.name)}?`});
          await apply(source,t,name,{statuses:["frightened",...(visible?["stunned"]:[])],empowered});
          await api.chat(source,"Dread: the GM handles compulsory movement and confirms line of sight at turn end; conditional repeated saving throws are resolved by the module.");break;
        }
        case "the Open Grave":{
          await t.update({"system.attributes.hp.value":1});
          for(const e of [...t.effects])if(e.statuses.has("dead"))await e.delete();
          if(empowered)await exhaust(t);else await apply(source,t,name,{seconds:null,extra:{permanentDeathFailure:true}});
          await api.chat(source,"Open Grave: the GM confirms death within the last minute, cause of death, and body eligibility. The permanent failure is tracked by an effect and death-save hook until that effect is removed by Remove Curse.");break;
        }
        case "the Senseless":await apply(source,t,name,{statuses:["blinded","deafened"],changes:empowered?movementZero():[],repeat:"con",empowered,extra:{noReactions:empowered,mute:true}});break;
        case "Decay":await damage(source,t,4,"necrotic",{piercing:empowered});await apply(source,t,name,{seconds:null,changes:movementHalf(),empowered,extra:{noReactions:true}});break;
        case "Nightmares":await damage(source,t,4,"psychic");await apply(source,t,name,{statuses:["frightened",...(empowered?["incapacitated"]:[])],changes:empowered?movementZero():[],repeat:"wis",empowered});break;
        case "Rejuvenation":await t.shortRest({dialog:true});await exhaust(t);await api.chat(source,`${t.name}: maximum life span permanently reduced by 1 year and 1 day. Record this narrative change.`);break;
      }
    }
  }
  function movementZero(){return ["walk","fly","swim","climb","burrow"].map(t=>change(`system.attributes.movement.${t}`,0,5));}
  function movementHalf(){return ["walk","fly","swim","climb","burrow"].map(t=>change(`system.attributes.movement.${t}`,0.5,1));}
  async function endTurn(target) {
    for(const effect of [...target.effects]){
      const data=effect.flags[ID];if(!data?.rite)continue;
      const source=await fromUuid(data.sourceUuid);if(!source)continue;
      if(data.rite==="Rite of Dread"){
        const visible=await api.confirm({title:"Rite of Dread — line of sight at turn end",content:`Can ${api.escape(target.name)} see ${api.escape(source.name)}?`});
        if(data.empowered)await effect.update({statuses:["frightened",...(visible?["stunned"]:[])]});
        if(!visible&&await save(target,"wis",source)){await effect.delete();continue;}
      }
      if(data.repeat){
        if(await save(target,data.repeat,source))await effect.delete();
        else if(data.rite==="Rite of Corrosion"&&data.empowered)await damage(source,target,2,"poison");
        else if(data.rite==="Rite of Nightmares")await damage(source,target,2,"psychic");
      }
      if(data.rite==="Rite of Aggression"){
        const stamp=target.getFlag(ID,"damagedThisTurn");
        if(stamp!==`${game.combat?.id}:${game.combat?.round}:${game.combat?.turn}`){
          if(await api.confirm({title:"Rite of Aggression",content:`${target.name} has not recorded damage to another creature this turn. End the Rite instead of taking necrotic damage?`})){await effect.delete();if(!await save(target,"con",source))await exhaust(target);}
          else await damage(source,target,1,"necrotic");
        }
      }
    }
  }
  async function repeat(source,target) {
    const effects=[...target.effects].filter(e=>e.flags[ID]?.rite&&e.flags[ID]?.sourceUuid===source.uuid);
    const chosen=await api.choose({title:"Repeat a Rite saving throw",options:effects.map(e=>({value:e.id,label:e.name}))});if(chosen===null)return;
    const effect=target.effects.get(chosen),data=effect.flags[ID];
    const ability=data.rite==="Rite of Decay"?"con":data.rite==="Rite of Dread"?"wis":data.repeat;
    if(!ability)throw new Error("This Rite does not grant a repeated save.");
    if(await save(target,ability,source))await effect.delete();else if(data.rite==="Rite of Decay"){await damage(source,target,2,"necrotic",{piercing:data.empowered});await exhaust(target);}
  }
  return {invoke,save,damage,apply,endTurn,repeat,exhaust};
}
