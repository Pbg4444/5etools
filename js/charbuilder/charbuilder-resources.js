import {CharBuilderUtil} from "./charbuilder-util.js";

/**
 * Limited-use features (e.g. Rage, Channel Divinity, a species' breath weapon), how many uses they have, and how they
 * are regained; and effects which can be switched on (e.g. Rage), and what they change.
 *
 * Uses spent are stored in the builder's `usesSpent` state (resource key → number spent), and effects switched on in
 * `effectsActive` (effect ID → `true`).
 */
export class CharBuilderResources {
	/** All uses are regained on a Short or Long Rest. */
	static RECHARGE_SHORT = "short";
	/** One use is regained on a Short Rest, and all of them on a Long Rest (e.g. a 2024 Barbarian's Rage). */
	static RECHARGE_SHORT_ONE = "shortOne";
	/** All uses are regained on a Long Rest. */
	static RECHARGE_LONG = "long";

	static getRechargeText (recharge) {
		switch (recharge) {
			case this.RECHARGE_SHORT: return "Short or Long Rest";
			case this.RECHARGE_SHORT_ONE: return "one on a Short Rest, all on a Long Rest";
			default: return "Long Rest";
		}
	}

	/* -------------------------------------------- */

	// region Class tables

	/**
	 * A value from a class's table, e.g. its "Rages" at a level.
	 * @return {?number} The number (`Infinity` for "Unlimited"), a bonus's value, or a die's faces; `null` if there is no such column.
	 */
	static getClassTableValue (cls, rxLabel, level) {
		for (const grp of cls?.classTableGroups || []) {
			const ixCol = (grp.colLabels || []).findIndex(lbl => rxLabel.test(Renderer.stripTags(`${lbl}`)));
			if (!~ixCol) continue;
			const row = grp.rows?.[Math.max(0, Math.min(level, 20) - 1)];
			return this._getTableCellValue(row?.[ixCol]);
		}
		return null;
	}

	static _getTableCellValue (cell) {
		if (cell == null) return null;
		if (typeof cell === "number") return cell;
		if (typeof cell === "string") {
			if (/unlimited|\u221e/i.test(cell)) return Infinity;
			const n = Number(Renderer.stripTags(cell).replace(/[^\d.-]/g, ""));
			return isNaN(n) ? 0 : n;
		}
		if (cell.type === "bonus" || cell.type === "bonusSpeed") return cell.value ?? 0;
		if (cell.type === "dice") return cell.toRoll?.[0]?.faces ?? null;
		if (cell.value != null) return Number(cell.value) || 0;
		return null;
	}

	// endregion

	/* -------------------------------------------- */

	// region Resources

