import {ID} from "./rules.mjs";

// These exact builds are checked against local source in the validation report.
// The bridge only supplies attribution; it never applies a second damage workflow.
export const MIDI_VERSIONS=new Set(["13.0.68","13.0.73","13.0.74"]);
export function createMidiBridge(api){
  const workflows=new Map();
  function remember(workflow){
    if(!workflow?.actor||!workflow.item||!workflow.activity)return;
    const targets=new Set([...(workflow.hitTargets??[]),...(workflow.targets??[])].map(t=>t.actor?.uuid).filter(Boolean));
    workflows.set(workflow.id,{sourceUuid:workflow.actor.uuid,itemUuid:workflow.item.uuid,itemType:workflow.item.type,attack:workflow.activity.type==="attack",workflowId:workflow.id,targets,at:Date.now()});
  }
  function context(target,options){
    if(!options.midi?.applyDamage)return null;
    const candidates=[...workflows.values()].filter(w=>Date.now()-w.at<120000&&w.sourceUuid===options.midi.sourceActorUuid&&w.targets.has(target.uuid)&&(!options.midi.itemType||w.itemType===options.midi.itemType));
    if(candidates.length!==1)return null;
    const {targets,at,itemType,...data}=candidates[0];return data;
  }
  function install(){
    const module=game.modules.get("midi-qol");
    if(!module?.active)return {active:false};
    const supported=MIDI_VERSIONS.has(module.version);
    if(!supported)return {active:true,version:module.version,supported:false};
    Hooks.on("midi-qol.DamageRollComplete",remember);
    Hooks.on("midi-qol.RollComplete",workflow=>workflows.delete(workflow.id));
    api.midiContext=context;
    return {active:true,version:module.version,supported:true};
  }
  return {install,remember,context};
}
