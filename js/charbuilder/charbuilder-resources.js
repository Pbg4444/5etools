import {CharBuilderItemEffects} from "./charbuilder-item-effects.js";

/**
 * Limited-use features (e.g. Rage, Channel Divinity, a species' breath weapon), magic items' charges, and the user's own
 * counters: how many uses they have, and how they are regained; and the actions features give.
 *
 * Uses spent are stored in the builder's `usesSpent` state (resource key → number spent), and how many Long Rests are
 * left until those which take longer (e.g. "7 days") are regained, in `usesRestsLeft`.
 */
export class CharBuilderResources {
	/** All uses are regained on a Short or Long Rest. */
	static RECHARGE_SHORT = "short";
	/** One use is regained on a Short Rest, and all of them on a Long Rest (e.g. a 2024 Barbarian's Rage). */
	static RECHARGE_SHORT_ONE = "shortOne";
	/** All uses are regained on a Long Rest. */
	static RECHARGE_LONG = "long";
	/** Uses are regained at dawn: all of them, or `rechargeAmount` (e.g. "1d6+1"). */
	static RECHARGE_DAWN = "dawn";
	/** Uses are regained after a number of Long Rests, `rechargeRests` (e.g. "1d4", or "7" for "7 days"). */
	static RECHARGE_RESTS = "rests";
	/** Uses are only regained by hand. */
	static RECHARGE_NONE = "none";

