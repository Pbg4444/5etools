const TYPE_NUMBER = "number";
const TYPE_OBJECT = "object";
const TYPE_ABILITY = "ability";
const TYPE_ARRAY = "array";
/** As per `TYPE_ARRAY`, without `null` members. Single values are wrapped in an array. */
const TYPE_LIST = "list";
/** As per `TYPE_ARRAY`, with only object members. */
const TYPE_LIST_OBJECTS = "listObjects";

const PROPS_COMMON = {
	entries: TYPE_LIST,
	additionalSpells: TYPE_LIST_OBJECTS,
	optionalfeatureProgression: TYPE_LIST_OBJECTS,
	featProgression: TYPE_LIST_OBJECTS,
};

const PROPS_CASTER = {
	spellcastingAbility: TYPE_ABILITY,
	cantripProgression: TYPE_ARRAY,
	spellsKnownProgression: TYPE_ARRAY,
	spellsKnownProgressionFixed: TYPE_ARRAY,
	preparedSpellsProgression: TYPE_ARRAY,
};

const PROPS_ORIGIN = {
	ability: TYPE_LIST_OBJECTS,
	feats: TYPE_LIST_OBJECTS,
	prerequisite: TYPE_LIST_OBJECTS,
	skillProficiencies: TYPE_LIST_OBJECTS,
	languageProficiencies: TYPE_LIST_OBJECTS,
	toolProficiencies: TYPE_LIST_OBJECTS,
	weaponProficiencies: TYPE_LIST_OBJECTS,
	armorProficiencies: TYPE_LIST_OBJECTS,
	savingThrowProficiencies: TYPE_LIST_OBJECTS,
	skillToolLanguageProficiencies: TYPE_LIST_OBJECTS,
	expertise: TYPE_LIST_OBJECTS,
	resist: TYPE_LIST,
	immune: TYPE_LIST,
	vulnerable: TYPE_LIST,
	conditionImmune: TYPE_LIST,
};

/** Repairs common mistakes in (e.g. hand-written) homebrew, such as `null` values, or text in place of a list. */
export class CharBuilderDataRepair {
	static _PROPS = {
		class: {
			...PROPS_CASTER,
			hd: TYPE_OBJECT,
			proficiency: TYPE_LIST,
			startingProficiencies: TYPE_OBJECT,
			startingEquipment: TYPE_OBJECT,
			multiclassing: TYPE_OBJECT,
			classFeatures: TYPE_ARRAY,
			classTableGroups: TYPE_LIST_OBJECTS,
		},
		subclass: {
			...PROPS_CASTER,
			subclassFeatures: TYPE_ARRAY,
			subclassTableGroups: TYPE_LIST_OBJECTS,
		},
		race: {
			...PROPS_ORIGIN,
			size: TYPE_LIST,
		},
		background: {
			...PROPS_ORIGIN,
			startingEquipment: TYPE_LIST_OBJECTS,
		},
		feat: PROPS_ORIGIN,
		optionalfeature: {
			...PROPS_ORIGIN,
			featureType: TYPE_LIST,
		},
		spell: {
			level: TYPE_NUMBER,
			time: TYPE_LIST_OBJECTS,
			range: TYPE_OBJECT,
			components: TYPE_OBJECT,
			duration: TYPE_LIST_OBJECTS,
			meta: TYPE_OBJECT,
			classes: TYPE_OBJECT,
			damageInflict: TYPE_LIST,
			savingThrow: TYPE_LIST,
			spellAttack: TYPE_LIST,
		},
		item: {
			weight: TYPE_NUMBER,
			value: TYPE_NUMBER,
			ac: TYPE_NUMBER,
			property: TYPE_LIST,
		},
	};

	static mutRepair (ent, prop) {
		const types = {...PROPS_COMMON, ...this._PROPS[prop]};
		Object.entries(ent).forEach(([k, v]) => {
			const repaired = this._getRepaired(v, types[k]);
			if (repaired === undefined) delete ent[k];
			else if (repaired !== v) ent[k] = repaired;
		});
	}

	static _isObject (val) { return val != null && typeof val === "object" && !Array.isArray(val); }

	/** @return {*} `undefined` if the value cannot be used. */
	static _getRepaired (val, type) {
		if (val == null) return undefined;

		switch (type) {
			case TYPE_NUMBER: return typeof val === "number" ? val : Number.isNaN(Number(val)) ? undefined : Number(val);
			case TYPE_OBJECT: return this._isObject(val) ? val : undefined;
			case TYPE_ABILITY: {
				// E.g. "Wisdom"
				const ab = `${val}`.trim().slice(0, 3).toLowerCase();
				return Parser.ABIL_ABVS.includes(ab) ? ab : undefined;
			}
			case TYPE_ARRAY: return Array.isArray(val) ? val : undefined;
			case TYPE_LIST: return Array.isArray(val) ? this._getFiltered(val, it => it != null) : [val];
			case TYPE_LIST_OBJECTS: return Array.isArray(val) ? this._getFiltered(val, it => this._isObject(it)) : undefined;
			default: return val;
		}
	}

	static _getFiltered (arr, fn) { return arr.every(fn) ? arr : arr.filter(fn); }
}
