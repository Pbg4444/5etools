import {CharBuilderItemEffects} from "./charbuilder-item-effects.js";
import {CharBuilderResources} from "./charbuilder-resources.js";
import {CharBuilderUtil} from "./charbuilder-util.js";

/** Equipped weapons, unarmed strikes, natural weapons, and weapons from features (e.g. Psychic Blades). */
export class CharBuilderAttacks {
	static MARK_KENSEI = "kensei";
	static MARK_PACT = "pact";
	static MARK_HEX = "hex";

	/** Marks a user can add to a weapon, for features which apply to a weapon of their choice. */
	static _WEAPON_MARKS = [
		{
			id: this.MARK_KENSEI,
			name: "Kensei weapon",
			title: "A Monk weapon for you: use Dexterity and your Martial Arts die",
			fnHas: ({names}) => names.has("kensei weapons"),
			fnIsEligible: item => {
				const props = CharBuilderUtil.getItemProperties(item);
				return CharBuilderUtil.getBaseItemName(item) === "longbow" || (!props.includes("H") && !props.includes("S"));
			},
		},
		{
			id: this.MARK_PACT,
			name: "Pact weapon",
			title: "Your Pact of the Blade weapon",
			fnHas: ({names}) => names.has("pact of the blade"),
			fnIsEligible: () => true,
		},
		{
			id: this.MARK_HEX,
			name: "Hex Warrior weapon",
			title: "Use Charisma for its attack and damage rolls",
			fnHas: ({names}) => names.has("hex warrior"),
			fnIsEligible: item => !CharBuilderUtil.getItemProperties(item).includes("2H"),
		},
	];

	static getWeaponMarks (names) { return this._WEAPON_MARKS.filter(it => it.fnHas({names})); }

	static getWeaponMarksForItem (marks, item) {
		return CharBuilderUtil.isWeapon(item) ? marks.filter(it => it.fnIsEligible(item)) : [];
	}

	/** Lowercase feature names, including those of nested entries (e.g. "Bladesong", in "Bladesinging"). */
	static getFeatureNames (features) {
		return new Set(features.flatMap(f => CharBuilderResources.getFeatureEntries(f.entity, {name: f.name}).map(({name}) => name.toLowerCase().trim())));
	}

	/* -------------------------------------------- */

	/**
	 * @param opts
	 * @param opts.features
	 * @param opts.names As per `getFeatureNames`.
	 * @param opts.race
	 * @param opts.mods
	 * @param opts.pb
	 * @param opts.weaponProfs
	 * @param opts.monk `{level, edition, dieFaces?}`
	 * @param opts.weapons `[{item, marks}]`
	 * @param opts.itemsEquipped
	 * @param opts.itemsActive Magic items which are equipped, and attuned if required.
	 * @param opts.effectsActive
	 * @param opts.hasFightingStyle `(name) => boolean`
	 * @param [opts.form] Wild Shape form.
	 */
	static getAll (opts) {
		const ctx = {
			...opts,
			rage: opts.effectsActive.find(eff => eff.damageBonusStr),
			critMin: opts.names.has("superior critical") ? 18 : opts.names.has("improved critical") ? 19 : 20,
		};
		if (opts.form) {
			return {
				attacks: [],
				unarmedStrike: this._getUnarmed(ctx),
				naturalWeapons: this._getFormWeapons(ctx),
			};
		}
		return {
			attacks: opts.weapons.map((weapon, ix) => this._getWeapon(ctx, weapon, ix)),
			unarmedStrike: this._getUnarmed(ctx),
			naturalWeapons: [...this._getSpeciesWeapons(ctx), ...this._getFeatureWeapons(ctx)],
		};
	}

	static _getExtraDice ({effectsActive}, {isMelee, isUnarmed = false}) {
		return effectsActive.flatMap(eff => (eff.weaponDice || [])
			.filter(it => (!it.isMelee || isMelee) && !(it.isWeaponOnly && isUnarmed))
			.map(({dice, type, note}) => ({dice, type: type || null, label: [eff.name, note].filter(Boolean).join(", ")})));
	}

	static _getCritNote (critMin) { return critMin < 20 ? `Critical on ${critMin}\u201320` : null; }

