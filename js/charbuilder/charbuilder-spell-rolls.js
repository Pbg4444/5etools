import {CharBuilderEffects} from "./charbuilder-effects.js";

/** Finds the dice to roll when a spell is cast, based on the text of the spell. */
export class CharBuilderSpellRolls {
	// Spells with dice which do not follow from casting them, e.g. a mishap or a weapon
	static _NAMES_IGNORED = new Set(["alter self", "contact other plane", "dispel evil and good", "enhance ability", "geas", "meld into stone", "plane shift", "shadow blade", "summon greater demon", "teleport", "web", "wish"]);

	static _NUMBERS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

	static _PT_DICE = `\\d*d\\d+(?:\\s*[-+]\\s*(?:\\d*d\\d+|\\d+))*`;
	static _PT_TYPE = `(?:${Parser.DMG_TYPES.join("|")})`;

	static _RE_DICE = new RegExp(`(?<![\\w(])${this._PT_DICE}\\b(?!\\s*[\u00D7*])`, "gi");
	static _RE_TYPE = new RegExp(`\\b${this._PT_TYPE}\\b`, "gi");

	// E.g. "8d6 fire damage", "3d6 Acid, Cold, or Fire damage"
	static _RE_DAMAGE_AFTER = new RegExp(`^(?:[\\s,]|\\b(?:and|or|extra|additional|magical|nonmagical|${this._PT_TYPE})\\b)*\\bdamage\\b`, "i");
	// E.g. "Force damage equal to 1d8 plus your spellcasting ability modifier"
	static _RE_DAMAGE_BEFORE = new RegExp(`(?:\\b${this._PT_TYPE}\\s+(?:or\\s+)?)*\\bdamage\\b[^.]{0,60}\\b(?:equal to|is)\\s+$`, "i");
	static _RE_HEAL_AFTER = /^[^.\d]{0,60}\bhit points\b/i;
	static _RE_HEAL_BEFORE = /\bhit points\b[^.\d]{0,40}\bequal to\s+$/i;
	static _RE_LATER = /\b(?:bonus action|(?:subsequent|later|your) turns|(?:starts?|ends?|start|end) (?:of )?(?:its|their|each|your) (?:next )?turns?)\b/i;
	// E.g. "increases by 1d6", "an additional 1d6", "1d6 extra damage"; "<0>" is the index of a scaling tag
	static _RE_INCREASE = new RegExp(`(?<prefix>\\b(?:by|additional|extra) )?(?:<(?<ixTag>\\d+)>|\\b(?<dice>${this._PT_DICE}|\\d+)\\b(?! f(?:ee|oo)t\\b))(?<suffix> (?:additional|extra)(?: temporary)?(?: damage| hit points)?\\b)?`, "gi");

	static _RE_MODIFIER_AFTER = /^[^.;\d]{0,30}?(?:\+|\bplus)\s+your spell(?:casting)?(?: ability)? modifier\b/i;

	/* -------------------------------------------- */

	// region Formulas

	/** @return {?{dice: Object<string, number>, bonus: number}} */
	static _getParsedFormula (str) {
		const clean = `${str}`.replace(/\s+/g, "").toLowerCase();
		if (!/^[-+]?(?:\d*d\d+|\d+)(?:[-+](?:\d*d\d+|\d+))*$/.test(clean)) return null;

		const out = {dice: {}, bonus: 0};
		for (const [, sign, count, faces, flat] of clean.matchAll(/([-+]?)(?:(\d*)d(\d+)|(\d+))/g)) {
			const mult = sign === "-" ? -1 : 1;
			if (faces) out.dice[faces] = (out.dice[faces] || 0) + (mult * Number(count || 1));
			else out.bonus += mult * Number(flat);
		}
		return out;
	}

	static _getSum (a, b) {
		const dice = {...a.dice};
		Object.entries(b.dice).forEach(([faces, count]) => dice[faces] = (dice[faces] || 0) + count);
		return {dice, bonus: a.bonus + b.bonus};
	}

	static _getMultiplied (parsed, mult, {isDiceOnly = false} = {}) {
		return {
			dice: Object.fromEntries(Object.entries(parsed.dice).map(([faces, count]) => [faces, count * mult])),
			bonus: parsed.bonus * (isDiceOnly ? 1 : mult),
		};
	}

	/** Get e.g. "8d6+3". */
	static getFormula (parsed, {isCrit = false} = {}) {
		const {dice, bonus} = isCrit ? this._getMultiplied(parsed, 2, {isDiceOnly: true}) : parsed;
		const out = [
			// Show larger dice first, e.g. "2d8+1d6"
			...Object.entries(dice).filter(([, count]) => count).reverse().map(([faces, count]) => `${count}d${faces}`),
			bonus || null,
		].filter(Boolean);
		return out.join("+").replace(/\+-/g, "-");
	}

