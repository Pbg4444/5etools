import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {
	CHARBUILDER_STEP_ABILITIES,
	CHARBUILDER_STEP_PROFICIENCIES,
	CHARBUILDER_STEP_SPELLS,
} from "./charbuilder-consts.js";

/**
 * A wizard to add a level to an existing character: choose the class to advance (or a new class to multiclass into),
 * hit points, a subclass, and any new class options; then see what else to choose.
 */
export class CharSheetLevelUp {
	static _CHOICE_NEW = "new";

	static async pShow ({ui, pFnOpenBuilder}) {
		const levelUp = new this({ui, pFnOpenBuilder});
		levelUp._doShow();
	}

	constructor ({ui, pFnOpenBuilder}) {
		this._ui = ui;
		this._pFnOpenBuilder = pFnOpenBuilder;

		const metas = this._ui.getClassMetas();
		this._choice = metas.length === 1 ? "0" : metas.length ? null : this.constructor._CHOICE_NEW;
		this._newClassHash = null;
		this._hpMode = "average";
		this._hpRoll = null;
		this._scKey = null;
		this._optPicks = {};

		this._eleModalInner = null;
		this._doClose = null;
	}

	/* -------------------------------------------- */

	// region Derived data

	_getMetasBefore () { return this._ui.getClassMetas(); }

	/** @return {?{ix: ?number, cls: object, sc: ?object, levelBefore: number, levelAfter: number, isNewClass: boolean}} */
	_getTarget () {
		const metas = this._getMetasBefore();

		if (this._choice === this.constructor._CHOICE_NEW) {
			const cls = this._newClassHash ? this._ui.getClassByHash(this._newClassHash) : null;
			if (!cls) return null;
			const sc = this._scKey ? this._ui.getSubclassByKey(cls, this._scKey) : null;
			return {ix: null, cls, sc, levelBefore: 0, levelAfter: 1, isNewClass: true};
		}

		if (this._choice == null) return null;
		const meta = metas[Number(this._choice)];
		if (!meta) return null;
		const sc = meta.sc || (this._scKey ? this._ui.getSubclassByKey(meta.cls, this._scKey) : null);
		return {ix: meta.ix, cls: meta.cls, sc, levelBefore: meta.level, levelAfter: meta.level + 1, isNewClass: false};
	}

	_getOptFeatureKey (cls, prog) {
		return `${this._ui.constructor.getClassHash(cls)}__${prog._isSubclass ? "sc__" : ""}${prog.name}`.toLowerCase();
	}

	/** Optional feature progressions (e.g. Invocations) which gain new picks at the new level. */
	_getNewOptFeatureMetas (target) {
		const metaAfter = {cls: target.cls, sc: target.sc, level: target.levelAfter};
		return CharBuilderUtil.getOptionalFeatureProgressions(metaAfter)
			.map(prog => {
				const countBefore = target.levelBefore ? CharBuilderUtil.getOptionalFeatureCount(prog.progression, target.levelBefore) : 0;
				const key = this._getOptFeatureKey(target.cls, prog);
				const current = [...(this._ui.state.optFeatures?.[key] || [])].slice(0, prog.count);
				while (current.length < prog.count) current.push(null);
				const picks = this._optPicks[key] || current;
				return {prog, key, countBefore, count: prog.count, picks};
			})
			.filter(({count, countBefore}) => count > countBefore);
	}

	/** Whether a subclass can be picked in this level up: the class has none yet (it may be picked ahead of its level). */
	_isSubclassChoice (target) {
		if (!target.cls.subclasses?.length) return false;
		if (!target.isNewClass && this._getMetasBefore()[Number(this._choice)]?.sc) return false;
		return CharBuilderUtil.getSubclassLevel(target.cls) != null;
	}

	_isSubclassNeeded (target) {
		if (target.sc || !target.cls.subclasses?.length) return false;
		const lvlSubclass = CharBuilderUtil.getSubclassLevel(target.cls);
		return lvlSubclass != null && target.levelAfter >= lvlSubclass;
	}

	static _getHpAverage (faces) { return Math.floor(faces / 2) + 1; }

