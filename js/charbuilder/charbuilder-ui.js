import {StatGenUi} from "../statgen/statgen-ui.js";
import {ModalFilterClasses} from "../filter-classes-raw.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {
	CHARBUILDER_STEPS,
	CHARBUILDER_STEP_CLASS,
	CHARBUILDER_STEP_SPECIES,
	CHARBUILDER_STEP_BACKGROUND,
	CHARBUILDER_STEP_ABILITIES,
	CHARBUILDER_STEP_SPELLS,
	CHARBUILDER_STEP_EQUIPMENT,
	CHARBUILDER_STEP_DETAILS,
	CHARBUILDER_STEP_OVERVIEW,
	CHARBUILDER_STATUS_COMPLETE,
	CHARBUILDER_STATUS_INCOMPLETE,
	CHARBUILDER_STATUS_NONE,
	CHARBUILDER_SAVE_VERSION,
	CHARBUILDER_STEPS_FORCE_EDIT_ONLY,
} from "./charbuilder-consts.js";
import {CharBuilderStepClass} from "./charbuilder-step-class.js";
import {CharBuilderStepSpecies, CharBuilderStepBackground} from "./charbuilder-step-entity.js";
import {CharBuilderStepAbilities} from "./charbuilder-step-abilities.js";
import {CharBuilderStepSpells} from "./charbuilder-step-spells.js";
import {CharBuilderStepEquipment} from "./charbuilder-step-equipment.js";
import {CharBuilderStepDetails} from "./charbuilder-step-details.js";
import {CharBuilderStepOverview} from "./charbuilder-step-overview.js";
import {CharBuilderSummary} from "./charbuilder-summary.js";
import {CharBuilderSavedState} from "./charbuilder-saved-state.js";

export class CharBuilderUi extends BaseComponent {
	// The stat generator shows a "Mode" dropdown (as in Plutonium), whose first option is "Select..."
	static _IX_STATGEN_TAB_DEFAULT = 0;

	/**
	 * @param opts
	 * @param opts.races
	 * @param opts.backgrounds
	 * @param opts.feats
	 * @param opts.classes Classes, with `subclasses` attached.
	 * @param opts.spells
	 * @param opts.items
	 * @param opts.languages
	 * @param opts.optionalfeatures
	 */
	constructor (opts) {
		super();

		this._races = opts.races;
		this._backgrounds = opts.backgrounds;
		this._feats = opts.feats;
		this._classes = opts.classes;
		this._spells = opts.spells;
		this._items = opts.items;
		this._languages = opts.languages;
		this._optionalfeatures = opts.optionalfeatures;

		this._modalFilterRaces = new ModalFilterRaces({namespace: "charbuilder.races", isRadio: true, allData: this._races});
		this._modalFilterBackgrounds = new ModalFilterBackgrounds({namespace: "charbuilder.backgrounds", isRadio: true, allData: this._backgrounds});
		this._modalFilterFeats = new ModalFilterFeats({namespace: "charbuilder.feats", isRadio: true, allData: this._feats});
		this._modalFilterItems = new ModalFilterItems({namespace: "charbuilder.items", allData: this._items});
		this._modalFilterClasses = new ModalFilterClasses({namespace: "charbuilder.classes", allData: this._classes});
		this._modalFilterOptionalFeatures = new ModalFilterOptionalFeatures({namespace: "charbuilder.optionalfeatures", isRadio: true, allData: this._optionalfeatures});

		this._statGenUi = new StatGenUi({
			races: this._races,
			backgrounds: this._backgrounds,
			feats: this._feats,
			isCharacterMode: true,
			isFvttMode: true,
			modalFilterRaces: this._modalFilterRaces,
			modalFilterBackgrounds: this._modalFilterBackgrounds,
			modalFilterFeats: this._modalFilterFeats,
		});

		this._summary = new CharBuilderSummary({parent: this});

		this._lockBaseline = null;
		this._isForceEdit = false;
		this._isLocksSuspended = false;
		this._statGenUi.setFnIsLocked(({kind, namespace, ix}) => this.isLocked(({builder, statgen}) => {
			switch (kind) {
				// The ability score method and the base scores (and species/background bonuses)
				case "base": return !!builder.statgenIxTab;
				case "asi": {
					const props = this._statGenUi.getPropsAsi(ix, namespace);
					return [props.propIxAsiPointOne, props.propIxFeat, props.propSaveLoadFeatHash].some(prop => statgen[prop] != null);
				}
				case "additionalFeats": {
					const {propPrefix} = this._statGenUi.getPropsAdditionalFeats_(namespace);
					return Object.entries(statgen).some(([k, v]) => k.startsWith(propPrefix) && k.endsWith("_ixFeat") && v != null);
				}
				default: return false;
			}
		}));

		this._steps = {
			[CHARBUILDER_STEP_CLASS]: new CharBuilderStepClass({parent: this}),
			[CHARBUILDER_STEP_SPECIES]: new CharBuilderStepSpecies({parent: this}),
			[CHARBUILDER_STEP_BACKGROUND]: new CharBuilderStepBackground({parent: this}),
			[CHARBUILDER_STEP_ABILITIES]: new CharBuilderStepAbilities({parent: this}),
			[CHARBUILDER_STEP_SPELLS]: new CharBuilderStepSpells({parent: this}),
			[CHARBUILDER_STEP_EQUIPMENT]: new CharBuilderStepEquipment({parent: this}),
			[CHARBUILDER_STEP_DETAILS]: new CharBuilderStepDetails({parent: this}),
			[CHARBUILDER_STEP_OVERVIEW]: new CharBuilderStepOverview({parent: this}),
		};

		this._stepWrps = {};
		this._stepNavMetas = {};

		this._itemLookup = null;
		this._spellLookup = null;
		this._featLookup = null;
		this._optionalfeatureLookup = null;

		this._doUpdateNavStatusesThrottled = MiscUtil.throttle(this._doUpdateNavStatuses.bind(this), 150);
	}

