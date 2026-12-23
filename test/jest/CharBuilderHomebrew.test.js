import "../../js/parser.js";
import "../../js/utils.js";
import "../../js/render.js";
import "../../js/utils-config.js";
import {CharBuilderDataRepair} from "../../js/charbuilder/charbuilder-data-repair.js";
import {CharBuilderFeaturePassives} from "../../js/charbuilder/charbuilder-feature-passives.js";
import {CharBuilderResources} from "../../js/charbuilder/charbuilder-resources.js";
import {CharBuilderUtil} from "../../js/charbuilder/charbuilder-util.js";

const SOURCE = "MyHomebrew";

const getCls = props => ({name: "Psion", source: SOURCE, hd: {number: 1, faces: 8}, ...props});
const getRepaired = (ent, prop) => {
	CharBuilderDataRepair.mutRepair(ent, prop);
	return ent;
};

describe("Character builder homebrew repair", () => {
	it("Should remove null values", () => {
		expect(getRepaired({name: "A", ability: null, entries: ["x", null]}, "feat")).toEqual({name: "A", entries: ["x"]});
	});

	it("Should convert values to the expected type, or remove them", () => {
		expect(getRepaired({size: "M", ability: "str", resist: "fire", feats: [null, {any: 1}]}, "race")).toEqual({size: ["M"], resist: ["fire"], feats: [{any: 1}]});
		expect(getRepaired({level: "1", range: "60 feet"}, "spell")).toEqual({level: 1});
		expect(getRepaired({hd: "d8", spellcastingAbility: "Wisdom"}, "class")).toEqual({spellcastingAbility: "wis"});
	});

	it("Should only change properties of the given type of entity", () => {
		expect(getRepaired({range: "80/320", ability: {static: {str: 19}}, weight: 1}, "item")).toEqual({range: "80/320", ability: {static: {str: 19}}, weight: 1});
	});
});

describe("Character builder homebrew classes", () => {
	it("Should use a d8 hit die by default", () => {
		expect(CharBuilderUtil.getHitDieFaces({name: "A"})).toBe(8);
		expect(CharBuilderUtil.getHitDieFaces({name: "A", hd: {number: 12, faces: 1}})).toBe(12);
	});

	it("Should find the official class which a class is based on", () => {
		expect(CharBuilderUtil.getBaseClassName({name: "Warlock (Revised)", source: SOURCE})).toBe("Warlock");
		expect(CharBuilderUtil.getBaseClassName({name: "Psion", source: SOURCE})).toBe("Psion");
	});

	it("Should use spell slots from the class table", () => {
		const cls = getCls({
			spellcastingAbility: "int",
			classTableGroups: [{title: "Spell Slots per Spell Level", colLabels: ["1st", "2nd"], rowsSpellProgression: [[2, 0], [3, 0], [4, 2]]}],
		});
		expect(CharBuilderUtil.getSpellSlots([{cls, level: 3}]).slots.slice(0, 3)).toEqual([4, 2, 0]);
	});

	it("Should list counters from the class table, if regained", () => {
		const cls = getCls({classTableGroups: [{colLabels: ["Psi Points", "Talents Known"], rows: [[2, 1], [4, 2], [6, 2]]}]});
		const features = [{name: "Psionics", origin: "Psion", entity: {name: "Psionics", source: SOURCE, entries: ["You have a number of psi points. You regain all spent psi points when you finish a long rest."]}}];
		const resources = CharBuilderResources.getResources({metas: [{cls, sc: null, level: 3}], features, mods: {}, pb: 2});
		expect(resources.map(({name, max, recharge}) => ({name, max, recharge}))).toEqual([{name: "Psi Points", max: 6, recharge: "long"}]);
	});
});

describe("Character builder feature bonuses", () => {
	const getPassives = text => CharBuilderFeaturePassives.getPassives({
		features: [{name: "Test", entity: {name: "Test", source: SOURCE, entries: [text]}}],
		metas: [{cls: getCls(), sc: null, level: 5}],
	});

	it("Should parse permanent bonuses", () => {
		expect(getPassives("You gain proficiency in Wisdom saving throws.").saves).toEqual(["wis"]);
		expect(getPassives("Your speed increases by 10 feet while you aren't wearing heavy armor.").speedBonuses).toEqual([{name: "Test", bonus: 10, armorBlocked: ["heavy"], isNoShield: false}]);
		expect(getPassives("You gain a climbing speed equal to your walking speed.").speeds.map(({speed}) => speed)).toEqual([{climb: true}]);
		expect(getPassives("While you are not wearing any armor, your AC equals 10 + your Dexterity modifier + your Charisma modifier.").unarmoredDefenses)
			.toEqual([{name: "Test", base: 10, isDex: true, abilities: ["cha"], isNoShield: false}]);
	});

	it("Should ignore temporary bonuses", () => {
		expect(getPassives("As a bonus action, you can focus. Your speed increases by 10 feet until the end of your turn.").speedBonuses).toEqual([]);
		expect(getPassives("While you are raging, your speed increases by 10 feet.").speedBonuses).toEqual([]);
		expect(getPassives("You have advantage on Wisdom saving throws.").saves).toEqual([]);
	});
});