	_getPrereqMeta (cls) {
		const reqs = cls?.multiclassing?.requirements;
		if (!reqs) return null;
		const scores = this._ui.getAbilityScores();
		const isOr = !!reqs.or;
		const reqEntries = Object.entries(isOr ? reqs.or[0] : reqs).filter(([ab]) => Parser.ABIL_ABVS.includes(ab));
		if (!reqEntries.length) return null;
		const isMet = isOr
			? reqEntries.some(([ab, val]) => (scores[ab] || 0) >= val)
			: reqEntries.every(([ab, val]) => (scores[ab] || 0) >= val);
		return {
			isMet,
			text: reqEntries.map(([ab, val]) => `${Parser.attAbvToFull(ab)} ${val}`).join(isOr ? " or " : ", "),
		};
	}

	// endregion

	/* -------------------------------------------- */

	// region Rendering

	_doShow () {
		const totalLevel = this._ui.getTotalLevel();
		const {eleModalInner, doClose} = UiUtil.getShowModal({
			title: totalLevel ? `Level Up: Level ${totalLevel} \u2192 ${totalLevel + 1}` : "Choose Your First Class",
			isHeaderBorder: true,
			isMinHeight0: true,
			isUncappedHeight: true,
		});
		this._eleModalInner = eleModalInner;
		this._doClose = doClose;
		this._doRender();
	}

	_doRender () {
		const wrp = this._eleModalInner;
		const scrollTop = wrp.scrollTop;
		wrp.vee.empty();

		const target = this._getTarget();

		veT(wrp)`<div class="ve-flex-col ve-py-2 ve-charsheet-levelup">
			${this._render_getClassChoice()}
			${target ? this._render_getTargetDetails(target) : `<div class="ve-muted ve-italic ve-mt-2">Choose a class to continue.</div>`}
			${this._render_getFooter(target)}
		</div>`;

		wrp.scrollTop = scrollTop;
	}