	/* -------------------------------------------- */

	// region Accessors

	get state () { return this._state; }
	get statGenUi () { return this._statGenUi; }
	get summary () { return this._summary; }

	get races () { return this._races; }
	get backgrounds () { return this._backgrounds; }
	get feats () { return this._feats; }
	get classes () { return this._classes; }
	get spells () { return this._spells; }
	get items () { return this._items; }
	get languages () { return this._languages; }
	get optionalfeatures () { return this._optionalfeatures; }

	get modalFilterRaces () { return this._modalFilterRaces; }
	get modalFilterBackgrounds () { return this._modalFilterBackgrounds; }
	get modalFilterItems () { return this._modalFilterItems; }
	get modalFilterClasses () { return this._modalFilterClasses; }
	get modalFilterFeats () { return this._modalFilterFeats; }
	get modalFilterOptionalFeatures () { return this._modalFilterOptionalFeatures; }

	get race () { return this._statGenUi.race || null; }
	get background () { return this._statGenUi.background || null; }

	addHookBase (prop, hook) { return this._addHookBase(prop, hook); }
	proxyAssignSimple (hookProp, toObj, isOverwrite) { return this._proxyAssignSimple(hookProp, toObj, isOverwrite); }

	/** Set a key within an object-valued state prop, triggering hooks. */
	setStateObjKey (prop, key, val) {
		const nxt = {...(this._state[prop] || {})};
		if (val === undefined) delete nxt[key];
		else nxt[key] = val;
		this._state[prop] = nxt;
	}

	addHookAllCharacter (hook) {
		this._addHookAllBase(hook);
		this._statGenUi.addHookAll("state", hook);
	}

	// endregion

	/* -------------------------------------------- */

	// region Lookups

	static _getUid (ent) { return `${ent.name}|${ent.source}`.toLowerCase(); }

	static getUid (ent) { return this._getUid(ent); }

	_getLookup (prop, arr) {
		if (this[prop]) return this[prop];
		this[prop] = {};
		arr.forEach(ent => {
			const uid = this.constructor._getUid(ent);
			if (!this[prop][uid]) this[prop][uid] = ent;
		});
		return this[prop];
	}

	getItemByUid (uid) {
		if (!uid) return null;
		const lookup = this._getLookup("_itemLookup", this._items);
		const [name, source] = uid.toLowerCase().split("|").map(it => it.trim());
		return lookup[`${name}|${source || Parser.SRC_PHB.toLowerCase()}`] || null;
	}

	getSpellByUid (uid) {
		if (!uid) return null;
		const lookup = this._getLookup("_spellLookup", this._spells);
		const [name, source] = uid.toLowerCase().split("#")[0].split("|").map(it => it.trim());
		return lookup[`${name}|${source || Parser.SRC_PHB.toLowerCase()}`] || null;
	}

	getFeatByUid (uid) {
		if (!uid) return null;
		const lookup = this._getLookup("_featLookup", this._feats);
		return lookup[uid.toLowerCase()] || null;
	}

	getOptionalfeatureByUid (uid) {
		if (!uid) return null;
		const lookup = this._getLookup("_optionalfeatureLookup", this._optionalfeatures);
		return lookup[uid.toLowerCase()] || null;
	}

