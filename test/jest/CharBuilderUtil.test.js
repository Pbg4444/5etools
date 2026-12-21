import "../../js/parser.js";
import "../../js/utils.js";
import "../../js/render.js";
import "../../js/utils-config.js";
import {CharBuilderUtil} from "../../js/charbuilder/charbuilder-util.js";

const getCls = ({name, faces, casterProgression = null, edition = null}) => ({name, source: "PHB", hd: {number: 1, faces}, casterProgression, edition});

const FIGHTER = getCls({name: "Fighter", faces: 10});
const WIZARD = getCls({name: "Wizard", faces: 6, casterProgression: "full"});
const PALADIN = getCls({name: "Paladin", faces: 10, casterProgression: "1/2"});
const PALADIN_2024 = getCls({name: "Paladin", faces: 10, casterProgression: "1/2", edition: "one"});
const ELDRITCH_KNIGHT = {name: "Eldritch Knight", casterProgression: "1/3"};

describe("Character builder basics", () => {
	it("Should compute ability modifiers", () => {
		expect(CharBuilderUtil.getAbilityMod(10)).toBe(0);
		expect(CharBuilderUtil.getAbilityMod(8)).toBe(-1);
		expect(CharBuilderUtil.getAbilityMod(15)).toBe(2);
		expect(CharBuilderUtil.getAbilityMod(20)).toBe(5);
	});

	it("Should compute proficiency bonus by total level", () => {
		expect(CharBuilderUtil.getProficiencyBonus(1)).toBe(2);
		expect(CharBuilderUtil.getProficiencyBonus(5)).toBe(3);
		expect(CharBuilderUtil.getProficiencyBonus(17)).toBe(6);
	});
});

describe("Character builder hit points", () => {
	it("Should use the max die at first level, and the fixed value thereafter", () => {
		// 10 + 2, then 4 x (6 + 2)
		expect(CharBuilderUtil.getMaxHp({classMetas: [{cls: FIGHTER, level: 5}], conMod: 2})).toBe(44);
	});

	it("Should handle multiclassing and bonuses", () => {
		// Fighter 3: 10 + 6 + 6; Wizard 2: 4 + 4; +1/level; +3 flat
		expect(CharBuilderUtil.getMaxHp({
			classMetas: [{cls: FIGHTER, level: 3}, {cls: WIZARD, level: 2}],
			conMod: 0,
			hpPerLevelBonus: 1,
			hpBonus: 3,
		})).toBe(30 + 5 + 3);
	});

	it("Should give at least 1 HP per level", () => {
		expect(CharBuilderUtil.getMaxHp({classMetas: [{cls: WIZARD, level: 3}], conMod: -5})).toBe(3);
	});

	it("Should use hit points chosen per level (e.g. rolled) instead of the average", () => {
		// 10 + 2; level 2 rolled 3; level 3 average 6; level 4 rolled 10; each + 2
		expect(CharBuilderUtil.getMaxHp({classMetas: [{cls: FIGHTER, level: 4, hpByLevel: {2: 3, 4: 10}}], conMod: 2})).toBe(12 + 5 + 8 + 12);
		// The starting class' first level always has the maximum
		expect(CharBuilderUtil.getMaxHp({classMetas: [{cls: FIGHTER, level: 1, hpByLevel: {1: 2}}], conMod: 0})).toBe(10);
	});

	it("Should give hit die values by mode", () => {
		expect(CharBuilderUtil.getHitDieValue(10, CharBuilderUtil.HP_MODE_AVERAGE)).toBe(null);
		expect(CharBuilderUtil.getHitDieValue(10, CharBuilderUtil.HP_MODE_MAX)).toBe(10);
		expect(CharBuilderUtil.getHitDieValue(10, CharBuilderUtil.HP_MODE_MIN)).toBe(1);
		expect(CharBuilderUtil.getHitDieValue(10, CharBuilderUtil.HP_MODE_ROLL, {fnRandom: faces => faces - 1})).toBe(9);
	});

	it("Should summarize hit dice", () => {
		expect(CharBuilderUtil.getHitDiceSummary([{cls: WIZARD, level: 2}, {cls: FIGHTER, level: 3}])).toBe("3d10 + 2d6");
	});
});

