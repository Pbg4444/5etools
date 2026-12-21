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
		const wrpStatGen = veT`<div class="ve-flex-col ve-w-100 ve-charbuilder__wrp-statgen"></div>`;
		this._parent.statGenUi.render(wrpStatGen);

		veT(wrp)`
			${CharBuilderStepBase.getHeader("Ability Scores", "Choose how to generate your ability scores, then apply bonuses from your background, species, and feats. Ability Score Improvements are added automatically based on your class levels.")}
			${wrpStatGen}
		`;
	}
}
