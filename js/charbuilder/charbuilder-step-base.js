import {CHARBUILDER_STATUS_NONE} from "./charbuilder-consts.js";

export class CharBuilderStepBase {
	/** If the step should be rendered once and kept, rather than re-rendered each time it is shown. */
	isPersistent = false;
	isRendered = false;

	constructor ({parent}) {
		this._parent = parent;
	}

	get _state () { return this._parent.state; }

	/** @abstract */
	render (wrp) { throw new Error("Unimplemented!"); }

	getStatus () { return {status: CHARBUILDER_STATUS_NONE}; }

	/* -------------------------------------------- */

	static getHeader (title, description) {
		return veT`<div class="ve-flex-col ve-mb-2">
			<h3 class="ve-my-1 ve-charbuilder__step-title">${title}</h3>
			${description ? `<div class="ve-muted ve-italic ve-small">${description}</div>` : ""}
		</div>`;
	}

	/**
	 * A list of options to tick, e.g. Fighting Styles.
	 * @param title
	 * @param count The number of options to choose.
	 * @param options Array of `{uid, html, source, isDisabled?, title?, htmlPost?}`; `htmlPost` follows the name (e.g. a
	 *   mark for an option the character already has).
	 * @param picks The UIDs chosen.
	 * @param fnIsLocked `(uid) => boolean`; whether a pick was made before the character was opened.
	 * @param fnSetPicks Called with the new UIDs.
	 * @param [btnFilter]
	 */
	static getChoiceList ({title, count, options, picks, fnIsLocked, fnSetPicks, btnFilter = null}) {
		const isFull = picks.length >= count;

		const rows = options.map(opt => {
			const isChecked = picks.includes(opt.uid);
			const isLocked = isChecked && fnIsLocked(opt.uid);

			const cb = veT`<input type="checkbox" class="ve-mr-2 ve-no-shrink">`;
			cb.checked = isChecked;
			// With one option to choose, ticking another swaps it in (unless the current one is locked)
			const isSwap = count === 1 && !isChecked && picks.length === 1 && !fnIsLocked(picks[0]);
			cb.disabled = isLocked || (!isChecked && ((isFull && !isSwap) || opt.isDisabled));

			cb.vee.onn("change", () => {
				if (cb.checked) {
					fnSetPicks(isSwap ? [opt.uid] : [...picks, opt.uid].slice(0, count));
					return;
				}
				fnSetPicks(picks.filter(uid => uid !== opt.uid));
			});

			const row = veT`<label class="ve-flex-v-center ve-mb-0 ve-charbuilder__choice-row ${cb.disabled && !isChecked ? "ve-charbuilder__choice-row--disabled" : ""}" ${opt.title ? `title="${opt.title.qq()}"` : ""}>
				${cb}
				<span class="ve-mr-auto ve-min-w-0">${opt.html}${opt.htmlPost || ""}</span>
				${opt.source ? `<span class="ve-small ve-ml-2 ve-no-shrink ${Parser.sourceJsonToSourceClassname(opt.source)}" title="${Parser.sourceJsonToFull(opt.source).qq()}">${Parser.sourceJsonToAbv(opt.source)}</span>` : ""}
			</label>`;
			if (isLocked) this.doApplyLock(row, true);
			// Names are links to the option's page; open them in a new tab, rather than leaving the builder
			row.querySelectorAll("a[href]").forEach(a => {
				a.target = "_blank";
				a.rel = "noopener noreferrer";
			});
			return row;
		});

		const clsCount = picks.length >= count ? "ve-charbuilder__icn-complete" : "ve-charbuilder__icn-incomplete";

		return veT`<div class="ve-flex-col ve-mb-2 ve-charbuilder__choice">
			<div class="ve-flex-v-center ve-mb-1 ve-charbuilder__choice-head">
				<div class="ve-bold ve-mr-auto">${title} <span class="ve-small ${clsCount}">(${picks.length}/${count})</span></div>
				${btnFilter}
			</div>
			<div class="ve-flex-col ve-charbuilder__choice-list">
				${rows.length ? rows : `<div class="ve-muted ve-italic ve-small ve-p-1">No options available.</div>`}
			</div>
		</div>`;
	}

