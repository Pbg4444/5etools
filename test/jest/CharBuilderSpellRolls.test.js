import fs from "fs";
import "../../js/parser.js";
import "../../js/utils.js";
import "../../js/render.js";
import "../../js/utils-config.js";
import {CharBuilderSpellRolls} from "../../js/charbuilder/charbuilder-spell-rolls.js";

const spells = ["phb", "xphb", "tce", "xge"]
	.flatMap(it => JSON.parse(fs.readFileSync(`./data/spells/spells-${it}.json`, "utf-8")).spell);

const getMeta = (uid, {level, totalLevel = 5, ...rest} = {}) => {
	const [name, source] = uid.split("|");
	const sp = spells.find(it => it.name === name && it.source === source);
	return CharBuilderSpellRolls.getMeta({sp, level: level ?? sp.level, totalLevel, abilityMod: 3, ...rest});
};

const getRolls = (uid, opts) => getMeta(uid, opts).rolls.map(({formula, label}) => `${formula} ${label}`);

describe("Character builder spell rolls", () => {
	it("Should find damage and healing", () => {
		expect(getRolls("Fireball|PHB")).toEqual(["8d6 fire damage"]);
		expect(getRolls("Cure Wounds|XPHB")).toEqual(["2d8+3 healing"]);
		expect(getRolls("False Life|XPHB")).toEqual(["2d4+4 temporary hit points"]);
		expect(getRolls("Conjure Fey|XPHB")).toEqual(["3d12+3 psychic damage"]);
		expect(getRolls("Meteor Swarm|XPHB")).toEqual(["20d6 fire damage", "20d6 bludgeoning damage"]);
	});

	it("Should scale with the level of the slot", () => {
		expect(getRolls("Fireball|PHB", {level: 5})).toEqual(["10d6 fire damage"]);
		expect(getRolls("Disintegrate|XPHB", {level: 7})).toEqual(["13d6+40 force damage"]);
		expect(getRolls("Ice Storm|XPHB", {level: 5})).toEqual(["3d10 bludgeoning damage", "4d6 cold damage"]);
		// Every two levels
		expect(getRolls("Spiritual Weapon|PHB", {level: 3})).toEqual(["1d8+3 force damage"]);
		expect(getRolls("Spiritual Weapon|PHB", {level: 4})).toEqual(["2d8+3 force damage"]);
		// Without a scaling tag
		expect(getRolls("Sleep|PHB", {level: 2})).toEqual(["7d8 hit points"]);
		expect(getRolls("False Life|PHB", {level: 2})).toEqual(["1d4+9 temporary hit points"]);
	});

	it("Should scale cantrips with the level of the character", () => {
		expect(getRolls("Fire Bolt|XPHB", {totalLevel: 4})).toEqual(["1d10 fire damage"]);
		expect(getRolls("Fire Bolt|XPHB", {totalLevel: 11})).toEqual(["3d10 fire damage"]);
		expect(getRolls("Green-Flame Blade|TCE", {totalLevel: 5})).toEqual(["1d8+3 fire damage to secondary creature", "1d8 fire damage on hit"]);
		// Homebrew cantrips may only scale in their text
		const sp = {name: "Homebrew", source: "HB", level: 0, entries: ["A creature takes {@damage 1d8} cold damage. This increases at 5th level ({@damage 2d8}), 11th level ({@damage 3d8}), and 17th level ({@damage 4d8})."]};
		expect(CharBuilderSpellRolls.getMeta({sp, level: 0, totalLevel: 12, abilityMod: 3}).rolls.map(it => it.formula)).toEqual(["3d8"]);
	});

	it("Should have an attack for each ray, and add up the darts of spells without attacks", () => {
		expect(getMeta("Scorching Ray|XPHB", {level: 3})).toMatchObject({isAttack: true, count: 4, rolls: [{formula: "2d6", formulaCrit: "4d6", isOnHit: true}]});
		expect(getMeta("Eldritch Blast|XPHB", {totalLevel: 11, damageBonus: 4})).toMatchObject({isAttack: true, count: 3, rolls: [{formula: "1d10+4", formulaCrit: "2d10+4"}]});
		expect(getMeta("Magic Missile|PHB", {level: 2})).toMatchObject({isAttack: false, rolls: [{formula: "4d4+4"}]});
		expect(getMeta("Chain Lightning|XPHB", {level: 7})).toMatchObject({isAttack: false, rolls: [{formula: "10d8"}]});
	});

	it("Should only double the dice which need a hit on a critical hit", () => {
		expect(getMeta("Ice Knife|XGE").rolls.map(({formula, isOnHit}) => [formula, isOnHit])).toEqual([["1d10", true], ["2d6", false]]);
	});

	it("Should ignore dice for later turns, other effects, and mishaps", () => {
		expect(getRolls("Witch Bolt|XPHB")).toEqual(["2d12 lightning damage"]);
		expect(getRolls("Enervation|XGE")).toEqual(["4d8 necrotic damage"]);
		expect(getRolls("Storm of Vengeance|XPHB")).toEqual(["2d6 thunder damage"]);
		expect(getRolls("Prismatic Spray|PHB")).toEqual(["10d6 damage"]);
		expect(getRolls("Spirit Guardians|XPHB")).toEqual(["3d8 damage"]);
		["Bless|XPHB", "Hunter's Mark|XPHB", "Divine Favor|XPHB", "Teleport|XPHB", "Dimension Door|XPHB", "Light|XPHB"]
			.forEach(uid => expect(getMeta(uid)).toMatchObject({isAttack: false, rolls: []}));
	});
});
