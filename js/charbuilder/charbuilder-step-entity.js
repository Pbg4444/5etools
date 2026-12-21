import {CharBuilderUtil} from "./charbuilder-util.js";
import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderProfUi} from "./charbuilder-prof-ui.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

/** @abstract */
class CharBuilderStepEntityBase extends CharBuilderStepBase {
	isPersistent = true;

	_title;
	_description;
	_propIx;
	/** The stat generator's saved form of `_propIx`. */
	_propHash;
	_page;
	_propData;
	_propModalFilter;
	/** The proficiency group (see `CharBuilderSummary.PROF_GROUP_...`) whose choices are made in this step. */
	_profGroup;

	_wrpProfs = null;
	_wrpVersion = null;

	_getEntities () { return this._parent[this._propData]; }
	_getModalFilter () { return this._parent[this._propModalFilter]; }
	_getIx () { return this._parent.statGenUi.state[this._propIx]; }

	_getEntity () {
		const ix = this._getIx();
		if (ix == null || !~ix) return null;
		return this._getEntities()[ix] || null;
	}

	/** Find the species/background saved in a stat generator state (e.g. the character as it was opened). */
	_getEntityFromSaved (statgen) {
		const hash = statgen?.[this._propHash];
		if (hash) return this._getEntities().find(ent => UrlUtil.URL_TO_HASH_BUILDER[this._page](ent) === hash) || null;
		const ix = statgen?.[this._propIx];
		return ix != null && ~ix ? this._getEntities()[ix] || null : null;
	}

	/* -------------------------------------------- */

	// region Versions (e.g. a 2024 elf's lineages, or a dragonborn's ancestries)

	/** The versions of a species/background, if it is a base one. */
	_getVersions (ent) {
		if (!ent || ent._versionBase_name) return [];
		return this._getEntities().filter(it => it._versionBase_name === ent.name && it._versionBase_source === ent.source);
	}

	/** The species/background a version is of, or else the given one. */
	_getBase (ent) {
		if (!ent?._versionBase_name) return ent;
		return this._getEntities().find(it => it.name === ent._versionBase_name && it.source === ent._versionBase_source) || ent;
	}

	/** One of several versions has to be chosen; a single version is an optional variant (e.g. "Gifted Aetherborn"). */
	_isVersionNeeded (ent) { return this._getVersions(ent).length > 1; }

	static _getVersionLabel (versions) {
		return ["Lineage", "Ancestry", "Legacy"].find(word => versions.every(it => it.name.endsWith(` ${word}`))) || "Option";
	}

	static _getWithArticle (str) { return `${/^[aeiou]/i.test(str) ? "an" : "a"} ${str}`; }

	static _getVersionName (base, version) {
		const prefix = `${base.name}; `;
		return version.name.startsWith(prefix) ? version.name.slice(prefix.length) : version.name;
	}

	_doRenderVersion () {
		if (!this._wrpVersion) return;
		this._wrpVersion.vee.empty();

		const ent = this._getEntity();
		const base = this._getBase(ent);
		const versions = this._getVersions(base);
		if (!versions.length) return;

		const label = this.constructor._getVersionLabel(versions);
		const isNeeded = versions.length > 1;
		const sel = CharBuilderStepBase.getSelSearchable({
			values: versions,
			value: ent === base ? null : ent,
			fnDisplay: version => this.constructor._getVersionName(base, version),
			nullDisplay: isNeeded ? `Choose ${this.constructor._getWithArticle(label.toLowerCase())}\u2026` : "(None)",
			fnChange: version => this._parent.statGenUi.state[this._propIx] = this._getEntities().indexOf(version || base),
			clazz: "ve-charbuilder__sel-entity",
		});

		veT(this._wrpVersion)`<div class="ve-flex-v-center ve-flex-wrap ve-mt-2">
			<div class="ve-bold ve-mr-2">${label}${isNeeded ? "" : ` <span class="ve-muted ve-small">(optional)</span>`}</div>
			${sel}
		</div>`;
	}

	// endregion

	/* -------------------------------------------- */