	static getSectionHeader (title, {htmlRight = ""} = {}) {
		return veT`<div class="ve-flex-v-center ve-mt-3 ve-mb-1 ve-charbuilder__section-head">
			<h4 class="ve-my-0">${title}</h4>
			${htmlRight}
		</div>`;
	}

	static getSourceSuffix (ent) {
		if (!ent?.source) return "";
		return ` [${Parser.sourceJsonToAbv(ent.source)}]`;
	}

	static getEntityDisplayName (ent) {
		if (!ent) return "(None)";
		return `${ent.name}${this.getSourceSuffix(ent)}`;
	}

	static sortEntities (a, b) {
		return SortUtil.ascSortLower(a.name, b.name) || SortUtil.ascSortLower(Parser.sourceJsonToAbv(a.source), Parser.sourceJsonToAbv(b.source));
	}

	/**
	 * Render a collapsible block for an entity (feature, trait, feat).
	 * @param title Display title (HTML).
	 * @param fnGetEntries Function returning the entity/entries to render on expansion.
	 * @param [htmlMeta] Additional HTML to show on the right of the title.
	 */
	/**
	 * @param opts
	 * @param [opts.htmlMeta] A label shown on the right.
	 * @param [opts.metaParts] Instead, labels (HTML) shown between the title and an (initially empty) area on the right
	 *  (`.ve-charbuilder__collapsible-end`, e.g. for pips); some may be hidden to fit (see the character sheet).
	 */
	static getCollapsible ({title, fnGetEntries, htmlMeta = "", metaParts = null, isOpen = false}) {
		const wrpBody = veT`<div class="ve-charbuilder__collapsible-body ve-px-2 ve-pb-1"></div>`.vee.hide();
		let isRendered = false;
		let isExpanded = false;

		const htmlMetaFull = metaParts
			? `<div class="ve-small ve-muted ve-charbuilder__collapsible-meta" title="${metaParts.map(it => Renderer.stripTags(it.replace(/<[^>]+>/g, ""))).join(" \u2022 ").qq()}">${metaParts.map(it => `<span class="ve-charbuilder__collapsible-meta-part">${it}</span>`).join("")}</div>
				<div class="ve-charbuilder__collapsible-end"></div>`
			: `<div class="ve-small ve-muted ve-ml-2">${htmlMeta}</div>`;

		const icn = veT`<span class="glyphicon glyphicon-chevron-right ve-charbuilder__collapsible-icn ve-mr-1"></span>`;
		const head = veT`<div class="ve-flex-v-center ve-clickable ve-charbuilder__collapsible-head ve-py-1 ve-px-1">
			${icn}
			<div class="ve-bold ve-charbuilder__collapsible-title ${metaParts ? "" : "ve-mr-auto"}">${title}</div>
			${htmlMetaFull}
		</div>`;

		const doToggle = (nxt) => {
			isExpanded = nxt ?? !isExpanded;
			if (isExpanded && !isRendered) {
				isRendered = true;
				const toRender = fnGetEntries();
				wrpBody.vee.html(Renderer.get().setFirstSection(true).render({type: "entries", entries: toRender instanceof Array ? toRender : [toRender]}));
			}
			wrpBody.vee.toggle(isExpanded);
			icn.vee.toggleClass("glyphicon-chevron-right", !isExpanded).vee.toggleClass("glyphicon-chevron-down", isExpanded);
		};

		head.vee.onn("click", evt => {
			// Allow links within the title to be clicked
			if (evt.target.closest("a")) return;
			doToggle();
		});

		if (isOpen) doToggle(true);

		return veT`<div class="ve-flex-col ve-charbuilder__collapsible">${head}${wrpBody}</div>`;
	}

