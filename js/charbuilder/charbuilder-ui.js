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
	CHARBUILDER_STEPS_FORCE_EDIT_ONLY,
} from "./charbuilder-consts.js";
import {CharBuilderStepClass} from "./charbuilder-step-class.js";
import {CharBuilderStepSpecies, CharBuilderStepBackground} from "./charbuilder-step-entity.js";
import {CharBuilderStepAbilities} from "./charbuilder-step-abilities.js";
import {CharBuilderStepSpells} from "./charbuilder-step-spells.js";
import {CharBuilderStepEquipment} from "./charbuilder-step-equipment.js";
import {CharBuilderStepDetails} from "./charbuilder-step-details.js";
import {CharBuilderStepOverview} from "./charbuilder-step-overview.js";
import {CharBuilderStatGenUi} from "./charbuilder-statgen-ui.js";
import {CharBuilderSummary} from "./charbuilder-summary.js";
import {CharBuilderSavedState} from "./charbuilder-saved-state.js";

export class CharBuilderUi extends BaseComponent {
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

		this._statGenUi = new CharBuilderStatGenUi({parent: this});

		this._summary = new CharBuilderSummary({parent: this});

		this._lockBaseline = null;
		this._isForceEdit = false;
		this._isLocksSuspended = false;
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
		const nxt = {...this._state[prop]};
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

