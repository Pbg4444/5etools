import "../../js/parser.js";
import "../../js/utils.js";
import "../../js/render.js";
import "../../js/utils-config.js";
import {CharBuilderFoundry, CharBuilderFoundryMaps} from "../../js/charbuilder/charbuilder-foundry.js";

describe("Character builder Foundry VTT conversion", () => {
	it("Should generate Foundry-style IDs", () => {
		const ids = [...new Array(50)].map(() => CharBuilderFoundry.getRandomId());
		ids.forEach(id => expect(id).toMatch(/^[A-Za-z0-9]{16}$/));
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("Should generate dnd5e identifiers", () => {
		expect(CharBuilderFoundry.getIdentifier("Eldritch Knight")).toBe("eldritch-knight");
		expect(CharBuilderFoundry.getIdentifier("Thieves' Cant")).toBe("thieves-cant");
		expect(CharBuilderFoundry.getIdentifier("  Path of the Berserker ")).toBe("path-of-the-berserker");
	});

	it("Should recognise Foundry actors", () => {
		expect(CharBuilderFoundry.isFoundryActor({type: "character", system: {}, items: []})).toBe(true);
		expect(CharBuilderFoundry.isFoundryActor({version: 1, builder: {}, statgen: {}})).toBe(false);
		expect(CharBuilderFoundry.isFoundryActor({state: {}})).toBe(false);
		expect(CharBuilderFoundry.isFoundryActor(null)).toBe(false);
	});

	it("Should decide an actor's rules edition from its core items", () => {
		const getItem = (type, rules) => ({type, system: {source: {rules}}});
		// A single 2024 item should not outweigh 2014 class/species/background items
		expect(CharBuilderFoundry._isModernActor({items: [getItem("class", "2014"), getItem("race", "2014"), getItem("tool", "2024")]})).toBe(false);
		expect(CharBuilderFoundry._isModernActor({items: [getItem("class", "2024"), getItem("background", "2024")]})).toBe(true);
		expect(CharBuilderFoundry._isModernActor({items: [{type: "class", system: {source: {book: "XPHB"}}}]})).toBe(true);
		expect(CharBuilderFoundry._isModernActor({items: []})).toBe(false);
	});

	it("Should normalize names for matching", () => {
		expect(CharBuilderFoundry._getNormName("Explorer\u2019s Pack")).toBe("explorer's pack");
		expect(CharBuilderFoundry._getNormName("Crossbow Bolts (20)")).toBe("crossbow bolts");
	});

	it("Should have invertible lookup tables", () => {
		const inv = CharBuilderFoundryMaps.getInverted(CharBuilderFoundryMaps.SKILL_TO_KEY);
		expect(inv.slt).toBe("sleight of hand");
		expect(CharBuilderFoundryMaps.getInverted(CharBuilderFoundryMaps.TOOL_TO_KEY).thief).toBe("thieves' tools");
		expect(Object.keys(CharBuilderFoundryMaps.SKILL_TO_KEY).sort()).toEqual(Object.keys(Parser.SKILL_TO_ATB_ABV).sort());
	});
});