	/**
	 * Build a searchable 5etools-style dropdown from a list of values.
	 * @param opts
	 * @param opts.values Values to choose from.
	 * @param [opts.value] The current value.
	 * @param [opts.fnDisplay] Function `(value, index) => string`.
	 * @param [opts.isAllowNull] If "none" can be chosen.
	 * @param [opts.nullDisplay] Display text for "none".
	 * @param opts.fnChange Called with the chosen value (or `null`).
	 * @param [opts.clazz] Additional classes for the dropdown.
	 * @param [opts.isDisabled]
	 */
	/**
	 * Build a 5etools searchable dropdown over a list of values.
	 * @param values
	 * @param [value] The currently-selected value.
	 * @param [fnDisplay]
	 * @param [isAllowNull]
	 * @param [nullDisplay]
	 * @param fnChange Called with the newly-selected value (or `null`).
	 * @param [clazz]
	 * @param [isDisabled]
	 * @param [filter] Filter options, which restrict the dropdown to the values matching a modal filter's filter box,
	 * and add a "Filter" button which opens the full filter/search modal.
	 * @param filter.modalFilter
	 * @param [filter.title] Name of the thing being chosen, for the button's tooltip.
	 * @param [filter.fnIsVisible] `(filterValues, value) => boolean`; defaults to the page filter's `toDisplay`.
	 * @param [filter.filterExpression] Filter expression applied when the modal is opened.
	 * @param [filter.pFnSelect] Custom handler for the "Filter" button, replacing the default.
	 */
	static getSelSearchable ({values, value = null, fnDisplay, isAllowNull = true, nullDisplay = "\u2014", fnChange, clazz = "", isDisabled = false, isLocked = false, filter = null}) {
		this.doInitSelCloseOnSelect();
		if (isLocked) isDisabled = true;

		const ixCur = values.indexOf(value);
		const comp = BaseComponent.fromObject({ix: ~ixCur ? ixCur : (isAllowNull ? null : 0)}, "*");

		const {wrp, setFnFilter} = ComponentUiUtil.getSelSearchable(comp, "ix", {
			values: values.map((_, i) => i),
			isAllowNull,
			fnDisplay: ix => fnDisplay ? fnDisplay(values[ix], ix) : `${values[ix]}`,
			displayNullAs: nullDisplay,
			isDisabled,
			asMeta: true,
		});
		wrp.classList.add("ve-charbuilder__sel-searchable", ...clazz.split(/\s+/).filter(Boolean));
		if (isLocked) this.doApplyLock(wrp, true);

		comp._addHookBase("ix", () => fnChange(comp._state.ix == null ? null : values[comp._state.ix]));

		if (!filter?.modalFilter) return wrp;

		return this._getSelSearchable_withFilter({values, comp, wrp, setFnFilter, isDisabled, filter});
	}