	// endregion

	/* -------------------------------------------- */

	// region Text

	/** Get each string, with tags. */
	static _getParagraphs (entries) {
		const out = [];
		const walk = ent => {
			if (ent == null) return;
			if (typeof ent === "string") return out.push(ent);
			if (ent instanceof Array) return ent.forEach(walk);
			if (typeof ent !== "object" || ent.type === "quote") return;
			walk(ent.entries);
			walk(ent.items);
			walk(ent.entry);
		};
		walk(entries);
		return out;
	}

	static _getSentences (str) { return Renderer.stripTags(str).split(/(?<=[.!?]\)?)\s+/); }

	static _getTypes (str) { return [...str.matchAll(this._RE_TYPE)].map(m => m[0].toLowerCase()).unique(); }

	// endregion

	/* -------------------------------------------- */

	// region Base dice

	/** If "extra" damage is dealt once (e.g. smite spells), rather than on each hit for the duration. */
	static _isDealtOnce (sp, text) {
		return sp.time?.some(it => /\bhit/i.test(it.condition || ""))
			|| /\b(?:first|next) (?:time you|attack|weapon attack|ranged|melee|creature you hit)\b/i.test(text)
			|| sp.duration?.some(it => it.type === "instant");
	}

	static _getBaseRolls ({sp, abilityMod}) {
		const paragraphs = this._getParagraphs(sp.entries).map(it => this._getSentences(it));
		const text = paragraphs.flat().join(" ");

		return paragraphs.flatMap((sentences, ixParagraph) => sentences.flatMap((sentence, ixSentence) => {
			return [...sentence.matchAll(this._RE_DICE)]
				.map(m => {
					const before = sentence.slice(0, m.index);
					const after = sentence.slice(m.index + m[0].length);

					// E.g. "the damage increases by 1d6"
					if (/\b(?:by|minus|subtracts?)\s+(?:an? \w+\s+)?$/i.test(before)) return null;
					if (/\b(?:critical hit|on a successful sav(?:e|ing throw))\b/i.test(before) || /\b(?:spell|teleportation) fails\b/i.test(after)) return null;

					const mDamage = this._RE_DAMAGE_AFTER.exec(after) || this._RE_DAMAGE_BEFORE.exec(before);
					const isHeal = !mDamage && (this._RE_HEAL_AFTER.test(after) || this._RE_HEAL_BEFORE.test(before));
					if (!mDamage && !isHeal) return null;
					if (mDamage && /\bextra\b/i.test(`${before.slice(-30)}${mDamage[0]}`) && !this._isDealtOnce(sp, text)) return null;

					const base = this._getParsedFormula(m[0]);
					if (!base) return null;

					const types = mDamage ? this._getTypes(mDamage[0]) : [];
					if (mDamage && !types.length && sp.damageInflict?.length === 1) types.push(sp.damageInflict[0]);

					return {
						base: this.getFormula(base),
						parsed: this._RE_MODIFIER_AFTER.test(after) ? this._getSum(base, {dice: {}, bonus: abilityMod}) : base,
						type: types.length === 1 ? types[0] : null,
						isHeal,
						labelHeal: /\btemporary hit points\b/i.test(`${before.slice(-60)}${after.slice(0, 60)}`)
							? "temporary hit points"
							: /\b(?:heal|regain|restore)/i.test(sentence) ? "healing" : "hit points",
						isOnHit: !!sp.spellAttack?.length && !!mDamage && /\bhits?\b(?! points?\b)/i.test(before),
						// E.g. "2d4 acid damage at the end of its next turn"
						isLater: /^[^.\d]{0,30}\bat the (?:start|end) of\b/i.test(after),
						isAfterLater: this._RE_LATER.test([...sentences.slice(0, ixSentence), before].join(" ")),
						// E.g. "3d8 radiant damage (if you are good or neutral) or 3d8 necrotic damage"
						isAlternative: /\bor (?:it )?(?:takes? )?$/i.test(before) && new RegExp(`${this._PT_DICE}\\b`, "i").test(before),
						id: `${ixParagraph}-${ixSentence}`,
					};
				})
				.filter(Boolean);
		}));
	}

	/** Remove dice which are not rolled as part of the casting, e.g. those for later turns. */
	static _getFilteredRolls (rolls) {
		const [first] = rolls;
		if (!first) return rolls;

		const isSame = (a, b) => a.isHeal === b.isHeal && a.type === b.type;
		const isInstead = (a, b) => b.isAlternative && a.id === b.id && this.getFormula(a.parsed) === this.getFormula(b.parsed);

		const out = [];
		rolls.forEach(roll => {
			const prev = out.at(-1);
			if (prev && isInstead(prev, roll)) return prev.type = null;
			if (prev && roll.isAfterLater && !(first.isAfterLater && roll.id === first.id)) return;
			if (roll.id !== first.id && out.some(it => isSame(it, roll))) return;
			out.push(roll);
		});
		if (out.length <= 3) return out;

		// E.g. "Prismatic Spray", which has one of many effects
		if (out.every(it => this.getFormula(it.parsed) === this.getFormula(first.parsed))) return [{...first, type: null}];
		return out.filter(it => it.id === first.id);
	}

	// endregion

	/* -------------------------------------------- */

	// region Scaling

	/** Apply e.g. "the damage increases by 1d6 for each slot level above 3rd". */
	static _mutScaleBySlot ({sp, level, rolls}) {
		if (level <= sp.level) return;

		this._getParagraphs(sp.entriesHigherLevel).forEach(str => {
			// Keep the scaling tags, as these list the dice which they apply to
			const tags = [];
			const text = Renderer.stripTags(str.replace(/{@(scaled(?:amage|ice)) ([^{}]+)}/g, (...m) => {
				tags.push({tag: `@${m[1]}`, text: m[2]});
				return `<${tags.length - 1}>`;
			}));

			text.split(/(?<=[.!?]\)?)\s+/).forEach(sentence => {
				if (!/\b(?:each|every)\b/i.test(sentence)) return;

				let ixPrev = 0;
				for (const m of sentence.matchAll(this._RE_INCREASE)) {
					const {prefix, ixTag, dice, suffix} = m.groups;
					if (!prefix && !suffix) continue;

					const context = sentence.slice(ixPrev, m.index + m[0].length);
					ixPrev = m.index;
					// E.g. "the number of targets increases by 1"
					if (dice && !isNaN(dice) && !/\b(?:damage|healing|hit points)\b/i.test(context)) continue;

					const step = /\b(?:each|every) two\b/i.test(sentence) ? 2 : 1;
					const increase = ixTag != null
						? this._getTagIncrease({...tags[ixTag], level})
						: this._getMultiplied(this._getParsedFormula(dice), Math.floor((level - sp.level) / step));
					if (!increase) continue;

					const bases = ixTag != null
						? tags[ixTag].text.split("|")[0].split(";").map(it => this._getParsedFormula(it)).filter(Boolean).map(it => this.getFormula(it))
						: [];
					this._getScaledRolls({rolls, bases, context}).forEach(roll => roll.parsed = this._getSum(roll.parsed, increase));
				}
			});
		});
	}

	static _getTagIncrease ({tag, text, level}) {
		const {prompt: {mode, options}} = Renderer.parseScaleDice(tag, text);
		if (mode === "psi") return null;
		// Some spells only improve every two levels
		const levelScaled = Math.max(...Object.keys(options).map(Number).filter(it => it <= level));
		return options[levelScaled] ? this._getParsedFormula(options[levelScaled]) : null;
	}

	static _getScaledRolls ({rolls, bases, context}) {
		const matching = rolls.filter(it => bases.includes(it.base));
		if (matching.length) return matching;

		if (/\binitial\b/i.test(context) && !/\blater\b/i.test(context)) return rolls.slice(0, 1);
		const isHeal = /\b(?:healing|hit points)\b/i.test(context);
		const isDamage = /\bdamage\b/i.test(context);
		const types = this._getTypes(context);
		return rolls.filter(it => it.isHeal ? isHeal || !isDamage : (isDamage || !isHeal) && (!types.length || types.includes(it.type)));
	}

	/** Cantrips scale with the level of the character. */
	static _getRollsCantrip ({sp, totalLevel, abilityMod, rolls}) {
		const getAtLevel = scaling => scaling[Math.max(...Object.keys(scaling).map(Number).filter(it => it <= Math.max(1, totalLevel)))];

		if (sp.scalingLevelDice) {
			const isOnHit = !!sp.spellAttack?.length && (!rolls.length || rolls.some(it => it.isOnHit));
			return [sp.scalingLevelDice].flat()
				.map(({label, scaling}) => {
					const formula = getAtLevel(scaling || {})?.replace(/{{spellcasting_mod}}/g, abilityMod).replace(/\+\s*-/g, "-");
					return {label: (label || "damage").toLowerCase(), parsed: formula ? this._getParsedFormula(formula) : null, isOnHit};
				})
				.filter(({parsed}) => parsed && Object.keys(parsed.dice).length);
		}

		// E.g. "5th level (2d10), 11th level (3d10)", or "levels 5 (2d10), 11 (3d10)"
		const text = [sp.entries, sp.entriesHigherLevel].flatMap(it => this._getParagraphs(it)).map(it => Renderer.stripTags(it)).join(" ");
		const scaling = Object.fromEntries([...text.matchAll(new RegExp(`\\b(\\d+)(?:st|nd|rd|th)?(?: level)? \\((${this._PT_DICE})\\)`, "gi"))].map(m => [m[1], m[2]]));
		const formula = getAtLevel(scaling);
		if (!formula || !rolls.length) return rolls;
		const [first, ...rest] = rolls;
		return [{...first, parsed: {...first.parsed, dice: this._getParsedFormula(formula).dice}}, ...rest];
	}

	/** Get the number of e.g. rays, each of which has its own dice. */
	static _getCount ({sp, level, totalLevel}) {
		const ptNumber = this._NUMBERS.slice(1).join("|");
		const getNumber = str => this._NUMBERS.indexOf(str.toLowerCase()) + 1;
		const text = this._getParagraphs(sp.entries).map(it => Renderer.stripTags(it)).join(" ");
		const textHigher = this._getParagraphs(sp.entriesHigherLevel).map(it => Renderer.stripTags(it)).join(" ");

		if (sp.level === 0) {
			// E.g. "two beams at 5th level", "two beams at level 5"
			const counts = [...`${text} ${textHigher}`.matchAll(new RegExp(`\\b(${ptNumber}) (?:beam|bolt|dart|missile|ray|shard)s at (?:level )?(\\d+)`, "gi"))]
				.filter(m => Number(m[2]) <= totalLevel)
				.map(m => getNumber(m[1]));
			return Math.max(1, ...counts);
		}

		const mNoun = /\b(?:one|an) (?:more|additional) (arrow|beam|blast|bolt|dart|missile|ray|shard)\b/i.exec(textHigher);
		// All targets of e.g. "Chain Lightning" take the same damage
		if (!mNoun || (!sp.spellAttack?.length && sp.savingThrow?.length)) return 1;
		const mBase = new RegExp(`\\b(${ptNumber})\\b[^.]{0,70}\\b${mNoun[1]}s\\b`, "i").exec(text);
		return (mBase ? getNumber(mBase[1]) : 1) + Math.max(0, level - sp.level);
	}

	// endregion

	/* -------------------------------------------- */

	static _getLabel ({label, type, isHeal, labelHeal, isLater}, {isMulti}) {
		if (label) return label;
		if (isHeal) return labelHeal;
		return `${type ? `${type} damage` : "damage"}${isLater && isMulti ? ", later" : ""}`;
	}

	/**
	 * @param opts
	 * @param opts.sp
	 * @param opts.level The level at which the spell is cast.
	 * @param opts.totalLevel Character level.
	 * @param opts.abilityMod Spellcasting ability modifier.
	 * @param [opts.damageBonus] Bonus to each damage roll.
	 * @return {{isAttack: boolean, count: number, rolls: Array<{label: string, formula: string, formulaCrit: string, isOnHit: boolean}>}}
	 *   If there is an attack, `count` is the number of attacks, each of which has its own `isOnHit` rolls.
	 */
	static getMeta ({sp, level, totalLevel, abilityMod, damageBonus = 0}) {
		// Effects (e.g. "Bless") are included in the rolls which they affect
		const isIgnored = this._NAMES_IGNORED.has(sp.name.toLowerCase()) || CharBuilderEffects.getIdsForSpell(sp).length;
		let rolls = isIgnored ? [] : this._getBaseRolls({sp, abilityMod: abilityMod || 0});
		if (sp.level === 0) {
			if (!isIgnored) rolls = this._getRollsCantrip({sp, totalLevel, abilityMod: abilityMod || 0, rolls});
		} else this._mutScaleBySlot({sp, level, rolls});
		rolls = this._getFilteredRolls(rolls);

		const isAttack = !isIgnored && !!sp.spellAttack?.length && (
			rolls.some(it => it.isOnHit)
			// E.g. "Contagion"
			|| (!rolls.length && /\bspell attack\b/i.test(JSON.stringify(sp.entries)))
		);
		const count = this._getCount({sp, level, totalLevel});

		return {
			isAttack,
			count,
			rolls: rolls.map(roll => {
				let parsed = damageBonus && !roll.isHeal ? this._getSum(roll.parsed, {dice: {}, bonus: damageBonus}) : roll.parsed;
				// E.g. the darts of "Magic Missile"
				if (!isAttack) parsed = this._getMultiplied(parsed, count);
				return {
					label: this._getLabel(roll, {isMulti: rolls.length > 1}),
					formula: this.getFormula(parsed),
					formulaCrit: this.getFormula(parsed, {isCrit: true}),
					isOnHit: !!roll.isOnHit,
				};
			}),
		};
	}
}