describe("Character builder spellcasting", () => {
	it("Should compute caster levels", () => {
		expect(CharBuilderUtil.getCasterLevel({cls: WIZARD, level: 5})).toBe(5);
		expect(CharBuilderUtil.getCasterLevel({cls: PALADIN, level: 5})).toBe(2);
		expect(CharBuilderUtil.getCasterLevel({cls: PALADIN_2024, level: 5})).toBe(3);
		expect(CharBuilderUtil.getCasterLevel({cls: FIGHTER, sc: ELDRITCH_KNIGHT, level: 5})).toBe(1);
		expect(CharBuilderUtil.getCasterLevel({cls: FIGHTER, level: 5})).toBe(0);
	});

	it("Should use the multiclass spell slot table for multiple casters", () => {
		const {slots, pact} = CharBuilderUtil.getSpellSlots([
			{cls: FIGHTER, sc: ELDRITCH_KNIGHT, level: 3},
			{cls: WIZARD, level: 2},
		]);
		expect(slots).toEqual([4, 2, 0, 0, 0, 0, 0, 0, 0]);
		expect(pact).toBe(null);
	});

	it("Should have no slots for non-casters", () => {
		expect(CharBuilderUtil.getSpellSlots([{cls: FIGHTER, level: 10}]).slots).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]);
	});

	it("Should evaluate prepared spell formulae", () => {
		expect(CharBuilderUtil.evaluatePreparedFormula("<$level$> + <$int_mod$>", {level: 5, abilityMods: {int: 3}})).toBe(8);
		expect(CharBuilderUtil.evaluatePreparedFormula("<$level$> / 2 + <$wis_mod$>", {level: 3, abilityMods: {wis: 2}})).toBe(3);
		expect(CharBuilderUtil.evaluatePreparedFormula("<$level$> / 2 + <$cha_mod$>", {level: 1, abilityMods: {cha: -1}})).toBe(1);
		expect(CharBuilderUtil.evaluatePreparedFormula("alert(1)", {level: 1, abilityMods: {}})).toBe(null);
	});
});

describe("Character builder proficiencies", () => {
	it("Should split fixed proficiencies and choices", () => {
		const meta = CharBuilderUtil.getProfSetMeta({athletics: true, choose: {from: ["arcana", "history"], count: 1}}, CharBuilderUtil.PROF_TYPE_SKILL);
		expect(meta.fixed).toEqual(["athletics"]);
		expect(meta.choices).toEqual([{count: 1, from: ["arcana", "history"], pools: []}]);
	});

	it("Should clean proficiency names", () => {
		expect(CharBuilderUtil.getCleanProfName("{@item shield|phb|shields}")).toBe("shield");
		expect(CharBuilderUtil.getCleanProfName("light")).toBe("light");
	});
});

describe("Character builder class choices", () => {
	it("Should find the first level a progression grants anything", () => {
		expect(CharBuilderUtil.getProgressionFirstLevel({"19": 1})).toBe(19);
		expect(CharBuilderUtil.getProgressionFirstLevel([0, 2, 2, 3])).toBe(2);
		expect(CharBuilderUtil.getProgressionFirstLevel(null)).toBe(null);
	});

	it("Should find choices between features offered within a feature", () => {
		const getFeature = (name, level) => ({name, source: "XPHB", className: "Cleric", classSource: "XPHB", level, __prop: "classFeature", entries: ["..."]});
		const cls = {
			name: "Cleric",
			source: "XPHB",
			classFeatures: [
				[
					{
						...getFeature("Divine Order", 1),
						entries: [
							"Choose one.",
							{type: "entries", entries: [{type: "options", count: 1, entries: [getFeature("Protector", 1), getFeature("Thaumaturge", 1)]}]},
						],
					},
				],
			],
		};
		const groups = CharBuilderUtil.getFeatureOptionGroups({cls, level: 1});
		expect(groups.length).toBe(1);
		expect(groups[0].feature.name).toBe("Divine Order");
		expect(groups[0].count).toBe(1);
		expect(groups[0].options.map(it => it.name)).toEqual(["Protector", "Thaumaturge"]);
	});

	it("Should list feat progressions which grant feats by the given level", () => {
		const cls = {featProgression: [{name: "Fighting Style", category: ["FS"], progression: {"1": 1}}, {name: "Epic Boon", category: ["EB"], progression: {"19": 1}}]};
		expect(CharBuilderUtil.getFeatProgressions({cls, level: 5}).map(it => it.name)).toEqual(["Fighting Style"]);
		expect(CharBuilderUtil.getFeatProgressions({cls, level: 19}).map(it => it.name)).toEqual(["Fighting Style", "Epic Boon"]);
	});
});
