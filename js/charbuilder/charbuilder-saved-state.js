/**
 * Checks saved characters as they are loaded. These may come from other people (files, and links), and could be damaged
 * or made to do harm: whatever isn't of the expected type is converted, or replaced by its default. Text may still
 * contain anything, so must be escaped wherever it is shown.
 */
export class CharBuilderSavedState {
	static _isObject (val) { return val != null && typeof val === "object" && !(val instanceof Array); }

	static _getNumber (val, fallback = 0) {
		if (typeof val === "number") return Number.isFinite(val) ? val : fallback;
		const num = typeof val === "string" && val.trim() ? Number(val) : NaN;
		return Number.isFinite(num) ? num : fallback;
	}

	static _getNumbers (obj) { return Object.fromEntries(Object.entries(this._isObject(obj) ? obj : {}).map(([k, v]) => [k, this._getNumber(v)])); }

	static _getObjects (arr) { return arr.filter(it => this._isObject(it)); }

	static _getStrings (arr) { return arr.filter(it => typeof it === "string"); }

	/* -------------------------------------------- */

	/** Give every property the type of its default. */
	static getOfDefaultTypes (state, defaults) {
		const out = {...state};
		Object.entries(defaults).forEach(([k, valDefault]) => {
			const val = out[k];
			if (val == null || valDefault == null) return;
			if (typeof valDefault === "number") out[k] = this._getNumber(val, valDefault);
			else if (typeof valDefault === "string") out[k] = typeof val === "object" ? valDefault : `${val}`;
			else if (valDefault instanceof Array && !(val instanceof Array)) out[k] = valDefault;
			else if (this._isObject(valDefault) && !this._isObject(val)) out[k] = valDefault;
		});
		return out;
	}

	/** As above, plus the contents of those properties of the builder's state which the sheet relies on. */
	static getBuilderState (state, defaults) {
		const out = this.getOfDefaultTypes(state, defaults);
		["classes", "customItems", "featuresCustom", "counters"].filter(k => out[k]).forEach(k => out[k] = this._getObjects(out[k]));
		["conditions", "wildShapeForms"].filter(k => out[k]).forEach(k => out[k] = this._getStrings(out[k]));
		["usesSpent", "usesRestsLeft"].filter(k => out[k]).forEach(k => out[k] = this._getNumbers(out[k]));
		if (out.concentrationDcs) out.concentrationDcs = out.concentrationDcs.map(it => this._getNumber(it)).filter(Boolean);
		if (out.companions) out.companions = this._getObjects(out.companions).filter(it => typeof it.uid === "string");
		if (out.wildShape) out.wildShape = this._getForm(out.wildShape);
		return out;
	}

	/** See `CharBuilderCreatures.getForm`. */
	static _getForm (form) {
		if (!this._isObject(form) || typeof form.uid !== "string") return null;
		const getNumberOrNull = val => val == null ? null : this._getNumber(val);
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
			hpMax: getNumberOrNull(form.hpMax),
			hpCurrent: getNumberOrNull(form.hpCurrent),
		};
	}
}
