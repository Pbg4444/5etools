import {CharBuilderResources} from "./charbuilder-resources.js";
import {CharBuilderUtil} from "./charbuilder-util.js";

/** Permanent bonuses described by the text of features, e.g. "your speed increases by 10 feet". */
export class CharBuilderFeaturePassives {
	/** Any text after this describes what happens once the feature is activated. */
	static _RX_ACTIVATED = /\b(?:actions?\b(?! surge)|reaction|for (?:the duration|(?:up to |the next )?(?:\d+|one|ten|a number of) (?:minutes?|hours?|rounds?|turns?))|until|expend|spend|transform(?:s|ed|ation)?|(?:while|when(?:ever)?|if) (?:you(?:'re| are)? )?(?:in |using )?(?:a |your |this )?(?:rag(?:e|ing)|forms?|stance)|you can (?:choose|enter|assume|adopt|activate|cast))\b/i;
	static _RX_NAME_ACTIVATED = /\b(?:stance|rage|frenzy)\b/i;
	/** The sentence only applies some of the time. */
	static _RX_CONDITIONAL = /\b(?:if|while|unless|during|instead|(?:so|as) long as|at the (?:start|end)|each time|(?:next|first|your) turn|(?:your|their) choice|when(?:ever)?(?! you (?:reach|choose|chose|take|select|adopt|pick|gain this)\b))\b/i;
	static _RX_OPTIONS = /\b(?:choice|choose|options?|one of the following)\b/i;
	/** E.g. "while you aren't wearing heavy armor" */
	static _RX_CLAUSE_ARMOR = /\b(?:while|when|if|(?:so|as) long as)\b(?:[^,.;]*(?:n't|\bnot|\bno|\bwithout)\b[^,.;]*?\b(?:armou?r|shield)\b[^,.;]*|[^,.;]*?\bunarmou?red\b)/i;

	static _ARMOR_TYPES = ["light", "medium", "heavy"];

	/**
	 * @return {Array<{text: string, armorBlocked: string[], isNoShield: boolean}>} Sentences which always apply, except when
	 *   using some armor.
	 */
	static _getSentences ({name, text, ancestorTexts, level}) {
		const isActivated = this._RX_NAME_ACTIVATED.test(name) || ancestorTexts.some(it => {
			if (this._RX_ACTIVATED.test(it) || this._RX_OPTIONS.test(it)) return true;
			// E.g. "While active, you gain the following benefits"
			return this._RX_CONDITIONAL.test(it.split(/(?<=\.)\s+/).at(-1).replace(this._RX_CLAUSE_ARMOR, ""));
		});
		if (isActivated) return [];
		const clauseAncestors = ancestorTexts.map(it => this._RX_CLAUSE_ARMOR.exec(it)?.[0] || "").join(" ");

		const out = [];
		for (const sentenceRaw of text.replace(/\u2019/g, "'").split(/(?<=[.:;])\s+/)) {
			if (this._RX_ACTIVATED.test(sentenceRaw)) break;
			// E.g. "you gain a swimming speed of 40 feet if it is not higher already"
			const sentence = sentenceRaw.replace(/(?<=\w),? if (?:you|it)\b[^,.;]*\balready\b[^,.;]*/i, "");
			const clause = this._RX_CLAUSE_ARMOR.exec(sentence)?.[0] || "";
			const textBare = sentence.replace(clause, "");
			if (this._RX_CONDITIONAL.test(textBare)) continue;
			// E.g. "At 15th level, your speed increases by an additional 5 feet"
			const mLevel = /\b(?:at|reach) (?:(\d+)(?:st|nd|rd|th) level|level (\d+))\b/i.exec(sentence);
			if (mLevel && Number(mLevel[1] || mLevel[2]) > level) continue;

			const clauses = `${clauseAncestors} ${clause}`;
			const armorTypes = this._ARMOR_TYPES.filter(type => new RegExp(`\\b${type}\\b`, "i").test(clauses));
			out.push({
				text: textBare,
				armorBlocked: /armou?r/i.test(clauses) ? (armorTypes.length ? armorTypes : this._ARMOR_TYPES) : [],
				isNoShield: /\bshield\b/i.test(clauses),
			});
		}
		return out;
	}

	static _getAbilities (text) {
		return Parser.ABIL_ABVS.filter(ab => new RegExp(`\\b${Parser.attAbvToFull(ab)}\\b`, "i").test(text));
	}

	/** @return {string[]} E.g. `["wis"]` for a Rogue's Slippery Mind. */
	static _getSaves (text) {
		const m = /\b(?:gain|have|grants? you|granting you|giv(?:es|ing) you) proficiency (?:in|with) ([^.]*?)\bsaving throws?\b/i.exec(text);
		if (!m || /\b(?:or|(?:dis)?advantage|bonus)\b/i.test(m[1])) return [];
		return /\ball\b/i.test(m[1]) ? [...Parser.ABIL_ABVS] : this._getAbilities(m[1]);
	}

	static _getSpeedBonus (text) {
		const m = /\byour (?:base )?(?:walking )?speed (?:also )?(?:(?:permanently )?increases|is (?:permanently )?increased) by (?:an additional )?(\d+)\b(?! times)/i.exec(text)
			|| /\bincrease your (?:walking )?speed by (\d+) feet\b/i.exec(text)
			|| /\b(?:gain|have) a \+?(\d+)[- ](?:foot|feet) bonus to your (?:walking )?speed\b/i.exec(text);
		return m ? Number(m[1]) : 0;
	}

	/** Get a bonus which increases with level, e.g. "Unarmored Movement" from the Monk table. */
	static _getSpeedBonusFromTable ({name, metas}) {
		const rx = new RegExp(`^${RegExp.escape(name.trim())}$`, "i");
		return metas
			.flatMap(({cls, sc, level}) => [cls, sc].map(ent => CharBuilderUtil.getClassTableCell(ent, rx, level)))
			.find(cell => cell?.type === "bonusSpeed")
			?.value ?? null;
	}

	/** @return {?object} E.g. `{climb: true, swim: 30}`, where `true` is equal to walking speed. */
	static _getSpeeds (text) {
		const m = /\b(?:you (?:also |now )?(?:gain|have)|gaining|grant(?:s|ing)? you|giv(?:es|ing) you)\b([^.;]*?\bspeeds?) (?:of (\d+) feet|(?:that is |that's )?equal to your (?:current |base )?(?:walking )?speed)\b/i.exec(text);
		if (!m || /\bor\b/i.test(m[1])) return null;
		const types = ["burrow", "climb", "fly", "swim"].filter(type => new RegExp(`\\b${type}`, "i").test(m[1]));
		return types.length ? types.mergeMap(type => ({[type]: m[2] ? Number(m[2]) : true})) : null;
	}

	/** @return {?object} E.g. for "your AC equals 10 + your Dexterity modifier + your Wisdom modifier" */
	static getUnarmoredDefense ({name, text, isNoShield = false}) {
		const m = /\b(?:AC|Armor Class) (?:is|equals?|becomes|as|of)(?: equal)?(?: to)? (\d+) (?:\+|plus) ([^.;]*)/i.exec(text);
		if (!m || /\b(?:maximum|half|level|proficiency|or)\b/i.test(m[2])) return null;
		const abilities = this._getAbilities(m[2]);
		if (!abilities.length) return null;
		return {name, base: Number(m[1]), isDex: abilities.includes("dex"), abilities: abilities.filter(ab => ab !== "dex"), isNoShield};
	}

	static _getEntityPassives ({name, entity, level}) {
		const cached = this._CACHE.get(entity);
		if (cached?.name === name && cached.level === level) return cached.out;

		const out = {saves: [], speedBonuses: [], speeds: [], unarmoredDefenses: []};
		const entries = CharBuilderResources.getFeatureEntries(entity, {name});
		// The introduction of a subclass contains its first features
		const isSubclassIntro = !!entity.subclassShortName
			&& name.toLowerCase().includes(entity.subclassShortName.toLowerCase())
			&& entries.some(({entry}) => entry !== entity && entry.__prop);
		entries.forEach(({entry, name, text, ancestorNames}) => {
			const ancestorTexts = entries
				.filter(it => it.entry !== entry && !(it.entry === entity && isSubclassIntro) && ancestorNames.includes(it.name))
				.map(it => it.text);
			this._getSentences({name, text, ancestorTexts, level}).forEach(({text, ...conditions}) => {
				out.saves.push(...this._getSaves(text));
				const bonus = this._getSpeedBonus(text);
				if (bonus) out.speedBonuses.push({name, bonus, ...conditions});
				const speed = this._getSpeeds(text);
				if (speed) out.speeds.push({name, speed, ...conditions});
				// Ignore e.g. "the dragon has an AC equal to..."
				const unarmoredDefense = /\b(?:your (?:base )?|grants? you an )(?:AC|Armor Class)\b/i.test(text) ? this.getUnarmoredDefense({name, text, ...conditions}) : null;
				if (unarmoredDefense) out.unarmoredDefenses.push(unarmoredDefense);
			});
		});

		this._CACHE.set(entity, {name, level, out});
		return out;
	}

	static _CACHE = new WeakMap();

	/**
	 * @param features `[{name, entity}]`
	 * @param metas Class metas.
	 * @return {{saves: string[], speedBonuses: Array<object>, speeds: Array<object>, unarmoredDefenses: Array<object>}}
	 */
	static getPassives ({features, metas}) {
		const level = Math.max(...metas.map(meta => meta.level));
		const all = features.map(({name, entity}) => this._getEntityPassives({name, entity, level}));
		return {
			saves: all.flatMap(it => it.saves),
			speedBonuses: all.flatMap(it => it.speedBonuses).map(it => ({...it, bonus: this._getSpeedBonusFromTable({name: it.name, metas}) ?? it.bonus})),
			speeds: all.flatMap(it => it.speeds),
			unarmoredDefenses: all.flatMap(it => it.unarmoredDefenses),
		};
	}
}
