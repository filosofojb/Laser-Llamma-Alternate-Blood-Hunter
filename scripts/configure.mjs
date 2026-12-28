import {ID,VERSION,level,saltIron} from "./rules.mjs";  
import {RITES,riteName,riteOptions} from "./rites.mjs";
import {riteUses} from "./resources.mjs";
  
export const activitiesFor = feature => {
 const short=riteName(feature),name=typeof feature==="string"?feature:feature.name;
 if(short){
 const bonus=["Agony","Anxiety","Binding","Confusion","Corrosion","Exposure","Marking","Dread","the Senseless"];
 const activation=bonus.includes(short)?"bonus":RITES[short].reaction?"reaction":["Knowledge","Revelation"].includes(short)?"special":"action";
 return [["Invoke Rite","rite",activation]];  
 }  
 return {  
 "Hunter's Bane":[["Sinister Insight","insight","bonus"]],  
 "Blood Rites":[["Vital Sacrifice","sacrifice","special"],["Roll Rite Die","die","special"],["Invoke Rite","rite","special"]],
 "Crimson Offering":[["Crimson Offering","offering","bonus"],["End Crimson Offering","offering-end","special"]],  
 "Crimson Brand":[["Place Crimson Brand","brand","special"],["Locate Branded Creature","locate","special"]],  
 "Crimson Anchor":[["Resolve Branded Teleport","anchor","special"]],  
 "Spectral Nature":[["Enter Spectral State","spectral","bonus"],["End Spectral State","spectral-end","bonus"]],  
 "Warrior Exorcist":[["Warrior Exorcist","exorcist","bonus"]],  
 "Curse Specialist":[["Choose Additional Rite Use","specialist","special"]],  
 "Grim Psychometry":[["Identify — Alchemist's Supplies (Ritual)","identify","special"]],  
 "Improved Psychometry":[["Legend Lore — Vital Sacrifice","legend","action"]],  
 "Dark Augmentation":[["Automatic Physical Bonuses","passive","special"]],  
 "Hardened Soul":[["Automatic Mental Save Bonuses","passive","special"]],  
 "Vital Control":[["Vital Control — Automatic Waiver Prompt","passive","special"]],  
 "Sanguine Mastery":[["Sanguine Mastery — Automation Details","passive","special"]],  
 "Warrior of the Dawn":[["Crimson Offering — Order Options","offering","bonus"]],  
 "Blood Hunter Automation":[["Automation Controls","panel","special"],["Repeat Rite Save","repeat","action"],["Spectral Shunting Damage","shunt","special"]]  
 }[name]??[];  
};  
export function nativeActivity(name,action,id) {  
 return {_id:id,type:"utility",name,activation:{type:action??"special",value:1},consumption:{spellSlot:false,targets:[]},description:{chatFlavor:"Handled by Alternate Blood Hunter — Salt & Iron Automation."}};  
}  
export function useConfiguration(feature,lvl,specialist=false) {
 const short=riteName(feature),name=typeof feature==="string"?feature:feature.name;
 if(short&&short!=="Knowledge")return {max:String(specialist?2:1),recovery:[{period:"sr",type:"recoverAll"}]};
 if(name==="Spectral Nature")return {max:"max(1, @abilities.wis.mod)",recovery:[{period:"lr",type:"recoverAll"}]};  
 if(["Crimson Brand","Warrior Exorcist"].includes(name))return {max:"1",recovery:[{period:"sr",type:"recoverAll"}]};  
 if(name==="Crimson Offering")return {max:lvl>=6?"1":"0",recovery:[{period:"sr",type:"recoverAll"}]};  
 if(name==="Vital Control")return {max:"1",recovery:[{period:"lr",type:"recoverAll"}]};  
 return null;  
}  
export function createConfiguration(api) {  
 let data;  
 async function load(){return data??=await (await fetch(`modules/${ID}/feature-data.json`)).json();}  
 async function configure(actor=null) {  
 if(!api.compatible())throw new Error("This package requires Foundry v13 and dnd5e 5.3.3.");  
 actor??=canvas.tokens.controlled[0]?.actor??game.user.character;  
 if(!actor){  
 const candidates=api.actors().filter(a=>a.isOwner&&level(a)>0&&saltIron(a));  
 const selected=await api.choose({title:"Configure Blood Hunter",options:candidates.map(a=>({value:a.uuid,label:a.name}))});  
 if(selected===null)return;actor=await fromUuid(selected);  
 }  
 if(!actor?.isOwner)throw new Error("You must own this character.");  
 if(!level(actor)||!saltIron(actor))throw new Error("The character must already have Alternate Blood Hunter and Order of Salt & Iron.");  
//if(!/call\s*from\s*the\s*deep/i.test(game.world.title))throw new Error("This campaign package expects a world titled Call From the Deep. Confirm the correct campaign before configuring it.");  
 const accepted=await api.confirm({title:"Configure Blood Hunter — Call From the Deep",content:`Character: <b>${api.escape(actor.name)}</b><br>Server: ${api.escape(location.host)}<br>World: ${api.escape(game.world.title)} (${api.escape(game.world.id)})<br>Foundry ${game.version}; dnd5e ${game.system.version}.<p>A full Actor JSON backup will be downloaded before changing feature activities and adding missing level features. Class levels, inventory, other effects, and existing choices are preserved.</p>`});  
 if(!accepted)return;  
 saveDataToFile(JSON.stringify(actor.toObject(),null,2),"application/json",`BACKUP-${actor.id}-before-blood-hunter-v5-${Date.now()}.json`);  
 const bundle=await load(),lvl=level(actor);  
 const baneWasMissing=!actor.items.some(i=>i.name==="Hunter's Bane");  
 let lore=null;  
 if(baneWasMissing){  
 lore=await api.choose({title:"Hunter's Bane — Occult Lore",options:[{value:"arc",label:"Arcana"},{value:"nat",label:"Nature"},{value:"rel",label:"Religion"}]});  
 if(lore===null)throw new Error("Setup cancelled before changing the character.");  
 }  
 const toCreate=[];  
 for(const feature of bundle.features.filter(f=>f.level<=lvl)){  
 if(actor.items.some(i=>i.name===feature.item.name))continue;  
 toCreate.push(foundry.utils.deepClone(feature.item));  
 }  
 const known=new Set(actor.items.map(riteName).filter(Boolean));
 const limit=lvl>=17?6:lvl>=13?5:lvl>=9?4:lvl>=5?3:lvl>=2?2:0;
 while(known.size<limit){
   const available=bundle.rites.filter(f=>f.level<=lvl&&!known.has(riteName(f.item)));
   if(!available.length)break;
   const choice=await api.choose({
     title:`Add Blood Rite to sheet (optional, ${known.size+1} of ${limit})`,
     content:"You can invoke Rites from Automation Controls without adding them to the sheet.",
     options:[{value:"skip",label:"Skip remaining Rites"},...available.map(f=>({value:f.item.name,label:f.item.name}))]
   });
   if(choice===null||choice==="skip")break;
   const {item}=available.find(f=>f.item.name===choice);
   known.add(riteName(item));
   toCreate.push(foundry.utils.deepClone(item));
 }  
 if(!actor.items.some(i=>bundle.styles.some(f=>f.item.name===i.name))){  
 const style=await api.choose({title:"Choose your existing Blood Hunter Fighting Style",options:bundle.styles.map(f=>({value:f.item.name,label:f.item.name}))});  
 if(style===null)throw new Error("Setup cancelled before changing the character.");  
 toCreate.push(foundry.utils.deepClone(bundle.styles.find(f=>f.item.name===style).item));  
 }  
 const originals=foundry.utils.deepClone(actor.getFlag(ID,"originals")??{});  
 const created=toCreate.length?await actor.createEmbeddedDocuments("Item",toCreate):[];  
 const createdIds=[...new Set([...(actor.getFlag(ID,"createdItems")??[]),...created.map(i=>i.id)])];  
 const specialist=lvl>=7?riteName(actor.getFlag(ID,"specialistRite")):null;
 for(const feature of actor.items){  
 if(feature.type!=="feat")continue;
 const short=riteName(feature);
 const actions=activitiesFor(feature),uses=useConfiguration(feature,lvl,short&&short===specialist);
 if(!actions.length&&!uses)continue;  
 if(!originals[feature.id])originals[feature.id]={activities:foundry.utils.deepClone(feature._source.system.activities??{}),uses:foundry.utils.deepClone(feature._source.system.uses??{}),flags:foundry.utils.deepClone(feature._source.flags?.[ID]??{})};  
 const update={};  
 if(short)update[`flags.${ID}.riteKey`]=short;
 if(actions.length){  
 const activityData={},mapping={};  
 for(const [name,action,activation] of actions){const id=foundry.utils.randomID();activityData[id]=nativeActivity(name,activation,id);mapping[id]=action;}  
 for(const old of Object.keys(feature._source.system.activities??{}))update[`system.activities.-=${old}`]=null;  
 for(const [id,activity] of Object.entries(activityData))update[`system.activities.${id}`]=activity;  
 update[`flags.${ID}.actions`]=mapping;  
 }  
 if(uses){update["system.uses.max"]=uses.max;update["system.uses.recovery"]=uses.recovery;}  
 if(short&&uses)update["system.uses.spent"]=riteUses(actor,short,feature).spent;
 await feature.update(update);  
 }  
 const cls=actor.items.find(i=>i.type==="class"&&(i.system.identifier==="alternate-blood-hunter"||/alternate blood hunter/i.test(i.name)));  
 if(cls){  
 const rawAdv=cls._source.system.advancement;  
 const currentAdvArray=Array.isArray(rawAdv)?rawAdv:(rawAdv&&typeof rawAdv==="object")?Object.values(rawAdv):[];  
 const advancement=[...currentAdvArray];  
 let changed=false;  
 for(const scale of bundle.scales){  
 if(!advancement.some(a=>a.type==="ScaleValue"&&a.configuration?.identifier===scale.configuration.identifier)){  
 advancement.push(scale);  
 changed=true;  
 }  
 }  
 if(changed){  
 const newAdvancementObj=advancement.reduce((acc,item)=>{  
 const id=item._id??(typeof foundry!=="undefined"?foundry.utils.randomID():Math.random().toString(36).substring(2,18));  
 acc[id]={...item,_id:id};  
 return acc;  
 },{});  
 await cls.update({"system.advancement":newAdvancementObj});  
 }  
 }  
 await actor.update({[`flags.${ID}.enabled`]:true,[`flags.${ID}.version`]:VERSION,[`flags.${ID}.originals`]:originals,[`flags.${ID}.createdItems`]:createdIds,[`flags.${ID}.binding`]:{host:location.host,worldId:game.world.id}});  
 if(lore)await actor.update({[`system.skills.${lore}.value`]:Number(actor.system.skills[lore]?.value??0)>=1?2:1,[`flags.${ID}.loreSkill`]:lore});  
 await api.effects.refresh(actor);  
 await api.chat(actor,"Blood Hunter automation configured. Use the feature activities on the sheet. Existing class levels and inventory were preserved. A GM must have this module active for effects on other creatures.");  
 return actor;  
 }  
 async function refreshUses(actor) {  
 const lvl=level(actor),specialist=lvl>=7?riteName(actor.getFlag(ID,"specialistRite")):null;
 for(const feature of actor.items){
   if(feature.type!=="feat")continue;
   const uses=useConfiguration(feature,lvl,specialist&&riteName(feature)===specialist);
   if(uses)await feature.update({"system.uses.max":uses.max,"system.uses.recovery":uses.recovery});
 }
 }  
 async function specialist(actor,{automatic=false}={}) {
 if(level(actor)<7)throw new Error("Curse Specialist requires level 7.");  
 if(actor.getFlag(ID,"specialistCanChoose")===false)throw new Error("Choose the additional Rite at the end of your next Long Rest. The current choice is already set.");  
 const options=riteOptions(actor,{specialist:true});
 if(automatic&&!options.some(o=>o.linked))return;
 const name=await api.choose({title:"Curse Specialist — one known Rite",options});if(name===null)return;
 await actor.setFlag(ID,"specialistRite",name);await actor.setFlag(ID,"specialistCanChoose",false);await refreshUses(actor);  
 await api.chat(actor,`Curse Specialist: ${name} gains one additional free invocation. Selection changes at the end of the next Long Rest.`);  
 }  
 return {configure,refreshUses,specialist};  
}
