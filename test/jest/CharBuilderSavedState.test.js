import "../../js/parser.js";
import "../../js/utils.js";
import {CharBuilderSavedState} from "../../js/charbuilder/charbuilder-saved-state.js";
import {CharBuilderUtil} from "../../js/charbuilder/charbuilder-util.js";

const HOSTILE = `"><img src=x onerror="alert(1)">`;

const DEFAULTS_BUILDER = {
	...Object.fromEntries(["classes", "customItems", "featuresCustom", "counters", "conditions", "wildShapeForms", "concentrationDcs", "companions"].map(k => [k, []])),
	...Object.fromEntries(["usesSpent", "usesRestsLeft"].map(k => [k, {}])),
	wildShape: null,
};

describe("Character builder saved states", () => {
	it("Should give properties the type of their default", () => {
		const defaults = {num: 3, str: "", arr: [], obj: {}, any: null};
		expect(CharBuilderSavedState.getOfDefaultTypes({num: "12", str: 5, arr: [1], obj: {a: 1}, any: "x"}, defaults))
			.toEqual({num: 12, str: "5", arr: [1], obj: {a: 1}, any: "x"});
		expect(CharBuilderSavedState.getOfDefaultTypes({num: HOSTILE, str: {}, arr: HOSTILE, obj: [], any: null}, defaults))
			.toEqual({num: 3, str: "", arr: [], obj: {}, any: null});
		expect(CharBuilderSavedState.getOfDefaultTypes({num: null, arr: null, other: 1}, defaults))
			.toEqual({num: null, str: "", arr: [], obj: {}, any: null, other: 1});
		[undefined, null, HOSTILE, []].forEach(state => expect(CharBuilderSavedState.getOfDefaultTypes(state, defaults)).toEqual(defaults));
	});

	it("Should include only known properties", () => {
		expect(CharBuilderSavedState.getBuilderState({counters: null, other: HOSTILE}, DEFAULTS_BUILDER)).toEqual(DEFAULTS_BUILDER);
		expect(CharBuilderSavedState.getBuilderState(undefined, DEFAULTS_BUILDER)).toEqual(DEFAULTS_BUILDER);
	});

	it("Should check the contents of play state", () => {
		const out = CharBuilderSavedState.getBuilderState({
			counters: [{id: "a"}, "b", null],
			conditions: ["prone", 3],
			usesSpent: {rage: "2", other: HOSTILE},
			concentrationDcs: [12, HOSTILE],
			companions: [{id: "a", uid: "owl|mm"}, {id: "b"}],
			wildShape: HOSTILE,
		}, DEFAULTS_BUILDER);
		expect(out).toEqual({
			...DEFAULTS_BUILDER,
			counters: [{id: "a"}],
			conditions: ["prone"],
			usesSpent: {rage: 2, other: 0},
			concentrationDcs: [12],
			companions: [{id: "a", uid: "owl|mm"}],
			wildShape: null,
		});
	});

	it("Should keep a valid Wild Shape form as it is", () => {
		const wildShape = {
			uid: "wolf|mm",
			name: "Wolf",
			str: 12,
			dex: 15,
			con: 12,
			ac: 13,
			speed: {walk: 40},
			saves: {},
			skills: {perception: 3},
			attacks: [{name: "Bite", toHit: 4, damage: "2d4+2", damageRoll: "2d4+2", damageType: "piercing", isRanged: false, range: "5 ft.", notes: []}],
			hpMax: 11,
			hpCurrent: 5,
		};
		expect(CharBuilderSavedState.getBuilderState({wildShape}, DEFAULTS_BUILDER).wildShape).toEqual(wildShape);
	});

	it("Should make the user's own text safe to render", () => {
		expect(CharBuilderUtil.getEntriesFromText(" One & {@b two}\n\nThree ")).toEqual(["One &amp; {@b two}", "Three"]);
		expect(CharBuilderUtil.getEntriesFromText("Manuscript: <i>old</i>")).toEqual(["Manuscript: &lt;i>old&lt;/i>"]);
		expect(CharBuilderUtil.getEntriesFromText(null)).toEqual([]);
		["javascript:x", "javajavascript:script:x", "java\tscript:x", "JaVaScRiPt :x", "vbscript:x"]
			.forEach(url => expect(CharBuilderUtil.getEntriesFromText(url).join("")).not.toMatch(/(?:java|vb)script\s*:/i));
	});
});
