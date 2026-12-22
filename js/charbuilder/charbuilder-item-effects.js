import {CharBuilderUtil} from "./charbuilder-util.js";

/**
 * What worn or held (and, where needed, attuned) magic items give, e.g. a Cloak of Protection's +1 to AC and saving
 * throws. Armor's and shields' own bonuses are part of their AC, and weapons' of their attacks.
 */
export class CharBuilderItemEffects {
	static ATTUNEMENT_MAX_DEFAULT = 3;

	static _PROPS_PASSIVE = [
		"bonusAc",
		"bonusSavingThrow",
		"bonusSavingThrowConcentration",
		"bonusAbilityCheck",
		"bonusProficiencyBonus",
		"bonusSpellAttack",
		"bonusSpellSaveDc",
		"bonusWeapon",
		"bonusWeaponAttack",
		"bonusWeaponDamage",
		"ability",
		"modifySpeed",
		"resist",
		"immune",
		"vulnerable",
		"conditionImmune",
	];

	/* -------------------------------------------- */

	// region Item kinds

	static isAttunable (item) { return !!item?.reqAttune; }

	/** (Some items only need attunement for a part of what they do.) */
	static isAttunementNeeded (item) { return this.isAttunable(item) && item.reqAttune !== "optional"; }

	/** An item which is used up, or read once (e.g. a Tome of Understanding), rather than worn. */
	static _isUsedUp (item) {
		const abv = CharBuilderUtil.getItemTypeAbv(item);
		if ([Parser.ITM_TYP_ABV__POTION, Parser.ITM_TYP_ABV__SCROLL, Parser.ITM_TYP_ABV__AMMUNITION, Parser.ITM_TYP_ABV__FOOD_AND_DRINK].includes(abv)) return true;
		if (Parser.ITM_TYP_ABV__VEHICLE_LAND === abv || Parser.ITM_TYP_ABV__VEHICLE_WATER === abv || Parser.ITM_TYP_ABV__VEHICLE_AIR === abv) return true;
		return /^(?:manual|tome) of\b/i.test(item.name) && !!item.ability;
	}

	/** Whether an item can be worn or held for what it gives: armor, a shield, a weapon, or e.g. a Ring of Protection. */
	static isEquippable (item) {
		if (!item) return false;
		if (CharBuilderUtil.isArmor(item) || CharBuilderUtil.isShield(item) || CharBuilderUtil.isWeapon(item)) return true;
		return this._PROPS_PASSIVE.some(prop => item[prop] != null) && !this._isUsedUp(item);
	}

	/** Whether an item gives its magic: it is equipped (if it can be), and attuned (if it must be). */
	static isActive ({item, isEquipped, isAttuned, quantity}) {
		if (!item || quantity <= 0) return false;
		if (this.isEquippable(item) && !isEquipped) return false;
		return !this.isAttunementNeeded(item) || !!isAttuned;
	}

	/** Without attunement, a magic weapon or armor is only as good as its mundane version. */
	static getWithoutMagic (item) {
		const out = {...item};
		["bonusAc", "bonusWeapon", "bonusWeaponAttack", "bonusWeaponDamage", "critThreshold"].forEach(prop => delete out[prop]);
		return out;
	}

	/** How many items the character can be attuned to at once: three, or more for e.g. an Artificer. */
	static getAttunementMax (features) {
		return Math.max(
			this.ATTUNEMENT_MAX_DEFAULT,
			...features
				.filter(f => /^(?:magic item (?:adept|savant|master)|use magic device)$/i.test(f.name))
				.map(f => {
					const m = /\battune to (?:up to )?(\w+) magic items/i.exec(CharBuilderUtil.getEntriesText(f.entity?.entries));
					return m ? Parser.textToNumber(m[1]) || 0 : 0;
				}),
		);
	}

	// endregion

	/* -------------------------------------------- */

	// region What an item gives

	static _CACHE = new WeakMap();

	/**
	 * @return {{
	 *   ac: ?{bonus: number, isNoArmor: boolean, isNoShield: boolean},
	 *   acBaseText: ?string,
	 *   saves: Array<{rolls: string[], bonus: number}>,
	 *   checks: number,
	 *   pb: number,
	 *   spellAttack: number,
	 *   spellDc: number,
	 *   spellClasses: ?Set<string>,
	 *   weapons: Array<{attack: number, damage: number, isUnarmed?: boolean, type?: string, names?: string[]}>,
	 *   weaponProfs: string[],
	 *   abilityStatic: object,
	 *   abilityBonus: object,
	 *   abilityMax: number,
	 *   speed: ?object,
	 *   isSpeedActivated: boolean,
	 * }}
	 */
	static getMeta (item) {
		if (!this._CACHE.has(item)) this._CACHE.set(item, this._getMeta(item));
		return this._CACHE.get(item);
	}