	static _getWeapon (ctx, {item, marks}, ix) {
		const {names, mods, effectsActive, weapons, monk, rage, hasFightingStyle} = ctx;
		const props = CharBuilderUtil.getItemProperties(item);
		const isRanged = CharBuilderUtil.getItemTypeAbv(item) === Parser.ITM_TYP_ABV__RANGED_WEAPON;
		const notes = [];

		const isKensei = marks.includes(this.MARK_KENSEI);
		const isPact = marks.includes(this.MARK_PACT);
		const isHex = marks.includes(this.MARK_HEX);
		if (isKensei) notes.push("Kensei weapon");
		if (isPact) notes.push("Pact weapon");
		if (isHex) notes.push("Hex Warrior");

		// A 2014 Pact of the Blade requires Hexblade's Hex Warrior to use Charisma
		const pactFeature = isPact ? ctx.features.find(f => f.name.toLowerCase() === "pact of the blade") : null;
		const isPactCha = isPact && (names.has("hex warrior") || /\byour Charisma modifier\b/i.test(CharBuilderUtil.getEntriesText(pactFeature?.entity?.entries)));
		const isMagic = !!item.bonusWeapon || (!!item.rarity && item.rarity !== "none") || effectsActive.some(eff => eff.name === "Magic Weapon");
		const isBattleReady = names.has("battle ready") && isMagic;
		if (isBattleReady) notes.push("Battle Ready");

		const shillelagh = ["club", "quarterstaff"].includes(CharBuilderUtil.getBaseItemName(item)) ? effectsActive.find(eff => eff.shillelagh) : null;
		if (shillelagh) notes.push("Shillelagh");

		// One-handed melee weapon, with no other weapons
		const isDueling = hasFightingStyle("Dueling") && weapons.length === 1 && ix === 0 && !isRanged && !props.includes("2H");
		if (isDueling) notes.push("Dueling (+2, in one hand)");
		if (hasFightingStyle("Thrown Weapon Fighting") && props.includes("T")) notes.push("+2 damage when thrown (Thrown Weapon Fighting)");

		const bonusItems = CharBuilderItemEffects.getWeaponBonuses(ctx.itemsActive, {weapon: item});
		notes.push(...bonusItems.names);
		const effWeapon = effectsActive.filter(eff => eff.weaponToHit || eff.weaponDamage);
		effWeapon.forEach(eff => notes.push(`${eff.name} (${UiUtil.intToBonus(eff.weaponToHit)})`));

		const atk = CharBuilderUtil.getWeaponAttack({
			item,
			abilityMods: mods,
			pb: ctx.pb,
			weaponProfs: ctx.weaponProfs,
			monk,
			isMonkWeapon: isKensei,
			isProficient: isKensei || isPact,
			abilitiesExtra: [isPactCha || isHex ? "cha" : null, isBattleReady ? "int" : null, shillelagh?.shillelagh.ability].filter(Boolean),
			abilitiesExtraIfProficient: effectsActive.map(eff => eff.weaponAbility).filter(Boolean),
			damageDice: shillelagh?.shillelagh.dice,
			bonusToHit: bonusItems.attack + effWeapon.map(eff => eff.weaponToHit || 0).sum(),
			bonusToHitRanged: hasFightingStyle("Archery") ? 2 : 0,
			bonusDamage: bonusItems.damage + effWeapon.map(eff => eff.weaponDamage || 0).sum(),
			fnGetBonusDamage: ({ability, isVersatileLine}) => {
				let out = 0;
				if (rage && ability === "str" && !isRanged) out += rage.damageBonusStr;
				if (isDueling && !isVersatileLine) out += 2;
				return out;
			},
		});
		if (rage && atk.ability === "str" && !isRanged) notes.push(`Rage (+${rage.damageBonusStr})`);
		const critNote = this._getCritNote(Math.min(ctx.critMin, Number(item.critThreshold) || 20));
		if (critNote) notes.push(critNote);

		return {item, ...atk, notes, extraDice: this._getExtraDice(ctx, {isMelee: !isRanged}), rollTags: this._getRollTags({ability: atk.ability, isRanged})};
	}

	/** @see CharBuilderRollMods */
	static _getRollTags ({ability, isRanged = false}) { return ["d20", "attack", "attack:weapon", `attack:${ability}`, isRanged ? "attack:ranged" : "attack:melee"]; }

	/* -------------------------------------------- */

