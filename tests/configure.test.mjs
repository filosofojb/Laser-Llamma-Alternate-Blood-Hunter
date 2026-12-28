import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createConfiguration} from "../scripts/configure.mjs";
import {ID, enabled, item} from "../scripts/rules.mjs";
import {document, randomID} from "./foundry.mjs";

const bundle = JSON.parse(await readFile(new URL("../feature-data.json", import.meta.url), "utf8"));
Object.assign(globalThis, {
  foundry: {utils: {deepClone: structuredClone, randomID}},
  game: {world: {id: "test", title: "Test"}, version: "13", system: {version: "5.3.3"}},
  location: {host: "localhost"},
  fetch: async () => ({json: async () => bundle}),
  saveDataToFile() {}
});

async function configure(choices, existing = []) {
  const actor = document({
    name: "Hunter", isOwner: true, system: {skills: {}}, toObject: () => ({}),
    items: [
      document({name: "Alternate Blood Hunter", type: "class", system: {levels: 7}}),
      document({name: "Order of Salt & Iron", type: "subclass", system: {}}),
      ...existing
    ],
    async createEmbeddedDocuments(type, data) {
      assert.equal(type, "Item");
      const created = data.map(document);
      this.items.push(...created);
      return created;
    }
  });
  const api = {
    compatible: () => true, escape: String, confirm: async () => true,
    effects: {refresh() {}}, chat() {},
    async choose({title, options}) {
      if (!title.includes("Blood Rite")) return options[0].value;
      const choice = choices.shift();
      assert.ok(choice === null || options.some(o => o.value === choice));
      return choice;
    }
  };
  await createConfiguration(api).configure(actor);
  assert.equal(choices.length, 0);
  assert.ok(enabled(actor));
  return actor;
}

test("closing the rite chooser still enables other features at level 7", async () => {
  const actor = await configure([null]);
  assert.ok(!actor.items.some(i => i.name.startsWith("Rite of ")));
  assert.ok(Object.values(item(actor, "Crimson Offering").getFlag(ID, "actions")).includes("offering"));
});

test("skipping new rites preserves the existing rite's spent use and sets up its activity", async () => {
  const rite = document({name: "Rite of Agony", type: "feat", system: {uses: {spent: 1}}});
  const actor = await configure(["skip"], [rite]);
  assert.deepEqual(actor.items.filter(i => i.name.startsWith("Rite of ")), [rite]);
  assert.equal(rite.system.uses.spent, 1);
  const activity = Object.values(rite.system.activities).find(a => a.name === "Invoke Rite");
  assert.equal(rite.getFlag(ID, "actions")[activity._id], "rite");
});

test("closing the chooser after one selection keeps that rite", async () => {
  const actor = await configure(["Rite of Binding", null]);
  assert.deepEqual(actor.items.filter(i => i.name.startsWith("Rite of ")).map(i => i.name), ["Rite of Binding"]);
});

test("unrelated feats and spells keep their own activities and uses", async () => {
  const other = document({type: "feat", name: "Knowledge", system: {activities: {a: {name: "Study"}}}});
  const spell = document({type: "spell", name: "Rite of Binding", system: {}});
  const actor = await configure(["skip"], [other, spell]);
  await createConfiguration({}).refreshUses(actor);
  assert.deepEqual(other.system, {activities: {a: {name: "Study"}}});
  assert.deepEqual(spell.system, {});
});
