/**
 * Ability score increases of feats added on the character sheet. (Those of feats chosen in the builder are made there,
 * in the stat generator.)
 *
 * The user's choices are kept with the added feat, as `{ixSet, picks}`: which of the feat's alternatives, and for it,
 * the abilities chosen.
 */
export class CharBuilderFeatAbility {
	static _MAX_DEFAULT = 20;

	/** @return {Array<{fixed: object, choices: Array<{from: string[], amount: number}>, max: number}>} The feat's alternatives. */
	static getSets (feat) {
		return (feat?.ability || []).map(set => {
			const fixed = Object.fromEntries(Parser.ABIL_ABVS.filter(ab => typeof set[ab] === "number").map(ab => [ab, set[ab]]));
			const choose = set.choose;
			const choices = choose
				? choose.weighted
					? choose.weighted.weights.map(amount => ({from: choose.weighted.from, amount}))
					: Array.from({length: choose.count || 1}, () => ({from: choose.from || Parser.ABIL_ABVS, amount: choose.amount || 1}))
				: [];
			return {fixed, choices, max: set.max || this._MAX_DEFAULT};
		});
	}

	static _getChosen (feat, abilityChoice) {
		const sets = this.getSets(feat);
		const set = sets[abilityChoice?.ixSet || 0] || sets[0];
		if (!set) return null;
		return {set, picks: set.choices.map(({from}, ix) => from.includes(abilityChoice?.picks?.[ix]) ? abilityChoice.picks[ix] : null)};
	}

	/** @return {{increases: object, max: number}} E.g. `{increases: {con: 1}, max: 20}`. */
	static getIncreases (feat, abilityChoice) {
		const chosen = this._getChosen(feat, abilityChoice);
		if (!chosen) return {increases: {}, max: this._MAX_DEFAULT};
		const {set, picks} = chosen;
		const increases = {...set.fixed};
		set.choices.forEach(({amount}, ix) => {
			if (picks[ix]) increases[picks[ix]] = (increases[picks[ix]] || 0) + amount;
		});
		return {increases, max: set.max};
	}

	static isIncomplete (feat, abilityChoice) {
		const chosen = this._getChosen(feat, abilityChoice);
		return !!chosen && chosen.picks.some(it => !it);
	}

	/** Ability scores with the increases of each feat. */
	static getAbilityScores ({scores, feats}) {
		const out = {...scores};
		feats.forEach(({feat, abilityChoice}) => {
			const {increases, max} = this.getIncreases(feat, abilityChoice);
			Object.entries(increases).forEach(([ab, amount]) => {
				// (Scores not yet set are left as they are)
				if (!out[ab]) return;
				out[ab] = Math.max(out[ab], Math.min(max, out[ab] + amount));
			});
		});
		return out;
	}
}