	static _getMeta (item) {
		const text = CharBuilderUtil.getEntriesText(item.entries);
		const sentences = text.split(/(?<=\.)\s+/);
		const isOwnStats = CharBuilderUtil.isArmor(item) || CharBuilderUtil.isShield(item);

		return {
			ac: isOwnStats ? null : this._getMeta_ac({item, sentences}),
			acBaseText: !isOwnStats && /\bbase (?:AC|Armor Class) (?:is|equals)\b/i.test(text) ? text : null,
			saves: this._getMeta_saves({item, sentences}),
			checks: Number(item.bonusAbilityCheck) || 0,
			pb: Number(item.bonusProficiencyBonus) || 0,
			spellAttack: Number(item.bonusSpellAttack) || 0,
			spellDc: Number(item.bonusSpellSaveDc) || 0,
			spellClasses: this._getMeta_spellClasses(text),
			weapons: CharBuilderUtil.isWeapon(item) ? [] : this._getMeta_weapons({item, text}),
			weaponProfs: /\bproficiency with (?:the )?longbow and (?:the )?shortbow\b/i.test(text) ? ["longbow", "shortbow"] : [],
			abilityStatic: item.ability?.static || {},
			abilityBonus: Object.fromEntries(Parser.ABIL_ABVS.filter(ab => typeof item.ability?.[ab] === "number").map(ab => [ab, item.ability[ab]])),
			abilityMax: this._getMeta_abilityMax(text),
			speed: item.modifySpeed || null,
			isSpeedActivated: !!item.modifySpeed && (!!item.modifySpeed.multiply || /\bfor the duration\b|\b(?:for|lasts?) (?:up to )?(?:1|one) (?:hour|minute)\b/i.test(sentences.find(it => /\bspeed\b/i.test(it)) || "") || /\bwings of flying\b/i.test(item.name)),
		};
	}

	static _getMeta_ac ({item, sentences}) {
		const bonus = Number(item.bonusAc) || 0;
		if (!bonus) return null;
		const sentence = sentences.find(it => /\bbonus to (?:your |their )?(?:AC|Armor Class)\b/i.test(it)) || "";
		// (For one attack, or for others, e.g. a chariot's riders)
		if (/\breaction\b|\buntil the (?:start|end)\b|\briders\b|\bon the boat\b|\bsphere\b/i.test(sentence)) return null;
		return {
			bonus,
			isNoArmor: /\b(?:no|not wear(?:ing)?|aren't wearing|don't wear) armor\b/i.test(sentence),
			isNoShield: /\bno shield\b|\b(?:not|aren't|don't)\b[^.]*\bshield\b/i.test(sentence),
		};
	}

	static _getMeta_saves ({item, sentences}) {
		const out = [];
		const bonusConcentration = Number(item.bonusSavingThrowConcentration) || 0;
		if (bonusConcentration) out.push({rolls: ["save:concentration"], bonus: bonusConcentration});

		const bonus = Number(item.bonusSavingThrow) || 0;
		if (!bonus) return out;
		const sentence = sentences.find(it => /\bsaving throws?\b/i.test(it) && /[+-]\d+ (?:bonus|penalty)\b/i.test(it)) || "";
		if (/\bdeath saving throws?\b/i.test(sentence)) return [...out, {rolls: ["save:death"], bonus}];
		// (Not against everything, e.g. "against spells")
		if (/\bsaving throws? against\b/i.test(sentence)) return out;
		const abs = Parser.ABIL_ABVS.filter(ab => new RegExp(`\\b${Parser.attAbvToFull(ab)} saving throws?\\b`, "i").test(sentence));
		return [...out, {rolls: abs.length ? abs.map(ab => `save:${ab}`) : ["save"], bonus}];
	}

	/** E.g. a Rod of the Pact Keeper only helps with "your warlock spells". */
	static _getMeta_spellClasses (text) {
		const m = /\bof your ([a-z]+(?:(?:, and |, or | and | or |, )[a-z]+)*) spells\b/i.exec(text);
		if (!m) return null;
		const names = m[1].toLowerCase().split(/, and |, or | and | or |, /).filter(Boolean);
		return names.length ? new Set(names) : null;
	}

	/** Bonuses to attacks made with something else, e.g. unarmed strikes (Wraps of Unarmed Power) or bows (Bracers of Archery). */
	static _getMeta_weapons ({item, text}) {
		const attack = (Number(item.bonusWeapon) || 0) + (Number(item.bonusWeaponAttack) || 0);
		const damage = (Number(item.bonusWeapon) || 0) + (Number(item.bonusWeaponDamage) || 0);
		if (!attack && !damage) return [];
		if (/\bunarmed strikes?\b/i.test(text)) return [{attack, damage, isUnarmed: true}];
		if (/\blongbow and (?:the )?shortbow\b/i.test(text)) return [{attack, damage, names: ["longbow", "shortbow"]}];
		if (/\bmelee weapon attacks\b/i.test(text)) return [{attack, damage, type: "melee"}];
		if (/\branged weapons\b/i.test(text)) return [{attack, damage, type: "ranged"}];
		return [];
	}

