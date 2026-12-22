import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CharBuilderProfUi} from "./charbuilder-prof-ui.js";
import {CharBuilderSummary} from "./charbuilder-summary.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

export class CharBuilderStepClass extends CharBuilderStepBase {
	getStatus () {
		const metas = this._parent.getClassMetas();
		if (!metas.length) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Choose a class."};

		const missingSubclass = metas.find(meta => {
			const lvlSubclass = CharBuilderUtil.getSubclassLevel(meta.cls);
			return lvlSubclass != null && meta.level >= lvlSubclass && !meta.sc && meta.cls.subclasses?.length;
		});
		if (missingSubclass) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: `Choose a ${missingSubclass.cls.subclassTitle || "subclass"} for your ${missingSubclass.cls.name}.`};

		const msgProfs = CharBuilderProfUi.getMissingMessage(this._parent, src => src.group === CharBuilderSummary.PROF_GROUP_CLASS);
		if (msgProfs) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: msgProfs};

		const msgChoices = metas.map(meta => this._parent.summary.getClassChoicesMissingMessage(meta)).find(Boolean);
		if (msgChoices) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: msgChoices};

		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	_getAvailableClasses () {
		return this._parent.classes
			.filter(cls => !cls.isSidekick)
			.sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase));
	}

	_setClasses (nxt) {
		// Keep any damage taken: add hit points gained (e.g. from a new level) to the current hit points
		const hpBefore = this._state.hpCurrent != null ? this._parent.summary.getSummary().hp : null;

		this._state.classes = nxt;

		if (hpBefore) {
			const hpAfter = this._parent.summary.getSummary().hp;
			const hpCurrent = hpBefore.current + Math.max(0, hpAfter.max - hpBefore.max);
			this._state.hpCurrent = hpCurrent >= hpAfter.max ? null : hpCurrent;
		}

		this._parent.doRenderActiveStep();
	}

	_updateClassMeta (ix, toAssign) {
		const nxt = MiscUtil.copyFast(this._state.classes);
		const metaRaw = nxt[ix];

		// New levels gain hit points by the class' "Hit Points Increase Mode"
		if (toAssign.level != null && toAssign.level !== metaRaw.level && toAssign.hpByLevel === undefined) {
			toAssign = {...toAssign, hpByLevel: this._getHpByLevel({metaRaw, ix, level: toAssign.level})};
		}

		Object.assign(metaRaw, toAssign);
		this._setClasses(nxt);
	}

	/* -------------------------------------------- */

	// region Hit points

	/** The class level up to which hit points were set before the character was opened (and so are kept), or 0. */
	_getHpLevelLocked (metaRaw) {
		const isInBaseline = this._parent.isLocked(({builder}) => (builder.classes || []).some(it => it.id === metaRaw.id && it.classHash));
		return isInBaseline ? this._parent.getMinClassLevel(metaRaw.id) : 0;
	}

	/**
	 * @param metaRaw The class, as stored in the state.
	 * @param ix The index of the class (the starting class always has maximum hit points at 1st level).
	 * @param level The class' (new) level.
	 * @param [mode] The hit points increase mode; defaults to the class'.
	 * @param [isReapply] Set the hit points for every level which can be changed, rather than only for new levels.
	 */
	_getHpByLevel ({metaRaw, ix, level, mode = null, isReapply = false}) {
		const cls = this._parent.getClassByHash(metaRaw.classHash);
		const faces = CharBuilderUtil.getHitDieFaces(cls);
		mode ||= metaRaw.hpMode || CharBuilderUtil.HP_MODE_AVERAGE;

		const out = {...(metaRaw.hpByLevel || {})};
		Object.keys(out).forEach(lvl => { if (Number(lvl) > level) delete out[lvl]; });
		if (!faces) return out;

		const lvlLocked = this._getHpLevelLocked(metaRaw);
		const lvlStart = Math.max(lvlLocked, isReapply ? 0 : (metaRaw.level || 1)) + 1;
		for (let lvl = lvlStart; lvl <= level; ++lvl) {
			if (ix === 0 && lvl === 1) continue;
			const val = CharBuilderUtil.getHitDieValue(faces, mode);
			if (val == null) delete out[lvl];
			else out[lvl] = val;
		}
		return out;
	}

	_render_getHp ({ix, meta, metaRaw, cls}) {
		const faces = CharBuilderUtil.getHitDieFaces(cls);
		if (!faces) return null;

		if (ix === 0 && meta.level === 1) {
			return veT`<div class="ve-small ve-muted ve-mt-1">At 1st level, your starting class gives you the maximum hit points of its hit die (d${faces}).</div>`;
		}

		const mode = metaRaw.hpMode || CharBuilderUtil.HP_MODE_AVERAGE;
		const selMode = CharBuilderStepBase.getSelSearchable({
			values: CharBuilderUtil.HP_MODES.map(it => it.mode),
			value: mode,
			isAllowNull: false,
			fnDisplay: it => CharBuilderUtil.HP_MODES.find(m => m.mode === it)?.name || it,
			clazz: "ve-charbuilder__sel-hp-mode",
			fnChange: nxtMode => {
				if (nxtMode === mode) return;
				this._updateClassMeta(ix, {hpMode: nxtMode, hpByLevel: this._getHpByLevel({metaRaw, ix, level: meta.level, mode: nxtMode, isReapply: true})});
			},
		});

		const lvlLocked = this._getHpLevelLocked(metaRaw);
		const lvlsChangeable = [...new Array(meta.level)].map((_, i) => i + 1).filter(lvl => lvl > lvlLocked && !(ix === 0 && lvl === 1));

		const btnReroll = mode === CharBuilderUtil.HP_MODE_ROLL && lvlsChangeable.length
			? veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-ml-2" title="Roll the hit points for ${lvlsChangeable.length === 1 ? "this level" : "these levels"} again"><span class="fas fa-dice"></span> Reroll</button>`
				.vee.onn("click", () => this._updateClassMeta(ix, {hpByLevel: this._getHpByLevel({metaRaw, ix, level: meta.level, isReapply: true})}))
			: null;

		const average = CharBuilderUtil.getHitDieAverage(faces);
		const ptsLevels = lvlsChangeable
			.map(lvl => {
				const val = metaRaw.hpByLevel?.[lvl];
				return `${lvl}: ${val ?? average}`;
			});
		const htmlLevels = ptsLevels.length && mode !== CharBuilderUtil.HP_MODE_AVERAGE
			? `<div class="ve-small ve-muted ve-mt-1" title="Hit points from the hit die (before your Constitution modifier) for each new ${cls.name} level">Hit die (d${faces}) by level: ${ptsLevels.join(" \u00B7 ")}</div>`
			: `<div class="ve-small ve-muted ve-mt-1">Hit die: d${faces}; the average is ${average}, plus your Constitution modifier, for each new level.</div>`;

		return veT`<div class="ve-flex-col ve-mt-2 ve-pt-2 ve-charbuilder__class-hp">
			<div class="ve-bold ve-mb-1">Hit Points Increase Mode</div>
			<div class="ve-flex-v-center">${selMode}${btnReroll}</div>
			${htmlLevels}
		</div>`;
	}

	// endregion

	/* -------------------------------------------- */

	render (wrp) {
		const metasRaw = this._state.classes || [];
		const totalLevel = this._parent.getTotalLevel();

		const wrpRows = veT`<div class="ve-flex-col"></div>`;

		if (!metasRaw.length) {
			veT`<div class="ve-flex-col ve-mb-2">
				<div class="ve-mb-2">Begin by choosing your character's class. Your class determines your hit points, proficiencies, and many of your character's abilities.</div>
			</div>`.vee.appendTo(wrpRows);
			this._render_classRow({wrpRows, ix: 0, metaRaw: null, totalLevel});
		} else {
			metasRaw.forEach((metaRaw, ix) => this._render_classRow({wrpRows, ix, metaRaw, totalLevel}));
		}

		const btnAddClass = veT`<button class="ve-btn ve-btn-default ve-btn-sm"><span class="glyphicon glyphicon-plus"></span> Add Class (Multiclass)</button>`
			.vee.onn("click", () => {
				if (totalLevel >= CharBuilderUtil.MAX_LEVEL) return JqueryUtil.doToast({type: "warning", content: `Your character is already level ${CharBuilderUtil.MAX_LEVEL}!`});
				this._setClasses([...metasRaw, {id: CryptUtil.uid(), classHash: null, scKey: null, level: 1}]);
			});
		btnAddClass.vee.toggle(!!metasRaw.length && metasRaw.every(it => it.classHash));

		const wrpDetails = veT`<div class="ve-flex-col"></div>`;
		this._parent.getClassMetas().forEach(meta => this._render_classDetails({wrpDetails, meta}));

		veT(wrp)`
			${CharBuilderStepBase.getHeader("Class", "Choose your class and level. You may add further classes to multiclass.")}
			${wrpRows}
			<div class="ve-flex-v-center ve-mt-2">
				${btnAddClass}
				<div class="ve-ml-auto ve-bold">Character Level: ${totalLevel || "\u2014"}</div>
			</div>
			${this._render_getXp({totalLevel})}
			${wrpDetails}
		`;
	}

	_render_getXp ({totalLevel}) {
		const cb = veT`<input type="checkbox" class="ve-mr-2">`;
		cb.checked = !!this._state.isXpLeveling;
		cb.vee.onn("change", () => {
			this._state.isXpLeveling = cb.checked;
			// Start from the XP the current level needs, so that the character isn't "behind"
			if (cb.checked && totalLevel && (this._state.xp || 0) < CharBuilderUtil.getXpForLevel(totalLevel)) this._state.xp = CharBuilderUtil.getXpForLevel(totalLevel);
			this._parent.doRenderActiveStep();
		});

		const lbl = veT`<label class="ve-flex-v-center ve-mb-0 ve-clickable" title="Track experience points, and level up once you have enough of them. When off, the XP field is hidden and you level up whenever your group does (milestones).">${cb}<span>Level up with experience points (XP)</span></label>`;

		if (!this._state.isXpLeveling) return veT`<div class="ve-flex-col ve-mt-2 ve-p-2 ve-charbuilder__box-xp">${lbl}</div>`;

		const dispInfo = veT`<div class="ve-small ve-w-100 ve-mt-1"></div>`;
		const ipt = veT`<input class="ve-form-control ve-input-sm ve-text-right ve-charbuilder__ipt-xp" type="number" min="0" step="100" inputmode="numeric">`;
		ipt.value = `${this._state.xp || 0}`;

		const doUpdateInfo = () => {
			const meta = CharBuilderUtil.getXpMeta(this._state.xp, totalLevel);
			const ptNext = meta.xpNext == null ? "Maximum level reached." : `Level ${meta.xpLevel + 1} at ${meta.xpNext.toLocaleString()} XP.`;
			let ptState = "";
			if (meta.isLevelUpAvailable) ptState = ` <span class="ve-charbuilder__xp-ready"><span class="fas fa-arrow-up"></span> Enough XP for level ${meta.xpLevel}: add a level above.</span>`;
			else if (meta.isBelowLevel) ptState = ` <span class="ve-charbuilder__xp-behind"><span class="fas fa-circle-exclamation"></span> Level ${totalLevel} needs ${CharBuilderUtil.getXpForLevel(totalLevel).toLocaleString()} XP.</span>`;
			dispInfo.vee.html(`<span class="ve-muted">${meta.xp.toLocaleString()} XP is enough for level ${meta.xpLevel}. ${ptNext}</span>${ptState}`);
		};
		doUpdateInfo();

		ipt.vee.onn("change", () => {
			const nxt = Math.max(0, Math.round(Number(ipt.value)) || 0);
			ipt.value = `${nxt}`;
			this._state.xp = nxt;
			doUpdateInfo();
		});

		return veT`<div class="ve-flex-v-center ve-flex-wrap ve-mt-2 ve-p-2 ve-charbuilder__box-xp">
			${lbl}
			<label class="ve-flex-v-center ve-mb-0 ve-ml-auto ve-mobile-sm__ml-0"><span class="ve-mr-2">Experience Points</span>${ipt}</label>
			${dispInfo}
		</div>`;
	}

	_render_classRow ({wrpRows, ix, metaRaw, totalLevel}) {
		const classes = this._getAvailableClasses();
		const cls = metaRaw ? this._parent.getClassByHash(metaRaw.classHash) : null;
		const sc = cls ? this._parent.getSubclassByKey(cls, metaRaw.scKey) : null;
		const meta = metaRaw && cls ? this._parent.getClassMetas().find(it => it.id === metaRaw.id) : null;

		if (metaRaw?.classHash && !cls) {
			veT`<div class="ve-small text-danger ve-mb-1"><span class="fas fa-triangle-exclamation ve-mr-1"></span>This character's class &quot;${decodeURIComponent(metaRaw.classHash).qq()}&quot; isn't loaded (e.g. its homebrew or prerelease content isn't). Load it, or choose another class.</div>`.vee.appendTo(wrpRows);
		}

		// (Each class is only taken once, whichever its edition)
		const namesOther = new Set((this._state.classes || []).filter((_, i) => i !== ix).map(it => this._parent.getClassByHash(it.classHash)?.name).filter(Boolean));

		const doSetClass = ({cls: nxtCls, sc: nxtSc}) => {
			if (namesOther.has(nxtCls?.name)) {
				JqueryUtil.doToast({type: "warning", content: `Your character is already a ${nxtCls.name}; raise its level instead.`});
				return;
			}
			const classHash = nxtCls ? this._parent.constructor.getClassHash(nxtCls) : null;
			const scKey = nxtSc ? this._parent.constructor.getSubclassKey(nxtSc) : null;
			const level = metaRaw?.level || 1;

			if (!this._state.classes?.length) return this._setClasses([{id: CryptUtil.uid(), classHash, scKey, level}]);

			// A different hit die: set the hit points of the class' levels again
			const isNewClass = classHash !== metaRaw.classHash;
			const toAssign = {classHash, scKey, level};
			if (isNewClass) toAssign.hpByLevel = this._getHpByLevel({metaRaw: {...metaRaw, classHash, hpByLevel: {}}, ix, level, isReapply: true});
			this._updateClassMeta(ix, toAssign);
		};

		// A class or subclass which the character had when opened can only be changed with "Force Edit"; its level can
		//  only be raised
		// (A class which isn't loaded, e.g. from homebrew which failed to load, can be replaced)
		const isRowLocked = !!metaRaw && !!cls && this._parent.isLocked(({builder}) => (builder.classes || []).some(it => it.id === metaRaw.id && it.classHash));
		const isScLocked = !!metaRaw && !!cls && this._parent.isLocked(({builder}) => (builder.classes || []).some(it => it.id === metaRaw.id && it.scKey));
		const subclasses = cls ? [...(cls.subclasses || [])].sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase)) : [];
		const lvlSubclass = cls ? CharBuilderUtil.getSubclassLevel(cls) : null;
		const isSubclassable = !!subclasses.length && lvlSubclass != null;

		// region Filter (for both the class and its subclass)
		const filterClass = CharBuilderStepBase.getClassFilter({
			ui: this._parent,
			classes,
			cls,
			sc,
			fnSelect: ({cls, sc}) => doSetClass({cls, sc}),
		});
		const btnFilter = isRowLocked
			// With the class locked, only its subclass can be picked
			? CharBuilderStepBase.getBtnFilter({
				title: `Filter for a ${(cls?.subclassTitle || "subclass").toLowerCase()}`,
				pFnSelect: CharBuilderStepBase.getSubclassFilter({
					ui: this._parent,
					cls,
					subclasses,
					sc,
					fnSelect: nxtSc => this._updateClassMeta(ix, {scKey: this._parent.constructor.getSubclassKey(nxtSc)}),
				}).pFnSelect,
				isDisabled: isScLocked || !isSubclassable,
			})
			: CharBuilderStepBase.getBtnFilter({
				title: `Filter for a class${cls?.subclassTitle ? ` and ${cls.subclassTitle.toLowerCase()}` : " and subclass"}`,
				pFnSelect: filterClass.pFnSelect,
			});
		btnFilter.classList.add("ve-charbuilder__btn-class-filter");
		if (isRowLocked && isScLocked) CharBuilderStepBase.doApplyLock(btnFilter, true);
		// endregion

		const selClass = CharBuilderStepBase.getSelSearchable({
			values: classes.filter(it => it === cls || !namesOther.has(it.name)),
			value: cls,
			fnDisplay: it => CharBuilderStepBase.getEntityDisplayName(it),
			nullDisplay: "Select a class\u2026",
			clazz: "ve-charbuilder__sel-class",
			fnChange: nxtCls => doSetClass({cls: nxtCls, sc: null}),
			filter: {...filterClass, isHideButton: true},
			isLocked: isRowLocked,
		});

		// A subclass may be picked ahead of the level which grants it; its features apply from that level
		const selSubclass = isSubclassable
			? CharBuilderStepBase.getSelSearchable({
				values: subclasses,
				value: sc,
				fnDisplay: it => CharBuilderStepBase.getEntityDisplayName(it),
				nullDisplay: `Select ${cls.subclassTitle || "subclass"}\u2026`,
				clazz: "ve-charbuilder__sel-subclass",
				fnChange: nxtSc => this._updateClassMeta(ix, {scKey: nxtSc ? this._parent.constructor.getSubclassKey(nxtSc) : null}),
				isLocked: isScLocked,
				filter: {
					...CharBuilderStepBase.getSubclassFilter({ui: this._parent, cls, subclasses, sc, fnSelect: () => {}}),
					isHideButton: true,
				},
			})
			: CharBuilderStepBase.getSelSearchable({
				values: [],
				nullDisplay: cls ? `(${cls.name} has no ${(cls.subclassTitle || "subclass").toLowerCase()})` : "Select a class first",
				clazz: "ve-charbuilder__sel-subclass",
				fnChange: () => {},
				isDisabled: true,
			});

		// region Level: a class the character had when opened can only gain levels
		const minLevel = metaRaw ? this._parent.getMinClassLevel(metaRaw.id) : 1;
		// Levels the class had when the character was opened (0 for a class added since, or with "Force Edit")
		const levelHad = metaRaw ? this._getHpLevelLocked(metaRaw) : 0;
		const maxLevel = Math.max(minLevel, metaRaw ? CharBuilderUtil.MAX_LEVEL - (totalLevel - (metaRaw.level || 1)) : CharBuilderUtil.MAX_LEVEL);
		const wrpLevels = cls
			? this._render_getLevelTable({
				cls,
				sc,
				level: metaRaw?.level || 1,
				minLevel,
				levelHad,
				maxLevel,
				fnSetLevel: level => {
					if (!this._state.classes?.length || level === metaRaw?.level) return;
					this._updateClassMeta(ix, {level});
				},
			})
			: null;
		// endregion

		const btnRemove = ix === 0 || isRowLocked ? null : veT`<button class="ve-btn ve-btn-danger ve-btn-xs ve-ml-2" title="Remove Class"><span class="glyphicon glyphicon-trash"></span></button>`
			.vee.onn("click", () => {
				const nxt = MiscUtil.copyFast(this._state.classes);
				nxt.splice(ix, 1);
				this._setClasses(nxt);
			});

		const btnView = !cls ? null : veT`<a class="ve-btn ve-btn-default ve-btn-xs ve-ml-2" title="View Class" target="_blank" href="${UrlUtil.PG_CLASSES}#${this._parent.constructor.getClassHash(cls)}"><span class="glyphicon glyphicon-new-window"></span></a>`;

		const htmlInfo = cls ? this._getClassInfoHtml({cls, ix}) : "";

		veT`<div class="ve-flex-col ve-charbuilder__class-row ve-mb-2 ve-p-2">
			<div class="ve-flex-v-center ve-flex-wrap ve-mb-1 ve-charbuilder__row-controls">
				<div class="ve-bold ve-mr-auto ve-no-wrap">${ix === 0 ? "Select a Class" : "Select a Class (Multiclass)"}</div>
				${cls ? `<div class="ve-bold ve-no-wrap">Level ${metaRaw?.level || 1}</div>` : ""}
				${btnView}
				${btnRemove}
			</div>
			<div class="ve-flex ve-charbuilder__class-picker">
				<div class="ve-flex-col ve-charbuilder__class-picker-sels">
					${selClass}
					${selSubclass}
				</div>
				${btnFilter}
			</div>
			${htmlInfo ? `<div class="ve-small ve-mt-1">${htmlInfo}</div>` : ""}
			${wrpLevels}
			${meta ? this._render_getHp({ix, meta, metaRaw, cls}) : ""}
		</div>`.vee.appendTo(wrpRows);
	}

	/**
	 * One row per class level, with the features gained at it; the chosen level and those below it are highlighted.
	 * Levels the class had when the character was opened (up to `levelHad`) and above `maxLevel` can't be chosen;
	 * `minLevel` is the lowest the class can go (1, or `levelHad`).
	 */
	_render_getLevelTable ({cls, sc, level, minLevel, levelHad, maxLevel, fnSetLevel}) {
		const byLevel = {};
		const featuresOptional = this._state.featuresOptional || {};
		CharBuilderUtil.getFeatures({cls, sc, level: CharBuilderUtil.MAX_LEVEL, isAllOptional: true})
			.forEach(({level: lvl, entity, isOptional, keyOptional}) => {
				const nameFeature = entity._displayName || entity.name;
				if (!nameFeature) return;
				if (!isOptional) return (byLevel[lvl] ||= []).push(nameFeature.qq());
				(byLevel[lvl] ||= []).push(featuresOptional[keyOptional]
					? `<span title="Optional feature (chosen)">${nameFeature.qq()}</span>`
					: `<i class="ve-muted" title="Optional feature (not chosen; tick it under &quot;Optional Class Features&quot; to gain it)">${nameFeature.qq()}</i>`);
			});

		const nameRadio = `charbuilder-level-${CryptUtil.uid()}`;
		const rows = [...new Array(CharBuilderUtil.MAX_LEVEL)].map((_, i) => {
			const lvl = i + 1;
			// Levels the character already had can't be picked (level 1 of a newly added class can, as the lowest choice)
			const isDisabled = lvl < minLevel || lvl <= levelHad || lvl > maxLevel;
			const title = lvl <= levelHad
				? `This class was level ${levelHad} when you opened the character; levels can only be added. Use "Force Edit" (in the top bar) to lower it.`
				: lvl > maxLevel
					? `A character can't go above level ${CharBuilderUtil.MAX_LEVEL}.`
					: lvl === level
						? lvl === minLevel ? "Every class has at least one level." : "Click again to remove the levels added"
						: "";

			const rad = veT`<input type="radio" name="${nameRadio}" class="ve-mr-2 ve-no-shrink">`;
			// A level which can't be picked isn't shown as chosen either (browsers draw a disabled, checked radio lighter
			//  than the others); the row highlight shows the levels the class has
			rad.checked = lvl === level && !isDisabled;
			rad.disabled = isDisabled;
			// Clicking the chosen level again unselects it, going back to the starting level (which, if it is this one,
			//  stays chosen)
			rad.vee.onn("click", () => fnSetLevel(lvl === level ? minLevel : lvl));

			return veT`<label class="ve-flex-v-center ve-mb-0 ve-charbuilder__level-row ${lvl <= level ? "ve-charbuilder__level-row--active" : ""} ${isDisabled ? "ve-charbuilder__level-row--disabled" : ""}" ${title ? `title="${title.qq()}"` : ""}>
				${rad}
				<span class="ve-charbuilder__level-num ve-no-shrink">${lvl}</span>
				<span class="ve-min-w-0">${byLevel[lvl]?.length ? byLevel[lvl].join(", ") : "\u2014"}</span>
			</label>`;
		});

		return veT`<div class="ve-flex-col ve-mt-2 ve-charbuilder__level-table">${rows}</div>`;
	}

	_getClassInfoHtml ({cls, ix}) {
		const parts = [];
		if (cls.hd) parts.push(`<b>Hit Die:</b> d${cls.hd.faces}`);
		if (cls.proficiency?.length && ix === 0) parts.push(`<b>Saving Throws:</b> ${cls.proficiency.map(ab => Parser.attAbvToFull(ab)).join(", ")}`);
		if (cls.spellcastingAbility) parts.push(`<b>Spellcasting:</b> ${Parser.attAbvToFull(cls.spellcastingAbility)}${cls.casterProgression ? ` (${Parser.spCasterProgressionToFull(cls.casterProgression)})` : ""}`);

		if (ix > 0 || (this._state.classes?.length || 0) > 1) {
			const reqs = cls.multiclassing?.requirements;
			if (reqs) {
				const scores = this._parent.getAbilityScores();
				const isOr = !!reqs.or;
				const reqEntries = Object.entries(isOr ? reqs.or[0] : reqs).filter(([ab]) => Parser.ABIL_ABVS.includes(ab));
				const isMet = isOr
					? reqEntries.some(([ab, val]) => (scores[ab] || 0) >= val)
					: reqEntries.every(([ab, val]) => (scores[ab] || 0) >= val);
				const txtReqs = reqEntries.map(([ab, val]) => `${Parser.attAbvToFull(ab)} ${val}`).join(isOr ? " or " : ", ");
				parts.push(`<b>Multiclass Prerequisites:</b> <span class="${isMet ? "text-success" : "text-danger"}" title="${isMet ? "Prerequisites met" : "Your current ability scores do not meet these prerequisites"}">${txtReqs}</span>`);
			}
		}

		return parts.join(" <span class=\"ve-muted\">|</span> ");
	}

	/* -------------------------------------------- */

	// region Class choices

	static _getPrereqLevel (ent) {
		const prereqLevel = ent.prerequisite?.find(p => p.level)?.level;
		return typeof prereqLevel === "object" ? prereqLevel.level : prereqLevel;
	}

	static _getChoiceTitle ({name, count, level}) {
		return `Choose ${count === 1 ? "Option" : `${count} Options`}: ${name}${level ? ` (Level ${level})` : ""}`;
	}

	/** Choices between optional features, e.g. 2014 Fighting Styles or Eldritch Invocations. */
	_render_getChoicesOptFeatures (meta) {
		return this._parent.summary.getOptFeatureMetas(meta).map(({prog, key, count, picks}) => {
			const filter = CharBuilderStepBase.getOptFeatureFilter({ui: this._parent, featureTypes: prog.featureType, title: prog.name});
			const filterValues = filter.modalFilter.pageFilter.filterBox?.getValues();

			const options = this._parent.optionalfeatures
				.filter(of => (of.featureType || []).some(ft => prog.featureType.includes(ft)))
				.filter(of => {
					if (!filterValues || picks.includes(this._parent.constructor.getUid(of))) return true;
					try {
						return filter.fnIsVisible(filterValues, of);
					} catch (e) {
						return true;
					}
				})
				.sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase))
				.map(of => {
					const lvl = this.constructor._getPrereqLevel(of);
					const isTooLow = lvl != null && meta.level < lvl;
					return {
						uid: this._parent.constructor.getUid(of),
						html: `${Renderer.get().render(`{@optfeature ${of.name}|${of.source}}`)}${lvl ? ` <span class="ve-muted ve-small">(Level ${lvl}+)</span>` : ""}`,
						source: of.source,
						isDisabled: isTooLow,
						title: isTooLow ? `Requires ${meta.cls.name} level ${lvl}` : null,
					};
				});

			const doSetPicks = nxt => {
				this._parent.setStateObjKey("optFeatures", key, nxt);
				this._parent.doRenderActiveStep();
			};

			const btnFilter = CharBuilderStepBase.getBtnFilter({
				title: `Filter the ${prog.name.toLowerCase()} shown, or pick one`,
				pFnSelect: async () => {
					const [selected] = await filter.modalFilter.pGetUserSelection({filterExpression: filter.filterExpression}) || [];
					const of = selected ? filter.modalFilter.allData?.[selected.ix] : null;
					const uid = of ? this._parent.constructor.getUid(of) : null;
					if (uid && options.some(it => it.uid === uid) && !picks.includes(uid)) {
						if (picks.length < count) return doSetPicks([...picks, uid]);
						if (count === 1) return doSetPicks([uid]);
						JqueryUtil.doToast({type: "warning", content: `You have already chosen ${count} ${prog.name.toLowerCase()}; untick one first.`});
					}
					// The filters may have changed
					this._parent.doRenderActiveStep();
				},
			});

			return CharBuilderStepBase.getChoiceList({
				title: this.constructor._getChoiceTitle({name: prog.name, count, level: CharBuilderUtil.getProgressionFirstLevel(prog.progression)}),
				count,
				options,
				picks,
				fnIsLocked: uid => this._parent.isLocked(({builder}) => (builder.optFeatures?.[key] || []).includes(uid)),
				fnSetPicks: doSetPicks,
				btnFilter,
			});
		});
	}

	/** Feats granted by the class, e.g. 2024 Fighting Styles and Epic Boons. */
	_render_getChoicesFeats (meta) {
		const totalLevel = this._parent.getTotalLevel();
		return this._parent.summary.getFeatProgressionMetas(meta).map(({prog, key, count, picks}) => {
			const categories = new Set(prog.category || []);
			const options = this._parent.feats
				.filter(feat => categories.has(feat.category))
				.sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase))
				.map(feat => {
					const lvl = this.constructor._getPrereqLevel(feat);
					const isTooLow = lvl != null && totalLevel < lvl;
					return {
						uid: this._parent.constructor.getUid(feat),
						html: Renderer.get().render(`{@feat ${feat.name}|${feat.source}}`),
						source: feat.source,
						isDisabled: isTooLow,
						title: isTooLow ? `Requires character level ${lvl}` : null,
					};
				});

			return CharBuilderStepBase.getChoiceList({
				title: this.constructor._getChoiceTitle({name: prog.name, count, level: CharBuilderUtil.getProgressionFirstLevel(prog.progression)}),
				count,
				options,
				picks,
				fnIsLocked: uid => this._parent.isLocked(({builder}) => (builder.featChoices?.[key] || []).includes(uid)),
				fnSetPicks: nxt => {
					this._parent.setStateObjKey("featChoices", key, nxt);
					this._parent.doRenderActiveStep();
				},
			});
		});
	}

	static _getFeatureTag (ent) {
		if (ent.__prop === "subclassFeature") return `{@subclassFeature ${ent.name}|${ent.className}|${ent.classSource || ""}|${ent.subclassShortName}|${ent.subclassSource || ""}|${ent.level}|${ent.source}}`;
		return `{@classFeature ${ent.name}|${ent.className}|${ent.classSource || ""}|${ent.level}|${ent.source}}`;
	}

	/** Choices offered within a feature, e.g. a 2024 Cleric's Divine Order. */
	_render_getChoicesFeatureOptions (meta) {
		return this._parent.summary.getFeatureOptionMetas(meta).map(({feature, level, key, count, picks, options}) => {
			return CharBuilderStepBase.getChoiceList({
				title: this.constructor._getChoiceTitle({name: feature.name, count, level}),
				count,
				options: options.map(ent => {
					let html;
					try {
						html = Renderer.get().render(this.constructor._getFeatureTag(ent));
					} catch (e) {
						html = ent.name.qq();
					}
					return {uid: CharBuilderSummary.getFeatureOptionUid(ent), html, source: null};
				}),
				picks,
				fnIsLocked: uid => this._parent.isLocked(({builder}) => (builder.featureOptions?.[key] || []).includes(uid)),
				fnSetPicks: nxt => {
					this._parent.setStateObjKey("featureOptions", key, nxt);
					this._parent.doRenderActiveStep();
				},
			});
		});
	}

	/**
	 * Optional class features (e.g. Tasha's options for 2014 classes, which add to or replace a feature) are only
	 *  gained when ticked here.
	 */
	_render_getChoicesOptionalClassFeatures (meta) {
		const optionals = CharBuilderUtil.getFeatures({...meta, isAllOptional: true}).filter(({isOptional}) => isOptional);
		if (!optionals.length) return [];

		const chosen = this._state.featuresOptional || {};
		const rows = optionals.map(({entity, keyOptional, level}) => {
			const cb = veT`<input type="checkbox" class="ve-mr-2 ve-no-shrink">`;
			cb.checked = !!chosen[keyOptional];
			cb.vee.onn("change", () => {
				this._parent.setStateObjKey("featuresOptional", keyOptional, cb.checked ? true : undefined);
				this._parent.doRenderActiveStep();
			});

			let html;
			try {
				html = Renderer.get().render(this.constructor._getFeatureTag(entity));
			} catch (e) {
				html = (entity._displayName || entity.name).qq();
			}

			const row = veT`<label class="ve-flex-v-center ve-mb-0 ve-charbuilder__choice-row">
				${cb}
				<span class="ve-mr-auto ve-min-w-0">${html} <span class="ve-muted ve-small">(Level ${level})</span></span>
				${entity.source ? `<span class="ve-small ve-ml-2 ve-no-shrink ${Parser.sourceJsonToSourceClassname(entity.source)}" title="${Parser.sourceJsonToFull(entity.source).qq()}">${Parser.sourceJsonToAbv(entity.source)}</span>` : ""}
			</label>`;
			row.querySelectorAll("a[href]").forEach(a => {
				a.target = "_blank";
				a.rel = "noopener noreferrer";
			});
			return row;
		});

		return [veT`<div class="ve-flex-col ve-mb-2 ve-charbuilder__choice">
			<div class="ve-flex-v-center ve-mb-1 ve-charbuilder__choice-head">
				<div class="ve-bold ve-mr-auto">Optional Class Features <span class="ve-small ve-muted">(any number; ask your DM)</span></div>
			</div>
			${rows}
		</div>`];
	}

	// endregion

	/* -------------------------------------------- */

	_render_classDetails ({wrpDetails, meta}) {
		const {cls, sc, level} = meta;

		// Proficiencies and expertise from the class (and its features, and any feats it grants)
		const wrpProfs = CharBuilderProfUi.render({
			ui: this._parent,
			fnFilter: src => src.group === CharBuilderSummary.PROF_GROUP_CLASS && src.classIx === meta.ix,
			fnRerender: () => this._parent.doRenderActiveStep(),
		});

		// Choices (e.g. fighting styles); the features themselves are listed in the Overview
		const elesChoices = [
			...this._render_getChoicesFeatureOptions(meta),
			...this._render_getChoicesOptFeatures(meta),
			...this._render_getChoicesFeats(meta),
			...this._render_getChoicesOptionalClassFeatures(meta),
		];

		// Nothing to choose for this class (e.g. a multiclass, which gains fewer proficiencies); no section
		if (!wrpProfs && !elesChoices.length) return;

		const wrp = veT`<div class="ve-flex-col ve-mt-3"></div>`;
		CharBuilderStepBase.getSectionHeader(`${cls.name}${sc ? ` (${sc.name})` : ""} \u2014 Level ${level}`).vee.appendTo(wrp);
		if (wrpProfs) wrpProfs.vee.appendTo(wrp);
		elesChoices.forEach(ele => ele.vee.appendTo(wrp));
		wrp.vee.appendTo(wrpDetails);
	}
}
