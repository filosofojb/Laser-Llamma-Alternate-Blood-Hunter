import {test, beforeEach} from "node:test";
import assert from "node:assert/strict";
import {ID} from "../scripts/rules.mjs";
import {riteOptions} from "../scripts/rites.mjs";
import {document} from "./foundry.mjs";

const hooks = {};
const register = (name, callback) => { hooks[name] = callback; };
Object.assign(globalThis, {
  Hooks: {once: register, on: register},
  game: {
    modules: new Map([[ID, {}]]), release: {generation: 13}, system: {id: "dnd5e", version: "5.3.3"},
    users: [], user: {id: "player", targets: []}, socket: {on() {}}, time: {worldTime: 100}
  },
  ChatMessage: {getSpeaker() {}, create() {}},
  Roll: class { total = 3; evaluate() { return this; } toMessage() {} }
});
await import("../scripts/main.mjs");
hooks.ready();
const api = game.modules.get(ID).api;
const target = document({
  uuid: "Actor.target", system: {traits: {}, attributes: {hp: {value: 20}}},
  rollSavingThrow: () => [{total: 1}], calculateDamage: () => ({amount: 15}), applyDamage() {}
});
let actor, hp, effects, choices;
beforeEach(() => {
  hp = {value: 30, max: 30, tempmax: 0};
  actor = document({
    uuid: "Actor.hunter", isOwner: true, flags: {[ID]: {enabled: true}},
    system: {attributes: {hp, prof: 3}, abilities: {wis: {mod: 3}}},
    items: [
      {type: "class", name: "Alternate Blood Hunter", system: {levels: 7}},
      {type: "subclass", name: "Order of Salt & Iron"}
    ]
  });
  effects = [];
  choices = [];
  game.user.targets = [{actor: target}];
  api.distance = () => 5;
  api.effects.put = (actor, key, name) => effects.push(name);
  api.confirm = () => false;
  api.choose = ({options}) => {
    const choice = choices.shift();
    assert.ok(choice === null || options.some(o => o.value === choice), "Unexpected choice " + choice);
    return choice;
  };
});

async function rest(type) {
  const result = {type, longRest: type === "long", updateData: {}};
  hooks["dnd5e.preRestCompleted"](actor, result, {type});
  await actor.update(result.updateData);
}

test("the panel works without any rite items, with separate charges and short rest recovery", async () => {
  choices.push("rite", "Rite of Anxiety");
  await api.use(actor, "panel");
  await api.use(actor, "rite", "Rite of Binding");
  assert.deepEqual(effects, ["Rite of Anxiety", "Rite of Binding"]);
  assert.equal(hp.value, 30);
  assert.equal(actor.items.length, 2);
  await api.use(actor, "rite", "Anxiety");
  assert.equal(hp.value, 27);
  assert.equal(hp.tempmax, -3);
  await rest("short");
  await api.use(actor, "rite", "Anxiety");
  assert.equal(hp.value, 27);
  assert.equal(actor.getFlag(ID, "vitalReduction"), 3);
});

test("Spectral Nature uses its own charge without Blood Rites or a rite selection", async () => {
  const spectral = document({
    name: "Spectral Nature", type: "feat", system: {uses: {max: 3, spent: 0}},
    flags: {[ID]: {actions: {enter: "spectral"}}}
  });
  actor.items.push(spectral);
  actor.effects = [];
  actor.getActiveTokens = () => [];
  actor.createEmbeddedDocuments = (type, data) => {
    assert.equal(type, "ActiveEffect");
    actor.effects.push(...data.map(document));
    return actor.effects;
  };
  assert.equal(hooks["dnd5e.preUseActivity"]({id: "enter", actor, item: spectral}), false);
  await api.queue(actor, () => {});
  assert.equal(spectral.system.uses.spent, 1);
  assert.equal(actor.effects[0].getFlag(ID, "key"), "spectral");
  assert.equal(actor.getFlag(ID, "riteUses"), undefined);
  assert.equal(hp.value, 30);
});

