/**
 * Proficiencies which class and subclass features grant (e.g. a College of Lore Bard's "Bonus Proficiencies"). Unlike
 *  those of species, backgrounds, and feats, these are only given in the features' text.
 */
export class CharBuilderFeatureProfs {
	static _WORD_TO_NUM = {one: 1, another: 1, two: 2, three: 3, four: 4, five: 5};
	static _RE_COUNT = "one|another|two|three|four|five";

	/** Class → feature → its proficiencies. */
	static _cache = new WeakMap();

	/**
	 * @param entity The feature.
	 * @param cls Its class.
	 * @param pools The summary's option pools.
	 * @return {{armor: string[], weapons: string[], skill: ?object, tool: ?object, language: ?object}} The last three as
	 *  per e.g. a background's `skillProficiencies`.
	 */
	static get (entity, {cls, pools}) {
		if (!this._cache.has(cls)) this._cache.set(cls, new WeakMap());
		const cacheCls = this._cache.get(cls);
		if (!cacheCls.has(entity)) cacheCls.set(entity, this._get({text: this._getText(entity), cls, pools}));
		return cacheCls.get(entity);
	}

	/** A feature's text, without that of options to choose from (e.g. a 2024 Cleric's Protector). */
	static _getText (entity) {
		const out = [];
		const walk = ent => {
			if (typeof ent === "string") return out.push(Renderer.stripTags(ent));
			if (ent instanceof Array) return ent.forEach(walk);
			if (!ent || typeof ent !== "object" || ent.type === "options") return;
			[ent.entries, ent.items, ent.entry].forEach(walk);
		};
		walk(entity.entries);
		return out.join(" ");
	}

	static _get ({text, cls, pools}) {
		const out = {armor: [], weapons: [], skill: null, tool: null, language: null};
		// (e.g. "Choose one of the following skills: ... You have proficiency in that skill.")
		const isChosenSkill = /\byou have proficiency in that skill\b/i.test(text);

		text
			.split(/(?<=\.)\s+/)
			// (What is gained instead, if the character already has it)
			.filter(sentence => !/^(?:if (?!it is a humanoid)|alternatively)/i.test(sentence))
			.map(sentence => sentence.replace(/,? or if you already.*$/i, ""))
			.forEach(sentence => {
				if (/\b(?:gains?|become)\b[^.]*\b(?:proficien(?:cy|t)|training)\b/i.test(sentence) || (isChosenSkill && /\bchoose one of the following skills:/i.test(sentence))) {
					out.armor.push(...this._getArmor(sentence));
					out.weapons.push(...this._getWeapons(sentence));
					out.skill = this._getMerged(out.skill, this._getSkills({sentence, cls, names: pools.skill}));
					out.tool = this._getMerged(out.tool, this._getTools({sentence, names: pools.tool}));
				}
				out.language = this._getMerged(out.language, this._getLanguages({sentence, names: pools.language}));
			});

		return out;
	}

	static _getMerged (a, b) {
		if (!a || !b) return a || b;
		const choose = [a.choose, b.choose].flat().filter(Boolean);
		const out = {...a, ...b};
		["any", "anyArtisansTool", "anyGamingSet"].forEach(k => { if (a[k] && b[k]) out[k] = a[k] + b[k]; });
		if (choose.length) out.choose = choose;
		return out;
	}

	static _getNamesIn (str, names) {
		const strLower = str.toLowerCase();
		return names.filter(name => new RegExp(`\\b${RegExp.escape(name)}(?!\\w)`).test(strLower));
	}

	static _getFixed (names) { return names.length ? Object.fromEntries(names.map(name => [name, true])) : null; }

	/* -------------------------------------------- */

	static _getArmor (sentence) {
		return [
			...["light", "medium", "heavy"].filter(it => new RegExp(`\\b(?:${it}|all) armor\\b`, "i").test(sentence)),
			...(/\bshields?\b/i.test(sentence) ? ["shield"] : []),
		];
	}