	/** @return {Array<{id: string, cls: object, sc: ?object, level: number, ix: number}>} */
	getClassMetas () {
		return this._state.classes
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
					// Chosen ability, e.g. for a Spellcaster Sidekick
					spellcastingAbility: meta.spellcastingAbility || null,
					// Optional class features are shared by all classes
					featuresOptional: this._state.featuresOptional,
				};
			})
			.filter(Boolean);
	}

	/** The starting class gives additional proficiencies, and equipment. Other classes do not replace it if it is not loaded. */
	getStartingClass () { return this.getClassMetas().find(({ix}) => ix === 0)?.cls || null; }

	getTotalLevel () { return CharBuilderUtil.getTotalLevel(this.getClassMetas()); }

	/**
	 * Get info for a character list, without loading the character.
	 * @param saved As per `getSaveableState`.
	 */
	getCardMeta (saved) {
		const st = saved?.builder?.state || {};
		const sg = saved?.statgen?.state || {};

		const classes = (st.classes || [])
			.filter(meta => meta.classHash)
			.map(meta => {
				const cls = this.getClassByHash(meta.classHash);
				const sc = this.getSubclassByKey(cls, meta.scKey);
				return {
					name: cls ? cls.name : CharBuilderUtil.getNameFromHash(meta.classHash),
					nameSubclass: sc ? sc.shortName || sc.name : null,
					level: Math.max(1, meta.level || 1),
				};
			});

		const getEntityName = ({arr, hash, page}) => {
			if (!hash) return null;
			const ent = arr.find(ent => UrlUtil.URL_TO_HASH_BUILDER[page](ent) === hash);
			return ent ? CharBuilderUtil.getEntityDisplayName(ent) : CharBuilderUtil.getNameFromHash(hash);
		};

		return {
			name: st.name?.trim() || null,
			level: CharBuilderUtil.getTotalLevel(classes),
			classesText: classes.map(({name, nameSubclass, level}) => `${name}${nameSubclass ? ` (${nameSubclass})` : ""} ${level}`).join(" / "),
			raceName: getEntityName({arr: this._races, hash: sg._pb_raceHash, page: UrlUtil.PG_RACES}),
			backgroundName: getEntityName({arr: this._backgrounds, hash: sg._pb_backgroundHash, page: UrlUtil.PG_BACKGROUNDS}),
			isDeceased: !!st.isDeceased,
			icon: st.icon || null,
		};
	}

	getAbilityScores () {
		const scores = this._statGenUi.getScores();
		return this._summary.getAbilityScoresWithFeats(Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: Number(scores[ab]) || 0})));
	}

	/** Set final ability scores, using the "manual" mode, and accounting for bonuses added by the stat generator. */
	setAbilityScoreTotals (totals) {
		const getManualState = scores => Parser.ABIL_ABVS.mergeMap(ab => ({[`manual_${ab}_abilValue`]: scores[ab]}));

		const totalsCur = this.getAbilityScores();
		const totalsNxt = Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: totals[ab] ?? totalsCur[ab] ?? 10}));

		this._statGenUi.mode = "manual";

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
	 * Lock choices which the character already had when opened, unless "Force Edit" is enabled.
	 * @param saved As per `getSaveableState`, or `null` for a new character.
	 */
	setLockBaseline (saved) {
		this._lockBaseline = saved ? MiscUtil.copyFast(saved) : null;
		this._isForceEdit = false;
		// Keep incomplete steps visible
		this._stepIdsIncompleteAtBaseline = new Set(
			saved
				? CHARBUILDER_STEPS_FORCE_EDIT_ONLY.filter(id => this.getStepStatus(id)?.status === CHARBUILDER_STATUS_INCOMPLETE)
				: [],
		);
		// Keep the Equipment step visible for incomplete characters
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

	/** Levels which the character had when opened cannot be removed, unless "Force Edit" is enabled. */
	getMinClassLevel (classId) {
		if (this._isForceEdit || !this._lockBaseline || !classId) return 1;
		const metaBaseline = this._lockBaseline.builder.state.classes.find(it => it.id === classId && it.classHash);
		return Math.max(1, metaBaseline?.level || 1);
	}

	/** Apply locks to elements of persistent steps, which are not re-rendered. */
	registerLock (ele, fnIsSetInBaseline) {
		(this._lockTargets ||= new Map()).set(ele, fnIsSetInBaseline);
		CharBuilderStepBase.doApplyLock(ele, this.isLocked(fnIsSetInBaseline));
		return ele;
	}

	_doRefreshLocks () {
		(this._lockTargets || new Map()).forEach((fn, ele) => CharBuilderStepBase.doApplyLock(ele, this.isLocked(fn)));
	}

	get isLockable () { return !!this._lockBaseline; }

	/** @param fnIsSetInBaseline `({builder, statgen}) => boolean`, run with the state of the character when opened. */
	isLocked (fnIsSetInBaseline) {
		if (this._isForceEdit || this._isLocksSuspended || !this._lockBaseline) return false;
		return !!fnIsSetInBaseline({
			builder: this._lockBaseline.builder.state,
			statgen: this._lockBaseline.statgen.state,
		});
	}

	/** Run a render function with locks disabled, e.g. for choices made on the character sheet. */
	withoutLocks (fn) {
		this._isLocksSuspended = true;
		try {
			return fn();
		} finally {
			this._isLocksSuspended = false;
		}
	}
	// endregion

	setPFnImport (pFn) { this._pFnImport = pFn; }
	get pFnImport () { return this._pFnImport; }

	setPFnOnFinish (pFn) { this._pFnOnFinish = pFn; }
	setPFnOnDone (pFn) { this._pFnOnDone = pFn; }

	get isStepOnly () { return !!this._isStepOnly; }

	/** Show only the current step, with a "Done" button. Used to e.g. prepare spells from the character sheet. */
	setIsStepOnly (isStepOnly) {
		this._isStepOnly = !!isStepOnly;
		this._fnUpdateStepOnly?.();
	}

	async pInit () {
		CharBuilderStepBase.doInitSelCloseOnSelect();
		await this._modalFilterRaces.pPopulateHiddenWrapper();
		await this._modalFilterBackgrounds.pPopulateHiddenWrapper();
		await this._modalFilterFeats.pPopulateHiddenWrapper();
		// Populate the item filter on first use, for performance
		await this._modalFilterClasses.pPopulateHiddenWrapper();
		await this._modalFilterOptionalFeatures.pPopulateHiddenWrapper();

		// Update the stat generator's ASI count on changing class level
		const hkCntAsi = () => {
			const cnt = this.getClassMetas()
				.map(meta => CharBuilderUtil.getAsiCount(meta))
				.sum();
			// Keep choices made for classes which are not loaded, e.g. homebrew
			const isAllLoaded = this._state.classes.every(({classHash}) => !classHash || this.getClassByHash(classHash));
			this._statGenUi.state.common_cntAsi = isAllLoaded ? cnt : Math.max(cnt, this._statGenUi.state.common_cntAsi);
		};
		this._addHookBase("classes", hkCntAsi);
		hkCntAsi();
	}

	render (parent) {
		parent.vee.empty();

		const wrpNav = veT`<div class="ve-flex ve-flex-wrap ve-charbuilder__nav ve-print__hidden"></div>`;
		const wrpContent = veT`<div class="ve-flex-col ve-w-100 ve-charbuilder__content"></div>`;

		CHARBUILDER_STEPS.forEach((stepMeta, ixStep) => {
			const dispStatus = veT`<span class="ve-ml-1"></span>`;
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
				// "Finish" is shown on the last step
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
			// Left-align the title if there is no "Back" button
			dispStepTitle.classList.toggle("ve-mr-auto", !isStepOnly);
			this._hkStep?.();
		};

		const hkStep = () => {
			let ixStep = Math.max(0, Math.min(CHARBUILDER_STEPS.length - 1, this._state.ixStep || 0));
			// Skip hidden steps
			const ixsVisible = this._getVisibleStepIxs();
			if (!ixsVisible.includes(ixStep)) {
				const ixNxt = ixsVisible.find(ix => ix > ixStep) ?? ixsVisible.findLast(ix => ix < ixStep) ?? 0;
				if (this._state.ixStep !== ixNxt) {
					// This re-runs the hook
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

			// Keep the active step visible in the scrollable step bar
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

		// Allow the page to scroll, rather than this element; the footer is sticky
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

	/** Steps which are set on creation (e.g. species) are hidden for existing characters, unless "Force Edit" is enabled. */
	isStepVisible (stepId) {
		if (!CHARBUILDER_STEPS_FORCE_EDIT_ONLY.includes(stepId)) return true;
		if (this._stepIdsIncompleteAtBaseline?.has(stepId)) return true;
		if (stepId === CHARBUILDER_STEP_EQUIPMENT && this._isWipAtBaseline) return true;
		const fnIsSet = this.constructor._STEP_TO_FN_IS_SET[stepId];
		return !fnIsSet || !this.isLocked(fnIsSet);
	}

	static _STEP_TO_FN_IS_SET = {
		[CHARBUILDER_STEP_SPECIES]: ({statgen}) => statgen._pb_raceHash != null,
		[CHARBUILDER_STEP_BACKGROUND]: ({statgen}) => statgen._pb_backgroundHash != null,
		// Ignore default starting equipment
		[CHARBUILDER_STEP_EQUIPMENT]: ({builder}) => !!(
			builder.classes.length
			|| builder.isSkipStartingEquipment
			|| builder.isClassStartingGold
			|| Object.keys(builder.equipChoices).length
			|| Object.keys(builder.equipTypeChoices).length
			|| builder.customItems.length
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
		try {
			step.render(wrp);
		} catch (e) {
			// Allow other steps to be used
			wrp.vee.empty();
			wrp.vee.appends(CharBuilderUtil.getEleError({name: "this step", e}));
		}
	}

	/** Re-render the active step, if it is non-persistent. */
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

	/** @return {?string} The reason the character cannot be finished. */
	_getFinishBlockedMessage () {
		const status = this._steps[CHARBUILDER_STEP_OVERVIEW]?.getStatus?.();
		if (status?.status !== CHARBUILDER_STATUS_INCOMPLETE) return null;
		return `Complete every step to finish. ${status.message || ""}`.trim();
	}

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
			const status = this.getStepStatus(id) || {status: CHARBUILDER_STATUS_NONE};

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
			builder: super.getSaveableState(),
			statgen: this._statGenUi.getSaveableState(),
		};
	}

	setStateFrom (saved) {
		const {builder, statgen} = MiscUtil.copyFast(saved);
		this._statGenUi.setStateFrom({state: CharBuilderSavedState.getStatGenState(statgen?.state, this._statGenUi._getDefaultState())}, true);
		super.setStateFrom({state: CharBuilderSavedState.getBuilderState(builder?.state, this._getDefaultState())}, true);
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

	getStepStatus (stepId) {
		try {
			return this._steps[stepId]?.getStatus?.() || null;
		} catch (e) {
			// Avoid preventing the character from being saved
			setTimeout(() => { throw e; });
			return null;
		}
	}

	/** @return {?string} Excludes the overview; `null` if the character is complete. */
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
			/** @see CharBuilderStatGenUi.MODES */
			statgenIxTab: 0,

			// region Class
			classes: [],
			optFeatures: {},
			/** Feats granted by class progressions, as `{[key]: [uid]}`. */
			featChoices: {},
			/** Choices within class features (e.g. a 2024 Cleric's Divine Order), as `{[key]: [uid]}`. */
			featureOptions: {},
			// endregion

			// region Proficiencies
			profSetIxs: {},
			profChoices: {},
			/** Expertise by source, as `{[key]: [skill]}`. */
			expertiseChoices: {},
			// endregion

			// region Spells
			spells: {},
			/** Prepared spellbook spells, as `{[classKey]: [uid]}`. */
			spellsPrepared: {},
			/** @see CharBuilderGrantedSpells */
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

			// region Character sheet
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
			/** Spent uses, as `{[resourceKey]: number}`. */
			usesSpent: {},
			/** Remaining Long Rests until uses are regained, as `{[resourceKey]: number}`. */
			usesRestsLeft: {},
			/** Custom counters, as `[{id, name, max, recharge}]`. */
			counters: [],
			/** Active effects, as `{[effectId]: true}` or `{[effectId]: {level}}`. */
			effectsActive: {},
			/** As `{uid, name, level}`. */
			concentration: null,
			concentrationDcs: [],
			/** "standard", "variant", or "off" */
			encumbranceMode: "standard",
			/** Known forms, as creature UIDs. */
			wildShapeForms: [],
			/** Current form, as per `CharBuilderCreatures.getForm`. */
			wildShape: null,
			/** As `[{id, uid, name, level, hpMax, hpCurrent}]`. */
			companions: [],
			/** Hidden spell groups, as `{[key]: true}`. */
			spellGroupsHidden: {},
			// endregion
		};
	}
}
