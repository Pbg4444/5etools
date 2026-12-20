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
	static getCollapsible ({title, fnGetEntries, htmlMeta = "", isOpen = false}) {
		const wrpBody = veT`<div class="ve-charbuilder__collapsible-body ve-px-2 ve-pb-1"></div>`.vee.hide();
		let isRendered = false;
		let isExpanded = false;

		const icn = veT`<span class="glyphicon glyphicon-chevron-right ve-charbuilder__collapsible-icn ve-mr-1"></span>`;
		const head = veT`<div class="ve-flex-v-center ve-clickable ve-charbuilder__collapsible-head ve-py-1 ve-px-1">
			${icn}
			<div class="ve-bold ve-mr-auto">${title}</div>
			<div class="ve-small ve-muted ve-ml-2">${htmlMeta}</div>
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
	static getSelSearchable ({values, value = null, fnDisplay, isAllowNull = true, nullDisplay = "\u2014", fnChange, clazz = "", isDisabled = false}) {
		const ixCur = values.indexOf(value);
		const comp = BaseComponent.fromObject({ix: ~ixCur ? ixCur : (isAllowNull ? null : 0)}, "*");

		const wrp = ComponentUiUtil.getSelSearchable(comp, "ix", {
			values: values.map((_, i) => i),
			isAllowNull,
			fnDisplay: ix => fnDisplay ? fnDisplay(values[ix], ix) : `${values[ix]}`,
			displayNullAs: nullDisplay,
			isDisabled,
		});
		wrp.classList.add("ve-charbuilder__sel-searchable", ...clazz.split(/\s+/).filter(Boolean));

		comp._addHookBase("ix", () => fnChange(comp._state.ix == null ? null : values[comp._state.ix]));

		return wrp;
	}

	/** Build a `<select>` from a list of values. */
	static getSelect ({values, fnDisplay, value, isAllowNull = true, nullDisplay = "\u2014", fnChange, clazz = ""}) {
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