	static _getMeta_abilityMax (text) {
		const mMax = /\b(?:to a|up to a) maximum of (\d+)\b/i.exec(text);
		if (mMax) return Number(mMax[1]);
		if (/\bas does your maximum\b|\bcan exceed 20\b/i.test(text)) return 30;
		return 20;
	}

	// endregion

	/* -------------------------------------------- */

	// region Totals

	/** Ability scores with e.g. a Belt of Giant Strength. */
	static getAbilityScores ({scores, items}) {
		const out = {...scores};
		const metas = items.map(it => this.getMeta(it));
		metas.forEach(({abilityBonus, abilityMax}) => Object.entries(abilityBonus).forEach(([ab, bonus]) => {
			out[ab] = Math.max(out[ab] || 0, Math.min(abilityMax, (out[ab] || 0) + bonus));
		}));
		metas.forEach(({abilityStatic}) => Object.entries(abilityStatic).forEach(([ab, score]) => {
			out[ab] = Math.max(out[ab] || 0, score);
		}));
		return out;
	}

	static getProficiencyBonus (items) { return items.map(it => this.getMeta(it).pb).sum(); }

	static getCheckBonus (items) { return items.map(it => this.getMeta(it).checks).sum(); }

	/** @param rolls What the saving throw is, e.g. `["save", "save:con"]`. */
	static getSaveBonus (items, rolls) {
		return items
			.flatMap(it => this.getMeta(it).saves)
			.filter(it => it.rolls.some(roll => rolls.includes(roll)))
			.map(it => it.bonus)
			.sum();
	}

	/** @return {Array<{name: string, bonus: number}>} */
	static getAcBonuses (items, {isArmor, isShield}) {
		return items
			.map(item => ({item, ac: this.getMeta(item).ac}))
			.filter(({ac}) => ac && !(ac.isNoArmor && isArmor) && !(ac.isNoShield && isShield))
			.map(({item, ac}) => ({name: item.name, bonus: ac.bonus}));
	}

	/** Bonuses to spell attacks and save DCs, for a class's spells (or `null`, for others, e.g. from a feat). */
	static getSpellBonuses (items, {className = null} = {}) {
		const metas = items
			.map(it => this.getMeta(it))
			.filter(({spellClasses}) => !spellClasses || (className && spellClasses.has(className.toLowerCase())));
		// (Only one spellcasting focus can be used for a spell, so the best of them counts)
		return {
			attack: Math.max(0, ...metas.map(it => it.spellAttack)),
			dc: Math.max(0, ...metas.map(it => it.spellDc)),
		};
	}

	/** Bonuses to attacks with a weapon, or (without one) to unarmed strikes, e.g. from Bracers of Archery. */
	static getWeaponBonuses (items, {weapon = null} = {}) {
		const out = {attack: 0, damage: 0, names: []};
		items.forEach(item => this.getMeta(item).weapons.forEach(meta => {
			if (!this._isWeaponBonusFor(meta, weapon)) return;
			out.attack += meta.attack;
			out.damage += meta.damage;
			out.names.push(item.name);
		}));
		return out;
	}

	static _isWeaponBonusFor (meta, weapon) {
		if (!weapon) return !!meta.isUnarmed;
		if (meta.isUnarmed) return false;
		if (meta.names) return meta.names.includes(CharBuilderUtil.getBaseItemName(weapon));
		const isRanged = CharBuilderUtil.getItemTypeAbv(weapon) === Parser.ITM_TYP_ABV__RANGED_WEAPON;
		return meta.type === (isRanged ? "ranged" : "melee");
	}

	static getWeaponProficiencies (items) { return items.flatMap(it => this.getMeta(it).weaponProfs); }

	/** Speeds from items which always give them, e.g. a Ring of Swimming; others (e.g. Boots of Speed) are switched on. */
	static getSpeedMetas (items) {
		return items
			.map(item => ({item, meta: this.getMeta(item)}))
			.filter(({meta}) => meta.speed)
			.map(({item, meta}) => ({name: item.name, speed: meta.speed, isActivated: meta.isSpeedActivated}));
	}

	// endregion

	/* -------------------------------------------- */

	// region Charges

	/**
	 * An item's charges, e.g. a Wand of Fireballs' seven.
	 * @return {?{max: number, recharge: ?string, amount: ?string}} `amount` is a number, or dice (e.g. "1d6+1"); all of them if not given.
	 */
	static getCharges (item) {
		const max = typeof item?.charges === "number" ? item.charges : Number(item?.charges) || 0;
		if (!max || max < 0) return null;
		return {
			max,
			recharge: item.recharge || null,
			amount: item.rechargeAmount != null ? Renderer.stripTags(`${item.rechargeAmount}`).replace(/\s+/g, "") : null,
		};
	}

	// endregion
}
