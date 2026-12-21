import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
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

		const missingOptFeature = metas.find(meta => this._getOptFeatureMetas(meta).some(({uids, count}) => uids.filter(Boolean).length < count));
		if (missingOptFeature) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: `Choose class options for your ${missingOptFeature.cls.name}.`};

		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	_getAvailableClasses () {
		return this._parent.classes
			.filter(cls => !cls.isSidekick)
			.sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase));
	}

	_setClasses (nxt) {
		this._state.classes = nxt;
		this._parent.doRenderActiveStep();
	}

	_updateClassMeta (ix, toAssign) {
		const nxt = MiscUtil.copyFast(this._state.classes);
		Object.assign(nxt[ix], toAssign);
		this._setClasses(nxt);
	}

	render (wrp) {
		const metasRaw = this._state.classes || [];
		const totalLevel = this._parent.getTotalLevel();

		const wrpRows = veT`<div class="ve-flex-col"></div>`;

		if (!metasRaw.length) {
			veT`<div class="ve-flex-col ve-mb-2">
				<div class="ve-mb-2">Begin by choosing your character's class. Your class determines your hit points, proficiencies, and many of your character's abilities.</div>
			</div>`.vee.appendTo(wrpRows);
			this._render_classRow({wrpRows, ix: 0, meta: null, totalLevel});
		} else {
			metasRaw.forEach((meta, ix) => this._render_classRow({wrpRows, ix, meta, totalLevel}));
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

	_render_classRow ({wrpRows, ix, meta, totalLevel}) {
		const classes = this._getAvailableClasses();
		const cls = meta ? this._parent.getClassByHash(meta.classHash) : null;

		const doSetClass = ({cls: nxtCls, sc: nxtSc}) => {
			const classHash = nxtCls ? this._parent.constructor.getClassHash(nxtCls) : null;
			const scKey = nxtSc ? this._parent.constructor.getSubclassKey(nxtSc) : null;
			const level = meta?.level || 1;

			if (!this._state.classes?.length) return this._setClasses([{id: CryptUtil.uid(), classHash, scKey, level}]);
			this._updateClassMeta(ix, {classHash, scKey, level});
		};

		const sc = cls ? this._parent.getSubclassByKey(cls, meta.scKey) : null;

		// A class (and its level) or subclass which the character had when opened can only be changed with "Force Edit"
		const isRowLocked = !!meta && this._parent.isLocked(({builder}) => (builder.classes || []).some(it => it.id === meta.id && it.classHash));
		const isScLocked = !!meta && this._parent.isLocked(({builder}) => (builder.classes || []).some(it => it.id === meta.id && it.scKey));
		const subclassesForFilter = cls ? [...(cls.subclasses || [])] : [];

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
					subclasses: subclassesForFilter,
					sc,
					fnSelect: nxtSc => this._updateClassMeta(ix, {scKey: this._parent.constructor.getSubclassKey(nxtSc)}),
				}).pFnSelect,
				isDisabled: isScLocked || !subclassesForFilter.length,
			})
			: CharBuilderStepBase.getBtnFilter({
				title: `Filter for a class${cls?.subclassTitle ? ` and ${cls.subclassTitle.toLowerCase()}` : " and subclass"}`,
				pFnSelect: filterClass.pFnSelect,
			});
		if (isRowLocked && isScLocked) CharBuilderStepBase.doApplyLock(btnFilter, true);

		const selClass = CharBuilderStepBase.getSelSearchable({
			values: classes,
			value: cls,
			fnDisplay: it => CharBuilderStepBase.getEntityDisplayName(it),
			nullDisplay: "Select a class\u2026",
			clazz: "ve-charbuilder__sel-class",
			fnChange: nxtCls => doSetClass({cls: nxtCls, sc: null}),
			filter: {...filterClass, isHideButton: true},
			isLocked: isRowLocked,
		});

		const maxLevel = meta ? CharBuilderUtil.MAX_LEVEL - (totalLevel - (meta.level || 1)) : CharBuilderUtil.MAX_LEVEL;
		const selLevel = CharBuilderStepBase.getSelSearchable({
			values: [...new Array(Math.max(1, maxLevel))].map((_, i) => i + 1),
			value: meta?.level || 1,
			isAllowNull: false,
			fnDisplay: it => `Level ${it}`,
			clazz: "ve-charbuilder__sel-level",
			fnChange: level => {
				if (!this._state.classes?.length) return;
				this._updateClassMeta(ix, {level});
			},
			isDisabled: !meta,
			isLocked: isRowLocked,
		});

		let selSubclass = null;
		if (cls) {
			const lvlSubclass = CharBuilderUtil.getSubclassLevel(cls);
			const subclasses = [...(cls.subclasses || [])].sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase));

			// A subclass may be picked ahead of the level which grants it; its features apply from that level
			if (subclasses.length && lvlSubclass != null) {
				selSubclass = CharBuilderStepBase.getSelSearchable({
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
				});
			}
		}

		const btnRemove = ix === 0 || isRowLocked ? null : veT`<button class="ve-btn ve-btn-danger ve-btn-xs ve-ml-2" title="Remove Class"><span class="glyphicon glyphicon-trash"></span></button>`
			.vee.onn("click", () => {
				const nxt = MiscUtil.copyFast(this._state.classes);
				nxt.splice(ix, 1);
				this._setClasses(nxt);
			});

		const btnView = !cls ? null : veT`<a class="ve-btn ve-btn-default ve-btn-xs ve-ml-2" title="View Class" target="_blank" href="${UrlUtil.PG_CLASSES}#${this._parent.constructor.getClassHash(cls)}"><span class="glyphicon glyphicon-new-window"></span></a>`;

		const htmlInfo = cls ? this._getClassInfoHtml({cls, ix}) : "";

		veT`<div class="ve-flex-col ve-charbuilder__class-row ve-mb-2 ve-p-2">
			<div class="ve-flex-v-center ve-flex-wrap ve-charbuilder__row-controls">
				<div class="ve-bold ve-mr-2 ve-no-wrap">${ix === 0 ? "Starting Class" : "Multiclass"}</div>
				${selSubclass ? selClass : ""}
				<div class="ve-flex-v-center ve-ml-2 ve-charbuilder__sel-filter-wrp ve-charbuilder__sel-filter-wrp--class">${selSubclass || selClass}${btnFilter}</div>
				<div class="ve-ml-2">${selLevel}</div>
				${btnView}
				${btnRemove}
			</div>
			${htmlInfo ? `<div class="ve-small ve-mt-1">${htmlInfo}</div>` : ""}
		</div>`.vee.appendTo(wrpRows);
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

	_getOptFeatureKey (meta, prog) {
		return `${this._parent.constructor.getClassHash(meta.cls)}__${prog._isSubclass ? "sc__" : ""}${prog.name}`.toLowerCase();
	}

	_getOptFeatureMetas (meta) {
		return CharBuilderUtil.getOptionalFeatureProgressions(meta)
			.map(prog => {
				const key = this._getOptFeatureKey(meta, prog);
				return {prog, key, count: prog.count, uids: (this._state.optFeatures?.[key] || []).slice(0, prog.count)};
			});
	}

	_render_classDetails ({wrpDetails, meta}) {
		const {cls, sc, level} = meta;

		const wrp = veT`<div class="ve-flex-col ve-mt-3"></div>`;
		CharBuilderStepBase.getSectionHeader(`${cls.name}${sc ? ` (${sc.name})` : ""} \u2014 Level ${level}`).vee.appendTo(wrp);

		// region Optional features (e.g. fighting styles)
		this._getOptFeatureMetas(meta).forEach(({prog, key, count, uids}) => {
			const options = this._parent.optionalfeatures
				.filter(of => (of.featureType || []).some(ft => prog.featureType.includes(ft)))
				.sort(CharBuilderStepBase.sortEntities.bind(CharBuilderStepBase));

			const sels = [...new Array(count)].map((_, ixSel) => {
				const cur = this._parent.getOptionalfeatureByUid(uids[ixSel]);
				const isLocked = this._parent.isLocked(({builder}) => builder.optFeatures?.[key]?.[ixSel] != null);
				return CharBuilderStepBase.getSelSearchable({
					isLocked,
					values: options,
					value: cur,
					fnDisplay: it => {
						const prereqLevel = it.prerequisite?.find(p => p.level)?.level;
						const lvl = typeof prereqLevel === "object" ? prereqLevel.level : prereqLevel;
						return `${CharBuilderStepBase.getEntityDisplayName(it)}${lvl ? ` (Level ${lvl}+)` : ""}`;
					},
					nullDisplay: `Choose ${prog.name}\u2026`,
					clazz: "ve-charbuilder__sel-optfeature ve-mb-1 ve-mr-2",
					fnChange: of => {
						const nxt = [...(this._state.optFeatures?.[key] || [])];
						while (nxt.length < count) nxt.push(null);
						nxt[ixSel] = of ? this._parent.constructor.getUid(of) : null;
						this._parent.setStateObjKey("optFeatures", key, nxt);
						this._parent.doRenderActiveStep();
					},
					filter: CharBuilderStepBase.getOptFeatureFilter({ui: this._parent, featureTypes: prog.featureType, title: prog.name}),
				});
			});

			const chosen = uids.map(uid => this._parent.getOptionalfeatureByUid(uid)).filter(Boolean);

			const eleChosen = chosen.map(of => CharBuilderStepBase.getCollapsible({
				title: Renderer.get().render(`{@optfeature ${of.name}|${of.source}}`),
				fnGetEntries: () => of.entries || [],
			}));

			veT`<div class="ve-flex-col ve-mb-2">
				<div class="ve-bold ve-mb-1">${prog.name} <span class="ve-muted ve-small">(${chosen.length}/${count})</span></div>
				<div class="ve-flex ve-flex-wrap">${sels}</div>
				<div class="ve-flex-col">${eleChosen}</div>
			</div>`.vee.appendTo(wrp);
		});
		// endregion

		// region Features
		const features = CharBuilderUtil.getFeatures(meta)
			.filter(({entity}) => !entity.gainSubclassFeature || !sc);

		const wrpFeatures = veT`<div class="ve-flex-col ve-charbuilder__features"></div>`;
		features.forEach(({level: lvl, entity, isSubclass, isOptional}) => {
			CharBuilderStepBase.getCollapsible({
				title: `${entity._displayName || entity.name}${isOptional ? ` <span class="ve-muted ve-small ve-italic">(optional)</span>` : ""}`,
				htmlMeta: `${isSubclass ? `${sc.shortName || sc.name} \u2022 ` : ""}Level ${lvl}`,
				fnGetEntries: () => entity.entries || [],
			}).vee.appendTo(wrpFeatures);
		});

		veT`<div class="ve-flex-col">
			<div class="ve-bold ve-mb-1">Features</div>
			${wrpFeatures}
		</div>`.vee.appendTo(wrp);
		// endregion

		wrp.vee.appendTo(wrpDetails);
	}
}