	static _getSelSearchable_withFilter ({values, comp, wrp, setFnFilter, isDisabled, filter}) {
		const {modalFilter, title = "", filterExpression = null, pFnSelect = null, isHideButton = false} = filter;
		const fnIsVisible = filter.fnIsVisible || ((f, v) => modalFilter.pageFilter.toDisplay(f, v));
		const filterBox = modalFilter.pageFilter.filterBox;

		const btnFilter = veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-charbuilder__btn-sel-filter"><span class="glyphicon glyphicon-filter"></span> Filter</button>`
			.vee.onn("click", async () => {
				if (pFnSelect) return pFnSelect();

				const [selected] = await modalFilter.pGetUserSelection({filterExpression}) || [];
				if (!selected) return;

				const ent = modalFilter.allData?.[selected.ix];
				const ix = values.findIndex(v => v === ent || (v?.name === selected.name && v?.source === (selected.values?.sourceJson ?? ent?.source)));
				if (!~ix) return JqueryUtil.doToast({type: "warning", content: `"${selected.name}" is not an available option here.`});
				comp._state.ix = ix;
			});
		if (isDisabled) btnFilter.vee.attr("disabled", true);

		// Restrict the dropdown to the values matching the filter box; keep the current value visible regardless
		const titleBtn = `Filter for ${title ? `a ${title}` : "an option"}`;
		const doApplyFilter = () => {
			const f = filterBox.getValues();
			const isVisibles = values.map(v => {
				try {
					return fnIsVisible(f, v);
				} catch (e) {
					return true;
				}
			});
			setFnFilter(ix => ix == null || ix === comp._state.ix || isVisibles[ix]);

			const cntHidden = isVisibles.filter(it => !it).length;
			btnFilter.vee.attr("title", cntHidden ? `${titleBtn} (${cntHidden} option${cntHidden === 1 ? " is" : "s are"} hidden by the current filter)` : titleBtn);
		};

		let wrpOuter = null;
		if (filterBox) {
			const evtName = `${FILTER_BOX_EVNT_VALCHANGE}.charbuilderSel${this._selFilterId++}`;
			const hkFilter = () => {
				// Stop listening once this dropdown has been removed from the page
				if (wrpOuter && !wrpOuter.isConnected) return filterBox.off(evtName);
				doApplyFilter();
			};
			filterBox.on(evtName, hkFilter);
			doApplyFilter();
		}

		// The dropdown is filtered, but its "Filter" button lives elsewhere (e.g. shared by a class and subclass)
		if (isHideButton) {
			wrpOuter = wrp;
			return wrp;
		}

		wrpOuter = veT`<div class="ve-flex-v-center ve-charbuilder__sel-filter-wrp">${wrp}${btnFilter}</div>`;
		return wrpOuter;
	}

	static LOCK_TITLE = "Chosen before. Use \"Force Edit\" (in the top bar) to change it.";

	/** Mark an element as locked (a choice made before the character was opened in the builder), or unlock it. */
	static doApplyLock (ele, isLocked) {
		if (!ele) return ele;
		ele.inert = !!isLocked;
		ele.classList.toggle("ve-charbuilder--locked", !!isLocked);
		if (isLocked) ele.title = this.LOCK_TITLE;
		else if (ele.title === this.LOCK_TITLE) ele.removeAttribute("title");
		return ele;
	}

	/** A standalone "Filter" button, e.g. one shared by a class and a subclass dropdown. */
	static getBtnFilter ({title, pFnSelect, isDisabled = false}) {
		const btn = veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-charbuilder__btn-sel-filter" title="${title.qq()}"><span class="glyphicon glyphicon-filter"></span> Filter</button>`
			.vee.onn("click", () => pFnSelect());
		if (isDisabled) btn.vee.attr("disabled", true);
		return btn;
	}

	/** Filter options for a class dropdown, where the "Filter" button can also pick a subclass. */
	static getClassFilter ({ui, classes, cls = null, sc = null, fnSelect}) {
		const modalFilter = ui.modalFilterClasses;
		return {
			modalFilter,
			title: "class",
			pFnSelect: async () => {
				// With a class chosen, show only it and its subclasses (to change the class, use the class dropdown); the
				//  class is shown even if the filters would hide it
				const res = cls
					? await modalFilter.pGetUserSelection({selectedClass: cls, selectedSubclass: sc, isForceShowSelectedClass: true})
					: await modalFilter.pGetUserSelection();
				if (!res?.class) return;
				const nxtCls = classes.find(it => it.name === res.class.name && it.source === res.class.source);
				if (!nxtCls) return JqueryUtil.doToast({type: "warning", content: `"${res.class.name}" is not an available option here.`});
				const nxtSc = res.subclass
					? (nxtCls.subclasses || []).find(it => it.name === res.subclass.name && it.source === res.subclass.source)
					: null;
				fnSelect({cls: nxtCls, sc: nxtSc || null});
			},
		};
	}