	static _getUnarmed (ctx) {
		const {mods, pb, monk, rage, itemsEquipped, effectsActive, hasFightingStyle} = ctx;
		const notes = [];
		if (monk) notes.push("Martial Arts");

		let damageDice = null;
		if (hasFightingStyle("Unarmed Fighting")) {
			const isHandsFree = !itemsEquipped.some(it => CharBuilderUtil.isWeapon(it) || CharBuilderUtil.isShield(it));
			damageDice = isHandsFree ? "1d8" : "1d6";
			notes.push(`Unarmed Fighting${isHandsFree ? "" : " (1d8 without weapons or a shield)"}`);
		} else if (ctx.names.has("tavern brawler")) {
			damageDice = "1d4";
			notes.push("Tavern Brawler");
		}

		const eff = effectsActive.find(it => it.unarmedAbility);
		if (eff) notes.push(eff.name);
		const bonusItems = CharBuilderItemEffects.getWeaponBonuses(ctx.itemsActive);
		notes.push(...bonusItems.names);

		const atk = CharBuilderUtil.getUnarmedStrike({
			abilityMods: mods,
			pb,
			monk,
			damageDice,
			abilityExtra: eff?.unarmedAbility,
			bonusToHit: bonusItems.attack,
			bonusDamage: bonusItems.damage,
			bonusDamageStr: rage ? rage.damageBonusStr : 0,
		});
		if (rage && atk.ability === "str") notes.push(`Rage (+${rage.damageBonusStr})`);
		const critNote = this._getCritNote(ctx.critMin);
		if (critNote) notes.push(critNote);

		return {
			name: "Unarmed Strike",
			...atk,
			damageType: eff?.unarmedDamageType || "bludgeoning",
			range: `${eff?.unarmedReach || 5} ft.`,
			notes,
			extraDice: this._getExtraDice(ctx, {isMelee: true, isUnarmed: true}),
			rollTags: this._getRollTags({ability: atk.ability}),
		};
	}

	/* -------------------------------------------- */

	// Shifting only applies while shifted; Animal Enhancement is optional
	static _RX_TRAITS_NOT_WEAPONS = /^(?:shifting|animal enhancement)\b/i;

	static _getSpeciesWeapons (ctx) {
		return (ctx.race?.entries || [])
			.filter(ent => ent?.name && ent.entries && !this._RX_TRAITS_NOT_WEAPONS.test(ent.name))
			.map(ent => {
				const text = CharBuilderUtil.getEntriesText(ent.entries);
				if (!/\bunarmed strikes?\b|\bnatural (?:melee )?weapons?\b/i.test(text)) return null;
				const dice = /\b\d+d\d+\b/.exec(text)?.[0];
				if (!dice) return null;
				const type = /\b(piercing|slashing|bludgeoning) damage\b/i.exec(text)?.[1].toLowerCase() || "bludgeoning";
				// E.g. Dhampir bites use Constitution
				const abilityText = /\d+d\d+ (?:\+|plus) your (Constitution|Dexterity) modifier\b|\badd your (Constitution|Dexterity) modifier, instead of your Strength modifier\b/i.exec(text);
				const abilityOther = abilityText ? (abilityText[1] || abilityText[2]).toLowerCase().slice(0, 3) : null;
				const isToHitToo = /\bto the attack and damage rolls\b/i.test(text);
				return this._getNaturalWeapon(ctx, {name: ent.name, dice, type, abilityDamage: abilityOther, abilityToHit: isToHitToo ? abilityOther : null});
			})
			.filter(Boolean);
	}

	static _getFormWeapons (ctx) {
		const {form, mods, rage} = ctx;
		const ability = (mods.dex || 0) > (mods.str || 0) ? "dex" : "str";
		return (form.attacks || []).map(atk => {
			const isRanged = !!atk.isRanged;
			const isRage = rage && ability === "str" && !isRanged && !!atk.damage;
			const damage = isRage ? `${atk.damage}+${rage.damageBonusStr}` : atk.damage;
			return {
				...atk,
				ability,
				damage,
				damageRoll: atk.damageRoll ? damage : null,
				notes: [...(atk.notes || []), isRage ? `Rage (+${rage.damageBonusStr})` : null, this._getCritNote(ctx.critMin)].filter(Boolean),
				extraDice: this._getExtraDice(ctx, {isMelee: !isRanged, isUnarmed: true}),
				rollTags: this._getRollTags({ability, isRanged}),
			};
		});
	}

