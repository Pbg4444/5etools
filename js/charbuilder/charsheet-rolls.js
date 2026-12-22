import {CharBuilderUtil} from "./charbuilder-util.js";

/** The character sheet's d20 rolls, with whatever changes them (e.g. disadvantage from being poisoned). */
export class CharSheetRolls {
	static getTagsCheck (ability) { return ["d20", "check", `check:${ability}`]; }
	static getTagsSkill (skill, ability) { return [...this.getTagsCheck(ability), `skill:${skill}`]; }
	static getTagsInitiative () { return [...this.getTagsCheck("dex"), "initiative"]; }
	static getTagsSave (ability) { return ["d20", "save", `save:${ability}`]; }
	static getTagsConcentration () { return [...this.getTagsSave("con"), "save:concentration"]; }
	static getTagsDeathSave () { return ["d20", "save", "save:death"]; }

	/** @param grp The spell's group, e.g. those of a class; see `CharSheetUi`. */
	static getTagsSpellAttack (grp) {
		return ["d20", "attack", "attack:spell", `attack:${grp.ability}`, ...(grp.caster ? [`attack:spell:${grp.caster.cls.name.toLowerCase()}`] : [])];
	}

	/* -------------------------------------------- */

	static _getIndicatorHtml (mods) {
		return [
			mods.isFail ? `<span class="fas fa-xmark ve-charsheet__roll-mod--dis"></span>` : "",
			mods.mode > 0 ? `<span class="fas fa-angles-up ve-charsheet__roll-mod--adv"></span>` : "",
			mods.mode < 0 ? `<span class="fas fa-angles-down ve-charsheet__roll-mod--dis"></span>` : "",
			mods.dice.length ? `<span>${mods.dice.join(" ").replace(/-/g, "\u2212")}</span>` : "",
		].join("");
	}

	/**
	 * A bonus which can be clicked to roll it.
	 * @param s The summary.
	 * @param bonus
	 * @param tags What the roll is; see `CharBuilderRollMods`.
	 * @param name
	 * @param [context] As for `Renderer`, e.g. `{type: "hit"}`.
	 */
	static getHtml ({s, bonus, tags, name, context = null}) {
		const mods = s.rollMods.get(tags);
		const total = bonus + mods.bonus;
		const d20mod = `${CharBuilderUtil.getSignedNumber(total)}${mods.dice.join("")}`;
		const html = Renderer.get().render({
			type: "dice",
			rollable: true,
			toRoll: `${mods.mode > 0 ? "2d20dl1" : mods.mode < 0 ? "2d20dh1" : "1d20"}${d20mod}`,
			displayText: CharBuilderUtil.getSignedNumber(total),
			name,
			subType: "d20",
			d20mod,
			...(context ? {context} : {}),
		});
		if (!mods.reasons.length) return html;

		const title = mods.reasons.join("\n").qq();
		const htmlIndicator = this._getIndicatorHtml(mods);
		return `${htmlIndicator ? `<span class="ve-charsheet__roll-mod" title="${title}">${htmlIndicator}</span>` : ""}${html.replace(`title="`, `title="${title}\n`)}`;
	}

	/* -------------------------------------------- */

	/**
	 * Roll a d20 whose result the sheet uses.
	 * @param s The summary.
	 * @param bonus
	 * @param tags
	 * @param name
	 * @param [evt] The click; holding SHIFT/CTRL gives advantage/disadvantage, as with other rolls.
	 * @param fnGetHtmlResult `({natural, total}) => string`, to show with the roll.
	 * @return {Promise<?{natural: number, total: number}>}
	 */
	static async pRoll ({s, bonus, tags, name, evt = null, fnGetHtmlResult}) {
		const mods = s.rollMods.get(tags);
		const mode = evt?.shiftKey ? 1 : evt && EventUtil.isCtrlMetaKey(evt) ? -1 : mods.mode;
		const bonusFlat = bonus + mods.bonus;
		const ptBonus = [bonusFlat ? CharBuilderUtil.getSignedNumber(bonusFlat) : "", ...mods.dice].join(" ").trim();

		let out = null;
		const getOut = natural => out ||= {
			natural,
			total: natural + bonusFlat + mods.dice.map(it => Renderer.dice.parseRandomise2(`0${it}`)).sum(),
		};

		const natural = await Renderer.dice.pRoll2(
			mode > 0 ? "2d20dl1" : mode < 0 ? "2d20dh1" : "1d20",
			{isUser: false, name: s.name || "Character", label: name},
			{
				isResultUsed: true,
				fnGetMessage: natural => {
					const res = getOut(natural);
					return `${ptBonus ? `${ptBonus.qq()} = <b>${res.total}</b>: ` : ""}${fnGetHtmlResult(res)}`;
				},
			},
		);
		if (natural == null || isNaN(natural)) return null;
		return getOut(natural);
	}
}