	/** Filter options for a subclass dropdown. */
	static getSubclassFilter ({ui, cls, subclasses, sc = null, fnSelect}) {
		const modalFilter = ui.modalFilterClasses;
		return {
			modalFilter,
			title: (cls.subclassTitle || "subclass").toLowerCase(),
			fnIsVisible: (f, v) => modalFilter.pageFilter.isSubclassVisible(f, cls, v),
			pFnSelect: async () => {
				const res = await modalFilter.pGetUserSelection({selectedClass: cls, selectedSubclass: sc, isClassDisabled: true, isForceShowSelectedClass: true});
				if (!res?.subclass) return;
				const nxt = subclasses.find(it => it.name === res.subclass.name && it.source === res.subclass.source);
				if (nxt) fnSelect(nxt);
			},
		};
	}

	/** Filter options for an optional feature (e.g. fighting style, invocation) dropdown. */
	static getOptFeatureFilter ({ui, featureTypes, title}) {
		const modalFilter = ui.modalFilterOptionalFeatures;
		return {
			modalFilter,
			// The dropdown is already limited to the relevant feature types; ignore the (shared) "Feature Type" filter
			fnIsVisible: (f, v) => modalFilter.pageFilter.toDisplay({...f, _filtersActive: {...f._filtersActive, "Feature Type": false}}, v),
			title: title.toLowerCase(),
			filterExpression: featureTypes?.length ? `feature type=${featureTypes.join(";")}` : null,
		};
	}

	static _selFilterId = 0;

	static _isInitSelCloseOnSelect = false;

	/**
	 * Searchable dropdowns show their options while focused *or hovered*. After picking an option, a lingering hover
	 * (a mouse which has not moved, or a "sticky" hover on touch screens) could keep the options open. Force them
	 * closed until the dropdown is next focused.
	 */
	static doInitSelCloseOnSelect () {
		if (this._isInitSelCloseOnSelect) return;
		this._isInitSelCloseOnSelect = true;

		const clsClosed = "ve-ui-sel2__wrp--closed";
		const doClose = target => target?.closest?.(".ve-ui-sel2__wrp")?.classList.add(clsClosed);

		document.addEventListener("click", evt => {
			if (evt.target?.closest?.(".ve-ui-sel2__disp-option")) doClose(evt.target);
		}, true);
		document.addEventListener("keydown", evt => {
			if (evt.key !== "Enter" && evt.key !== "Tab" && evt.key !== "Escape") return;
			if (evt.target?.closest?.(".ve-ui-sel2__disp-option, .ve-ui-sel2__ipt-search")) doClose(evt.target);
		}, true);

		const doOpen = evt => {
			const wrp = evt.target?.closest?.(".ve-ui-sel2__wrp");
			if (!wrp || !wrp.classList.contains(clsClosed)) return;
			if (evt.type === "focusin" && !evt.target.classList.contains("ve-ui-sel2__ipt-search")) return;
			wrp.classList.remove(clsClosed);
		};
		document.addEventListener("focusin", doOpen, true);
		document.addEventListener("pointerdown", doOpen, true);
		document.addEventListener("input", doOpen, true);
	}

	/** Build a searchable dropdown (with the same signature as `getSelect`). */
	static getSelect (opts) {
		return this.getSelSearchable(opts);
	}

	/** Build a native `<select>` from a list of values. */
	static getSelectNative ({values, fnDisplay, value, isAllowNull = true, nullDisplay = "\u2014", fnChange, clazz = ""}) {
		const sel = veT`<select class="ve-form-control ve-input-xs ${clazz}"></select>`;
		if (isAllowNull) veE({tag: "option", value: "-1", txt: nullDisplay}).vee.appendTo(sel);
		values.forEach((v, i) => veE({tag: "option", value: `${i}`, txt: fnDisplay ? fnDisplay(v, i) : `${v}`}).vee.appendTo(sel));

		const ixSel = values.indexOf(value);
		sel.vee.val(`${~ixSel ? ixSel : isAllowNull ? -1 : 0}`);

		sel.vee.onn("change", () => {
			const ix = Number(sel.vee.val());
			fnChange(~ix ? values[ix] : null);
		});

		return sel;
	}
}