test("a standalone activity, a detached clone and the chooser share the original counter", async () => {
  const feat = document({type: "feat", name: "Rite of Anxiety", system: {uses: {max: 1, spent: 0}}});
  actor.items.push(feat);
  const clone = document({actor, id: feat.id, name: feat.name, type: feat.type});
  assert.equal(hooks["dnd5e.preUseActivity"]({name: "Invoke Rite", item: clone}), false);
  await api.queue(actor, () => {});
  assert.equal(feat.system.uses.spent, 1);
  choices.push("Rite of Anxiety");
  await api.use(actor, "rite", {name: "Blood Rites"});
  assert.equal(hp.value, 27);
  actor.items.pop();
  await api.use(actor, "rite", feat.name);
  assert.equal(hp.value, 24);
});

test("adding a renamed feature after using the panel cannot grant another free use", async () => {
  await api.use(actor, "rite", "Binding");
  const feat = document({type: "feat", name: "Vínculo", flags: {[ID]: {riteKey: "Binding"}}, system: {uses: {max: 1, spent: 0}}});
  actor.items.push(feat);
  await api.use(actor, "rite", feat);
  assert.equal(hp.value, 27);
  assert.deepEqual(effects, ["Rite of Binding", "Rite of Binding"]);
});

test("no automatic specialist prompt on an empty sheet, manual choice and long rest still work", async () => {
  await api.configuration.specialist(actor, {automatic: true});
  assert.ok(!riteOptions(actor, {specialist: true}).some(o => o.value === "Rite of Knowledge"));
  choices.push("Rite of Anxiety");
  await api.use(actor, "specialist");
  await api.use(actor, "rite", "Anxiety");
  await api.use(actor, "rite", "Anxiety");
  assert.equal(hp.value, 30);
  await api.use(actor, "rite", "Anxiety");
  assert.equal(hp.value, 27);
  await rest("long");
  assert.equal(actor.getFlag(ID, "specialistCanChoose"), true);
  await api.use(actor, "rite", "Anxiety");
  assert.equal(hp.value, 27);
});

test("a new item inherits the extra use previously selected without a sheet item", async () => {
  choices.push("Rite of Binding");
  await api.use(actor, "specialist");
  await api.use(actor, "rite", "Binding");
  const feat = document({type: "feat", name: "Rite of Binding", system: {uses: {max: "1", spent: 0}}});
  actor.items.push(feat);
  await api.use(actor, "rite", feat);
  assert.equal(hp.value, 30);
  assert.deepEqual(feat.system.uses, {max: "2", spent: 2});
  await api.use(actor, "rite", feat);
  assert.equal(hp.value, 27);
});

test("cancellation, level, reaction, range, target and ownership checks precede spending", async () => {
  choices.push(null);
  await api.use(actor, "rite");
  assert.ok(!riteOptions(actor).some(o => o.value === "Rite of Reaping"));
  await assert.rejects(api.use(actor, "rite", "Reaping"), /level 17/);
  actor.effects = [document({flags: {[ID]: {noReactions: true}}})];
  await assert.rejects(api.use(actor, "rite", "Blindness"), /reactions/);
  await assert.rejects(api.use(actor, "rite", "Agony", []), /Target/);
  api.distance = () => 40;
  await assert.rejects(api.use(actor, "rite", "Agony"), /outside/);
  actor.isOwner = false;
  await assert.rejects(api.use(actor, "rite", "Agony"), /own/);
  assert.equal(actor.getFlag(ID, "riteUses"), undefined);
  assert.equal(hp.value, 30);
});

test("empowerment, manual Knowledge and stand-alone sacrifice retain the HP cost", async () => {
  api.confirm = () => true;
  await api.use(actor, "rite", "Anxiety");
  choices.push("manual");
  await api.use(actor, "rite", "Knowledge", []);
  await api.use(actor, "sacrifice");
  assert.equal(hp.value, 21);
  assert.equal(hp.tempmax, -9);
});

test("Reaping cannot be repeated by paying HP without a sheet item", async () => {
  actor.items[0].system.levels = 17;
  await api.use(actor, "rite", "Reaping");
  await assert.rejects(api.use(actor, "rite", "Reaping"), /no uses remaining/);
  await rest("short");
  await api.use(actor, "rite", "Reaping");
  assert.equal(hp.value, 30);
});