	static _getNaturalWeapon (ctx, {name, dice, type, abilityDamage = null, abilityToHit = null, range = "5 ft.", notes = []}) {
		const {mods, pb, rage, monk} = ctx;
		const bonusItems = CharBuilderItemEffects.getWeaponBonuses(ctx.itemsActive);
		const atk = CharBuilderUtil.getUnarmedStrike({
			abilityMods: abilityToHit ? {str: mods[abilityToHit]} : abilityDamage ? {str: mods[abilityDamage]} : mods,
			pb,
			monk: abilityToHit ? null : monk,
			damageDice: dice,
			bonusToHit: bonusItems.attack,
			bonusDamage: bonusItems.damage,
			bonusDamageStr: rage && !abilityToHit ? rage.damageBonusStr : 0,
		});
		if (abilityToHit) atk.ability = abilityToHit;
		// Only the damage uses another ability
		else if (abilityDamage) {
			const strike = CharBuilderUtil.getUnarmedStrike({abilityMods: mods, pb, monk, bonusToHit: bonusItems.attack});
			Object.assign(atk, {toHit: strike.toHit, ability: strike.ability});
		}
		const critNote = this._getCritNote(ctx.critMin);
		return {
			name,
			...atk,
			damageType: type,
			range,
			notes: [...notes, ...bonusItems.names, rage && atk.ability === "str" ? `Rage (+${rage.damageBonusStr})` : null, critNote].filter(Boolean),
			extraDice: this._getExtraDice(ctx, {isMelee: true, isUnarmed: true}),
			rollTags: this._getRollTags({ability: atk.ability}),
		};
	}

	static _getFeatureWeapons (ctx) {
		const {names, mods, pb, rage} = ctx;
		const out = [];

		// Avoid matching the College of Whispers feature
		const isSoulknife = names.has("psychic blades") && this.getFeatureNames(ctx.features.filter(f => f.origin.startsWith("Rogue"))).has("psychic blades");
		if (isSoulknife) {
			const ability = (mods.dex || 0) > (mods.str || 0) ? "dex" : "str";
			const mod = mods[ability] || 0;
			const extraDice = this._getExtraDice(ctx, {isMelee: true});
			[{name: "Psychic Blade", faces: 6, notes: ["Finesse", "Thrown"]}, {name: "Psychic Blade (bonus)", faces: 4, notes: ["Bonus action, after the first"]}]
				.forEach(({name, faces, notes}) => out.push({
					name,
					toHit: mod + pb,
					ability,
					damage: CharBuilderUtil.getDamageText(`1d${faces}`, mod),
					damageRoll: CharBuilderUtil.getDamageText(`1d${faces}`, mod, {isRoll: true}),
					damageType: "psychic",
					range: "5 ft. or 60 ft.",
					notes,
					extraDice,
					rollTags: this._getRollTags({ability}),
				}));
		}

		if (rage && names.has("form of the beast")) {
			out.push(
				this._getNaturalWeapon(ctx, {name: "Bite", dice: "1d8", type: "piercing", notes: [`Heals ${pb} once per turn, below half hit points`]}),
				this._getNaturalWeapon(ctx, {name: "Claws", dice: "1d6", type: "slashing", notes: ["One more attack with them"]}),
				this._getNaturalWeapon(ctx, {name: "Tail", dice: "1d8", type: "piercing", range: "10 ft."}),
			);
		}

		if (names.has("tavern brawler")) {
			const mod = mods.str || 0;
			out.push({
				name: "Improvised Weapon",
				toHit: mod + pb,
				ability: "str",
				damage: CharBuilderUtil.getDamageText("1d4", mod + (rage?.damageBonusStr || 0)),
				damageRoll: CharBuilderUtil.getDamageText("1d4", mod + (rage?.damageBonusStr || 0), {isRoll: true}),
				damageType: null,
				range: "5 ft.",
				notes: ["Tavern Brawler", rage ? `Rage (+${rage.damageBonusStr})` : null].filter(Boolean),
				extraDice: this._getExtraDice(ctx, {isMelee: true}),
				rollTags: this._getRollTags({ability: "str"}),
			});
		}

		return out;
	}
}