	static _getWeapons (sentence) {
		// (e.g. "Melee Martial weapons that don't have the Two-Handed or Heavy property", "Martial Ranged weapons")
		const mByProperty = /\b(?:(?:melee|ranged) martial weapons that don't have the .+? property|martial ranged weapons)\b/i.exec(sentence);
		if (mByProperty) return [mByProperty[0]];
		return [
			...(/\bsimple (?:and martial )?weapons\b/i.test(sentence) ? ["simple"] : []),
			...(/\bmartial weapons\b/i.test(sentence) ? ["martial"] : []),
			...(/\bone-handed melee weapon\b/i.test(sentence) ? ["One-handed melee weapon (one type of your choice)"] : []),
			...(/\bthe scimitar\b/i.test(sentence) ? ["{@item scimitar|phb|scimitars}"] : []),
		];
	}

	static _getSkills ({sentence, cls, names}) {
		// (e.g. "one of the following skills of your choice: Arcana, History, or Religion")
		const mList = new RegExp(`\\b(${this._RE_COUNT}) (?:of (?:the following|these) )?skills?\\b[^.:]*:(.+)`, "i").exec(sentence);
		if (mList) return {choose: {from: this._getNamesIn(mList[2], names), count: this._WORD_TO_NUM[mList[1].toLowerCase()]}};

		const mNamed = /\b(?:in|with|either) (?:either )?the ([^.:]*?) skills?\b/i.exec(sentence);
		const named = mNamed ? this._getNamesIn(mNamed[1], names) : [];

		const mAny = new RegExp(`\\b(${this._RE_COUNT}) skills? of your choice\\b( from the [\\w ]*?\\bavailable to\\b)?`, "i").exec(sentence);
		if (mAny) {
			const count = this._WORD_TO_NUM[mAny[1].toLowerCase()];
			const fromClass = mAny[2] ? cls.startingProficiencies?.skills?.[0]?.choose?.from : null;
			return fromClass ? {choose: {from: [...new Set([...named, ...fromClass])], count}} : {any: count};
		}

		// (e.g. "the Intimidation or Persuasion skill (your choice)")
		if (named.length > 1 && /\bor\b/i.test(mNamed[1])) return {choose: {from: named, count: 1}};
		return this._getFixed(named);
	}

	static _getTools ({sentence, names}) {
		const mChoice = /\byour choice of ([^.:]+? or [^.:]+)/i.exec(sentence);
		const namesChoice = mChoice ? this._getNamesIn(mChoice[1], names) : [];
		if (namesChoice.length > 1) return {choose: {from: namesChoice, count: 1}};

		const out = this._getFixed(this._getNamesIn(sentence, names)) || {};
		[
			["anyArtisansTool", "(?:types? of )?artisan's tools"],
			["anyGamingSet", "(?:types? of )?gaming sets?"],
			["any", "tools"],
		].forEach(([key, re]) => {
			const m = new RegExp(`\\b(${this._RE_COUNT}) ${re} of your choice\\b`, "i").exec(sentence);
			if (m) out[key] = this._WORD_TO_NUM[m[1].toLowerCase()];
		});
		return Object.keys(out).length ? out : null;
	}

	static _getLanguages ({sentence, names}) {
		const m = /\b(?:learn(?:ed)?|know|speak, read, and write)\b(.+)/i.exec(sentence);
		if (!m) return null;

		const out = {};
		const mAny = new RegExp(`\\b(${this._RE_COUNT})(?: other| additional)? languages? (?:of your choice|from the language tables)`, "i").exec(m[1]);
		if (mAny) out.any = this._WORD_TO_NUM[mAny[1].toLowerCase()];

		// (Not e.g. "Draconic or one other language of your choice")
		if (!/\bor one other language\b/i.test(m[1])) {
			const secret = this._getNamesIn(m[1], ["thieves' cant", "druidic"]);
			const spoken = /\bspeak, read, and write (\w+)/i.exec(sentence)?.[1];
			Object.assign(out, this._getFixed([...secret, ...(spoken ? this._getNamesIn(spoken, names) : [])]));
		}
		return Object.keys(out).length ? out : null;
	}
}