	_render_getClassChoice () {
		const metas = this._getMetasBefore();
		const radioName = `charsheet-levelup-class-${CryptUtil.uid()}`;

		const getRadio = (value, isDisabled = false) => {
			const radio = veT`<input type="radio" name="${radioName}" class="ve-mr-2" ${isDisabled ? "disabled" : ""}>`;
			radio.checked = this._choice === value;
			radio.vee.onn("change", () => {
				if (!radio.checked) return;
				this._choice = value;
				this._scKey = null;
				this._optPicks = {};
				this._hpRoll = null;
				this._doRender();
			});
			return radio;
		};

		const target = this._getTarget();
		const selSubclass = target && this._isSubclassChoice(target) ? this._render_getSelSubclass(target) : null;

		const rowsExisting = metas.map((meta, ix) => {
			const isSelSubclassHere = selSubclass && !target.isNewClass && this._choice === `${ix}`;
			return veT`<div class="ve-flex-v-center ve-flex-wrap ve-charsheet-levelup__opt-row">
				<label class="ve-flex-v-center ve-charsheet-levelup__opt ve-mb-0">
					${getRadio(`${ix}`)}
					<span><b>${meta.cls.name}</b>${meta.sc ? ` (${(meta.sc.shortName || meta.sc.name).qq()})` : ""}: level ${meta.level} \u2192 <b>${meta.level + 1}</b></span>
				</label>
				${isSelSubclassHere ? selSubclass : ""}
			</div>`;
		});

		const takenHashes = new Set(metas.map(meta => this._ui.constructor.getClassHash(meta.cls)));
		const available = this._ui.classes
			.filter(cls => !cls.isSidekick && !takenHashes.has(this._ui.constructor.getClassHash(cls)))
			.sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase));

		const doSetNew = cls => {
			this._choice = this.constructor._CHOICE_NEW;
			this._newClassHash = cls ? this._ui.constructor.getClassHash(cls) : null;
			this._scKey = null;
			this._optPicks = {};
			this._hpRoll = null;
			this._doRender();
		};

		const selNew = CharBuilderStepBase.getSelSearchable({
			values: available,
			value: this._newClassHash ? this._ui.getClassByHash(this._newClassHash) : null,
			fnDisplay: cls => {
				const prereq = metas.length ? this._getPrereqMeta(cls) : null;
				return `${CharBuilderStepBase.getEntityDisplayName(cls)}${prereq && !prereq.isMet ? " (prerequisites not met)" : ""}`;
			},
			nullDisplay: "Select a class\u2026",
			clazz: "ve-charsheet-levelup__sel",
			fnChange: cls => doSetNew(cls),
			filter: {
				...CharBuilderStepBase.getClassFilter({ui: this._ui, classes: available, fnSelect: () => {}}),
				isHideButton: true,
			},
		});

		// One "Filter" for both class and subclass: picking one of the character's classes levels that class up
		const classesAll = this._ui.classes.filter(cls => !cls.isSidekick);
		const btnFilter = CharBuilderStepBase.getBtnFilter({
			title: metas.length ? "Filter for a class and subclass. Picking one of your current classes levels it up; any other class is added as a multiclass." : "Filter for a class and subclass",
			pFnSelect: CharBuilderStepBase.getClassFilter({
				ui: this._ui,
				classes: classesAll,
				fnSelect: ({cls, sc}) => this._doSetFromFilter({cls, sc}),
			}).pFnSelect,
		});

		let htmlPrereqs = "";
		if (metas.length && this._choice === this.constructor._CHOICE_NEW && this._newClassHash) {
			// Multiclassing requires meeting the prerequisites of both the new class and the current classes
			const toCheck = [this._ui.getClassByHash(this._newClassHash), ...metas.map(it => it.cls)].filter(Boolean);
			const parts = toCheck
				.map(cls => ({cls, prereq: this._getPrereqMeta(cls)}))
				.filter(it => it.prereq)
				.map(({cls, prereq}) => `<span class="${prereq.isMet ? "text-success" : "text-danger"}">${cls.name}: ${prereq.text}</span>`);
			if (parts.length) htmlPrereqs = `<div class="ve-small ve-ml-4 ve-mt-1"><b>Multiclass prerequisites:</b> ${parts.join("; ")}</div>`;
		}

		return veT`<div class="ve-flex-col">
			<div class="ve-bold ve-mb-1">${metas.length ? "Which class gains a level?" : "Choose a class"}</div>
			${rowsExisting}
			<div class="ve-flex-v-center ve-flex-wrap ve-charsheet-levelup__opt-new">
				<label class="ve-flex-v-center ve-charsheet-levelup__opt ve-mb-0">
					${getRadio(this.constructor._CHOICE_NEW)}
					<span>${metas.length ? "A new class (multiclass):" : "Class:"}</span>
				</label>
				<div class="ve-flex-v-center ve-flex-wrap ve-charsheet-levelup__wrp-sels">
					${selNew}
					${selSubclass && target.isNewClass ? selSubclass : ""}
					${btnFilter}
				</div>
			</div>
			${selSubclass && target.levelAfter < CharBuilderUtil.getSubclassLevel(target.cls) ? `<div class="ve-small ve-muted ve-ml-4">${target.cls.subclassTitle || "Subclass"} features start at ${target.cls.name} level ${CharBuilderUtil.getSubclassLevel(target.cls)}. You can pick it now, or later.</div>` : ""}
			${htmlPrereqs}
		</div>`;
	}

	_render_getTargetDetails (target) {
		return veT`<div class="ve-flex-col">
			${this._render_getHp(target)}
			${this._render_getOptFeatures(target)}
			${this._render_getFeatures(target)}
			${this._render_getNotices(target)}
		</div>`;
	}

	_render_getHp (target) {
		const faces = CharBuilderUtil.getHitDieFaces(target.cls);
		if (!faces) return null;

		const conMod = this._ui.getAbilityMods().con || 0;
		const ptCon = `${conMod >= 0 ? "+" : "\u2212"} ${Math.abs(conMod)} (CON)`;
		const isFirstCharacterLevel = !this._ui.getTotalLevel();

		if (isFirstCharacterLevel) {
			return veT`<div class="ve-flex-col ve-charsheet-levelup__section">
				<div class="ve-bold">Hit Points</div>
				<div>At 1st level you have the maximum of your hit die: ${faces} ${ptCon} = <b>${Math.max(1, faces + conMod)}</b>.</div>
			</div>`;
		}

		const average = this.constructor._getHpAverage(faces);
		const radioName = `charsheet-levelup-hp-${CryptUtil.uid()}`;

		const radioAverage = veT`<input type="radio" name="${radioName}" class="ve-mr-2">`;
		radioAverage.checked = this._hpMode === "average";
		radioAverage.vee.onn("change", () => {
			this._hpMode = "average";
			this._doRender();
		});

		const radioRoll = veT`<input type="radio" name="${radioName}" class="ve-mr-2">`;
		radioRoll.checked = this._hpMode === "roll";
		radioRoll.vee.onn("change", () => {
			this._hpMode = "roll";
			if (this._hpRoll == null) this._hpRoll = RollerUtil.randomise(faces);
			this._doRender();
		});

		const btnReroll = this._hpMode === "roll"
			? veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-ml-2" title="Roll again">Reroll</button>`
				.vee.onn("click", () => {
					this._hpRoll = RollerUtil.randomise(faces);
					this._doRender();
				})
			: null;

		const roll = this._hpRoll;

		return veT`<div class="ve-flex-col ve-charsheet-levelup__section">
			<div class="ve-bold">Hit Points <span class="ve-muted ve-small">(hit die: d${faces})</span></div>
			<label class="ve-flex-v-center ve-charsheet-levelup__opt">${radioAverage}<span>Take the average: ${average} ${ptCon} = <b>${Math.max(1, average + conMod)}</b></span></label>
			<label class="ve-flex-v-center ve-charsheet-levelup__opt">${radioRoll}<span>Roll 1d${faces}${this._hpMode === "roll" && roll != null ? `: rolled ${roll} ${ptCon} = <b>${Math.max(1, roll + conMod)}</b>` : ""}</span>${btnReroll}</label>
		</div>`;
	}

	_render_getSelSubclass (target) {
		const subclasses = [...target.cls.subclasses].sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase));
		return CharBuilderStepBase.getSelSearchable({
			values: subclasses,
			value: target.sc,
			fnDisplay: it => CharBuilderStepBase.getEntityDisplayName(it),
			nullDisplay: `Select ${target.cls.subclassTitle || "subclass"}\u2026`,
			clazz: "ve-charsheet-levelup__sel ve-charsheet-levelup__sel-subclass",
			fnChange: sc => {
				this._scKey = sc ? this._ui.constructor.getSubclassKey(sc) : null;
				this._optPicks = {};
				this._doRender();
			},
			filter: {
				...CharBuilderStepBase.getSubclassFilter({ui: this._ui, cls: target.cls, subclasses, sc: target.sc, fnSelect: () => {}}),
				isHideButton: true,
			},
		});
	}

	/** Apply a class (and subclass) picked from the class filter. */
	_doSetFromFilter ({cls, sc}) {
		const getHash = this._ui.constructor.getClassHash.bind(this._ui.constructor);
		const ixExisting = this._getMetasBefore().findIndex(meta => getHash(meta.cls) === getHash(cls));

		if (~ixExisting) {
			this._choice = `${ixExisting}`;
		} else {
			this._choice = this.constructor._CHOICE_NEW;
			this._newClassHash = getHash(cls);
		}
		this._scKey = null;
		this._optPicks = {};
		this._hpRoll = null;

		const target = this._getTarget();
		if (sc && target) {
			const subclassTitle = (cls.subclassTitle || "subclass").toLowerCase();
			if (this._isSubclassChoice(target)) {
				this._scKey = this._ui.constructor.getSubclassKey(sc);
			} else if (target.sc) {
				if (target.sc !== sc) JqueryUtil.doToast({type: "warning", content: `This character's ${subclassTitle} is already ${target.sc.name}.`});
			} else {
				JqueryUtil.doToast({type: "warning", content: `${cls.name}s choose their ${subclassTitle} at level ${CharBuilderUtil.getSubclassLevel(cls)}; this level up takes ${cls.name} to level ${target.levelAfter}.`});
			}
		}

		this._doRender();
	}

	_render_getOptFeatures (target) {
		const metas = this._getNewOptFeatureMetas(target);
		if (!metas.length) return null;

		const eles = metas.map(({prog, key, countBefore, count, picks}) => {
			const options = this._ui.optionalfeatures
				.filter(of => (of.featureType || []).some(ft => prog.featureType.includes(ft)))
				.sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase));

			const sels = [...new Array(count - countBefore)].map((_, i) => {
				const ixPick = countBefore + i;
				return CharBuilderStepBase.getSelSearchable({
					values: options,
					value: this._ui.getOptionalfeatureByUid(picks[ixPick]),
					fnDisplay: it => {
						const prereqLevel = it.prerequisite?.find(p => p.level)?.level;
						const lvl = typeof prereqLevel === "object" ? prereqLevel.level : prereqLevel;
						const isTaken = picks.some((uid, ix) => ix !== ixPick && uid === this._ui.constructor.getUid(it));
						return `${CharBuilderStepBase.getEntityDisplayName(it)}${lvl ? ` (Level ${lvl}+)` : ""}${isTaken ? " (already chosen)" : ""}`;
					},
					nullDisplay: `Choose ${prog.name}\u2026`,
					clazz: "ve-charsheet-levelup__sel ve-mb-1",
					fnChange: of => {
						const nxt = [...picks];
						nxt[ixPick] = of ? this._ui.constructor.getUid(of) : null;
						this._optPicks[key] = nxt;
						this._doRender();
					},
					filter: CharBuilderStepBase.getOptFeatureFilter({ui: this._ui, featureTypes: prog.featureType, title: prog.name}),
				});
			});

			const chosenBefore = picks.slice(0, countBefore).map(uid => this._ui.getOptionalfeatureByUid(uid)).filter(Boolean);

			return veT`<div class="ve-flex-col ve-mb-2">
				<div><b>${prog.name}</b> <span class="ve-small ve-muted">(${count - countBefore} new; ${count} total)</span></div>
				${chosenBefore.length ? `<div class="ve-small ve-muted ve-mb-1">Already known: ${chosenBefore.map(of => of.name).join(", ")}</div>` : ""}
				<div class="ve-flex-col">${sels}</div>
			</div>`;
		});

		return veT`<div class="ve-flex-col ve-charsheet-levelup__section">
			<div class="ve-bold ve-mb-1">Class Options</div>
			${eles}
		</div>`;
	}

	_render_getFeatures (target) {
		const metaAfter = {cls: target.cls, sc: target.sc, level: target.levelAfter};
		const features = CharBuilderUtil.getFeatures(metaAfter)
			.filter(({level, entity, isSubclass}) => {
				if (entity.gainSubclassFeature && target.sc) return false;
				if (level === target.levelAfter) return true;
				// A newly-chosen subclass grants its features up to the current level
				return isSubclass && !this._getMetasBefore()[Number(this._choice)]?.sc && level <= target.levelAfter;
			});

		if (!features.length) return null;

		const eles = features.map(({level, entity, isSubclass}) => CharBuilderStepBase.getCollapsible({
			title: entity._displayName || entity.name,
			htmlMeta: `${isSubclass ? `${(target.sc.shortName || target.sc.name).qq()} \u2022 ` : ""}Level ${level}`,
			fnGetEntries: () => entity.entries || [],
		}));

		return veT`<div class="ve-flex-col ve-charsheet-levelup__section">
			<div class="ve-bold ve-mb-1">New Features</div>
			${eles}
		</div>`;
	}

	/** What else changes, which the user should choose in the builder. */
	_getNotices (target) {
		const notices = [];
		const metaBefore = target.levelBefore ? {cls: target.cls, sc: target.sc, level: target.levelBefore} : null;
		const metaAfter = {cls: target.cls, sc: target.sc, level: target.levelAfter};

		const totalBefore = this._ui.getTotalLevel();
		const pbBefore = CharBuilderUtil.getProficiencyBonus(totalBefore);
		const pbAfter = CharBuilderUtil.getProficiencyBonus(totalBefore + 1);
		if (!totalBefore) notices.push({html: `Choose your class skill proficiencies.`, stepId: CHARBUILDER_STEP_PROFICIENCIES, btnText: "Choose Skills"});
		if (totalBefore && pbAfter > pbBefore) notices.push({html: `Your proficiency bonus increases to <b>+${pbAfter}</b>.`});

		const asiBefore = metaBefore ? CharBuilderUtil.getAsiCount(metaBefore) : 0;
		const asiAfter = CharBuilderUtil.getAsiCount(metaAfter);
		if (asiAfter > asiBefore) notices.push({html: `You gain an <b>Ability Score Improvement</b> (or a feat).`, stepId: CHARBUILDER_STEP_ABILITIES, btnText: "Choose ASI or Feat"});

		const mods = this._ui.getAbilityMods();
		const spellBefore = metaBefore ? CharBuilderUtil.getClassSpellcastingMeta({...metaBefore, abilityMods: mods}) : null;
		const spellAfter = CharBuilderUtil.getClassSpellcastingMeta({...metaAfter, abilityMods: mods});
		if (spellAfter) {
			const parts = [];
			const diff = (prop) => (spellAfter[prop] || 0) - (spellBefore?.[prop] || 0);
			if (diff("cntCantrips") > 0) parts.push(`${diff("cntCantrips")} new cantrip${diff("cntCantrips") === 1 ? "" : "s"}`);
			if (spellAfter.cntKnown != null && diff("cntKnown") > 0) parts.push(`${diff("cntKnown")} new spell${diff("cntKnown") === 1 ? "" : "s"} known`);
			if (spellAfter.cntPrepared != null && diff("cntPrepared") > 0) parts.push(`${diff("cntPrepared")} more prepared spell${diff("cntPrepared") === 1 ? "" : "s"}`);
			if (spellAfter.cntSpellbook != null && diff("cntSpellbook") > 0) parts.push(`${diff("cntSpellbook")} new spell${diff("cntSpellbook") === 1 ? "" : "s"} in your spellbook`);
			if ((spellAfter.maxSpellLevel || 0) > (spellBefore?.maxSpellLevel || 0) && spellAfter.maxSpellLevel) parts.push(`access to ${Parser.getOrdinalForm(spellAfter.maxSpellLevel)}-level spells`);
			if (parts.length) notices.push({html: `Spells: you gain ${parts.join(", ")}.`, stepId: CHARBUILDER_STEP_SPELLS, btnText: "Choose Spells"});
		}

		if (target.isNewClass && totalBefore) {
			const gained = target.cls.multiclassing?.proficienciesGained;
			if (gained) {
				const parts = [];
				if (gained.armor?.length) parts.push(`armor: ${gained.armor.map(it => typeof it === "object" ? it.full || it.proficiency : it).join(", ")}`);
				if (gained.weapons?.length) parts.push(`weapons: ${gained.weapons.map(it => typeof it === "object" ? it.full || it.proficiency : it).join(", ")}`);
				if (gained.tools?.length) parts.push(`tools: ${gained.tools.join(", ")}`);
				if (gained.skills?.length) parts.push(`a skill of your choice`);
				if (parts.length) {
					notices.push({
						html: `Multiclassing gives you proficiency with ${Renderer.get().render(parts.join("; "))}.`,
						stepId: gained.skills?.length ? CHARBUILDER_STEP_PROFICIENCIES : null,
						btnText: gained.skills?.length ? "Choose Skill" : null,
					});
				}
			}
		}

		return notices;
	}

	_render_getNotices (target) {
		const notices = this._getNotices(target);
		if (!notices.length) return null;

		return veT`<div class="ve-flex-col ve-charsheet-levelup__section">
			<div class="ve-bold ve-mb-1">Also</div>
			<ul class="ve-mb-0">${notices.map(({html, stepId}) => `<li>${html}${stepId ? ` <span class="ve-muted ve-small">(choose after levelling up)</span>` : ""}</li>`).join("")}</ul>
		</div>`;
	}

	_render_getFooter (target) {
		const totalLevel = this._ui.getTotalLevel();
		const missing = target ? this._getMissingChoices(target) : [];

		const btnCancel = veT`<button class="ve-btn ve-btn-default ve-mr-2">Cancel</button>`
			.vee.onn("click", () => this._doClose(false));

		const btnApply = veT`<button class="ve-btn ve-btn-primary">${totalLevel ? `Level Up to ${totalLevel + 1}` : "Choose Class"}</button>`
			.vee.onn("click", () => this._doApply(target));
		if (!target) btnApply.vee.attr("disabled", true);

		return veT`<div class="ve-flex-col ve-mt-3">
			${missing.length ? `<div class="ve-small ve-muted ve-italic ve-mb-1 ve-text-right">Not yet chosen: ${missing.join(", ")}. You can also choose these later.</div>` : ""}
			<div class="ve-flex-h-right">${btnCancel}${btnApply}</div>
		</div>`;
	}

	_getMissingChoices (target) {
		const out = [];
		if (this._isSubclassNeeded(target)) out.push(target.cls.subclassTitle || "subclass");
		this._getNewOptFeatureMetas(target).forEach(({prog, picks, count}) => {
			if (picks.slice(0, count).some(it => !it)) out.push(prog.name);
		});
		return out;
	}

	// endregion

	/* -------------------------------------------- */

	// region Apply

	_doApply (target) {
		if (!target) return;

		const st = this._ui.state;
		this._lastNotices = this._getNotices(target);
		const hpBefore = this._ui.summary.getSummary().hp;
		const isFirstCharacterLevel = !this._ui.getTotalLevel();

		const classes = MiscUtil.copyFast(st.classes || []).filter(it => it.classHash);
		const scKey = target.sc ? this._ui.constructor.getSubclassKey(target.sc) : null;
		if (target.isNewClass) {
			classes.push({id: CryptUtil.uid(), classHash: this._ui.constructor.getClassHash(target.cls), scKey, level: 1});
		} else {
			const meta = classes[target.ix];
			meta.level = target.levelAfter;
			if (!meta.scKey && scKey) meta.scKey = scKey;
		}

		const optFeatures = {...(st.optFeatures || {})};
		Object.entries(this._optPicks).forEach(([key, picks]) => optFeatures[key] = picks);

		let hpBonus = st.hpBonus || 0;
		if (!isFirstCharacterLevel && this._hpMode === "roll" && this._hpRoll != null) {
			hpBonus += this._hpRoll - this.constructor._getHpAverage(CharBuilderUtil.getHitDieFaces(target.cls));
		}

		this._ui.proxyAssignSimple("state", {classes, optFeatures, hpBonus});

		// Keep any damage taken: add the hit points gained to the current hit points
		if (st.hpCurrent != null) {
			const hpAfter = this._ui.summary.getSummary().hp;
			const nxt = hpBefore.current + Math.max(0, hpAfter.max - hpBefore.max);
			st.hpCurrent = nxt >= hpAfter.max ? null : nxt;
		}

		this._render_done(target);
	}

	_render_done (target) {
		const wrp = this._eleModalInner;
		wrp.vee.empty();

		const totalLevel = this._ui.getTotalLevel();
		const notices = (this._lastNotices || []).filter(it => it.stepId && it.btnText);

		const btns = notices.map(({btnText, stepId}) => veT`<button class="ve-btn ve-btn-primary ve-btn-sm ve-mr-2 ve-mb-1">${btnText}</button>`
			.vee.onn("click", () => {
				this._doClose(true);
				this._pFnOpenBuilder(stepId);
			}));

		const btnClose = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-mb-1">Back to Sheet</button>`
			.vee.onn("click", () => this._doClose(true));

		veT(wrp)`<div class="ve-flex-col ve-py-2">
			<h4 class="ve-mt-0"><span class="fas fa-circle-check ve-charbuilder__icn-complete ve-mr-2"></span>You are now level ${totalLevel}!</h4>
			<div class="ve-mb-2">${target.cls.name} ${target.levelAfter}${target.sc ? ` (${(target.sc.shortName || target.sc.name).qq()})` : ""}</div>
			${notices.length ? `<div class="ve-mb-2">Some choices are made in the builder:</div>` : ""}
			<div class="ve-flex ve-flex-wrap">${btns}${btnClose}</div>
		</div>`;
	}

	// endregion
}
