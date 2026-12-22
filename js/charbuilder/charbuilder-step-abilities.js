import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderProfUi} from "./charbuilder-prof-ui.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

export class CharBuilderStepAbilities extends CharBuilderStepBase {
	isPersistent = true;

	_wrpProfs = null;

	getStatus () {
		const scores = this._parent.getAbilityScores();
		if (Parser.ABIL_ABVS.some(ab => !scores[ab])) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Assign all ability scores."};

		const formData = this._parent.statGenUi.getFormDataAsi();
		if (formData && !formData.isFormComplete) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Complete your ability score increases and feats."};

		const msgProfs = CharBuilderProfUi.getMissingMessage(this._parent, this._isProfSourceHere.bind(this));
		if (msgProfs) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: msgProfs};

		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	_isProfSourceHere (src) { return src.group === "abilities"; }

	onShow () { this._doRenderProfs(); }

	_doRenderProfs () {
		if (!this._wrpProfs) return;
		CharBuilderProfUi.doRenderTo(this._wrpProfs, {
			ui: this._parent,
			fnFilter: this._isProfSourceHere.bind(this),
			title: "Proficiencies from Feats",
		});
	}

	render (wrp) {
		const wrpStatGen = veT`<div class="ve-flex-col ve-w-100 ve-charbuilder__wrp-statgen"></div>`;
		this._parent.statGenUi.render(wrpStatGen);

		this._wrpProfs = veT`<div class="ve-flex-col ve-mt-2"></div>`;
		// Update proficiencies when feats change
		const doRenderProfsThrottled = MiscUtil.throttle(() => {
			if (this._wrpProfs.isConnected && !this._wrpProfs.closest(".ve-hidden")) this._doRenderProfs();
		}, 200);
		this._parent.statGenUi.addHookAll("state", doRenderProfsThrottled);

		veT(wrp)`
			${CharBuilderStepBase.getHeader("Ability Scores", "Choose how to generate your ability scores, then apply bonuses from your background, species, and feats. Ability Score Improvements are added automatically based on your class levels.")}
			${wrpStatGen}
			${this._wrpProfs}
		`;
		this._doRenderProfs();
	}
}