	getClassByHash (hash) {
		if (!hash) return null;
		return this._classes.find(cls => UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_CLASSES](cls) === hash) || null;
	}

	static getClassHash (cls) { return UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_CLASSES](cls); }

	static getSubclassKey (sc) { return `${sc.shortName || sc.name}|${sc.source}`.toLowerCase(); }

	getSubclassByKey (cls, scKey) {
		if (!cls || !scKey) return null;
		return (cls.subclasses || []).find(sc => this.constructor.getSubclassKey(sc) === scKey) || null;
	}

	/**
	 * @return {Array<{id: string, cls: object, sc: ?object, level: number, ix: number}>}
	 */
	getClassMetas () {
		return (this._state.classes || [])
			.map((meta, ix) => {
				const cls = this.getClassByHash(meta.classHash);
				if (!cls) return null;
				const sc = this.getSubclassByKey(cls, meta.scKey);
				return {
					id: meta.id,
					cls,
					sc,
					level: Math.max(1, Math.min(CharBuilderUtil.MAX_LEVEL, meta.level || 1)),
					ix,
					hpMode: meta.hpMode || CharBuilderUtil.HP_MODE_AVERAGE,
					hpByLevel: meta.hpByLevel || null,
					// For a class whose spellcasting ability is chosen (e.g. a Spellcaster Sidekick's, by its role)
					spellcastingAbility: meta.spellcastingAbility || null,
					// The optional class features chosen (e.g. Tasha's options), shared by all classes
					featuresOptional: this._state.featuresOptional || {},
				};
			})
			.filter(Boolean);
	}

	getTotalLevel () { return CharBuilderUtil.getTotalLevel(this.getClassMetas()); }

	/**
	 * Summarize a saved character (e.g. for a list of characters), without loading it.
	 * @param saved Output of `getSaveableState`.
	 */
	getCardMeta (saved) {
		const st = saved?.builder?.state || {};
		const sg = saved?.statgen?.state || {};

		const classes = (st.classes || [])
			.map(meta => {
				const cls = this.getClassByHash(meta.classHash);
				if (!cls) return null;
				return {cls, sc: this.getSubclassByKey(cls, meta.scKey), level: Math.max(1, meta.level || 1)};
			})
			.filter(Boolean);

		// Saves store the species/background as a page hash; older saves may store an index
		const getEntity = ({arr, propHash, propIx, page}) => {
			if (sg[propHash]) return arr.find(ent => UrlUtil.URL_TO_HASH_BUILDER[page](ent) === sg[propHash]) || null;
			if (sg[propIx] != null) return arr[sg[propIx]] || null;
			return null;
		};
		const race = getEntity({arr: this._races, propHash: "_pb_raceHash", propIx: "common_ixRace", page: UrlUtil.PG_RACES});
		const background = getEntity({arr: this._backgrounds, propHash: "_pb_backgroundHash", propIx: "common_ixBackground", page: UrlUtil.PG_BACKGROUNDS});

		return {
			name: st.name?.trim() || null,
			level: CharBuilderUtil.getTotalLevel(classes),
			classesText: classes.map(({cls, sc, level}) => `${cls.name}${sc ? ` (${sc.shortName || sc.name})` : ""} ${level}`).join(" / "),
			raceName: race ? CharBuilderUtil.getEntityDisplayName(race) : null,
			backgroundName: background ? CharBuilderUtil.getEntityDisplayName(background) : null,
			isDeceased: !!st.isDeceased,
			icon: st.icon || null,
		};
	}

	getAbilityScores () {
		const totals = this._statGenUi.getTotals();
		const scores = totals.totals[totals.mode] || {};
		return this._summary.getAbilityScoresWithFeats(Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: Number(scores[ab]) || 0})));
	}

	static _IX_STATGEN_TAB_MANUAL = 4;

	/**
	 * Set the character's final ability scores. This switches the stat generator to "manual" entry, and accounts for any
	 * bonuses (e.g. from species, background, or feats) which the stat generator adds.
	 */
	setAbilityScoreTotals (totals) {
		const getManualState = scores => Parser.ABIL_ABVS.mergeMap(ab => ({[`manual_${ab}_abilValue`]: scores[ab]}));

		const totalsCur = this.getAbilityScores();
		const totalsNxt = Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: totals[ab] ?? totalsCur[ab] ?? 10}));

		this._state.statgenIxTab = this.constructor._IX_STATGEN_TAB_MANUAL;
		this._statGenUi.ixActiveTab = this.constructor._IX_STATGEN_TAB_MANUAL;

		this._statGenUi.proxyAssignSimple("state", getManualState(totalsNxt));
		const withBonuses = this.getAbilityScores();
		this._statGenUi.proxyAssignSimple("state", getManualState(Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: totalsNxt[ab] - ((withBonuses[ab] || 0) - totalsNxt[ab])}))));
	}

	getAbilityMods () {
		const scores = this.getAbilityScores();
		return Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: CharBuilderUtil.getAbilityMod(scores[ab])}));
	}

	// endregion

	/* -------------------------------------------- */

	// region Lifecycle

	// region Locking
	/**
	 * Choices which a character already had when it was opened in the builder are locked, unless "Force Edit" is on.
	 * Choices made since (e.g. for new levels) stay editable.
	 * @param saved The character as opened (output of `getSaveableState`), or `null` for a new character.
	 */
	setLockBaseline (saved) {
		this._lockBaseline = saved ? MiscUtil.copyFast(saved) : null;
		this._isForceEdit = false;
		// A step left incomplete (e.g. a species without its lineage) stays shown, even if its choices are locked
		this._stepIdsIncompleteAtBaseline = new Set(
			saved
				? CHARBUILDER_STEPS_FORCE_EDIT_ONLY.filter(id => this.getStepStatus(id)?.status === CHARBUILDER_STATUS_INCOMPLETE)
				: [],
		);
		// A character still being created (some step incomplete) keeps its Equipment step shown
		this._isWipAtBaseline = !!saved && this.getFirstIncompleteStepId() != null;
		this._doRefreshLocks();
		this._doUpdateStepVisibility();
	}

	get isForceEdit () { return !!this._isForceEdit; }

	setIsForceEdit (val) {
		this._isForceEdit = !!val;
		this._doRefreshLocks();
		this._doUpdateStepVisibility();
		this.doRenderActiveStep();
	}

	/**
	 * The lowest level a class can be set to: the level it had when the character was opened (levels can only be
	 * added), unless "Force Edit" is on.
	 */
	getMinClassLevel (classId) {
		if (this._isForceEdit || !this._lockBaseline || !classId) return 1;
		const metaBaseline = (this._lockBaseline.builder?.state?.classes || []).find(it => it.id === classId && it.classHash);
		return Math.max(1, metaBaseline?.level || 1);
	}

	/** Lock (or unlock) an element of a step which is not re-rendered (e.g. species), now and when locks change. */
	registerLock (ele, fnIsSetInBaseline) {
		(this._lockTargets ||= new Map()).set(ele, fnIsSetInBaseline);
		CharBuilderStepBase.doApplyLock(ele, this.isLocked(fnIsSetInBaseline));
		return ele;
	}

	_doRefreshLocks () {
		(this._lockTargets || new Map()).forEach((fn, ele) => CharBuilderStepBase.doApplyLock(ele, this.isLocked(fn)));
		this._statGenUi.doRefreshLocks();
	}

	/** Whether anything at all can be locked, i.e. this character had choices when it was opened. */
	get isLockable () { return !!this._lockBaseline; }

	/**
	 * @param fnIsSetInBaseline `({builder, statgen}) => boolean`, given the states the character was opened with.
	 */
	isLocked (fnIsSetInBaseline) {
		if (this._isForceEdit || this._isLocksSuspended || !this._lockBaseline) return false;
		return !!fnIsSetInBaseline({
			builder: this._lockBaseline.builder?.state || {},
			statgen: this._lockBaseline.statgen?.state || {},
		});
	}

	/** Call a function which renders choices, without any of them being locked (e.g. for those made on the character sheet). */
	withoutLocks (fn) {
		this._isLocksSuspended = true;
		try {
			return fn();
		} finally {
			this._isLocksSuspended = false;
		}
	}
	// endregion

	/** Set the handler for importing a character (from the Overview step's "Import" menu). */
	setPFnImport (pFn) { this._pFnImport = pFn; }
	get pFnImport () { return this._pFnImport; }

	/** Set the handler for the "Finish" button, shown on the last step. */
	setPFnOnFinish (pFn) { this._pFnOnFinish = pFn; }
	/** Called by "Done", which ends the single-step view (see `setIsStepOnly`). */
	setPFnOnDone (pFn) { this._pFnOnDone = pFn; }

	get isStepOnly () { return !!this._isStepOnly; }

	/**
	 * Show only the current step, without the step tabs or "Back"/"Next" (e.g. the Spells step, opened from the sheet
	 *  to prepare spells); "Done" ends it.
	 */
	setIsStepOnly (isStepOnly) {
		this._isStepOnly = !!isStepOnly;
		this._fnUpdateStepOnly?.();
	}

	async pInit () {
		CharBuilderStepBase.doInitSelCloseOnSelect();
		await this._statGenUi.pInit();
		// (The item filter is only used when its search is opened, which sets it up then; that is a sizable job.)
		await this._modalFilterClasses.pPopulateHiddenWrapper();
		await this._modalFilterOptionalFeatures.pPopulateHiddenWrapper();

		// Keep the stat generator's count of ability score improvements in sync with class levels
		const hkCntAsi = () => {
			const cnt = this.getClassMetas()
				.map(meta => CharBuilderUtil.getAsiCount(meta))
				.sum();
			if (this._statGenUi.state.common_cntAsi !== cnt) this._statGenUi.common_cntAsi = cnt;
		};
		this._addHookBase("classes", hkCntAsi);
		hkCntAsi();

		// Persist the stat generator's active mode (roll/array/point buy/manual) as part of the character
		this._statGenUi.addHookActiveTag(() => {
			if (this._state.statgenIxTab !== this._statGenUi.ixActiveTab) this._state.statgenIxTab = this._statGenUi.ixActiveTab;
		});
		const hkStatgenTab = () => {
			if (this._statGenUi.ixActiveTab !== this._state.statgenIxTab) this._statGenUi.ixActiveTab = this._state.statgenIxTab;
		};
		this._addHookBase("statgenIxTab", hkStatgenTab);
		hkStatgenTab();
	}

	render (parent) {
		parent.vee.empty();

		const wrpNav = veT`<div class="ve-flex ve-flex-wrap ve-charbuilder__nav ve-print__hidden"></div>`;
		const wrpContent = veT`<div class="ve-flex-col ve-w-100 ve-charbuilder__content"></div>`;

		CHARBUILDER_STEPS.forEach((stepMeta, ixStep) => {
			const dispStatus = veT`<span class="ve-charbuilder__nav-status ve-ml-1"></span>`;
			const dispNum = veT`<span class="ve-charbuilder__nav-num">${ixStep + 1}</span>`;
			const btn = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-charbuilder__nav-btn" title="${stepMeta.name}">
				${dispNum}
				<span class="fal ${stepMeta.icon} ve-mx-1"></span>
				<span class="ve-charbuilder__nav-lbl">${stepMeta.name}</span>
				${dispStatus}
			</button>`
				.vee.onn("click", () => this._state.ixStep = ixStep)
				.vee.appendTo(wrpNav);

			this._stepNavMetas[stepMeta.id] = {btn, dispStatus, dispNum};

			const wrpStep = veT`<div class="ve-flex-col ve-w-100 ve-charbuilder__step" data-step="${stepMeta.id}"></div>`
				.vee.hide()
				.vee.appendTo(wrpContent);
			this._stepWrps[stepMeta.id] = wrpStep;
		});

		const btnPrev = veT`<button class="ve-btn ve-btn-default"><span class="glyphicon glyphicon-chevron-left"></span> Back</button>`
			.vee.onn("click", () => {
				const ixPrev = this._getVisibleStepIxs().findLast(ix => ix < this._state.ixStep);
				if (ixPrev != null) this._state.ixStep = ixPrev;
			});
		const btnNext = veT`<button class="ve-btn ve-btn-primary">Next <span class="glyphicon glyphicon-chevron-right"></span></button>`
			.vee.onn("click", async () => {
				// On the last step (Overview), "Finish" opens the character sheet
				if (this._state.ixStep >= CHARBUILDER_STEPS.length - 1) {
					if (this._pFnOnFinish && !this._getFinishBlockedMessage()) await this._pFnOnFinish();
					return;
				}
				const ixNext = this._getVisibleStepIxs().find(ix => ix > this._state.ixStep);
				if (ixNext != null) this._state.ixStep = ixNext;
			});
		this._btnNext = btnNext;
		const dispStepTitle = veT`<div class="ve-bold ve-mx-3 ve-text-center ve-charbuilder__footer-title"></div>`;
		const btnDone = veT`<button class="ve-btn ve-btn-success ve-ml-auto" title="Back to the character sheet"><span class="fas fa-scroll"></span> Done</button>`
			.vee.onn("click", async () => {
				if (this._pFnOnDone) await this._pFnOnDone();
			});

		const wrpFooter = veT`<div class="ve-flex-v-center ve-charbuilder__footer ve-py-2 ve-print__hidden">
			${btnPrev}
			${dispStepTitle}
			${btnNext}
			${btnDone}
		</div>`;
		const hrNav = veT`<hr class="ve-hr-2 ve-print__hidden">`;

		this._fnUpdateStepOnly = () => {
			const isStepOnly = this.isStepOnly;
			[wrpNav, hrNav, btnPrev, btnNext].forEach(ele => ele.vee.toggle(!isStepOnly));
			btnDone.vee.toggle(isStepOnly);
			// (The title is centred between the buttons; with only "Done", it starts at the left)
			dispStepTitle.classList.toggle("ve-mr-auto", !isStepOnly);
			this._hkStep?.();
		};

		const hkStep = () => {
			let ixStep = Math.max(0, Math.min(CHARBUILDER_STEPS.length - 1, this._state.ixStep || 0));
			// A hidden step (e.g. species, without "Force Edit") shows the next visible step instead
			const ixsVisible = this._getVisibleStepIxs();
			if (!ixsVisible.includes(ixStep)) {
				const ixNxt = ixsVisible.find(ix => ix > ixStep) ?? ixsVisible.findLast(ix => ix < ixStep) ?? 0;
				if (this._state.ixStep !== ixNxt) {
					// Re-runs this hook
					this._state.ixStep = ixNxt;
					return;
				}
				ixStep = ixNxt;
			}
			const stepMeta = CHARBUILDER_STEPS[ixStep];

			CHARBUILDER_STEPS.forEach(({id}, ix) => {
				this._stepNavMetas[id].btn.vee.toggleClass("ve-active", ix === ixStep);
				this._stepWrps[id].vee.toggle(ix === ixStep);
			});

			// Keep the active step visible when the step bar scrolls horizontally (on small screens)
			const btnActive = this._stepNavMetas[stepMeta.id].btn;
			if (wrpNav.scrollWidth > wrpNav.clientWidth) {
				wrpNav.scrollLeft = btnActive.offsetLeft - wrpNav.offsetLeft - (wrpNav.clientWidth - btnActive.offsetWidth) / 2;
			}

			btnPrev.vee.attr("disabled", ixStep <= ixsVisible[0]);
			const isLastStep = ixStep === CHARBUILDER_STEPS.length - 1;
			this._doUpdateBtnFinish();
			btnNext.vee.toggleClass("ve-btn-primary", !isLastStep);
			btnNext.vee.toggleClass("ve-btn-success", isLastStep);
			btnNext.vee.html(isLastStep ? `<span class="fas fa-scroll"></span> Finish` : `Next <span class="glyphicon glyphicon-chevron-right"></span>`);
			dispStepTitle.vee.txt(this.isStepOnly ? stepMeta.name : `Step ${ixsVisible.indexOf(ixStep) + 1} of ${ixsVisible.length}: ${stepMeta.name}`);

			this._doRenderStep(stepMeta.id);
		};
		this._addHookBase("ixStep", hkStep);
		this._hkStep = hkStep;

		// The page (not this) scrolls, so that the scrollbar is at the edge of the window; the footer sticks to its bottom
		veT(parent)`<div class="ve-flex-col ve-w-100 ve-charbuilder-grow ve-charbuilder">
			${wrpNav}
			${hrNav}
			<div class="ve-flex-col ve-w-100 ve-px-2 ve-charbuilder-grow ve-charbuilder__wrp-content">
				${wrpContent}
			</div>
			${wrpFooter}
		</div>`;

		this._doUpdateStepVisibility();
		this._fnUpdateStepOnly();

		this.addHookAllCharacter(() => this._doUpdateNavStatusesThrottled());
		this._doUpdateNavStatuses();
	}

	/**
	 * Species, background and equipment are set when a character is created. Once a character opened in the builder
	 *  has them set, their steps are only shown with "Force Edit" on.
	 */
	isStepVisible (stepId) {
		if (!CHARBUILDER_STEPS_FORCE_EDIT_ONLY.includes(stepId)) return true;
		if (this._stepIdsIncompleteAtBaseline?.has(stepId)) return true;
		if (stepId === CHARBUILDER_STEP_EQUIPMENT && this._isWipAtBaseline) return true;
		const fnIsSet = this.constructor._STEP_TO_FN_IS_SET[stepId];
		return !fnIsSet || !this.isLocked(fnIsSet);
	}

	/** Whether a step's choices were set when the character was opened. */
	static _STEP_TO_FN_IS_SET = {
		[CHARBUILDER_STEP_SPECIES]: ({statgen}) => statgen._pb_raceHash != null || (statgen.common_ixRace != null && !!~statgen.common_ixRace),
		[CHARBUILDER_STEP_BACKGROUND]: ({statgen}) => statgen._pb_backgroundHash != null || (statgen.common_ixBackground != null && !!~statgen.common_ixBackground),
		// (Starting equipment is the class' and background's default options, unless others were chosen)
		[CHARBUILDER_STEP_EQUIPMENT]: ({builder}) => !!(
			(builder.classes || []).length
			|| builder.isSkipStartingEquipment
			|| builder.isClassStartingGold
			|| Object.keys(builder.equipChoices || {}).length
			|| Object.keys(builder.equipTypeChoices || {}).length
			|| (builder.customItems || []).length
		),
	};

	_getVisibleStepIxs () {
		return CHARBUILDER_STEPS
			.map((stepMeta, ix) => this.isStepVisible(stepMeta.id) ? ix : null)
			.filter(ix => ix != null);
	}

	_doUpdateStepVisibility () {
		if (!Object.keys(this._stepNavMetas).length) return;
		const ixsVisible = this._getVisibleStepIxs();
		CHARBUILDER_STEPS.forEach(({id}, ix) => {
			const {btn, dispNum} = this._stepNavMetas[id];
			const ixVisible = ixsVisible.indexOf(ix);
			btn.vee.toggle(!!~ixVisible);
			dispNum.vee.txt(`${ixVisible + 1}`);
		});
		this._hkStep?.();
	}

	_doRenderStep (stepId) {
		const step = this._steps[stepId];
		const wrp = this._stepWrps[stepId];
		if (!wrp) return; // Not yet rendered
		if (step.isPersistent) {
			if (!step.isRendered) {
				step.render(wrp);
				step.isRendered = true;
			}
			step.onShow?.();
			return;
		}
		wrp.vee.empty();
		step.render(wrp);
	}

	/** Re-render the currently-visible step, if it is non-persistent. */
	doRenderActiveStep () {
		const stepMeta = CHARBUILDER_STEPS[this._state.ixStep || 0];
		if (!stepMeta) return;
		const step = this._steps[stepMeta.id];
		if (step.isPersistent || !this._stepWrps[stepMeta.id]) return;

		const wrpScroll = CharBuilderUtil.getScrollParent(this._stepWrps[stepMeta.id]);
		const scrollTop = wrpScroll?.scrollTop;
		this._doRenderStep(stepMeta.id);
		if (wrpScroll && scrollTop != null) wrpScroll.scrollTop = scrollTop;
	}

	/** Why "Finish" can't be used yet (some steps are incomplete), or `null`. */
	_getFinishBlockedMessage () {
		const status = this._steps[CHARBUILDER_STEP_OVERVIEW]?.getStatus?.();
		if (status?.status !== CHARBUILDER_STATUS_INCOMPLETE) return null;
		return `Complete every step to finish. ${status.message || ""}`.trim();
	}

	/** On the last step (Overview), the "Next" button is "Finish", which is only enabled once every step is complete. */
	_doUpdateBtnFinish () {
		const btnNext = this._btnNext;
		if (!btnNext) return;
		const isLastStep = (this._state.ixStep || 0) >= CHARBUILDER_STEPS.length - 1;
		if (!isLastStep) {
			btnNext.vee.attr("disabled", false);
			btnNext.vee.attr("title", "");
			return;
		}
		const msgBlocked = this._getFinishBlockedMessage();
		btnNext.vee.attr("disabled", !this._pFnOnFinish || !!msgBlocked);
		btnNext.vee.attr("title", msgBlocked || "Finish, and open the character sheet");
	}

	_doUpdateNavStatuses () {
		this._doUpdateBtnFinish();
		if (!Object.keys(this._stepNavMetas).length) return;
		CHARBUILDER_STEPS.forEach(({id}) => {
			const {dispStatus, btn} = this._stepNavMetas[id] || {};
			if (!dispStatus) return;
			let status;
			try {
				status = this._steps[id].getStatus?.() || {status: CHARBUILDER_STATUS_NONE};
			} catch (e) {
				setTimeout(() => { throw e; });
				status = {status: CHARBUILDER_STATUS_NONE};
			}

			switch (status.status) {
				case CHARBUILDER_STATUS_COMPLETE: dispStatus.vee.html(`<span class="fas fa-circle-check ve-charbuilder__icn-complete"></span>`); break;
				case CHARBUILDER_STATUS_INCOMPLETE: dispStatus.vee.html(`<span class="fas fa-circle-exclamation ve-charbuilder__icn-incomplete"></span>`); break;
				default: dispStatus.vee.html("");
			}
			btn.vee.attr("title", status.message ? `${status.message}` : "");
		});
	}

	// endregion

	/* -------------------------------------------- */

	// region Save/load

	getSaveableState () {
		return {
			version: CHARBUILDER_SAVE_VERSION,
			builder: super.getSaveableState(),
			statgen: this._statGenUi.getSaveableState(),
		};
	}

	setStateFrom (saved, isOverwrite = false) {
		if (!saved) return;

		// Support legacy "statgen" saves, which contain only the stat generator state
		if (saved.state && !saved.builder) {
			this._setStatGenStateFrom(saved, isOverwrite);
			// These were point buy (the mode the builder used to start in)
			this._state.statgenIxTab = 3;
			return;
		}

		if (saved.statgen) this._setStatGenStateFrom(saved.statgen, isOverwrite);
		if (saved.builder) {
			const cpy = MiscUtil.copyFast(saved.builder);
			const stateDefault = this._getDefaultState();
			Object.keys(cpy.state || {}).filter(k => !(k in stateDefault)).forEach(k => delete cpy.state[k]);
			if (cpy.state) cpy.state = CharBuilderSavedState.getBuilderState(cpy.state, stateDefault);
			// Saved before the stat generator gained its "Select..." mode, which shifted the other modes up by one
			if (cpy.state && cpy.state.isStatgenModeSelect == null) {
				cpy.state.statgenIxTab = (cpy.state.statgenIxTab ?? 2) + 1;
				cpy.state.isStatgenModeSelect = true;
			}
			// Characters saved before XP leveling was opt-in keep using XP if they had any
			if (cpy.state && cpy.state.isXpLeveling == null && cpy.state.xp > 0) cpy.state.isXpLeveling = true;
			// Notes were for a while kept at the end of the backstory; move them back to their own field
			if (cpy.state && !cpy.state.notes?.trim() && typeof cpy.state.backstory === "string") {
				const mNotes = /(?:^|\n\n)Notes:\n([\s\S]*)$/.exec(cpy.state.backstory);
				if (mNotes) {
					cpy.state.notes = mNotes[1];
					cpy.state.backstory = cpy.state.backstory.slice(0, mNotes.index);
				}
			}
			super.setStateFrom(cpy, isOverwrite);
		}
	}

	_setStatGenStateFrom (saved, isOverwrite) {
		if (!isOverwrite) return this._statGenUi.setStateFrom(saved, false);

		// Back-fill any missing props with defaults, as saved/linked states may be partial
		const cpy = MiscUtil.copyFast(saved);
		const stateDefault = this._statGenUi._getDefaultState();
		cpy.state = {...stateDefault, ...CharBuilderSavedState.getOfDefaultTypes(cpy.state || {}, stateDefault)};
		this._statGenUi.setStateFrom(cpy, true);
	}

	doResetAll () {
		this._statGenUi.doResetAll();
		this._proxyAssignSimple("state", this._getDefaultState(), true);
		this.doRenderActiveStep();
	}

	getCharacterName () { return this._state.name?.trim() || null; }

	// endregion

	/* -------------------------------------------- */

	setStepById (stepId) {
		const ix = CHARBUILDER_STEPS.findIndex(it => it.id === stepId);
		if (~ix && this.isStepVisible(stepId)) this._state.ixStep = ix;
	}

	getStepStatus (stepId) { return this._steps[stepId]?.getStatus?.() || null; }

	/** The first step (other than the overview) which still needs a choice, or `null` once the character is complete. */
	getFirstIncompleteStepId () {
		return CHARBUILDER_STEPS
			.find(({id}) => id !== CHARBUILDER_STEP_OVERVIEW && this.getStepStatus(id)?.status === CHARBUILDER_STATUS_INCOMPLETE)
			?.id || null;
	}

	getStepId () { return CHARBUILDER_STEPS[this._state.ixStep || 0]?.id; }

	addHookStep (hook) { this._addHookBase("ixStep", hook); }

	_getDefaultState () {
		return {
			ixStep: 0,
			statgenIxTab: CharBuilderUi._IX_STATGEN_TAB_DEFAULT,
			isStatgenModeSelect: true,

			// region Class
			classes: [],
			optFeatures: {},
			/** Feats granted by a class progression, e.g. a 2024 Fighting Style or Epic Boon: key → feat UIDs. */
			featChoices: {},
			/** Choices offered within a class feature, e.g. a 2024 Cleric's Divine Order: key → option UIDs. */
			featureOptions: {},
			// endregion

			// region Proficiencies
			profSetIxs: {},
			profChoices: {},
			/** Legacy: expertise picks, not yet tied to the feature which grants them. See `expertiseChoices`. */
			expertise: [],
			/** Expertise picks by the feature (or species, background, feat) which grants them: key → skills. */
			expertiseChoices: {},
			// endregion

			// region Spells
			spells: {},
			/** Spells prepared from a spellbook (a Wizard's): class key → spell UIDs. Other classes' chosen spells are their prepared spells. */
			spellsPrepared: {},
			/** Choices for the spells a species, background, or feat grants: source key → `{ixBlock, ability, picks}`. See `CharBuilderGrantedSpells`. */
			grantedSpells: {},
			// endregion

			// region Equipment
			isSkipStartingEquipment: false,
			equipChoices: {},
			equipTypeChoices: {},
			isClassStartingGold: false,
			classStartingGold: 0,
			customItems: [],
			coinCp: 0,
			coinSp: 0,
			coinEp: 0,
			coinGp: 0,
			coinPp: 0,
			// endregion

			// region Combat adjustments
			hpBonus: 0,
			hpPerLevelBonus: 0,
			acBonus: 0,
			initiativeBonus: 0,
			speedBonus: 0,
			// endregion

			// region Details
			name: "",
			icon: null,
			playerName: "",
			alignment: null,
			xp: 0,
			isXpLeveling: false,
			age: "",
			height: "",
			weight: "",
			eyes: "",
			hair: "",
			skin: "",
			size: null,
			faith: "",
			personality: "",
			ideals: "",
			bonds: "",
			flaws: "",
			appearance: "",
			backstory: "",
			allies: "",
			notes: "",
			isDeceased: false,
			// endregion

			// region Character sheet (play state and manual changes)
			hpCurrent: null,
			hpTemp: 0,
			hitDiceSpent: {},
			deathSaveSuccesses: 0,
			deathSaveFailures: 0,
			isInspired: false,
			exhaustion: 0,
			conditions: [],
			slotsSpent: [],
			pactSlotsSpent: 0,
			itemState: {},
			coinsOverride: null,
			skillOverrides: {},
			saveOverrides: {},
			otherProficiencies: "",
			featuresRemoved: {},
			featuresOptional: {},
			featuresCustom: [],
			/** Limited uses spent, e.g. of Rage or a species' 1/day spell: resource key → number spent. See `CharBuilderResources`. */
			usesSpent: {},
			/** Long Rests left until uses which take longer (e.g. "7 days") are regained: resource key → number. */
			usesRestsLeft: {},
			/** The user's own counters: `{id, name, max, recharge}`. */
			counters: [],
			/** Effects switched on, e.g. Rage: effect ID → `true`, or `{level}` for a spell. See `CharBuilderEffects`. */
			effectsActive: {},
			/** The spell being concentrated on, as `{uid, name, level}`, and the DCs of the saves still to make to keep it. */
			concentration: null,
			concentrationDcs: [],
			/** How carried weight slows the character: "standard", "variant", or "off". */
			encumbranceMode: "standard",
			/** Wild Shape forms known: creature UIDs. */
			wildShapeForms: [],
			/** The form taken with Wild Shape, with the parts of its stat block the sheet needs. See `CharBuilderCreatures`. */
			wildShape: null,
			/** Companions, e.g. a familiar: `{id, uid, name, level, hpMax, hpCurrent}`. */
			companions: [],
			/** Spellcasting sources hidden on the sheet: group key → `true`. */
			spellGroupsHidden: {},
			// endregion
		};
	}
}
