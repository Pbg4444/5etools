import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

/** @abstract */
class CharBuilderStepEntityBase extends CharBuilderStepBase {
	isPersistent = true;

	_title;
	_description;
	_propIx;
	_page;
	_propData;
	_propModalFilter;

	_getEntities () { return this._parent[this._propData]; }
	_getModalFilter () { return this._parent[this._propModalFilter]; }
	_getIx () { return this._parent.statGenUi.state[this._propIx]; }

	_getEntity () {
		const ix = this._getIx();
		if (ix == null || !~ix) return null;
		return this._getEntities()[ix] || null;
	}

	getStatus () {
		if (!this._getEntity()) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: `Choose a ${this._title.toLowerCase()}.`};
		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	render (wrp) {
		const statGenUi = this._parent.statGenUi;

		const {wrp: selEntity, setFnFilter} = ComponentUiUtil.getSelSearchable(
			statGenUi,
			this._propIx,
			{
				values: this._getEntities().map((_, i) => i),
				isAllowNull: true,
				fnDisplay: ix => {
					const ent = this._getEntities()[ix];
					if (!ent) return "(Unknown)";
					return CharBuilderStepBase.getEntityDisplayName(ent);
				},
				asMeta: true,
			},
		);
		selEntity.vee.addClass("ve-charbuilder__sel-entity");

		const modalFilter = this._getModalFilter();
		const doApplyFilter = () => {
			const f = modalFilter.pageFilter.filterBox.getValues();
			setFnFilter(value => {
				if (value == null) return true;
				const ent = this._getEntities()[value];
				return modalFilter.pageFilter.toDisplay(f, ent);
			});
		};
		modalFilter.pageFilter.filterBox.on(FILTER_BOX_EVNT_VALCHANGE, () => doApplyFilter());
		doApplyFilter();

		const btnFilter = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-ml-2" title="Filter for ${this._title}"><span class="glyphicon glyphicon-filter"></span> Filter</button>`
			.vee.onn("click", async () => {
				const selected = await modalFilter.pGetUserSelection();
				if (!selected?.length) return;
				const [sel] = selected;
				const ix = this._getEntities().findIndex(it => it.name === sel.name && it.source === sel.values.sourceJson);
				if (~ix) statGenUi.state[this._propIx] = ix;
			});

		const btnRandom = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-ml-2" title="Choose a random ${this._title.toLowerCase()} (respecting the current filter)"><span class="fas fa-dice"></span> Random</button>`
			.vee.onn("click", () => {
				const f = modalFilter.pageFilter.filterBox.getValues();
				const ixs = this._getEntities()
					.map((ent, ix) => ({ent, ix}))
					.filter(({ent}) => modalFilter.pageFilter.toDisplay(f, ent))
					.map(({ix}) => ix);
				if (!ixs.length) return;
				statGenUi.state[this._propIx] = RollerUtil.rollOnArray(ixs);
			});

		const dispSummary = veT`<div class="ve-flex-col ve-mt-2"></div>`;
		const dispPreview = veT`<div class="ve-flex-col ve-mt-2 ve-charbuilder__preview"></div>`;

		const hkEntity = () => {
			const ent = this._getEntity();
			dispSummary.vee.empty();
			dispPreview.vee.empty();

			if (!ent) {
				dispPreview.vee.html(`<div class="ve-italic ve-muted">No ${this._title.toLowerCase()} selected.</div>`);
				return;
			}

			const htmlSummary = this._getSummaryHtml(ent);
			if (htmlSummary) dispSummary.vee.html(htmlSummary);

			dispPreview.vee.appends(Renderer.hover.getHoverContent_stats(this._page, ent));
		};
		statGenUi.addHookBase(this._propIx, hkEntity);
		hkEntity();

		veT(wrp)`
			${CharBuilderStepBase.getHeader(this._title, this._description)}
			<div class="ve-flex-v-center ve-flex-wrap ve-charbuilder__row-controls">
				${selEntity}
				${btnFilter}
				${btnRandom}
			</div>
			${dispSummary}
			${dispPreview}
		`;
	}

	_getSummaryHtml (ent) {
		const parts = [];

		if (ent.ability?.length) parts.push(`<b>Ability Scores:</b> ${Renderer.getAbilityData(ent.ability).asText} <span class="ve-muted ve-small ve-italic">(applied in the Ability Scores step)</span>`);
		if (ent.skillProficiencies?.length) parts.push(`<b>Skills:</b> ${Renderer.generic.getSkillSummary({skillProfs: ent.skillProficiencies, skillToolLanguageProfs: ent.skillToolLanguageProficiencies, isShort: true})}`);
		if (ent.toolProficiencies?.length) parts.push(`<b>Tools:</b> ${Renderer.generic.getToolSummary({toolProfs: ent.toolProficiencies, skillToolLanguageProfs: ent.skillToolLanguageProficiencies, isShort: true})}`);
		if (ent.languageProficiencies?.length) parts.push(`<b>Languages:</b> ${Renderer.generic.getLanguageSummary({languageProfs: ent.languageProficiencies, skillToolLanguageProfs: ent.skillToolLanguageProficiencies, isShort: true})}`);
		if (ent.feats?.length) parts.push(`<b>Feats:</b> <span class="ve-muted ve-small ve-italic">(chosen in the Ability Scores step)</span>`);

		if (!parts.length) return null;
		return `<div class="ve-charbuilder__entity-summary ve-p-2">${parts.map(it => `<div>${it}</div>`).join("")}</div>`;
	}
}

export class CharBuilderStepSpecies extends CharBuilderStepEntityBase {
	_title = "Species";
	_description = "Choose your character's species (race). Your species grants traits such as size, speed, senses, and special abilities.";
	_propIx = "common_ixRace";
	_page = UrlUtil.PG_RACES;
	_propData = "races";
	_propModalFilter = "modalFilterRaces";

	_getSummaryHtml (ent) {
		const parts = [];
		if (ent.size?.length) parts.push(`<b>Size:</b> ${ent.size.map(sz => Parser.sizeAbvToFull(sz)).join(" or ")}`);
		parts.push(`<b>Speed:</b> ${Parser.getSpeedString(ent)}`);
		if (ent.darkvision) parts.push(`<b>Darkvision:</b> ${ent.darkvision} ft.`);

		const htmlBase = super._getSummaryHtml(ent);
		const htmlTop = `<div>${parts.join(" <span class=\"ve-muted\">|</span> ")}</div>`;
		if (!htmlBase) return `<div class="ve-charbuilder__entity-summary ve-p-2">${htmlTop}</div>`;
		return htmlBase.replace(/^<div class="ve-charbuilder__entity-summary ve-p-2">/, `<div class="ve-charbuilder__entity-summary ve-p-2">${htmlTop}`);
	}
}

export class CharBuilderStepBackground extends CharBuilderStepEntityBase {
	_title = "Background";
	_description = "Choose your character's background, which represents where they came from and what they did before adventuring.";
	_propIx = "common_ixBackground";
	_page = UrlUtil.PG_BACKGROUNDS;
	_propData = "backgrounds";
	_propModalFilter = "modalFilterBackgrounds";
}
