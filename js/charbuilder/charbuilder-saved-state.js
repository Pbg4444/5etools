/**
 * Validate the types in saved states, as these may be shared by other users, and so could be malformed or malicious.
 * Note that strings are not sanitized, and should be escaped when rendered.
 */
export class CharBuilderSavedState {
	static _isObject (val) { return val != null && typeof val === "object" && !(val instanceof Array); }

	static _getNumber (val, fallback = 0) {
		if (typeof val === "number") return Number.isFinite(val) ? val : fallback;
		const num = typeof val === "string" && val.trim() ? Number(val) : NaN;
		return Number.isFinite(num) ? num : fallback;
	}

	static _getNumberOrNull (val) { return val == null ? null : this._getNumber(val, null); }

	static _getNumbers (obj) { return Object.fromEntries(Object.entries(this._isObject(obj) ? obj : {}).map(([k, v]) => [k, this._getNumber(v)])); }

	static _getObjects (arr) { return arr.filter(it => this._isObject(it)); }

	static _getStrings (arr) { return arr.filter(it => typeof it === "string"); }

	/* -------------------------------------------- */

	static _getOfDefaultType (val, valDefault) {
		if (val === undefined) return valDefault;
		if (valDefault == null) return val;
		if (valDefault instanceof Array) return val instanceof Array ? val : valDefault;
		if (typeof valDefault === "object") return this._isObject(val) ? val : valDefault;
		if (val === null) return val;
		if (typeof valDefault === "number") return this._getNumber(val, valDefault);
		if (typeof valDefault === "string") return typeof val === "object" ? valDefault : `${val}`;
		return val;
	}

	/** Convert values to the types of their defaults, or replace them with their defaults. */
	static getOfDefaultTypes (state, defaults) {
		const out = this._isObject(state) ? {...state} : {};
		Object.entries(defaults).forEach(([k, valDefault]) => out[k] = this._getOfDefaultType(out[k], valDefault));
		return out;
	}

	/** Includes every property in `defaults`, and no others. */
	static getBuilderState (state, defaults) {
		const typed = this.getOfDefaultTypes(state, defaults);
		const out = Object.fromEntries(Object.keys(defaults).map(k => [k, typed[k]]));
		["classes", "customItems", "featuresCustom", "counters"].forEach(k => out[k] = this._getObjects(out[k]));
		out.classes = out.classes.map(it => ({...it, level: this._getNumber(it.level, 1)}));
		["conditions", "wildShapeForms"].forEach(k => out[k] = this._getStrings(out[k]));
		["usesSpent", "usesRestsLeft"].forEach(k => out[k] = this._getNumbers(out[k]));
		out.concentrationDcs = out.concentrationDcs.map(it => this._getNumber(it)).filter(Boolean);
		out.companions = this._getObjects(out.companions).filter(it => typeof it.uid === "string");
		out.wildShape = this._getForm(out.wildShape);
		return out;
	}

	static _MAX_ASIS = 20;

	/** Unlike the builder's own state, includes any other properties, as these are added per feat. */
	static getStatGenState (state, defaults) {
		const out = this.getOfDefaultTypes(state, defaults);

		// Indices and scores, or `null` if not chosen
		Object.keys(out)
			.filter(k => defaults[k] === null || /_(?:ixFeat|ixFeatAbility|ixSel|asiPointOne|asiPointTwo)$/.test(k))
			.forEach(k => out[k] = this._getNumberOrNull(out[k]));
		Object.keys(out)
			.filter(k => /^common_cnt(?:Asi|FeatsCustom)$|__length$/.test(k))
			.forEach(k => out[k] = Math.max(0, Math.min(this._MAX_ASIS, Math.round(this._getNumber(out[k])))));

		out.rolled_rolls = this._getObjects(out.rolled_rolls).map(({total, txt}) => ({total: this._getNumber(total), txt: `${txt || ""}`}));

		out.pb_rules = this._getObjects(out.pb_rules)
			.filter(({entity}) => this._isObject(entity))
			.map(({id, entity}) => ({id: `${id}`, entity: {score: this._getNumber(entity.score), cost: this._getNumber(entity.cost)}}));
		if (!out.pb_rules.length) out.pb_rules = defaults.pb_rules;

		Object.keys(out)
			.filter(k => /^common_(?:race|background)ChoiceMetas(?:From|Weighted)$/.test(k))
			.forEach(k => {
				out[k] = this._getObjects(out[k])
					.filter(({ability}) => Parser.ABIL_ABVS.includes(ability))
					.map(it => ({...it, amount: this._getNumber(it.amount)}));
			});

		return out;
	}

	/** @see CharBuilderCreatures.getForm */
	static _getForm (form) {
		if (!this._isObject(form) || typeof form.uid !== "string") return null;
		return {
			uid: form.uid,
			name: `${form.name || form.uid.split("|")[0]}`,
			...Object.fromEntries(["str", "dex", "con", "ac"].map(k => [k, this._getNumber(form[k], 10)])),
			...Object.fromEntries(["speed", "saves", "skills"].map(k => [k, this._getNumbers(form[k])])),
			attacks: this._getObjects(form.attacks instanceof Array ? form.attacks : []).map(atk => ({
				name: `${atk.name || "Attack"}`,
				toHit: this._getNumber(atk.toHit),
				...Object.fromEntries(["damage", "damageRoll", "damageType"].map(k => [k, atk[k] ? `${atk[k]}` : null])),
				isRanged: !!atk.isRanged,
				range: `${atk.range || "5 ft."}`,
				notes: this._getStrings(atk.notes instanceof Array ? atk.notes : []),
			})),
			hpMax: this._getNumberOrNull(form.hpMax),
			hpCurrent: this._getNumberOrNull(form.hpCurrent),
		};
	}
}