	/** E.g. "regained on a Long Rest". */
	static getRechargeText ({recharge, rechargeAmount, rechargeRests, rechargeRestsText}) {
		switch (recharge) {
			case this.RECHARGE_SHORT: return "regained on a Short or Long Rest";
			case this.RECHARGE_SHORT_ONE: return "one regained on a Short Rest, all on a Long Rest";
			case this.RECHARGE_DAWN: return rechargeAmount ? `${rechargeAmount} regained daily at dawn` : "regained daily at dawn";
			case this.RECHARGE_RESTS: return `regained after ${rechargeRestsText || `${rechargeRests} Long Rests`}`;
			case this.RECHARGE_NONE: return "not regained by resting";
			default: return "regained on a Long Rest";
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
		const slow = this._getSlowUsesFromText(text);
		if (slow) return slow;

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

	/** Uses which take longer than a rest to regain, e.g. "you can't use it again until you finish 1d4 long rests". */
	static _getSlowUsesFromText (text) {
		// (E.g. an armor infusion's "has 6 charges")
		const mCharges = /\bhas (\d+) charges\b/i.exec(text);
		const mDawn = /\bregains (all|\d+d\d+(?: ?\+ ?\d+)?|\d+) (?:of its )?(?:expended )?charges daily at dawn\b/i.exec(text);
		if (mCharges && mDawn) return {max: Number(mCharges[1]), recharge: this.RECHARGE_DAWN, rechargeAmount: mDawn[1].toLowerCase() === "all" ? null : mDawn[1].replace(/\s+/g, "")};
		if (/\bcan't (?:be used|use it) again until the next dawn\b/i.test(text)) return {max: 1, recharge: this.RECHARGE_DAWN};

		const mRests = new RegExp(`\\bcan't ${this._RE_USE_AGAIN} until you finish (\\d+d\\d+) long rests\\b`, "i").exec(text);
		if (mRests) return {max: 1, recharge: this.RECHARGE_RESTS, rechargeRests: mRests[1]};

		// (A 2014 Divine Intervention: a Long Rest, or 7 days if it worked)
		const mDays = new RegExp(`\\bcan't ${this._RE_USE_AGAIN} for (\\d+) days\\b`, "i").exec(text);
		if (!mDays) return null;
		const slow = {rechargeRests: mDays[1], rechargeRestsText: `${mDays[1]} days`};
		return this._RX_REST.test(text)
			? {max: 1, recharge: this.RECHARGE_LONG, cooldown: slow}
			: {max: 1, recharge: this.RECHARGE_RESTS, ...slow};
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

	/** The feature, or the entry within one, which gives a class resource, e.g. "Combat Superiority" (within Battle Master). */
	static getEntryOfResource (features, res) {
		if (!res.rxFeature) return null;
		for (const f of features) {
			const meta = this.getFeatureEntries(f.entity, {name: f.name}).find(({name}) => res.rxFeature.test(name));
			if (meta) return meta.entry;
		}
		return null;
	}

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
	 * @param usesRestsLeft The `usesRestsLeft` state.
	 * @param [itemEntries] Inventory entries, for items with charges.
	 * @param [counters] The user's own counters.
	 * @return {Array<{key, name, origin, max, spent, recharge, die: ?string, isPool: boolean, restsLeft: ?number}>}
	 */
	static getResources ({metas, features, mods, pb, usesSpent, usesRestsLeft = null, itemEntries = [], counters = []}) {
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

		out.push(...this._getItemResources(itemEntries), ...this._getCounterResources(counters));

		return out.map(res => {
			const spent = Math.max(0, Math.min(res.max, Number(usesSpent?.[res.key]) || 0));
			return {
				...res,
				die: res.die || null,
				isPool: !!res.isPool,
				spent,
				restsLeft: spent && usesRestsLeft?.[res.key] ? usesRestsLeft[res.key] : null,
			};
		});
	}

	/** Magic items' charges, e.g. a Wand of Fireballs'. */
	static _getItemResources (itemEntries) {
		return itemEntries
			.map(entry => {
				const charges = entry.quantity > 0 ? CharBuilderItemEffects.getCharges(entry.item) : null;
				if (!charges) return null;
				const recharge = {
					dawn: this.RECHARGE_DAWN,
					dusk: this.RECHARGE_DAWN,
					midnight: this.RECHARGE_DAWN,
					restLong: this.RECHARGE_LONG,
					restShort: this.RECHARGE_SHORT,
				}[charges.recharge] || this.RECHARGE_NONE;
				return {key: `item__${entry.key}`, name: entry.item.name, origin: "Item", max: charges.max, recharge, rechargeAmount: charges.amount, itemKey: entry.key, entry: entry.item};
			})
			.filter(Boolean);
	}

	/** The user's own counters: `{id, name, max, recharge}`. */
	static _getCounterResources (counters) {
		return counters.map(({id, name, max, recharge}) => ({
			key: this.getCounterKey(id),
			name: name || "Counter",
			origin: "Counter",
			max: Math.max(1, Number(max) || 1),
			recharge: recharge || this.RECHARGE_LONG,
			counterId: id,
		}));
	}

	static getCounterKey (id) { return `counter__${id}`; }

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
			// (A 2024 Greater Divine Intervention's Wish: "you can't use Divine Intervention again until you finish 2d4 Long Rests")
			const mSlow = /\bcan't use ([A-Z][\w' ]+?) again until you finish (\d+d\d+) long rests\b/i.exec(text);
			const resSlow = mSlow ? resources.find(it => it.name.toLowerCase() === mSlow[1].toLowerCase()) : null;
			if (resSlow) resSlow.cooldown = {rechargeRests: mSlow[2], rechargeRestsText: `${mSlow[2]} Long Rests`};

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
		const cached = this._FEATURE_ENTRIES_CACHE.get(entity);
		if (cached?.name === name) return cached.out;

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
		if (entity) this._FEATURE_ENTRIES_CACHE.set(entity, {name, out});
		return out;
	}

	static _FEATURE_ENTRIES_CACHE = new WeakMap();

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

	static _getRolled (expr) { return Math.max(0, Number(isNaN(expr) ? Renderer.dice.parseRandomise2(`${expr}`) : expr) || 0); }

	/** How many Long Rests a use takes to come back, rolled if need be (e.g. "1d4"). */
	static getRolledRests ({rechargeRests}) { return Math.max(1, this._getRolled(rechargeRests)); }

	/**
	 * The `usesSpent` and `usesRestsLeft` states after a rest.
	 * @param opts
	 * @param opts.resources
	 * @param opts.grantedUses Uses of spells cast without a slot.
	 * @param opts.usesSpent
	 * @param opts.usesRestsLeft
	 * @param opts.isLong
	 * @param [opts.isDawn] If a new day began during a Long Rest.
	 */
	static getUsesAfterRest ({resources, grantedUses = [], usesSpent, usesRestsLeft, isLong, isDawn = true}) {
		// (A Long Rest also clears the uses of anything the character no longer has)
		const out = {usesSpent: isLong ? {} : {...(usesSpent || {})}, usesRestsLeft: {}};

		resources.forEach(res => {
			if (!res.spent) return;
			const {spent, restsLeft} = this._getAfterRest({res, restsLeft: usesRestsLeft?.[res.key], isLong, isDawn});
			if (spent > 0) out.usesSpent[res.key] = spent;
			else delete out.usesSpent[res.key];
			if (spent > 0 && restsLeft) out.usesRestsLeft[res.key] = restsLeft;
		});
		grantedUses.forEach(({key, recharge}) => {
			if (recharge === this.RECHARGE_SHORT) delete out.usesSpent[key];
		});
		return out;
	}

	static _getAfterRest ({res, restsLeft, isLong, isDawn}) {
		const {recharge, spent} = res;

		if (restsLeft || recharge === this.RECHARGE_RESTS) {
			if (!isLong) return {spent, restsLeft};
			const restsLeftNxt = (restsLeft || this.getRolledRests(res)) - 1;
			return restsLeftNxt > 0 ? {spent, restsLeft: restsLeftNxt} : {spent: 0};
		}

		switch (recharge) {
			case this.RECHARGE_SHORT: return {spent: 0};
			case this.RECHARGE_SHORT_ONE: return {spent: isLong ? 0 : spent - 1};
			case this.RECHARGE_DAWN: return {spent: !isLong || !isDawn ? spent : res.rechargeAmount ? Math.max(0, spent - this._getRolled(res.rechargeAmount)) : 0};
			case this.RECHARGE_NONE: return {spent};
			default: return {spent: isLong ? 0 : spent};
		}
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