	/**
	 * Uses of class features, which can't be worked out from their text (e.g. counts from the class's table).
	 * Each is `{name, max, recharge, rxFeature, rxText, die}`: `rxFeature` matches the names of the features which use
	 *  it, and `rxText` the text of features which spend it (e.g. a subclass's Channel Divinity option).
	 */
	static _getClassResources ({cls, sc, level, mods, pb}) {
		const isOne = cls.edition === "one";
		const fromTable = rx => this.getClassTableValue(cls, rx, level);
		const out = [];
		const add = res => { if (res.max > 0 && res.max !== Infinity) out.push(res); };

		switch (cls.name) {
			case "Barbarian": {
				add({name: "Rage", max: fromTable(/^Rages$/i) ?? 0, recharge: isOne ? this.RECHARGE_SHORT_ONE : this.RECHARGE_LONG, rxFeature: /^rage$/i});
				break;
			}
			case "Bard": {
				const faces = isOne ? fromTable(/^Bardic Die$/i) : (level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6);
				add({name: "Bardic Inspiration", max: Math.max(1, mods.cha), recharge: level >= 5 ? this.RECHARGE_SHORT : this.RECHARGE_LONG, rxFeature: /^bardic inspiration$/i, rxText: /\bbardic inspiration\b/i, die: faces ? `d${faces}` : null});
				break;
			}
			case "Cleric": {
				const max = isOne ? (fromTable(/^Channel Divinity$/i) ?? 0) : (level >= 18 ? 3 : level >= 6 ? 2 : level >= 2 ? 1 : 0);
				add({name: "Channel Divinity", max, maxBase: isOne ? 2 : 1, recharge: isOne ? this.RECHARGE_SHORT_ONE : this.RECHARGE_SHORT, rxFeature: /^channel divinity\b/i, rxText: /\bchannel divinity\b/i});
				break;
			}
			case "Druid": {
				const max = isOne ? (fromTable(/^Wild Shape$/i) ?? 0) : (level >= 2 && level < 20 ? 2 : 0);
				add({name: "Wild Shape", max, recharge: isOne ? this.RECHARGE_SHORT_ONE : this.RECHARGE_SHORT, rxFeature: /^wild shape$/i, rxText: /\buses? of (?:your )?wild shape\b/i});
				break;
			}
			case "Fighter": {
				add({name: "Second Wind", max: isOne ? (fromTable(/^Second Wind$/i) ?? 0) : 1, recharge: isOne ? this.RECHARGE_SHORT_ONE : this.RECHARGE_SHORT, rxFeature: /^second wind$/i});
				add({name: "Action Surge", max: level >= 17 ? 2 : level >= 2 ? 1 : 0, recharge: this.RECHARGE_SHORT, rxFeature: /^action surge$/i});
				add({name: "Indomitable", max: level >= 17 ? 3 : level >= 13 ? 2 : level >= 9 ? 1 : 0, recharge: this.RECHARGE_LONG, rxFeature: /^indomitable$/i});
				break;
			}
			case "Monk": {
				const name = isOne ? "Focus Points" : "Ki Points";
				add({name, max: fromTable(isOne ? /^Focus Points$/i : /^Ki Points$/i) ?? 0, recharge: this.RECHARGE_SHORT, rxFeature: isOne ? /^monk's focus$/i : /^ki$/i, rxText: /\b(?:ki|focus) points?\b/i});
				break;
			}
			case "Paladin": {
				add({name: "Lay on Hands", max: 5 * level, recharge: this.RECHARGE_LONG, rxFeature: /^lay on hands$/i, isPool: true});
				if (!isOne) add({name: "Divine Sense", max: Math.max(1, 1 + mods.cha), recharge: this.RECHARGE_LONG, rxFeature: /^divine sense$/i});
				const max = isOne ? (fromTable(/^Channel Divinity$/i) ?? 0) : (level >= 3 ? 1 : 0);
				add({name: "Channel Divinity", max, maxBase: isOne ? 2 : 1, recharge: isOne ? this.RECHARGE_SHORT_ONE : this.RECHARGE_SHORT, rxFeature: /^channel divinity\b/i, rxText: /\bchannel divinity\b/i});
				break;
			}
			case "Ranger": {
				if (isOne) add({name: "Favored Enemy", max: fromTable(/^Favored Enemy$/i) ?? 0, recharge: this.RECHARGE_LONG, rxFeature: /^favored enemy$/i});
				break;
			}
			case "Sorcerer": {
				add({name: "Sorcery Points", max: level >= 2 ? (fromTable(/^Sorcery Points$/i) ?? 0) : 0, recharge: this.RECHARGE_LONG, rxFeature: /^font of magic$/i, rxText: /\bsorcery points?\b/i});
				if (isOne) add({name: "Innate Sorcery", max: 2, recharge: this.RECHARGE_LONG, rxFeature: /^innate sorcery$/i});
				break;
			}
			case "Warlock": {
				if (isOne && level >= 2) add({name: "Magical Cunning", max: 1, recharge: this.RECHARGE_LONG, rxFeature: /^magical cunning$/i});
				break;
			}
			case "Wizard": {
				add({name: "Arcane Recovery", max: 1, recharge: this.RECHARGE_LONG, rxFeature: /^arcane recovery$/i});
				break;
			}
			case "Artificer": {
				if (level >= 7) add({name: "Flash of Genius", max: Math.max(1, mods.int), recharge: this.RECHARGE_LONG, rxFeature: /^flash of genius$/i});
				break;
			}
		}

		const scName = sc?.name || "";
		const getForLevel = (...levelsAndValues) => levelsAndValues.findLast(([lvl]) => level >= lvl)?.[1] ?? 0;
		if (/^(?:psi warrior|soulknife)$/i.test(scName) && level >= 3) {
			add({
				name: "Psionic Energy Dice",
				max: getForLevel([3, 4], [5, 6], [9, 8], [13, 10], [17, 12]),
				recharge: isOne ? this.RECHARGE_SHORT_ONE : this.RECHARGE_LONG,
				rxFeature: /^psionic power$/i,
				rxText: /\bpsionic energy di(?:e|ce)\b/i,
				die: `d${getForLevel([3, 6], [5, 8], [11, 10], [17, 12])}`,
			});
		}
		if (cls.name === "Barbarian" && /\bzealot$/i.test(scName) && isOne && level >= 3) {
			add({name: "Warrior of the Gods", max: getForLevel([3, 4], [6, 5], [12, 6], [17, 7]), recharge: this.RECHARGE_LONG, rxFeature: /^warrior of the gods$/i, die: "d12"});
		}
		if (cls.name === "Druid" && /\bdreams$/i.test(scName) && level >= 2) {
			add({name: "Balm of the Summer Court", max: level, recharge: this.RECHARGE_LONG, rxFeature: /^balm of the summer court$/i, die: "d6"});
		}
		if (cls.name === "Warlock" && /\bcelestial\b/i.test(scName)) {
			add({name: "Healing Light", max: 1 + level, recharge: this.RECHARGE_LONG, rxFeature: /^healing light$/i, die: "d6"});
		}
		if (cls.name === "Wizard" && /\bdivin(?:ation|er)$/i.test(scName) && level >= 2) {
			add({name: "Portent", max: level >= 14 ? 3 : 2, recharge: this.RECHARGE_LONG, rxFeature: /^portent$/i, die: "d20"});
		}
		if (cls.name === "Wizard" && /\babjur(?:ation|er)$/i.test(scName) && level >= 2) {
			add({name: "Arcane Ward", max: 2 * level + mods.int, recharge: this.RECHARGE_LONG, rxFeature: /^arcane ward$/i, isPool: true});
		}
		if (cls.name === "Fighter" && /^battle master$/i.test(scName) && level >= 3) {
			add({
				name: "Superiority Dice",
				max: level >= 15 ? 6 : level >= 7 ? 5 : 4,
				recharge: this.RECHARGE_SHORT,
				rxFeature: /^combat superiority$/i,
				rxText: /\bsuperiority di(?:e|ce)\b/i,
				die: `d${level >= 18 ? 12 : level >= 10 ? 10 : 8}`,
			});
		}

		return out;
	}

	static _WORD_TO_NUM = {once: 1, twice: 2, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10};
	static _RE_NUM = "one|two|three|four|five|six|seven|eight|nine|ten|\\d+";

	static _RE_REST = "(?:finish(?:es)?|completes?|takes?) (?:a|your next) (short or long rest|long or short rest|short rest or (?:a )?long rest|short rest|long rest)";
	static _RX_REST = new RegExp(this._RE_REST, "i");
	static _RX_REST_SHORT_ONE = /\bregain (?:one|1) [^.]*\bshort rest\b(?! or)[^.]*\blong rest\b/i;

	/** What can't be used again, or can only be used again after a rest: "this feature", "it", "that trait", ... */
	static _RE_USE_AGAIN = "(?:do (?:so|this)|(?:use|create|activate|summon) (?:it|(?:this|that|the|your)(?: (?!on\\b|against\\b|with\\b|to\\b)[\\w'-]+){1,3}))(?: in this way)? again";
	static _RXS_USED_ONCE = [
		new RegExp(`\\b(?:you|it) (?:can't|cannot|can not) ${this._RE_USE_AGAIN}(?: in this way)? (?:until|unless|before)\\b[^.]{0,120}?\\b(?:short|long|a) rest`, "i"),
		new RegExp(`\\b(?:you|it) must [^.]{0,80}?${this._RE_REST}[^.]{0,60}? before (?:you|it) can ${this._RE_USE_AGAIN}\\b`, "i"),
		new RegExp(`\\bto ${this._RE_USE_AGAIN}, (?:you|it) must ${this._RE_REST}`, "i"),
		/\bonce you (?:use|do so|have used)\b[^.]{0,120}?\b(?:you can't|you can not|you cannot|you must finish)\b/i,
	];

	/**
	 * Uses which a feature's own text gives, e.g. "a number of times equal to your Proficiency Bonus, and you regain all
	 *  expended uses when you finish a Long Rest", or "Once you use this trait, you can't use it again until you finish a
	 *  Short or Long Rest".
	 * @return {?{max: number, recharge: string}}
	 */
	static getUsesFromText (text, {mods, pb}) {
		if (!this._RX_REST.test(text)) return null;
		const max = this._getMaxUsesFromText(text, {mods, pb});
		if (max) return {max, recharge: this._getRechargeFromText(text)};

		const mOnce = this._RXS_USED_ONCE
			.map(rx => rx.exec(text))
			// (Spells which can be cast without a slot are tracked in the Spells tab)
			.find(m => m && !this._isAboutCasting(text, m));
		if (!mOnce) return null;
		// (The sentence which says so, rather than e.g. "When you finish a Short Rest, you can regain...")
		const [sentence] = text.slice(mOnce.index).split(/(?<=\.)\s+/);
		return {max: 1, recharge: this._getRechargeFromText(this._RX_REST.test(sentence) ? sentence : text)};
	}

	static _getRechargeFromText (text) {
		if (this._RX_REST_SHORT_ONE.test(text)) return this.RECHARGE_SHORT_ONE;
		// The rest which gives the uses back, rather than e.g. "when you finish a Long Rest, choose..."
		const sentences = text.split(/(?<=\.)\s+/).filter(it => this._RX_REST.test(it));
		const sentence = sentences.find(it => /\b(?:again|regain|expended|spent)\b/i.test(it)) || sentences[0] || text;
		return /short/i.test(this._RX_REST.exec(sentence)[1]) ? this.RECHARGE_SHORT : this.RECHARGE_LONG;
	}

	static _getMaxUsesFromText (text, {mods, pb}) {
		const mPb = /(?:\btimes|\byou have a number of [\w' ]{1,30}?(?:points|dice|uses)) equal to (twice )?your proficiency bonus/i.exec(text);
		if (mPb) return mPb[1] ? 2 * pb : pb;

		const mAbil = /\btimes equal to (1 \+ |one plus )?your (strength|dexterity|constitution|intelligence|wisdom|charisma) modifier/i.exec(text);
		if (mAbil) {
			const mod = mods[mAbil[2].toLowerCase().slice(0, 3)] || 0;
			return Math.max(1, mod + (mAbil[1] ? 1 : 0));
		}

		const mCount = new RegExp(`\\byou can (?:use (?:it|this(?: [\\w']+)?)|do so) (once|twice|(?:${this._RE_NUM}) times)\\b`, "i").exec(text)
			// (e.g. "You have 3 luck points", "You gain one superiority die")
			|| (/\bregains? (?:all|any|your)\b/i.test(text) && new RegExp(`\\byou (?:have|gain) (?:a pool of )?(${this._RE_NUM}) (?:(?!hit\\b|temporary\\b)[\\w']+ )?(?:uses|points?|di(?:e|ce)|d\\d+s)\\b`, "i").exec(text));
		if (mCount) {
			const word = mCount[1].split(" ")[0].toLowerCase();
			return this._WORD_TO_NUM[word] ?? (Number(word) || 0);
		}

		return 0;
	}

	/** Whether "you can't do so again" (etc.) is about casting a spell. */
	static _isAboutCasting (text, match) {
		const sentences = text.slice(0, match.index + match[0].length).split(/(?<=\.)\s+/);
		const sentence = sentences.at(-1);
		if (/\bcast(?:s|ing)?\b[^.]*\b(?:spells?|this way|it|with this)\b/i.test(sentence)) return true;
		// (e.g. "You can cast Bane once without a spell slot. You can't do so again until...")
		return /^(?:(?:once|when|after) you do so, )?(?:you|it) (?:can't|must)\b[^.]*\bdo (?:so|this)\b/i.test(sentence) && /\bcast\b/i.test(sentences.at(-2) || "");
	}

	/** The resource key for a feature's own uses, or those of an entry within it. */
	static getFeatureResourceKey (f, entry = {}) { return `feature__${f.key || f.name}__${(entry.name || "").toLowerCase()}`; }

	/** Whether a feature (or a named entry within it) is what gives a class resource, e.g. "Rage". */
	static _isFeatureOfResource (res, {name, ancestorNames}) {
		return !!res.rxFeature && [name, ...ancestorNames].some(it => res.rxFeature.test(it));
	}

	/**
	 * Everything with limited uses: class resources, and features (e.g. species traits, feats) whose text gives a number
	 *  of uses.
	 * @param metas Class metas.
	 * @param features The summary's features.
	 * @param mods Ability modifiers.
	 * @param pb Proficiency bonus.
	 * @param usesSpent The `usesSpent` state.
	 * @return {Array<{key, name, origin, max, spent, recharge, die: ?string, isPool: boolean}>}
	 */
	static getResources ({metas, features, mods, pb, usesSpent}) {
		const out = [];

		const classResources = this._getMergedChannelDivinity(
			metas.flatMap(meta => this._getClassResources({...meta, mods, pb})
				.map(res => ({...res, key: `class__${meta.cls.name}__${res.name}`.toLowerCase(), origin: meta.cls.name}))),
		);
		out.push(...classResources);

		// Other features' own uses, e.g. a Dragonborn's Breath Weapon
		const seen = new Set();
		features.forEach(f => {
			this.getFeatureEntries(f.entity, {name: f.name}).forEach(({entry, name, text, ancestorNames}) => {
				if (classResources.some(res => this._isFeatureOfResource(res, {name, ancestorNames}))) return;
				const uses = this.getUsesFromText(text, {mods, pb});
				if (!uses) return;
				const key = this.getFeatureResourceKey(f, entry);
				if (seen.has(key)) return;
				seen.add(key);
				out.push({key, name, origin: f.origin, ...uses, featureKey: key, entry});
			});
		});

		this._mutRechargeFromFeatures({resources: out, features});

		return out.map(res => ({
			...res,
			die: res.die || null,
			isPool: !!res.isPool,
			spent: Math.max(0, Math.min(res.max, Number(usesSpent?.[res.key]) || 0)),
		}));
	}

	/**
	 * A Cleric/Paladin shares one Channel Divinity between the two: "getting the feature again doesn't give you an
	 *  additional use of it. You gain additional uses only when you reach a class level that explicitly grants them".
	 */
	static _getMergedChannelDivinity (classResources) {
		const [first, ...others] = classResources.filter(res => res.name === "Channel Divinity");
		if (!others.length) return classResources;
		const all = [first, ...others];
		const merged = {
			...first,
			max: Math.max(...all.map(res => res.maxBase)) + all.map(res => res.max - res.maxBase).sum(),
			origin: all.map(res => res.origin).join(" & "),
		};
		return classResources
			.filter(res => !others.includes(res))
			.map(res => res === first ? merged : res);
	}

	/** Features which improve how another's uses are regained, e.g. "You regain all expended uses of your Warding Flare when you finish a Short or Long Rest". */
	static _mutRechargeFromFeatures ({resources, features}) {
		features.forEach(f => this.getFeatureEntries(f.entity, {name: f.name}).forEach(({text}) => {
			if (!/\bfinish a short\b/i.test(text)) return;
			text.split(/(?<=\.)\s+/).forEach(sentence => {
				const m = /\bregain (one|all|your) (?:of your )?(?:expended )?uses? of (?:your )?(.+)/i.exec(sentence);
				if (!m || !/\bfinish a short\b/i.test(sentence)) return;
				const res = resources.find(it => m[2].toLowerCase().startsWith(it.name.toLowerCase()));
				if (!res || res.recharge === this.RECHARGE_SHORT) return;
				res.recharge = m[1].toLowerCase() === "one" && res.max > 1 ? this.RECHARGE_SHORT_ONE : this.RECHARGE_SHORT;
			});
		}));
	}

	/**
	 * A feature, and the named entries within it (e.g. a Monk's Flurry of Blows, within Ki), each with its own text
	 *  (not that of the named entries within it).
	 */
	static getFeatureEntries (entity, {name = null} = {}) {
		const out = [];
		const walk = (ent, depth, ancestorNames, nameOverride = null) => {
			if (!ent || typeof ent !== "object" || depth > 3) return;
			const nameEnt = nameOverride || ent.name;
			if (nameEnt) out.push({entry: ent, name: nameEnt, text: this._getOwnText(ent), ancestorNames});
			const ancestorNamesChild = nameEnt ? [...ancestorNames, nameEnt] : ancestorNames;
			const walkChildren = children => (children || []).forEach(child => {
				if (!child || typeof child !== "object") return;
				// (Options to choose from, e.g. every Eldritch Invocation, aren't the character's)
				if (child.type === "options") return;
				if (child.name && child.type !== "item") return walk(child, depth + 1, ancestorNamesChild);
				// (Unnamed wrappers: look within)
				if (!child.name && child.entries) walkChildren(child.entries);
			});
			walkChildren(ent.entries);
		};
		walk(entity, 0, [], name);
		return out;
	}

	/** An entry's text, without that of the named entries within it. */
	static _getOwnText (ent) {
		const out = [];
		const walk = (it, isRoot) => {
			if (it == null) return;
			if (typeof it === "string") return out.push(Renderer.stripTags(it));
			if (it instanceof Array) return it.forEach(sub => walk(sub, false));
			if (typeof it !== "object") return;
			if (!isRoot && it.name && it.type !== "item") return;
			walk(it.entries, false);
			walk(it.items, false);
			if (it.entry) walk(it.entry, false);
		};
		walk(ent, true);
		return out.join(" ");
	}

	/**
	 * The resources which a feature (or a named entry within it) uses: its own uses, or else the class resources it
	 *  spends; including those of the features it is within (e.g. a 2024 Cleric's Divine Spark, within Channel Divinity).
	 */
	static getResourcesForEntry (resources, {name, text, featureKey = null, ancestorNames = []}) {
		const own = resources.filter(res => res.featureKey && res.featureKey === featureKey);
		if (own.length) return own;
		return resources.filter(res => !res.featureKey && (this._isFeatureOfResource(res, {name, ancestorNames}) || res.rxText?.test(text)));
	}

	/** As above, for a feature as a whole, including the uses of entries within it (e.g. the Luck Points of the 2024 Lucky feat). */
	static getResourcesForFeature (resources, f) {
		const keyPrefix = this.getFeatureResourceKey(f);
		const own = resources.filter(res => res.featureKey?.startsWith(keyPrefix));
		if (own.length) return own;
		return this.getResourcesForEntry(resources, {name: f.name, text: this._getOwnText(f.entity)});
	}

	// endregion

	/* -------------------------------------------- */

	// region Rests

	/** The `usesSpent` state after a rest. */
	static getUsesSpentAfterRest ({resources, usesSpent, isLong, grantedUses = []}) {
		if (isLong) return {};
		const out = {...(usesSpent || {})};
		resources.forEach(res => {
			if (res.recharge === this.RECHARGE_SHORT) delete out[res.key];
			else if (res.recharge === this.RECHARGE_SHORT_ONE && out[res.key]) {
				out[res.key] = out[res.key] - 1;
				if (!out[res.key]) delete out[res.key];
			}
		});
		grantedUses.forEach(({key, recharge}) => {
			if (recharge === this.RECHARGE_SHORT) delete out[key];
		});
		return out;
	}

	// endregion

	/* -------------------------------------------- */

	// region Effects

	static EFFECT_RAGE = "rage";
	static EFFECT_BLADESONG = "bladesong";
	static EFFECT_SHELL_DEFENSE = "shellDefense";

	/**
	 * Effects which can be switched on, e.g. Rage, and what they do.
	 * @return {Array<{id, name, isActive, blockedBy: ?string, resourceKey: ?string, notes: string[], damageBonusStr?: number, acBonus?: number, speedBonus?: number, isSpeedZero?: boolean, resist?: string[]}>} `blockedBy` is what
	 *  stops it from doing anything, e.g. "heavy armor".
	 */
	static getEffects ({metas, features, mods, resources, itemsEquipped, effectsActive}) {
		const out = [];
		// (Which may be within another, e.g. Bladesong within Bladesinging)
		const hasFeature = rx => features.some(f => this.getFeatureEntries(f.entity, {name: f.name}).some(({name}) => rx.test(name)));
		const add = eff => out.push({
			isActive: !!effectsActive?.[eff.id],
			blockedBy: null,
			resourceKey: resources.find(res => res.name === eff.name)?.key || null,
			...eff,
		});

		const armorTypes = itemsEquipped.filter(it => CharBuilderUtil.isArmor(it)).map(it => CharBuilderUtil.getItemTypeAbv(it));
		const isShield = itemsEquipped.some(it => CharBuilderUtil.isShield(it));
		const isHeavyArmor = armorTypes.includes(Parser.ITM_TYP_ABV__HEAVY_ARMOR);

		const metaBarbarian = metas.find(({cls}) => cls.name === "Barbarian");
		if (metaBarbarian && hasFeature(/^rage$/i)) {
			const damage = this.getClassTableValue(metaBarbarian.cls, /^Rage Damage$/i, metaBarbarian.level) || 2;
			add({
				id: this.EFFECT_RAGE,
				name: "Rage",
				blockedBy: isHeavyArmor ? "heavy armor" : null,
				damageBonusStr: damage,
				resist: ["bludgeoning", "piercing", "slashing"],
				notes: [
					`+${damage} damage with Strength-based weapon attacks${metaBarbarian.cls.edition === "one" ? " and unarmed strikes" : ""}`,
					"Resistance to bludgeoning, piercing, and slashing damage",
					"Advantage on Strength checks and saving throws",
					"Can't cast or concentrate on spells",
				],
			});
		}

		const metaBladesinger = metas.find(({cls, sc}) => cls.name === "Wizard" && /^bladesing/i.test(sc?.name || ""));
		if (metaBladesinger && hasFeature(/^bladesong$/i)) {
			const acBonus = Math.max(1, mods.int || 0);
			// (The 2014 version allows light armor)
			const isOne = metaBladesinger.sc.edition === "one";
			const isArmorBlocking = armorTypes.some(it => isOne || it !== Parser.ITM_TYP_ABV__LIGHT_ARMOR);
			add({
				id: this.EFFECT_BLADESONG,
				name: "Bladesong",
				blockedBy: isShield ? "a shield" : isArmorBlocking ? (isOne ? "armor" : "medium or heavy armor") : null,
				acBonus,
				isWeaponsUseInt: isOne,
				speedBonus: 10,
				notes: [
					`+${acBonus} to AC (Intelligence modifier)`,
					"+10 ft. walking speed",
					"Advantage on Dexterity (Acrobatics) checks",
					"Add your Intelligence modifier to Constitution saves to keep concentration",
					...(isOne ? ["Use Intelligence for the attack and damage rolls of weapons you are proficient with"] : []),
				],
			});
		}

		if (hasFeature(/^shell defense$/i)) {
			add({
				id: this.EFFECT_SHELL_DEFENSE,
				name: "Shell Defense",
				acBonus: 4,
				isSpeedZero: true,
				notes: [
					"+4 to AC",
					"Advantage on Strength and Constitution saving throws; disadvantage on Dexterity saving throws",
					"Prone, speed 0, no reactions; the only action you can take is a Bonus Action to emerge",
				],
			});
		}

		return out;
	}

	// endregion

	/* -------------------------------------------- */

	// region Actions

	static ACTION_TYPE_ACTION = "action";
	static ACTION_TYPE_BONUS = "bonus";
	static ACTION_TYPE_REACTION = "reaction";

	static _FEATURE_NAMES_NOT_ACTIONS = new Set([
		"spellcasting",
		"pact magic",
		"ability score improvement",
		"epic boon",
		"fighting style",
		"weapon mastery",
		"subclass feature",
	]);

	/** Whether some text describes an action, a Bonus Action, or a Reaction, by whichever it mentions first. */
	static getActionType (text) {
		const matches = [
			[this.ACTION_TYPE_REACTION, /\b(?:use|take|spend|expend) (?:your|a|the) reaction\b|\bas a reaction\b|\btake a reaction\b/i],
			[this.ACTION_TYPE_BONUS, /\bbonus action\b/i],
			[this.ACTION_TYPE_ACTION, /\b(?:use|take) (?:your|an|a) (?:magic )?action\b|\bas an action\b|\bas a magic action\b|\btake the magic action\b|\breplace one of (?:your|those|the) attacks\b/i],
		]
			.map(([type, rx]) => {
				const m = rx.exec(text);
				return m ? {type, ix: m.index} : null;
			})
			.filter(Boolean)
			.sort((a, b) => a.ix - b.ix);
		return matches[0]?.type || null;
	}

	/**
	 * Actions, Bonus Actions, and Reactions which features give (e.g. Rage, Cunning Action, Uncanny Dodge).
	 * @return {Array<{name, type, origin, entry, feature, resources}>}
	 */
	static getFeatureActions ({features, resources}) {
		const out = [];
		const seen = new Set();
		features.forEach(f => {
			if (this._FEATURE_NAMES_NOT_ACTIONS.has((f.name || "").toLowerCase())) return;
			const namesAction = new Set();
			this.getFeatureEntries(f.entity, {name: f.name}).forEach(({entry, name, text, ancestorNames}) => {
				// (The details of an action, e.g. Rage's Duration, aren't actions of their own)
				if (ancestorNames.some(it => namesAction.has(it))) return;
				const type = this.getActionType(text);
				if (!type) return;
				namesAction.add(name);
				const key = `${type}__${name.toLowerCase()}`;
				if (seen.has(key)) return;
				seen.add(key);
				out.push({
					name,
					type,
					origin: f.origin,
					entry,
					feature: f,
					resources: this.getResourcesForEntry(resources, {name, text, ancestorNames, featureKey: this.getFeatureResourceKey(f, entry)}),
				});
			});
		});
		return out;
	}

	// endregion
}
