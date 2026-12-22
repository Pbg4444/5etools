/**
 * What changes the character's rolls: conditions, exhaustion, armor they aren't trained with, and effects (e.g. Rage,
 * Bless).
 *
 * Each roll is described by tags, from general to specific, e.g. `["d20", "check", "check:dex", "skill:stealth"]`; and
 * each modifier says which rolls it is for. "a&b" is for rolls with both tags.
 */
export class CharBuilderRollMods {
	static TYPE_ADVANTAGE = "adv";
	static TYPE_DISADVANTAGE = "dis";
	static TYPE_FAIL = "fail";
	static TYPE_BONUS = "bonus";
	/** Added dice, e.g. "+1d4" from Bless. */
	static TYPE_DICE = "dice";

	constructor () { this._mods = []; }

	/**
	 * @param type One of the types above.
	 * @param rolls Tags of the rolls it is for.
	 * @param reason E.g. "Poisoned".
	 * @param [value] The bonus, or the dice.
	 */
	add ({type, rolls, reason, value = null}) {
		this._mods.push({type, rolls, reason, value});
		return this;
	}

	static _isMatch (rolls, tags) { return rolls.some(roll => roll.split("&").every(it => tags.includes(it))); }

	/**
	 * @param tags The roll's tags.
	 * @return {{mode: number, isFail: boolean, bonus: number, dice: string[], reasons: string[]}} `mode` is 1 for advantage, -1 for
	 *  disadvantage, and 0 for neither (or both).
	 */
	get (tags) {
		const mods = this._mods.filter(mod => this.constructor._isMatch(mod.rolls, tags));
		const ofType = type => mods.filter(mod => mod.type === type);

		const adv = ofType(this.constructor.TYPE_ADVANTAGE);
		const dis = ofType(this.constructor.TYPE_DISADVANTAGE);
		const fail = ofType(this.constructor.TYPE_FAIL);
		const bonuses = ofType(this.constructor.TYPE_BONUS);
		const dice = ofType(this.constructor.TYPE_DICE);
		const getReasons = arr => arr.map(it => it.reason).unique().join(", ");

		return {
			mode: (adv.length ? 1 : 0) - (dis.length ? 1 : 0),
			isFail: !!fail.length,
			bonus: bonuses.map(it => it.value).sum(),
			dice: dice.map(it => it.value),
			reasons: [
				fail.length ? `Fails automatically: ${getReasons(fail)}` : null,
				adv.length ? `Advantage: ${getReasons(adv)}` : null,
				dis.length ? `Disadvantage: ${getReasons(dis)}` : null,
				...[...bonuses, ...dice].map(it => `${typeof it.value === "number" ? UiUtil.intToBonus(it.value) : it.value} ${it.reason}`),
			].filter(Boolean),
		};
	}

	/* -------------------------------------------- */

	// region Conditions and exhaustion

	static _CONDITIONS_INCAPACITATED = new Set(["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"]);

	/** (2014 characters who are stunned can't move either.) */
	static _CONDITIONS_SPEED_ZERO = new Set(["grappled", "paralyzed", "petrified", "restrained", "unconscious"]);

	static isIncapacitating (condition) { return this._CONDITIONS_INCAPACITATED.has(condition); }

	/** What each condition does to rolls, as `[type, ...rolls]`. */
	static _CONDITION_TO_MODS = {
		blinded: [["dis", "attack"]],
		frightened: [["dis", "check", "attack"]],
		invisible: [["adv", "attack"]],
		paralyzed: [["fail", "save:str", "save:dex"]],
		petrified: [["fail", "save:str", "save:dex"]],
		poisoned: [["dis", "check", "attack"]],
		prone: [["dis", "attack"]],
		restrained: [["dis", "attack", "save:dex"]],
		stunned: [["fail", "save:str", "save:dex"]],
		unconscious: [["fail", "save:str", "save:dex"]],
	};

	/**
	 * Adds the modifiers of conditions and exhaustion.
	 * @return {{isIncapacitated: boolean, speedZeroReasons: string[], speedPenalty: number, isSpeedHalved: boolean, isHpMaxHalved: boolean, isDead: boolean}}
	 */
	addConditions ({conditions, exhaustion, isRules2024}) {
		conditions.forEach(cond => {
			(this.constructor._CONDITION_TO_MODS[cond] || []).forEach(([type, ...rolls]) => this.add({type, rolls, reason: cond.toTitleCase()}));
		});

		const isIncapacitated = conditions.some(cond => this.constructor.isIncapacitating(cond));
		if (isRules2024) {
			if (conditions.includes("invisible")) this.add({type: "adv", rolls: ["initiative"], reason: "Invisible"});
			if (isIncapacitated) this.add({type: "dis", rolls: ["initiative"], reason: "Incapacitated"});
		}

		const speedZeroReasons = conditions
			.filter(cond => this.constructor._CONDITIONS_SPEED_ZERO.has(cond) || (cond === "stunned" && !isRules2024))
			.map(cond => cond.toTitleCase());

		const reason = `Exhaustion ${exhaustion}`;
		if (isRules2024) {
			if (exhaustion) this.add({type: "bonus", rolls: ["d20"], reason, value: -2 * exhaustion});
		} else {
			if (exhaustion >= 1) this.add({type: "dis", rolls: ["check"], reason});
			if (exhaustion >= 3) this.add({type: "dis", rolls: ["attack", "save"], reason});
			if (exhaustion >= 5) speedZeroReasons.push(reason);
		}

		return {
			isIncapacitated,
			speedZeroReasons,
			speedPenalty: isRules2024 ? 5 * exhaustion : 0,
			isSpeedHalved: !isRules2024 && exhaustion >= 2,
			isHpMaxHalved: !isRules2024 && exhaustion >= 4,
			isDead: exhaustion >= 6,
		};
	}

	// endregion
}
