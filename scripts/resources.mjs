import {ID,level,faces,wisdom,item,readSourceHp,sacrificePlan,enabled} from "./rules.mjs";

export function createResources(api) {
  async function rollRite(actor,{count=1,preferHigh=true,choose=false}={}) {
    const results=[];
    for(let n=0;n<count;n++){
      const first=await new Roll(`1d${faces(actor)}`).evaluate();
      await first.toMessage({speaker:ChatMessage.getSpeaker({actor}),flavor:"Rite Die"});
      let value=Number(first.total);
      if(level(actor)>=20||choose){
        const second=await new Roll(`1d${faces(actor)}`).evaluate();
        await second.toMessage({speaker:ChatMessage.getSpeaker({actor}),flavor:"Rite Die — choose either result"});
        const ordered=[value,Number(second.total)].sort((a,b)=>preferHigh?b-a:a-b);
        const selected=await api.choose({title:"Choose a Rite Die result",options:[...new Set(ordered)].map(x=>({value:String(x),label:String(x)}))});
        if(selected===null)throw new Error("Rite Die choice cancelled.");
        value=Number(selected);
      }
      results.push(value);
    }
    return results.reduce((a,b)=>a+b,0);
  }
  async function prepareSacrifice(actor,{count=1,reason="Vital Sacrifice",maxOnly=false,waive=true}={}) {
    count=Math.max(0,Number(count));
    const control=item(actor,"Vital Control");let controlSpent=null;
    if(count&&waive&&level(actor)>=11&&control&&Number(control.system.uses.spent??0)<Number(control.system.uses.max??1)){
      const use=await api.confirm({title:"Vital Control",content:`Forgo one Vital Sacrifice for ${reason}? This spends the once-per-Long-Rest use.`});
      if(use){count--;controlSpent=Number(control.system.uses.spent??0)+1;}
    }
    let amount=0;const dice=[];
    for(let n=0;n<count;n++){
      const rolled=await rollRite(actor,{choose:level(actor)>=11,preferHigh:false});
      const cost=level(actor)>=20?Math.max(1,rolled-wisdom(actor)):rolled;
      dice.push({rolled,cost});amount+=cost;
    }
    const hp=actor.system.attributes.hp;
    let useTemporary=false;
    if(!maxOnly&&amount&&Number(hp.temp??0)>0)useTemporary=await api.confirm({title:"Vital Sacrifice",content:`Use temporary HP toward the ${amount} current-HP cost? Maximum HP is still reduced by ${amount}.`});
    const plan=sacrificePlan({hp,sourceTempMax:readSourceHp(actor).tempmax,amount,useTemporary,maxOnly});
    return {...plan,count,dice,control,controlSpent,reason,maxOnly};
  }
  async function commit(actor,plan,{useItem=null,spent=null}={}) {
    const source=readSourceHp(actor);
    const previous={"system.attributes.hp.tempmax":Number(source.tempmax??0),"system.attributes.hp.value":Number(source.value??actor.system.attributes.hp.value),"system.attributes.hp.temp":Number(source.temp??0),[`flags.${ID}.vitalReduction`]:Number(actor.getFlag(ID,"vitalReduction")??0)};
    const changes=[];
    const updateUse=async(document,next)=>{
      const old=Number(document.system.uses.spent??0);
      await document.update({"system.uses.spent":next});changes.push({document,old});
    };
    try {
      if(plan.controlSpent!==null)await updateUse(plan.control,plan.controlSpent);
      if(useItem&&spent!==null)await updateUse(useItem,spent);
      if(plan.amount||plan.maxOnly){
        await actor.update({...plan.updates,[`flags.${ID}.vitalReduction`]:previous[`flags.${ID}.vitalReduction`]+plan.amount});
      }
    }catch(error){
      await actor.update(previous).catch(()=>{});
      for(const change of changes.reverse())await change.document.update({"system.uses.spent":change.old}).catch(()=>{});
      throw error;
    }
    if(plan.amount)await api.chat(actor,`${plan.reason}: maximum HP reduced by ${plan.amount}; current/temporary HP updated. These reductions end after a Long Rest.`);
    return plan;
  }
  async function sacrifice(actor,options={}) {return commit(actor,await prepareSacrifice(actor,options));}
  async function pay(actor,feature,{empowered=false,forcedSacrifices=0,allowRepeat=true,reason=feature?.name??"Blood Hunter feature",maxOnly=false}={}) {
    let free=Boolean(feature)&&Number(feature.system.uses.max??0)>Number(feature.system.uses.spent??0);
    if(!free&&!allowRepeat)throw new Error(`${reason} has no uses remaining until its required rest.`);
    const repeats=free?0:1;
    const plan=await prepareSacrifice(actor,{count:forcedSacrifices+repeats+(empowered?1:0),reason,maxOnly});
    return commit(actor,plan,{useItem:free?feature:null,spent:free?Number(feature.system.uses.spent??0)+1:null});
  }
  function preRest(actor,result,config) {
    if(!enabled(actor)||!(result.longRest||result.type==="long"||config.type==="long"))return;
    const reduction=Number(actor.getFlag(ID,"vitalReduction")??0);
    result.updateData??={};
    if(reduction>0){
      const path="system.attributes.hp.tempmax";
      if(config.recoverTempMax===false){
        const prior=Number(result.updateData[path]??readSourceHp(actor).tempmax??0);
        result.updateData[path]=prior+reduction;
        if(CONFIG.DND5E.restTypes[config.type??"long"]?.recoverHitPoints){
          result.updateData["system.attributes.hp.value"]=Math.max(0,actor.system.attributes.hp.max+result.updateData[path]);
        }
      }
      // Default native long rests already reset tempmax and heal to hp.max.
      result.updateData[`flags.${ID}.vitalReduction`]=0;
    }
    result.updateData[`flags.${ID}.insightFailures`]={};
    if(level(actor)>=7)result.updateData[`flags.${ID}.specialistCanChoose`]=true;
  }
  return {rollRite,prepareSacrifice,commit,sacrifice,pay,preRest};
}