	getStatus () {
		const ent = this._getEntity();
		if (!ent) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: `Choose a ${this._title.toLowerCase()}.`};
		if (this._isVersionNeeded(ent)) {
			const label = this.constructor._getVersionLabel(this._getVersions(ent)).toLowerCase();
			return {status: CHARBUILDER_STATUS_INCOMPLETE, message: `Choose ${this.constructor._getWithArticle(label)} for your ${ent.name}.`};
		}
		const msgProfs = CharBuilderProfUi.getMissingMessage(this._parent, this._isProfSourceHere.bind(this));
		if (msgProfs) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: msgProfs};
		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	_isProfSourceHere (src) { return src.group === this._profGroup; }

	onShow () { this._doRenderProfs(); }

	/** Proficiency (and expertise) choices granted by the species/background, and by feats chosen for it. */
	_doRenderProfs () {
		if (!this._wrpProfs) return;
		const wrpScroll = CharBuilderUtil.getScrollParent(this._wrpProfs);
		const scrollTop = wrpScroll?.scrollTop;

		this._wrpProfs.vee.empty();
		const ele = CharBuilderProfUi.render({
			ui: this._parent,
			fnFilter: this._isProfSourceHere.bind(this),
			fnRerender: () => this._doRenderProfs(),
		});
		if (ele) ele.vee.appendTo(this._wrpProfs);

		if (wrpScroll && scrollTop != null) wrpScroll.scrollTop = scrollTop;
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
		const evtName = `${FILTER_BOX_EVNT_VALCHANGE}.charbuilderEntity${this._propIx}`;
		modalFilter.pageFilter.filterBox.off(evtName);
		modalFilter.pageFilter.filterBox.on(evtName, () => doApplyFilter());
		doApplyFilter();

		const btnFilter = veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-charbuilder__btn-sel-filter" title="Filter for ${this._title}"><span class="glyphicon glyphicon-filter"></span> Filter</button>`
			.vee.onn("click", async () => {
				const selected = await modalFilter.pGetUserSelection();
				if (!selected?.length) return;
				const [sel] = selected;
				const ix = this._getEntities().findIndex(it => it.name === sel.name && it.source === sel.values.sourceJson);
				if (~ix) statGenUi.state[this._propIx] = ix;
			});

		this._wrpVersion = veT`<div class="ve-flex-col"></div>`;
		// A version can still be chosen if the character was opened without one
		this._parent.registerLock(this._wrpVersion, ({statgen}) => {
			const entSaved = this._getEntityFromSaved(statgen);
			return !!entSaved && !this._isVersionNeeded(entSaved);
		});
		const dispSummary = veT`<div class="ve-flex-col ve-mt-2"></div>`;
		this._wrpProfs = veT`<div class="ve-flex-col ve-mt-2"></div>`;
		const dispPreview = veT`<div class="ve-flex-col ve-mt-2 ve-charbuilder__preview"></div>`;

		const hkEntity = () => {
			const ent = this._getEntity();
			dispSummary.vee.empty();
			dispPreview.vee.empty();

			this._doRenderVersion();

			if (!ent) {
				dispPreview.vee.html(`<div class="ve-italic ve-muted">No ${this._title.toLowerCase()} selected.</div>`);
				this._doRenderProfs();
				return;
			}

			const htmlSummary = this._getSummaryHtml(ent);
			if (htmlSummary) dispSummary.vee.html(htmlSummary);
			this._doRenderProfs();

			dispPreview.vee.appends(Renderer.hover.getHoverContent_stats(this._page, ent));
		};
		statGenUi.addHookBase(this._propIx, hkEntity);
		hkEntity();

		const wrpSel = veT`<div class="ve-flex-v-center ve-charbuilder__sel-filter-wrp ve-charbuilder__sel-filter-wrp--entity">${selEntity}${btnFilter}</div>`;
		this._parent.registerLock(wrpSel, ({statgen}) => statgen[this._propHash] != null || statgen[this._propIx] != null);

		veT(wrp)`
			${CharBuilderStepBase.getHeader(this._title, this._description)}
			<div class="ve-flex-v-center ve-flex-wrap ve-charbuilder__row-controls">
				${wrpSel}
			</div>
			${this._wrpVersion}
			${dispSummary}
			${this._wrpProfs}
			${dispPreview}
		`;
	}

	static _PROF_ANY_DISPLAY = {
		skill: "any skill",
		tool: "any tool",
		artisanstool: "any artisan's tool",
		gamingset: "any gaming set",
		musicalinstrument: "any musical instrument",
		language: "any language",
		standard: "any standard language",
		standardlanguage: "any standard language",
		exotic: "any exotic language",
		exoticlanguage: "any exotic language",
		rare: "any rare language",
		rarelanguage: "any rare language",
	};

	/** Spell out the summaries' "any..." keys, e.g. "Anystandard" as "any standard language". */
	static _getReadableProfSummary (str) {
		return (str || "").replace(/\bAny([a-z]+)\b/gi, (m, k) => this._PROF_ANY_DISPLAY[k.toLowerCase()] || m);
	}

	_getSummaryHtml (ent) {
		const parts = [];

		if (ent.ability?.length) parts.push(`<b>Ability Scores:</b> ${Renderer.getAbilityData(ent.ability).asText} <span class="ve-muted ve-small ve-italic">(applied in the Ability Scores step)</span>`);
		if (ent.skillProficiencies?.length) parts.push(`<b>Skills:</b> ${this.constructor._getReadableProfSummary(Renderer.generic.getSkillSummary({skillProfs: ent.skillProficiencies, skillToolLanguageProfs: ent.skillToolLanguageProficiencies, isShort: true}).summary)}`);
		if (ent.toolProficiencies?.length) parts.push(`<b>Tools:</b> ${this.constructor._getReadableProfSummary(Renderer.generic.getToolSummary({toolProfs: ent.toolProficiencies, skillToolLanguageProfs: ent.skillToolLanguageProficiencies, isShort: true}).summary)}`);
		if (ent.languageProficiencies?.length) parts.push(`<b>Languages:</b> ${this.constructor._getReadableProfSummary(Renderer.generic.getLanguageSummary({languageProfs: ent.languageProficiencies, skillToolLanguageProfs: ent.skillToolLanguageProficiencies, isShort: true}).summary)}`);
		if (ent.feats?.length) parts.push(`<b>Feats:</b> <span class="ve-muted ve-small ve-italic">(chosen in the Ability Scores step)</span>`);

		if (!parts.length) return null;
		return `<div class="ve-charbuilder__entity-summary ve-p-2">${parts.map(it => `<div>${it}</div>`).join("")}</div>`;
	}
}

export class CharBuilderStepSpecies extends CharBuilderStepEntityBase {
	_title = "Species";
	_description = "Choose your character's species (race). Your species grants traits such as size, speed, senses, and special abilities.";
	_propIx = "common_ixRace";
	_propHash = "_pb_raceHash";
	_page = UrlUtil.PG_RACES;
	_propData = "races";
	_propModalFilter = "modalFilterRaces";
	_profGroup = "species";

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
	_propHash = "_pb_backgroundHash";
	_page = UrlUtil.PG_BACKGROUNDS;
	_propData = "backgrounds";
	_propModalFilter = "modalFilterBackgrounds";
	_profGroup = "background";
}
