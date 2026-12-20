import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

export class CharBuilderStepAbilities extends CharBuilderStepBase {
	isPersistent = true;

	getStatus () {
		const scores = this._parent.getAbilityScores();
		if (Parser.ABIL_ABVS.some(ab => !scores[ab])) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Assign all ability scores."};

		const formData = this._parent.statGenUi.getFormDataAsi();
		if (formData && !formData.isFormComplete) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Complete your ability score increases and feats."};

		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	render (wrp) {
		const dispInfo = veT`<div class="ve-small ve-mb-2"></div>`;
		const hkInfo = () => {
			const cntAsi = this._parent.statGenUi.state.common_cntAsi || 0;
			const race = this._parent.race;
			const bg = this._parent.background;
			dispInfo.vee.html([
				`<b>Species:</b> ${race ? CharBuilderStepBase.getEntityDisplayName(race) : `<i class="ve-muted">none</i>`}`,
				`<b>Background:</b> ${bg ? CharBuilderStepBase.getEntityDisplayName(bg) : `<i class="ve-muted">none</i>`}`,
				`<b>Ability Score Improvements from class levels:</b> ${cntAsi}`,
			].join(` <span class="ve-muted">|</span> `));
		};
		this._parent.statGenUi.addHookBase("common_cntAsi", hkInfo);
		this._parent.statGenUi.addHookIxRace(hkInfo);
		this._parent.statGenUi.addHookIxBackground(hkInfo);
		hkInfo();

		const wrpStatGen = veT`<div class="ve-flex-col ve-w-100 ve-charbuilder__wrp-statgen"></div>`;
		this._parent.statGenUi.render(wrpStatGen);

		veT(wrp)`
			${CharBuilderStepBase.getHeader("Ability Scores", "Generate your ability scores using the method of your choice, then apply bonuses from your species, background, and feats. Ability Score Improvements are added automatically based on your class levels.")}
			${dispInfo}
			${wrpStatGen}
		`;
	}
}
