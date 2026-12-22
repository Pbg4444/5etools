import {CharBuilderTransfer} from "./charbuilder-transfer.js";
import {CharBuilderIcon} from "./charbuilder-icon.js";
import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CharBuilderSummary} from "./charbuilder-summary.js";
import {CharBuilderResources} from "./charbuilder-resources.js";
import {CharBuilderAttacks} from "./charbuilder-attacks.js";
import {CharBuilderEffects} from "./charbuilder-effects.js";
import {CharBuilderItemEffects} from "./charbuilder-item-effects.js";
import {CharSheetCasting} from "./charsheet-casting.js";
import {CharSheetCounters} from "./charsheet-counters.js";
import {CharSheetCreatures} from "./charsheet-creatures.js";
import {CharSheetEffects} from "./charsheet-effects.js";
import {CharSheetFeatureChoices} from "./charsheet-feature-choices.js";
import {CharSheetRolls} from "./charsheet-rolls.js";
import {NoteBox} from "../dmscreen/panels/dmscreen-panelapp-notebox.js";
import {CHARBUILDER_STEP_CLASS, CHARBUILDER_STEP_SPELLS} from "./charbuilder-consts.js";

/**
 * An editable, tabbed character sheet for a character made with the Character Builder.
 *
 * All changes are written straight to the character's state; the page saves them automatically.
 */
export class CharSheetUi {
	static TAB_SKILLS = "skills";
	static TAB_ACTIONS = "actions";
	static TAB_SPELLS = "spells";
	static TAB_INVENTORY = "inventory";
	static TAB_CREATURES = "creatures";
	static TAB_FEATURES = "features";
	static TAB_BACKGROUND = "background";
	static TAB_NOTES = "notes";

	static _TABS = [
		// Shown on small screens only, where the side columns are hidden
		{id: CharSheetUi.TAB_SKILLS, name: "Skills", icon: "fa-list-check", isMobileOnly: true},
		{id: CharSheetUi.TAB_ACTIONS, name: "Actions", icon: "fa-swords"},
		{id: CharSheetUi.TAB_SPELLS, name: "Spells", icon: "fa-book-sparkles"},
		{id: CharSheetUi.TAB_INVENTORY, name: "Inventory", icon: "fa-sack"},
		// Only shown if there is something for it; its name depends on what
		{id: CharSheetUi.TAB_CREATURES, name: null, icon: "fa-paw"},
		{id: CharSheetUi.TAB_FEATURES, name: "Features & Traits", icon: "fa-star"},
		{id: CharSheetUi.TAB_BACKGROUND, name: "Biography", icon: "fa-feather"},
		{id: CharSheetUi.TAB_NOTES, name: "Notes", icon: "fa-note-sticky"},
	];

	static _MEDIA_MOBILE = "(max-width: 768px)";

	static _COMBAT_ACTIONS = ["Attack", "Dash", "Disengage", "Dodge", "Help", "Hide", "Ready", "Search", "Use an Object"];
	static _COMBAT_ACTIONS_ONE = ["Attack", "Dash", "Disengage", "Dodge", "Help", "Hide", "Influence", "Magic", "Ready", "Search", "Study", "Utilize"];

	/**
	 * @param opts
	 * @param opts.ui The `CharBuilderUi` holding the character.
	 * @param opts.isEdit If the sheet should start in edit mode.
	 * @param opts.fnOnEditModeChange Called with the new edit mode, when it changes.
	 * @param opts.pFnOpenBuilder Called with a builder step ID, to open the character in the builder.
	 * @param opts.pFnDelete Called to delete the character.
	 * @param [opts.history] The character's `CharBuilderHistory`, for undo/redo buttons.
	 * @param [opts.homeUrl] The page listing all characters, for a "Characters" button.
	 */
	constructor ({ui, isEdit = false, fnOnEditModeChange, pFnOpenBuilder, pFnDelete, history = null, homeUrl = null}) {
		this._ui = ui;
		this._isEdit = isEdit;
		this._fnOnEditModeChange = fnOnEditModeChange;
		this._pFnOpenBuilder = pFnOpenBuilder;
		this._pFnDelete = pFnDelete;
		this._history = history;
		this._homeUrl = homeUrl;

		this._effects = new CharSheetEffects({ui});
		this._casting = new CharSheetCasting({ui, effects: this._effects});
		this._counters = new CharSheetCounters({ui, fnRender: () => this.doRender()});
		this._creatures = new CharSheetCreatures({ui, fnGetPips: res => this._render_getResourcePips(res), fnRender: () => this.doRender()});

		this._mediaMobile = window.matchMedia(this.constructor._MEDIA_MOBILE);
		this._tab = this._mediaMobile.matches ? this.constructor.TAB_SKILLS : this.constructor.TAB_ACTIONS;

		this._wrpScroll = null;
		this._wrpSheet = null;

		this._isSilent = false;
		this._isRenderPending = false;
		this._doRenderDebounced = MiscUtil.debounce(() => this.doRender(), 30);
	}

	get isEdit () { return this._isEdit; }

	/** Set the edit mode, e.g. when the sheet is opened; render the sheet afterwards. */
	setIsEdit (isEdit) { this._isEdit = !!isEdit; }

	get _state () { return this._ui.state; }

	/* -------------------------------------------- */

	// region State helpers

	/** Change state without re-rendering the sheet (e.g. while the user is typing); the change is still saved. */
	_setSilent (prop, val) {
		this._isSilent = true;
		try {
			this._state[prop] = val;
		} finally {
			this._isSilent = false;
		}
	}

	_setItemState (key, toAssign) {
		const cur = this._state.itemState?.[key] || {};
		const nxt = {...cur, ...toAssign};
		Object.keys(nxt).filter(k => nxt[k] === undefined).forEach(k => delete nxt[k]);
		this._ui.setStateObjKey("itemState", key, Object.keys(nxt).length ? nxt : undefined);
	}

	_setHpCurrent (current, hpMax) {
		const clamped = Math.max(0, Math.min(hpMax, Math.round(current)));
		// Track the maximum (e.g. when it changes on level up) while at full hit points
		this._state.hpCurrent = clamped >= hpMax ? null : clamped;
	}

	// endregion

	/* -------------------------------------------- */

	// region Rendering

	render (parent) {
		this._wrpSheet = veT`<div class="ve-flex-col ve-w-100"></div>`;
		// The page (not this) scrolls, so that the scrollbar is at the edge of the window
		this._wrpScroll = veT`<div class="ve-flex-col ve-w-100 ve-min-w-0 ve-overflow-x-hidden ve-charbuilder-grow ve-charsheet__wrp-scroll">${this._wrpSheet}</div>`;
		veT(parent)`${this._wrpScroll}`;

		this._ui.addHookAllCharacter(() => {
			if (this._isSilent) return;
			this._doRenderDebounced();
		});

		// Re-render once the user leaves a text field which was focused when the character changed
		this._wrpScroll.addEventListener("focusout", () => {
			setTimeout(() => {
				if (this._isRenderPending) this.doRender();
			}, 0);
		});

		// Fit the rows' labels to the new width
		let widthLast = null;
		const doLayoutDebounced = MiscUtil.debounce(() => this._doLayoutCollapsibleHeads(), 50);
		new ResizeObserver(entries => {
			const width = entries[0]?.contentRect?.width;
			if (width == null || width === widthLast) return;
			widthLast = width;
			doLayoutDebounced();
		}).observe(this._wrpScroll);

		this._mediaMobile.addEventListener("change", () => {
			if (!this._mediaMobile.matches && this._tab === this.constructor.TAB_SKILLS) this._tab = this.constructor.TAB_ACTIONS;
			this.doRender();
		});

		this.doRender();
	}

	_isTextFieldFocused () {
		const active = document.activeElement;
		if (!active || !this._wrpScroll?.contains(active)) return false;
		if (active.tagName === "TEXTAREA") return true;
		if (active.tagName !== "INPUT") return false;
		return !["checkbox", "radio", "button", "submit"].includes(active.type);
	}

	doRender () {
		if (!this._wrpSheet) return;
		// Not shown (e.g. the builder is); rendered once it is shown again
		if (this._wrpScroll.closest(".ve-hidden")) return;

		// Avoid destroying a field the user is typing in
		if (this._isTextFieldFocused()) {
			this._isRenderPending = true;
			return;
		}
		this._isRenderPending = false;

		const eleScroll = CharBuilderUtil.getScrollParent(this._wrpScroll);
		const scrollTop = eleScroll.scrollTop;
		const wrpTabsScroll = this._wrpSheet.querySelector(".ve-charsheet__tabs");
		const tabsScrollLeft = wrpTabsScroll?.scrollLeft;

		let s;
		try {
			s = this._ui.summary.getSummary();
		} catch (e) {
			this._wrpSheet.vee.empty();
			veT(this._wrpSheet)`<div class="ve-p-3 text-danger">Failed to render character sheet! ${VeCt.STR_SEE_CONSOLE}</div>`;
			throw e;
		}

		this._wrpSheet.vee.empty();

		veT(this._wrpSheet)`<div class="ve-flex-col ve-charsheet ${this._isEdit ? "ve-charsheet--edit" : ""} ${s.isDeceased ? "ve-charsheet--deceased" : ""}">
			${this._render_getHeader(s)}
			${this._isEdit ? this._render_getEditBanner(s) : null}
			<div class="ve-charsheet__top">
				${this._render_getAbilities(s)}
				${this._render_getTopStats(s)}
				${this._render_getHp(s)}
			</div>
			<div class="ve-charsheet__body">
				<div class="ve-flex-col ve-charsheet__col-side">
					${this._render_getSaves(s)}
					${this._render_getProficiencies(s)}
				</div>
				<div class="ve-flex-col ve-charsheet__col-skills">
					${this._render_getSkills(s)}
				</div>
				<div class="ve-flex-col ve-charsheet__col-main">
					${this._render_getCombatStrip(s)}
					${this._render_getTabs(s)}
				</div>
			</div>
		</div>`;

		this._doLayoutCollapsibleHeads();

		eleScroll.scrollTop = scrollTop;
		const wrpTabsScrollNxt = this._wrpSheet.querySelector(".ve-charsheet__tabs");
		if (wrpTabsScrollNxt && tabsScrollLeft != null) wrpTabsScrollNxt.scrollLeft = tabsScrollLeft;
	}

	/**
	 * Line up the rows of features, actions, and spells: titles share a column, then labels, then pips on the right.
	 *  Every row shows the same number of labels, as many as fit in all of them (all are shown on hover).
	 */
	_doLayoutCollapsibleHeads () {
		const wrp = this._wrpSheet?.querySelector(".ve-charsheet");
		if (!wrp) return;

		const heads = [...wrp.querySelectorAll(".ve-charbuilder__collapsible-head")]
			.filter(head => head.querySelector(".ve-charbuilder__collapsible-meta") && head.offsetParent != null);
		if (!heads.length) return;

		const metas = heads.map(head => head.querySelector(".ve-charbuilder__collapsible-meta"));
		metas.forEach(meta => [...meta.children].forEach(part => part.classList.remove("ve-charsheet__meta-part--hidden")));

		// Titles get a shared width (up to a part of the row), as do the pips etc. on the right
		const widthHead = Math.min(...heads.map(head => head.clientWidth));
		const widthTitle = Math.max(...heads.map(head => head.querySelector(".ve-charbuilder__collapsible-title").scrollWidth));
		const widthEnd = Math.max(...heads.map(head => head.querySelector(".ve-charbuilder__collapsible-end").scrollWidth));
		wrp.style.setProperty("--ve-charsheet-head-title-w", `${Math.min(widthTitle, Math.round(widthHead * 0.4))}px`);
		wrp.style.setProperty("--ve-charsheet-head-end-w", `${widthEnd}px`);

		let cnt = Infinity;
		metas.forEach(meta => {
			const parts = [...meta.children];
			if (!parts.length) return;
			const widthAvailable = meta.clientWidth;
			let widthUsed = 0;
			let cntFit = 0;
			for (const part of parts) {
				widthUsed += part.getBoundingClientRect().width;
				if (widthUsed > widthAvailable + 0.5) break;
				cntFit++;
			}
			if (cntFit < parts.length) cnt = Math.min(cnt, cntFit);
		});
		if (cnt === Infinity) return;

		metas.forEach(meta => [...meta.children].forEach((part, ix) => part.classList.toggle("ve-charsheet__meta-part--hidden", ix >= cnt)));
	}

	// endregion

	/* -------------------------------------------- */

	// region Header

	_getClassLineHtml (s) {
		if (!s.classes.length) return `<i class="ve-muted">No class</i>`;
		return s.classes
			.map(({cls, sc, level}) => {
				const ptSc = sc ? ` (${Renderer.get().render(`{@class ${cls.name}|${cls.source}|${sc.shortName || sc.name}|${sc.shortName || sc.name}|${sc.source}}`)})` : "";
				return `${Renderer.get().render(`{@class ${cls.name}|${cls.source}}`)}${ptSc} ${level}`;
			})
			.join(" / ");
	}

	_render_getHeader (s) {
		const name = s.name || "";

		const eleName = this._isEdit
			? this._getIptText({prop: "name", placeholder: "Character name", clazz: "ve-charsheet__ipt-name", isRenderOnChange: true})
			: veT`<h1 class="ve-charsheet__name ve-my-0 ve-overflow-ellipsis" title="${name.qq()}">${name ? name.qq() : `<i class="ve-muted">Unnamed Character</i>`}</h1>`;

		const btnLevelUp = veT`<button class="ve-btn ve-btn-primary ve-btn-sm" title="Level up this character in the builder"><span class="fas fa-arrow-up"></span><span class="ve-charsheet__btn-lbl"> Level Up</span></button>`
			.vee.onn("click", () => this._pFnOpenBuilder(CHARBUILDER_STEP_CLASS));
		if (s.totalLevel >= CharBuilderUtil.MAX_LEVEL) btnLevelUp.vee.attr("disabled", true).vee.attr("title", `Already level ${CharBuilderUtil.MAX_LEVEL}`);

		const xpMeta = this._state.isXpLeveling ? CharBuilderUtil.getXpMeta(this._state.xp, s.totalLevel) : null;
		if (xpMeta?.isLevelUpAvailable && s.totalLevel < CharBuilderUtil.MAX_LEVEL) {
			btnLevelUp.classList.add("ve-charsheet__btn-level-ready");
			btnLevelUp.title = `You have enough XP for level ${xpMeta.xpLevel}!`;
		}

		const btnShortRest = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Short Rest: spend hit dice to heal"><span class="fas fa-mug-hot"></span><span class="ve-charsheet__btn-lbl"> Short Rest</span></button>`
			.vee.onn("click", () => this._pDoShortRest());

		const btnLongRest = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Long Rest: regain hit points, spell slots, and hit dice"><span class="fas fa-campground"></span><span class="ve-charsheet__btn-lbl"> Long Rest</span></button>`
			.vee.onn("click", () => this._pDoLongRest());

		const btnEdit = veT`<button class="ve-btn ve-btn-sm ${this._isEdit ? "ve-btn-success" : "ve-btn-default"} ve-charsheet__btn-edit" title="${this._isEdit ? "Finish editing" : "Edit the character sheet"}"><span class="fas ${this._isEdit ? "fa-check" : "fa-pen"}"></span><span class="ve-charsheet__btn-lbl"> ${this._isEdit ? "Done" : "Edit"}</span></button>`
			.vee.onn("click", () => this._doSetEditMode(!this._isEdit));

		const btnMore = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="More actions"><span class="fas fa-ellipsis-vertical"></span></button>`
			.vee.onn("click", evt => {
				const menu = ContextUtil.getMenu([
					new ContextUtil.Action("Open in Builder", () => this._pFnOpenBuilder(CHARBUILDER_STEP_CLASS)),
					null,
					...CharBuilderTransfer.getExportActions(() => this._ui, {prefix: "Export: "}),
					null,
					new ContextUtil.Action("Delete Character", () => this._pFnDelete()),
				]);
				ContextUtil.pOpenMenu(evt, menu);
			});

		const metaParts = [
			s.race ? `<span title="Species">${Renderer.get().render(`{@race ${s.race.name}|${s.race.source}|${CharBuilderUtil.getEntityDisplayName(s.race)}}`)}</span>` : null,
			s.background ? `<span title="Background">${Renderer.get().render(`{@background ${s.background.name}|${s.background.source}|${CharBuilderUtil.getEntityDisplayName(s.background)}}`)}</span>` : null,
			s.alignment && !this._isEdit ? `<span title="Alignment">${CharBuilderUtil.getAlignmentDisplay(s.alignment)}</span>` : null,
		].filter(Boolean);

		return veT`<div class="ve-flex ve-flex-wrap ve-charsheet__header ve-print__no-break">
			<div class="ve-flex-v-center ve-min-w-0 ve-charsheet__header-id">
				${CharBuilderIcon.getAvatar({icon: this._state.icon, name, clazz: "ve-charsheet__avatar ve-no-shrink ve-mr-2", pFnSetIcon: icon => this._state.icon = icon})}
				<div class="ve-flex-col ve-min-w-0 ve-w-100">
					<div class="ve-flex-v-center ve-min-w-0">
						${eleName}
						${s.isDeceased ? `<span class="ve-charbuilder-sheet__deceased ve-small ve-ml-2 ve-no-shrink"><span class="fas fa-skull ve-mr-1"></span>Deceased</span>` : ""}
					</div>
					<div class="ve-small">Level ${s.totalLevel || 0} \u2014 ${this._getClassLineHtml(s)}</div>
					${metaParts.length ? `<div class="ve-small ve-muted">${metaParts.join(" \u00B7 ")}</div>` : ""}
					${xpMeta ? this._render_getXp(s, xpMeta) : ""}
				</div>
			</div>
			<div class="ve-flex-col ve-charsheet__header-actions ve-print__hidden">
				<div class="ve-flex ve-flex-wrap ve-charsheet__header-btns">
					<div class="ve-btn-group">${btnLevelUp}</div>
					<div class="ve-btn-group">${btnShortRest}${btnLongRest}</div>
					<div class="ve-btn-group">${btnEdit}${btnMore}</div>
					${this._homeUrl ? `<a class="ve-btn ve-btn-default ve-btn-sm" href="${this._homeUrl}" title="All characters"><span class="fas fa-users"></span><span class="ve-charsheet__btn-lbl"> Characters</span></a>` : ""}
					${this._history ? this._history.getButtons() : ""}
				</div>
			</div>
		</div>`;
	}

	_render_getXp (s, xpMeta) {
		const ipt = this._getIptNumber({value: xpMeta.xp, min: 0, step: 100, clazz: "ve-charsheet__ipt-xp", title: "Experience points", fnChange: nxt => this._state.xp = nxt});

		const btnAdd = veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-print__hidden" title="Add experience points"><span class="fas fa-plus"></span></button>`
			.vee.onn("click", async () => {
				const amount = await InputUiUtil.pGetUserNumber({title: "Add Experience Points", min: 0, int: true});
				if (amount == null || isNaN(amount)) return;
				this._state.xp = Math.max(0, (this._state.xp || 0) + amount);
			});

		const ptNext = xpMeta.xpNext == null
			? "Max level"
			: `${xpMeta.xpNext.toLocaleString()}`;
		const ptReady = xpMeta.isLevelUpAvailable ? `<span class="ve-charsheet__xp-ready ve-ml-2"><span class="fas fa-arrow-up"></span> Level up!</span>` : "";

		return veT`<div class="ve-flex-col ve-mt-1 ve-charsheet__xp" title="Experience points: ${xpMeta.xp.toLocaleString()}. Enough for level ${xpMeta.xpLevel}.">
			<div class="ve-flex-v-center ve-small">
				<span class="ve-muted ve-mr-1">XP</span>${ipt}${btnAdd}
				<span class="ve-muted ve-ml-1 ve-no-wrap" title="${xpMeta.xpNext == null ? "" : `XP needed for level ${xpMeta.xpLevel + 1}`}">/ ${ptNext}</span>
				${ptReady}
			</div>
			<div class="ve-charsheet__xp-bar"><div class="ve-charsheet__xp-bar-fill" style="width: ${Math.round(Math.min(1, Math.max(0, xpMeta.progress)) * 100)}%"></div></div>
		</div>`;
	}

	/** Below the header (so that the header's buttons stay where they are): what can be edited, and the character's details. */
	_render_getEditBanner (s) {
		return veT`<div class="ve-flex-col ve-charsheet__edit-banner ve-print__hidden">
			<div class="ve-flex-v-center ve-flex-wrap">
				<span class="fas fa-pen ve-mr-2"></span>
				<span>Editing: change scores, proficiencies, bonuses and features directly on the sheet. Use <b>Level Up</b> to add levels.</span>
			</div>
			${this._render_getEditEntities(s)}
		</div>`;
	}

	_render_getEditEntities (s) {
		const selAlignment = CharBuilderStepBase.getSelSearchable({
			values: ["L G", "N G", "C G", "L N", "N", "C N", "L E", "N E", "C E", "U"].map(it => it.replace(/ /g, "")),
			value: s.alignment,
			fnDisplay: it => CharBuilderUtil.getAlignmentDisplay(it),
			nullDisplay: "(No alignment)",
			clazz: "ve-charsheet__sel-entity",
			fnChange: it => this._state.alignment = it,
		});

		const cbXpInput = veT`<input type="checkbox" class="ve-mr-1">`;
		cbXpInput.checked = !!this._state.isXpLeveling;
		cbXpInput.vee.onn("change", () => {
			this._isRenderPending = true;
			this._state.isXpLeveling = cbXpInput.checked;
			if (cbXpInput.checked && s.totalLevel && (this._state.xp || 0) < CharBuilderUtil.getXpForLevel(s.totalLevel)) this._state.xp = CharBuilderUtil.getXpForLevel(s.totalLevel);
		});
		const cbDeceasedInput = veT`<input type="checkbox" class="ve-mr-1">`;
		cbDeceasedInput.checked = !!s.isDeceased;
		cbDeceasedInput.vee.onn("change", () => {
			this._isRenderPending = true;
			this._state.isDeceased = cbDeceasedInput.checked;
		});
		const cbDeceased = veT`<label class="ve-flex-v-center ve-mb-0 ve-clickable ve-charsheet__cb-xp">${cbDeceasedInput}<span>Deceased</span></label>`;

		const cbXp = veT`<label class="ve-flex-v-center ve-mb-0 ve-clickable ve-charsheet__cb-xp" title="Track experience points, and level up once you have enough of them. When off, you level up whenever your group does (milestones).">${cbXpInput}<span>Use XP</span></label>`;

		return veT`<div class="ve-flex ve-flex-wrap ve-charsheet__edit-entities ve-mt-1">
			<div class="ve-flex-col ve-small ve-charsheet__edit-entity"><span class="ve-muted">Alignment</span>${selAlignment}</div>
			<div class="ve-flex-col ve-small ve-charsheet__edit-entity"><span class="ve-muted">Leveling</span>${cbXp}</div>
			<div class="ve-flex-col ve-small ve-charsheet__edit-entity"><span class="ve-muted">Status</span>${cbDeceased}</div>
		</div>`;
	}

	_doSetEditMode (isEdit) {
		this._isEdit = isEdit;
		this._fnOnEditModeChange?.(isEdit);
		this.doRender();
	}

	// endregion

	/* -------------------------------------------- */

	// region Inputs

	/**
	 * A text input bound to a state prop. Changes are saved as the user types, without re-rendering the sheet.
	 */
	_getIptText ({prop, placeholder = "", clazz = "", isTextarea = false, isRenderOnChange = false, rows = 4}) {
		const ipt = isTextarea
			? veT`<textarea class="ve-form-control ve-input-xs ve-charsheet__textarea ${clazz}" rows="${rows}" placeholder="${placeholder.qq()}"></textarea>`
			: veT`<input class="ve-form-control ve-input-xs ${clazz}" type="text" placeholder="${placeholder.qq()}" autocomplete="off">`;
		ipt.value = this._state[prop] || "";
		ipt.vee.onn("input", () => this._setSilent(prop, ipt.value));
		if (isRenderOnChange) ipt.vee.onn("change", () => this._isRenderPending = true);
		return ipt;
	}

	/** A number input, which calls `fnChange` with the new value when the user commits it. */
	_getIptNumber ({value, fnChange, min = null, max = null, step = null, clazz = "", title = ""}) {
		const ipt = veT`<input class="ve-form-control ve-input-xs ve-text-center ve-charsheet__ipt-num ${clazz}" type="number" inputmode="numeric" ${min != null ? `min="${min}"` : ""} ${max != null ? `max="${max}"` : ""} ${step != null ? `step="${step}"` : ""} ${title ? `title="${title.qq()}"` : ""}>`;
		ipt.value = `${value ?? 0}`;
		ipt.vee.onn("change", () => {
			let nxt = Math.round(Number(ipt.value));
			if (isNaN(nxt)) nxt = value ?? 0;
			if (min != null) nxt = Math.max(min, nxt);
			if (max != null) nxt = Math.min(max, nxt);
			ipt.value = `${nxt}`;
			this._isRenderPending = true;
			fnChange(nxt);
		});
		ipt.vee.onn("keydown", evt => {
			if (evt.key === "Enter") ipt.blur();
		});
		return ipt;
	}

	/** Pools larger than this (e.g. Lay on Hands, Ki Points) get a number to change, not pips. */
	static _USES_MAX_PIPS = 10;

	/**
	 * Pips for uses (e.g. spell slots, Rage): available ones first, spent ones on the right. A click on one spends it
	 *  and those after it, or (if it is spent) regains it and those before it.
	 */
	_render_getUsePips ({total, spent, fnSet, title}) {
		if (total > this.constructor._USES_MAX_PIPS) {
			const remaining = total - spent;
			const btnUse = veT`<button class="ve-btn ve-btn-default ve-btn-xxs" title="${title.qq()}: use one"><span class="fas fa-minus"></span></button>`
				.vee.onn("click", () => fnSet(Math.min(total, spent + 1)));
			const btnRegain = veT`<button class="ve-btn ve-btn-default ve-btn-xxs" title="${title.qq()}: regain one"><span class="fas fa-plus"></span></button>`
				.vee.onn("click", () => fnSet(Math.max(0, spent - 1)));
			const ipt = this._getIptNumber({value: remaining, min: 0, max: total, clazz: "ve-charsheet__ipt-uses", title: `${title}: remaining`, fnChange: nxt => fnSet(total - nxt)});
			return veT`<span class="ve-flex-v-center ve-no-shrink ve-charsheet__uses">${btnUse}${ipt}<span class="ve-small ve-muted ve-no-wrap ve-mr-1">/ ${total}</span>${btnRegain}</span>`
				// (Not to open or close a collapsible the pips are in)
				.vee.onn("click", evt => evt.stopPropagation());
		}

		// Available pips come first, so uses are spent from the right
		const ixFirstSpent = total - spent;
		const pips = [...new Array(total)].map((_, i) => {
			const isSpent = i >= ixFirstSpent;
			return veT`<button class="ve-charsheet__pip ${isSpent ? "ve-charsheet__pip--slot-spent" : "ve-charsheet__pip--slot-available"}" title="${title.qq()}: ${isSpent ? "spent (click to regain)" : "available (click to use)"}"></button>`
				.vee.onn("click", () => fnSet(isSpent ? total - i - 1 : total - i));
		});
		return veT`<span class="ve-flex-v-center ve-flex-wrap ve-no-shrink ve-charsheet__uses">${pips}</span>`
			.vee.onn("click", evt => evt.stopPropagation());
	}

	_setUsesSpent (key, spent) {
		this._ui.setStateObjKey("usesSpent", key, spent > 0 ? spent : undefined);
	}

	_setResourceSpent (res, spent) {
		const usesSpent = {...(this._state.usesSpent || {}), [res.key]: spent};
		const usesRestsLeft = {...(this._state.usesRestsLeft || {})};
		if (spent <= 0) {
			delete usesSpent[res.key];
			delete usesRestsLeft[res.key];
		} else if (res.recharge === CharBuilderResources.RECHARGE_RESTS && !usesRestsLeft[res.key]) {
			usesRestsLeft[res.key] = CharBuilderResources.getRolledRests(res);
		}
		this._ui.proxyAssignSimple("state", {usesSpent, usesRestsLeft});
	}

	/** Pips for a collapsible's uses (e.g. Rage's), on its right. */
	_doAddResourcePipsToHead (ele, resources) {
		if (!resources.length) return;
		const eleEnd = ele.querySelector(".ve-charbuilder__collapsible-end");
		resources.forEach(res => {
			eleEnd.append(this._render_getResourcePips(res));
		});
	}

	_render_getResourcePips (res) {
		const pips = this._render_getUsePips({
			total: res.max,
			spent: res.spent,
			title: res.name,
			fnSet: nxt => this._setResourceSpent(res, nxt),
		});
		pips.title = `${res.name}${res.die ? ` (${res.die})` : ""}: ${CharBuilderResources.getRechargeText(res)}`;

		// (Those which take longer than a Long Rest to come back)
		if (res.restsLeft) {
			veT`<span class="ve-small ve-muted ve-no-wrap ve-mr-1">back in ${res.restsLeft} long rest${res.restsLeft === 1 ? "" : "s"}</span>`.vee.prependTo(pips);
		} else if (res.cooldown && res.spent) {
			veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-mr-1 ve-print__hidden" title="It takes ${res.cooldown.rechargeRestsText} to come back this time: roll for how many"><span class="fas fa-hourglass-half"></span></button>`
				.vee.onn("click", () => this._ui.setStateObjKey("usesRestsLeft", res.key, CharBuilderResources.getRolledRests(res.cooldown)))
				.vee.prependTo(pips);
		}
		return pips;
	}

	// endregion

	/* -------------------------------------------- */

	// region Top: abilities, stats, hit points

	_render_getAbilities (s) {
		const eles = Parser.ABIL_ABVS.map(ab => {
			const {score, scoreBase, check} = s.abilities[ab];
			const nameFull = Parser.attAbvToFull(ab);

			// (Magic items etc. may change a score: the character's own is edited)
			const eleScore = this._isEdit
				? this._getIptNumber({
					value: scoreBase,
					min: 1,
					max: 30,
					clazz: "ve-charsheet__ipt-ability",
					title: `${nameFull} score${score === scoreBase ? "" : ` (now ${score}, with magic items and effects)`}`,
					fnChange: nxt => this._ui.setAbilityScoreTotals({...this._ui.getAbilityScores(), [ab]: nxt}),
				})
				: veT`<div class="ve-charsheet__ability-score ${score === scoreBase ? "" : "ve-charsheet__ability-score--changed"}" title="${nameFull} score${score === scoreBase ? "" : ` (${scoreBase} without magic items and effects)`}">${score}</div>`;

			return veT`<div class="ve-flex-col ve-flex-v-center ve-charsheet__ability">
				<div class="ve-charsheet__ability-lbl" title="${nameFull}">${ab.toUpperCase()}</div>
				<div class="ve-charsheet__ability-mod" title="Roll a ${nameFull} check">${CharSheetRolls.getHtml({s, bonus: check, tags: CharSheetRolls.getTagsCheck(ab), name: `${nameFull} Check`})}</div>
				${eleScore}
			</div>`;
		});

		return veT`<div class="ve-charsheet__abilities">${eles}</div>`;
	}

	static _getSpeedTitle (s) { return [s.speedText, s.speedReasons.length ? `Slowed by: ${s.speedReasons.join(", ")}` : null].filter(Boolean).join("\n"); }

	_render_getTopStats (s) {
		const btnInspiration = veT`<button class="ve-btn ve-btn-xs ${s.play.isInspired ? "ve-btn-primary" : "ve-btn-default"} ve-charsheet__btn-inspiration" title="${s.play.isInspired ? "You have Heroic Inspiration. Click to use it." : "Click to gain Heroic Inspiration."}"><span class="fas fa-star"></span></button>`
			.vee.onn("click", () => this._state.isInspired = !s.play.isInspired);

		return veT`<div class="ve-charsheet__top-stats">
			<div class="ve-flex-col ve-flex-vh-center ve-charsheet__stat">
				<div class="ve-charsheet__stat-lbl">Proficiency</div>
				<div class="ve-charsheet__stat-val">${CharBuilderUtil.getSignedNumber(s.pb)}</div>
				<div class="ve-charsheet__stat-lbl">Bonus</div>
			</div>
			<div class="ve-flex-col ve-flex-vh-center ve-charsheet__stat" title="${this.constructor._getSpeedTitle(s).qq()}">
				<div class="ve-charsheet__stat-lbl">Walking</div>
				<div class="ve-charsheet__stat-val ${s.speedReasons.length ? "ve-charsheet__stat-val--reduced" : ""}">${s.speedWalk}<span class="ve-small ve-ml-1">ft.</span></div>
				<div class="ve-charsheet__stat-lbl">Speed</div>
				${s.speedsOther.length ? `<div class="ve-charsheet__stat-sub">${s.speedsOther.map(({type, value}) => `${type.toTitleCase()} ${value}`).join(", ")}</div>` : ""}
			</div>
			<div class="ve-flex-col ve-flex-vh-center ve-charsheet__stat" title="10 + your Wisdom (Perception) bonus">
				<div class="ve-charsheet__stat-lbl">Passive</div>
				<div class="ve-charsheet__stat-val">${s.passivePerception}</div>
				<div class="ve-charsheet__stat-lbl">Perception</div>
			</div>
			<div class="ve-flex-col ve-flex-vh-center ve-charsheet__stat">
				<div class="ve-charsheet__stat-lbl">Heroic</div>
				${btnInspiration}
				<div class="ve-charsheet__stat-lbl">Inspiration</div>
			</div>
		</div>`;
	}

	/** The hit points in use: the character's own, or those of a (2014) Wild Shape form. */
	static _getHpInUse (s) {
		const {form} = s.play;
		if (!form?.hpMax) return s.hp;
		return {current: Math.max(0, Math.min(form.hpMax, form.hpCurrent ?? form.hpMax)), max: form.hpMax, temp: s.hp.temp, isForm: true};
	}

	_setHpInUse (hp, current) {
		if (!hp.isForm) return this._setHpCurrent(current, hp.max);
		this._state.wildShape = {...this._state.wildShape, hpCurrent: Math.max(0, Math.min(hp.max, Math.round(current)))};
	}

	_doHeal ({s, amount}) {
		const hp = this.constructor._getHpInUse(s);
		if (hp.isForm) return this._setHpInUse(hp, hp.current + amount);
		this._ui.proxyAssignSimple("state", {
			hpCurrent: hp.current + amount >= hp.max ? null : hp.current + amount,
			...(hp.current === 0 ? {deathSaveSuccesses: 0, deathSaveFailures: 0} : {}),
		});
	}

	_doDamage ({s, amount}) {
		const {form} = s.play;
		const hpInUse = this.constructor._getHpInUse(s);

		// Temporary hit points are lost first, then a (2014) Wild Shape form's, then the character's own
		const tempNxt = Math.max(0, s.hp.temp - amount);
		const remainingAll = amount - (s.hp.temp - tempNxt);
		const lostByForm = hpInUse.isForm ? Math.min(hpInUse.current, remainingAll) : 0;
		const remaining = remainingAll - lostByForm;
		const isFormLost = hpInUse.isForm && lostByForm === hpInUse.current;

		const hp = s.hp;
		const currentNxt = Math.max(0, hp.current - remaining);
		// Damage taken while at 0 hit points is a failed death saving throw
		const isDamagedWhileDown = hp.current === 0 && remaining > 0;
		const isDown = currentNxt === 0;

		this._ui.proxyAssignSimple("state", {
			hpTemp: tempNxt,
			...(remaining ? {hpCurrent: currentNxt} : {}),
			...(isDamagedWhileDown ? {deathSaveFailures: Math.min(3, (this._state.deathSaveFailures || 0) + 1)} : {}),
			...(hpInUse.isForm && !isFormLost ? {wildShape: {...form, hpCurrent: hpInUse.current - lostByForm}} : {}),
			// (The 2024 version ends when the character is incapacitated)
			...(form && (isFormLost || (!hpInUse.isForm && isDown)) ? {wildShape: null} : {}),
			...this._effects.getPatchDamage({s, amount, isDown}),
		});

		if (isFormLost) JqueryUtil.doToast(`${form.name} dropped to 0 hit points: you return to your own form${remaining ? `, and take the remaining ${remaining} damage` : ""}.`);
		if (isDamagedWhileDown) JqueryUtil.doToast({type: "warning", content: "Damage at 0 hit points: one death saving throw failure (two for a critical hit)."});
		if (hp.max > 0 && remaining > 0 && isDown && remaining - hp.current >= hp.max) {
			JqueryUtil.doToast({type: "danger", content: "The remaining damage equals or exceeds your hit point maximum: this is instant death!"});
		}
	}

	_render_getHp (s) {
		const hp = this.constructor._getHpInUse(s);

		const iptAmount = veT`<input class="ve-form-control ve-input-xs ve-text-center ve-charsheet__ipt-hp-amount" type="number" inputmode="numeric" min="0" placeholder="0" title="Amount to heal or damage">`;

		const getAmount = () => {
			const n = Math.round(Number(iptAmount.value));
			return isNaN(n) || n <= 0 ? 0 : n;
		};

		const btnHeal = veT`<button class="ve-btn ve-btn-success ve-btn-xs ve-w-100" title="Heal by the amount entered">Heal</button>`
			.vee.onn("click", () => {
				const amount = getAmount();
				if (!amount) return iptAmount.focus();
				this._doHeal({s, amount});
			});

		const btnDamage = veT`<button class="ve-btn ve-btn-danger ve-btn-xs ve-w-100" title="Take damage equal to the amount entered (temporary hit points are lost first)">Damage</button>`
			.vee.onn("click", () => {
				const amount = getAmount();
				if (!amount) return iptAmount.focus();
				this._doDamage({s, amount});
			});

		iptAmount.vee.onn("keydown", evt => {
			if (evt.key !== "Enter") return;
			evt.preventDefault();
			(evt.shiftKey ? btnDamage : btnHeal).click();
		});

		const iptCurrent = this._getIptNumber({
			value: hp.current,
			min: 0,
			max: hp.max,
			clazz: "ve-charsheet__ipt-hp",
			title: "Current hit points",
			fnChange: nxt => this._setHpInUse(hp, nxt),
		});

		const iptTemp = this._getIptNumber({
			value: hp.temp,
			min: 0,
			clazz: "ve-charsheet__ipt-hp",
			title: "Temporary hit points",
			fnChange: nxt => this._state.hpTemp = nxt,
		});

		const eleMax = this._isEdit && !hp.isForm
			? veT`<div class="ve-flex-col ve-flex-v-center">
				<div class="ve-charsheet__hp-val">${hp.max}</div>
				<label class="ve-flex-v-center ve-small ve-muted ve-no-wrap" title="Add to (or subtract from) your hit point maximum, e.g. for rolled hit points or magic items">\u00B1 ${this._getIptNumber({value: this._state.hpBonus || 0, clazz: "ve-charsheet__ipt-bonus ve-ml-1", fnChange: nxt => this._state.hpBonus = nxt})}</label>
			</div>`
			: veT`<div class="ve-charsheet__hp-val" title="Hit point maximum">${hp.max}</div>`;

		const pct = hp.max ? Math.round((hp.current / hp.max) * 100) : 0;
		// Temporary hit points: a "shield" over the green, going back from its end (or from the start, at 0 hit points)
		const pctTemp = hp.max && hp.temp ? Math.min(100, Math.max(2, Math.round((hp.temp / hp.max) * 100))) : 0;
		const styleTemp = pct > 0
			? `right: ${100 - pct}%; width: ${Math.min(pctTemp, pct)}%;`
			: `left: 0; right: auto; width: ${pctTemp}%;`;

		return veT`<div class="ve-flex ve-charsheet__hp ve-charsheet__box">
			<div class="ve-flex-col ve-charsheet__hp-controls ve-print__hidden">
				${btnHeal}
				${iptAmount}
				${btnDamage}
			</div>
			<div class="ve-flex-col ve-w-100 ve-min-w-0">
				<div class="ve-charsheet__box-title ve-text-center">Hit Points${hp.isForm ? ` <span class="ve-small ve-muted" title="Your own hit points, once you return to your own form">(${s.play.form.name.qq()}; own ${s.hp.current}/${s.hp.max})</span>` : ""}</div>
				<div class="ve-flex ve-flex-h-center ve-charsheet__hp-row">
					<div class="ve-flex-col ve-flex-v-center">
						<div class="ve-charsheet__stat-lbl">Current</div>
						${iptCurrent}
					</div>
					<div class="ve-charsheet__hp-sep">/</div>
					<div class="ve-flex-col ve-flex-v-center">
						<div class="ve-charsheet__stat-lbl">Max</div>
						${eleMax}
					</div>
					<div class="ve-flex-col ve-flex-v-center ve-ml-2">
						<div class="ve-charsheet__stat-lbl">Temp</div>
						${iptTemp}
					</div>
				</div>
				<div class="ve-charsheet__hp-bar" title="${hp.current}/${hp.max}${hp.temp ? ` (+${hp.temp} temporary)` : ""}">
					<div class="ve-charsheet__hp-bar-fill ${pct <= 25 ? "ve-charsheet__hp-bar-fill--low" : pct <= 50 ? "ve-charsheet__hp-bar-fill--mid" : ""}" style="width: ${pct}%"></div>
					${pctTemp ? `<div class="ve-charsheet__hp-bar-temp" style="${styleTemp}"></div>` : ""}
				</div>
			</div>
		</div>`;
	}

	// endregion

	/* -------------------------------------------- */

	// region Side: saves, senses, proficiencies, skills

	static _getProfIcon (level) {
		if (level >= 2) return `<span class="fas fa-circle-dot ve-charbuilder__icn-prof" title="Expertise"></span>`;
		if (level >= 1) return `<span class="fas fa-circle ve-charbuilder__icn-prof" title="Proficient"></span>`;
		return `<span class="far fa-circle ve-muted" title="Not proficient"></span>`;
	}

	_render_getSaves (s) {
		const rows = Parser.ABIL_ABVS.map(ab => {
			const {isProficient, bonus} = s.saves[ab];
			const nameFull = Parser.attAbvToFull(ab);

			const eleIcon = this._isEdit
				? veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-charsheet__btn-prof" title="Toggle proficiency">${this.constructor._getProfIcon(isProficient ? 1 : 0)}</button>`
					.vee.onn("click", () => this._ui.setStateObjKey("saveOverrides", ab, !isProficient))
				: veT`<span>${this.constructor._getProfIcon(isProficient ? 1 : 0)}</span>`;

			return veT`<div class="ve-flex-v-center ve-charsheet__row">
				<div class="ve-mr-2">${eleIcon}</div>
				<div class="ve-mr-auto">${nameFull}</div>
				<div class="ve-charsheet__row-bonus">${CharSheetRolls.getHtml({s, bonus, tags: CharSheetRolls.getTagsSave(ab), name: `${nameFull} Saving Throw`})}</div>
			</div>`;
		});

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-flex-v-center ve-charsheet__box-title">Saving Throws</div>
			${rows}
		</div>`;
	}

	_render_getProficiencies (s) {
		const p = s.proficiencies;
		const parts = [
			["Armor", p.armor.map(it => Renderer.get().render(`${it}`))],
			["Weapons", p.weapons.map(it => Renderer.get().render(`${it}`))],
			["Tools", [...[...p.tools].map(it => it.toTitleCase()), ...p.toolsText.map(it => Renderer.get().render(it))]],
			["Languages", [...p.languages].map(it => it.toTitleCase())],
		];

		const defenses = [];
		if (s.resist?.length) defenses.push(`<div class="ve-mb-1"><b>Resistances:</b> ${Parser.getFullImmRes(s.resist)}</div>`);
		if (s.immune?.length) defenses.push(`<div class="ve-mb-1"><b>Immunities:</b> ${Parser.getFullImmRes(s.immune)}</div>`);
		if (s.conditionImmune?.length) defenses.push(`<div class="ve-mb-1"><b>Condition Immunities:</b> ${Parser.getFullCondImm(s.conditionImmune)}</div>`);

		const eleOther = this._isEdit
			? veT`<div class="ve-flex-col ve-mt-1"><b class="ve-small">Other proficiencies &amp; languages</b>${this._getIptText({prop: "otherProficiencies", placeholder: "e.g. Draconic, vehicles (land)", isTextarea: true, rows: 2, isRenderOnChange: true})}</div>`
			: (this._state.otherProficiencies?.trim() ? veT`<div class="ve-mb-1"><b>Other:</b> <span class="ve-charbuilder-sheet__prewrap">${this._state.otherProficiencies.qq()}</span></div>` : null);

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-charsheet__box-title">Proficiencies &amp; Training</div>
			${parts.map(([k, arr]) => `<div class="ve-mb-1"><b>${k}:</b> ${arr.length ? arr.join(", ") : `<span class="ve-muted">\u2014</span>`}</div>`).join("")}
			${eleOther}
			${defenses.join("")}
		</div>`;
	}

	_render_getSkills (s) {
		const rows = Object.entries(s.skills).map(([skill, meta]) => {
			const level = meta.isExpertise ? 2 : meta.isProficient ? 1 : 0;
			const nameFull = skill.toTitleCase();

			const eleIcon = this._isEdit
				? veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-charsheet__btn-prof" title="Click to change: not proficient \u2192 proficient \u2192 expertise">${this.constructor._getProfIcon(level)}</button>`
					.vee.onn("click", () => this._ui.setStateObjKey("skillOverrides", skill, (level + 1) % 3))
				: veT`<span>${this.constructor._getProfIcon(level)}</span>`;

			return veT`<div class="ve-flex-v-center ve-charsheet__row">
				<div class="ve-mr-2">${eleIcon}</div>
				<div class="ve-charsheet__skill-abil ve-muted ve-small">${meta.ability.toUpperCase()}</div>
				<div class="ve-mr-auto">${Renderer.get().render(`{@skill ${nameFull}}`)}</div>
				<div class="ve-charsheet__row-bonus">${CharSheetRolls.getHtml({s, bonus: meta.bonus, tags: CharSheetRolls.getTagsSkill(skill, meta.ability), name: nameFull})}</div>
			</div>`;
		});

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-flex-v-center ve-charsheet__box-title">Skills</div>
			${rows}
			${s.isJackOfAllTrades ? `<div class="ve-small ve-muted ve-mt-1">Includes Jack of All Trades.</div>` : ""}
		</div>`;
	}

	// endregion

	/* -------------------------------------------- */

	// region Main: combat strip

	_render_getCombatStrip (s) {
		const acTitle = CharBuilderUtil.getArmorClassTitle(s.ac);

		const getBonusIpt = ({prop, title}) => veT`<label class="ve-flex-v-center ve-small ve-muted ve-no-wrap ve-mt-1" title="${title.qq()}">\u00B1 ${this._getIptNumber({value: this._state[prop] || 0, clazz: "ve-charsheet__ipt-bonus ve-ml-1", fnChange: nxt => this._state[prop] = nxt})}</label>`;

		// The browser's own dropdown
		const selExhaustion = veT`<select class="ve-form-control ve-input-xs ve-charsheet__sel-exhaustion" title="Exhaustion level">
			${[0, 1, 2, 3, 4, 5, 6].map(i => `<option value="${i}">${i ? `Level ${i}` : "None"}</option>`).join("")}
		</select>`;
		selExhaustion.value = `${Math.min(6, s.play.exhaustion)}`;
		selExhaustion.vee.onn("change", () => this._state.exhaustion = Number(selExhaustion.value));

		const spellNamesKnown = new Set(this.constructor._getSpellGroups(s).flatMap(grp => grp.spells.map(({sp}) => sp.name.toLowerCase())));

		return veT`<div class="ve-flex ve-flex-wrap ve-charsheet__combat">
			<div class="ve-flex-col ve-flex-vh-center ve-charsheet__stat ve-charsheet__stat--ac" title="${acTitle.qq()}">
				<div class="ve-charsheet__stat-lbl">Armor</div>
				<div class="ve-charsheet__stat-val">${s.ac.ac}</div>
				<div class="ve-charsheet__stat-lbl">Class</div>
				${this._isEdit ? getBonusIpt({prop: "acBonus", title: "Bonus to AC, e.g. from magic items"}) : ""}
			</div>
			<div class="ve-flex-col ve-flex-vh-center ve-charsheet__stat ve-charsheet__stat--init">
				<div class="ve-charsheet__stat-lbl">Initiative</div>
				<div class="ve-charsheet__stat-val">${CharSheetRolls.getHtml({s, bonus: s.initiative, tags: CharSheetRolls.getTagsInitiative(), name: "Initiative", context: {type: "initiative"}})}</div>
				${this._isEdit ? getBonusIpt({prop: "initiativeBonus", title: "Bonus to initiative"}) : ""}
			</div>
			${this._isEdit ? veT`<div class="ve-flex-col ve-flex-vh-center ve-charsheet__stat">
				<div class="ve-charsheet__stat-lbl">Speed</div>
				<div class="ve-charsheet__stat-val">${s.speedWalk}</div>
				${getBonusIpt({prop: "speedBonus", title: "Bonus to walking speed"})}
			</div>` : null}
			${this._render_getDeathSaves(s)}
			<div class="ve-flex-col ve-charsheet__box ve-charsheet__conditions">
				<div class="ve-flex-v-center ve-charsheet__box-title">Conditions &amp; Effects<span class="ve-ml-auto">${this._effects.getSelAdd({s, spellNamesKnown})}</span></div>
				<div class="ve-flex ve-flex-wrap ve-charsheet__chips">
					<label class="ve-flex-v-center ve-small ve-mb-0 ve-no-wrap"><span class="ve-mr-1">Exhaustion</span>${selExhaustion}</label>
					${this._creatures.getChipForm({s})}
					${this._casting.getChipConcentration({s})}
					${this._effects.getChips({s})}
				</div>
			</div>
		</div>`;
	}

	/** Always shown (beside initiative), so that it can be used at once when the character drops to 0 hit points. */
	_render_getDeathSaves (s) {
		if (!s.hp.max) return null;

		const getPips = ({prop, cnt, clazz}) => [...new Array(3)].map((_, i) => {
			return veT`<button class="ve-charsheet__pip ${clazz} ${i < cnt ? "ve-charsheet__pip--filled" : ""}" title="${i < cnt ? "Clear" : "Mark"}"></button>`
				.vee.onn("click", () => this._state[prop] = i < cnt ? i : i + 1);
		});

		const {deathSaveSuccesses: successes, deathSaveFailures: failures} = s.play;
		const isSettled = successes >= 3 || failures >= 3;
		const btnRoll = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-print__hidden" title="${isSettled ? "No more death saving throws to make" : `Roll a death saving throw${s.hp.current ? "" : ", and mark its result"}. SHIFT to roll with advantage, CTRL to roll with disadvantage.`}"><span class="fas fa-dice-d20 ve-mr-1"></span>Roll</button>`
			.vee.onn("click", evt => this._pRollDeathSave({s, evt}));
		if (isSettled) btnRoll.vee.attr("disabled", true);

		return veT`<div class="ve-flex-col ve-charsheet__box ve-charsheet__death-saves">
			<div class="ve-flex-v-center ve-charsheet__box-title">Death Saves <span class="ve-ml-auto ve-small">${btnRoll}</span></div>
			<div class="ve-flex-v-center ve-small"><span class="ve-charsheet__death-lbl">Successes</span>${getPips({prop: "deathSaveSuccesses", cnt: successes, clazz: "ve-charsheet__pip--success"})}</div>
			<div class="ve-flex-v-center ve-small"><span class="ve-charsheet__death-lbl">Failures</span>${getPips({prop: "deathSaveFailures", cnt: failures, clazz: "ve-charsheet__pip--failure"})}</div>
		</div>`;
	}

	/** Roll a death saving throw, and (at 0 hit points) mark its result. */
	async _pRollDeathSave ({s, evt}) {
		const getOutcome = ({natural, total}) => {
			if (natural === 20) return {text: "<b>natural 20</b>: you regain 1 hit point", patch: {hpCurrent: 1, deathSaveSuccesses: 0, deathSaveFailures: 0}};
			const {deathSaveSuccesses: successes, deathSaveFailures: failures} = s.play;
			if (natural === 1) return {text: "<b>natural 1</b>: two failures", patch: {deathSaveFailures: Math.min(3, failures + 2)}};
			if (total >= 10) return {text: "success", patch: {deathSaveSuccesses: Math.min(3, successes + 1)}};
			return {text: "failure", patch: {deathSaveFailures: Math.min(3, failures + 1)}};
		};

		const res = await CharSheetRolls.pRoll({
			s,
			bonus: s.deathSave.bonus,
			tags: CharSheetRolls.getTagsDeathSave(),
			name: "Death Saving Throw",
			evt,
			fnGetHtmlResult: res => getOutcome(res).text,
		});
		if (!res || s.hp.current > 0) return;
		this._ui.proxyAssignSimple("state", getOutcome(res).patch);
	}

	// endregion

	/* -------------------------------------------- */

	// region Main: tabs

	_render_getTabs (s) {
		const nameCreatures = this._creatures.getTabName({s, isEdit: this._isEdit});
		const wrpNav = veT`<div class="ve-flex ve-charsheet__tabs ${nameCreatures ? "ve-charsheet__tabs--many" : ""} ve-print__hidden" role="tablist"></div>`;

		if (!nameCreatures && this._tab === this.constructor.TAB_CREATURES) this._tab = this.constructor.TAB_ACTIONS;

		this.constructor._TABS.forEach(({id, name: nameTab, icon, isMobileOnly}) => {
			// (With one more tab, the names are shortened so that all fit)
			const name = id === this.constructor.TAB_CREATURES ? nameCreatures : id === this.constructor.TAB_FEATURES && nameCreatures ? "Features" : nameTab;
			if (!name) return;
			veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-charsheet__tab ${isMobileOnly ? "ve-charsheet__tab--mobile" : ""} ${this._tab === id ? "ve-active" : ""}" role="tab" aria-selected="${this._tab === id}">
				<span class="fal ${icon} ve-mr-1"></span>${name}
			</button>`
				.vee.onn("click", () => {
					this._tab = id;
					this.doRender();
				})
				.vee.appendTo(wrpNav);
		});

		let eleContent;
		switch (this._tab) {
			case this.constructor.TAB_SKILLS: eleContent = this._render_tabSkills(s); break;
			case this.constructor.TAB_SPELLS: eleContent = this._render_tabSpells(s); break;
			case this.constructor.TAB_INVENTORY: eleContent = this._render_tabInventory(s); break;
			case this.constructor.TAB_CREATURES: eleContent = this._creatures.render(s); break;
			case this.constructor.TAB_FEATURES: eleContent = this._render_tabFeatures(s); break;
			case this.constructor.TAB_BACKGROUND: eleContent = this._render_tabBackground(s); break;
			case this.constructor.TAB_NOTES: eleContent = this._render_tabNotes(); break;
			default: eleContent = this._render_tabActions(s);
		}

		return veT`<div class="ve-flex-col ve-charsheet__wrp-tabs">
			${wrpNav}
			<div class="ve-flex-col ve-charsheet__tab-content" role="tabpanel">${eleContent}</div>
		</div>`;
	}

	_render_tabSkills (s) {
		return veT`<div class="ve-flex-col ve-charsheet__tab-skills">
			${this._render_getSaves(s)}
			${this._render_getSkills(s)}
			${this._render_getProficiencies(s)}
		</div>`;
	}

	// region Actions

	_render_tabActions (s) {
		const rowsWeapons = s.attacks.map(atk => {
			const propAbvs = CharBuilderUtil.getItemProperties(atk.item);
			const props = (atk.item.property || [])
				.map(it => Renderer.item.getProperty(typeof it === "string" ? it : it.uid, {isIgnoreMissing: true})?.name)
				.filter(Boolean);
			return this.constructor._getAttackRowHtml({
				s,
				atk,
				name: `${atk.item.name}`,
				htmlName: `${Renderer.get().render(`{@item ${atk.item.name}|${atk.item.source}}`)}${atk.isProficient ? "" : ` <span class="ve-muted ve-small" title="Not proficient">(not proficient)</span>`}`,
				range: atk.item.range ? `${atk.item.range} ft.` : (propAbvs.includes("R") ? "10 ft." : "5 ft."),
				notes: [...props.map(p => `${p}`.toTitleCase()), ...atk.notes],
			});
		});

		// Everyone can make an unarmed strike
		rowsWeapons.push(...[...s.naturalWeapons, s.unarmedStrike].map(atk => this.constructor._getAttackRowHtml({s, atk, name: atk.name, htmlName: atk.name.qq(), range: atk.range, notes: atk.notes})));

		const spellAttacks = this._getSpellGroupsVisible(s).filter(grp => grp.ability).map(grp => `<div class="ve-flex-v-center ve-flex-wrap ve-charsheet__row">
			<div class="ve-bold ve-mr-2">${grp.name.qq()}</div>
			<div class="ve-mr-3">Spell attack ${CharSheetRolls.getHtml({s, bonus: grp.attack, tags: CharSheetRolls.getTagsSpellAttack(grp), name: `${grp.name} Spell Attack`, context: {type: "hit"}})}</div>
			<div>Save DC <b>${grp.dc}</b> <span class="ve-muted ve-small">(${Parser.attAbvToFull(grp.ability)})</span></div>
		</div>`);

		const btnAddWeapon = veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-ml-auto ve-print__hidden" title="Add weapons in the Inventory tab">Manage</button>`
			.vee.onn("click", () => {
				this._tab = this.constructor.TAB_INVENTORY;
				this.doRender();
			});

		return veT`<div class="ve-flex-col">
			${this._effects.getBox({s, fnGetPips: res => this._render_getResourcePips(res)})}
			<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-flex-v-center ve-charsheet__box-title">Attacks${btnAddWeapon}</div>
				<div class="ve-overflow-x-auto">
					<table class="ve-w-100 ve-charsheet__table">
						<thead><tr><th class="ve-text-left">Attack</th><th>Range</th><th>Hit</th><th class="ve-text-left">Damage</th><th class="ve-text-left">Notes</th></tr></thead>
						<tbody>${rowsWeapons.join("")}</tbody>
					</table>
				</div>
				${s.attacks.length ? "" : `<div class="ve-small ve-muted ve-italic ve-mt-1">Equip a weapon in the Inventory tab to see it here.</div>`}
			</div>
			${spellAttacks.length ? `<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-charsheet__box-title">Spellcasting</div>
				${spellAttacks.join("")}
			</div>` : ""}
			${this._render_getActions(s)}
		</div>`;
	}

	static _getAttackRowHtml ({s, atk, name, htmlName, range, notes}) {
		const htmlType = atk.damageType ? ` <span class="ve-small">${Parser.dmgTypeToFull(atk.damageType).toTitleCase().qq()}</span>` : "";
		const htmlsExtra = [
			atk.damageVersatileRoll ? `Two-handed: ${Renderer.get().render(`{@damage ${atk.damageVersatileRoll}||${name} (two-handed)}`)}` : null,
			...(atk.damage ? atk.extraDice : []).map(({dice, type, label}) => `+${Renderer.get().render(`{@damage ${dice}||${label}}`)}${type ? ` ${type}` : ""} (${label.qq()})`),
		].filter(Boolean);
		return `<tr>
			<td>${htmlName}</td>
			<td class="ve-text-center ve-no-wrap">${range.qq()}</td>
			<td class="ve-text-center ve-no-wrap">${CharSheetRolls.getHtml({s, bonus: atk.toHit, tags: atk.rollTags, name, context: {type: "hit"}})}</td>
			<td class="ve-no-wrap">${atk.damage ? `${atk.damageRoll ? Renderer.get().render(`{@damage ${atk.damageRoll.qq()}||${name}}`) : `${atk.damage}`.qq()}${htmlType}` : "\u2014"}${htmlsExtra.map(it => `<div class="ve-small ve-muted">${it}</div>`).join("")}</td>
			<td class="ve-small ve-muted ve-charsheet__cell-notes">${notes.join(", ").qq()}</td>
		</tr>`;
	}

	static _ACTION_TYPES = [
		{type: CharBuilderResources.ACTION_TYPE_ACTION, name: "Actions"},
		{type: CharBuilderResources.ACTION_TYPE_BONUS, name: "Bonus Actions"},
		{type: CharBuilderResources.ACTION_TYPE_REACTION, name: "Reactions"},
	];

	/** Actions, Bonus Actions, and Reactions: those anyone can take, and those the character's features give. */
	_render_getActions (s) {
		const actions = CharBuilderResources.getFeatureActions({features: s.features, resources: s.resources});
		const isOne = this._isRules2024();

		const sections = this.constructor._ACTION_TYPES.map(({type, name}) => {
			const rows = actions
				.filter(act => act.type === type)
				.map(act => {
					const ele = CharBuilderStepBase.getCollapsible({
						title: act.name.qq(),
						metaParts: [act.origin.qq()],
						fnGetEntries: () => act.entry.entries || [],
					});
					this._doAddResourcePipsToHead(ele, act.resources);
					return ele;
				});

			let htmlStandard = "";
			if (type === CharBuilderResources.ACTION_TYPE_ACTION) {
				const names = isOne ? this.constructor._COMBAT_ACTIONS_ONE : this.constructor._COMBAT_ACTIONS;
				htmlStandard = names.map(it => Renderer.get().render(`{@action ${it}${isOne ? "|XPHB" : ""}}`)).join(", ");
			} else if (type === CharBuilderResources.ACTION_TYPE_REACTION) {
				htmlStandard = Renderer.get().render(`{@action Opportunity Attack${isOne ? "|XPHB" : ""}}`);
			}

			if (!rows.length && !htmlStandard) return null;

			return veT`<div class="ve-flex-col ve-mb-2">
				<div class="ve-charsheet__actions-head">${name}</div>
				${rows}
				${htmlStandard ? `<div class="ve-small ve-mt-1">${rows.length ? `<span class="ve-muted">Also: </span>` : ""}${htmlStandard}</div>` : ""}
			</div>`;
		}).filter(Boolean);

		// Other limited uses, which aren't actions (e.g. Arcane Recovery)
		const keysShown = new Set(actions.flatMap(act => act.resources.map(res => res.key)));
		const resourcesOther = s.resources.filter(res => !keysShown.has(res.key));
		const rowsOther = resourcesOther.map(res => {
			if (res.counterId && this._counters.isEditing(res.counterId)) return this._counters.getRowEdit(res.counterId);
			const entry = res.entry || CharBuilderResources.getEntryOfResource(s.features, res);
			const ele = CharBuilderStepBase.getCollapsible({
				title: res.name.qq(),
				metaParts: [res.origin.qq()],
				fnGetEntries: () => res.counterId ? [`Your own counter: ${CharBuilderResources.getRechargeText(res)}.`] : entry?.entries || [],
			});
			if (res.counterId) ele.querySelector(".ve-charbuilder__collapsible-end").append(this._counters.getBtnEdit(res.counterId));
			this._doAddResourcePipsToHead(ele, [res]);
			return ele;
		});
		sections.push(veT`<div class="ve-flex-col ve-mb-2">
			<div class="ve-flex-v-center ve-charsheet__actions-head"><span class="ve-mr-auto">Other</span>${this._counters.getBtnAdd()}</div>
			${rowsOther}
		</div>`);

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-charsheet__box-title">Actions in Combat</div>
			${sections}
		</div>`;
	}

	// endregion

	// region Spells

	/**
	 * Class spellcasting, then the spells the species, background, and feats grant; each with its ability, attack and
	 * save DC (if any).
	 */
	static _getSpellGroups (s) {
		// A class's own granted spells (e.g. Domain Spells) are listed with its other spells
		const grantedRemaining = [...s.grantedSpells];
		const casterGroups = s.spellcasting.map(sc => {
			const grantedMerged = grantedRemaining.filter(gs => gs.cls === sc.cls && (!gs.ability || gs.ability === sc.ability));
			grantedMerged.forEach(gs => grantedRemaining.splice(grantedRemaining.indexOf(gs), 1));
			const spellsChosen = new Set(sc.spells);
			// (A Warlock's Mystic Arcanum: one spell each of level 6 and up, cast once per Long Rest)
			const isArcanum = sp => sc.cls.name === "Warlock" && sp.level > 5;
			return {
				key: `caster__${sc.cls.name}|${sc.cls.source}`.toLowerCase(),
				name: sc.cls.name,
				htmlTitle: `${sc.cls.name}${sc.sc ? ` <span class="ve-small ve-muted">(${(sc.sc.shortName || sc.sc.name).qq()})</span>` : ""}`,
				ability: sc.ability,
				attack: sc.attack,
				dc: sc.dc,
				spells: [
					...sc.spells.map(sp => isArcanum(sp)
						? {sp, usage: "Mystic Arcanum", useKey: `arcanum__${sp.level}`, usesMax: 1, isSlots: false}
						: {sp, usage: null}),
					...grantedMerged.flatMap(gs => gs.spells).filter(({sp}) => !spellsChosen.has(sp)),
				],
				caster: sc,
			};
		});

		return [
			...casterGroups,
			...grantedRemaining.map(gs => ({
				key: `granted__${gs.key}`,
				name: gs.name,
				htmlTitle: gs.name === gs.prefix ? gs.name.qq() : `${gs.name.qq()} <span class="ve-small ve-muted">(${gs.prefix.qq()})</span>`,
				ability: gs.ability,
				attack: gs.attack,
				dc: gs.dc,
				spells: gs.spells,
			})),
		];
	}

	/** The spell groups not hidden (in edit mode) on the sheet. */
	_getSpellGroupsVisible (s) {
		const hidden = this._state.spellGroupsHidden || {};
		return this.constructor._getSpellGroups(s).filter(grp => !hidden[grp.key]);
	}

	/** In edit mode: which spellcasting sources (e.g. a class, or a feat) are shown on the sheet. */
	_render_getSpellGroupsVisibility (groupsAll) {
		const hidden = this._state.spellGroupsHidden || {};
		const rows = groupsAll.map(grp => {
			const cb = veT`<input type="checkbox" class="ve-mr-2">`;
			cb.checked = !hidden[grp.key];
			cb.vee.onn("change", () => this._ui.setStateObjKey("spellGroupsHidden", grp.key, cb.checked ? undefined : true));
			return veT`<label class="ve-flex-v-center ve-mb-0 ve-mr-3 ve-clickable">${cb}<span>${grp.htmlTitle}</span></label>`;
		});
		return veT`<div class="ve-flex-col ve-charsheet__box ve-print__hidden">
			<div class="ve-charsheet__box-title">Spellcasting Sources</div>
			<div class="ve-small ve-muted ve-mb-1">Untick a source to hide its spells on the sheet.</div>
			<div class="ve-flex ve-flex-wrap">${rows}</div>
		</div>`;
	}

	_render_tabSpells (s) {
		const groupsAll = this.constructor._getSpellGroups(s);
		const groups = this._getSpellGroupsVisible(s);
		const wrpVisibility = this._isEdit && groupsAll.length ? this._render_getSpellGroupsVisibility(groupsAll) : null;

		if (!groupsAll.length) {
			return veT`<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-muted ve-italic">This character can't cast spells.</div>
			</div>`;
		}

		if (!groups.length) {
			return veT`<div class="ve-flex-col">
				${wrpVisibility}
				<div class="ve-flex-col ve-charsheet__box">
					<div class="ve-muted ve-italic">All spellcasting sources are hidden.${this._isEdit ? "" : " Use <b>Edit</b> to show them."}</div>
				</div>
			</div>`;
		}

		const casters = groups.filter(grp => grp.ability).map(grp => veT`<div class="ve-flex-col ve-flex-vh-center ve-charsheet__caster">
			<div class="ve-bold">${grp.htmlTitle}</div>
			<div class="ve-flex ve-flex-wrap ve-flex-h-center ve-charsheet__caster-stats">
				<div class="ve-flex-col ve-flex-v-center"><div class="ve-charsheet__stat-val ve-charsheet__stat-val--sm">${CharBuilderUtil.getSignedNumber(s.abilities[grp.ability].mod)}</div><div class="ve-charsheet__stat-lbl">${grp.ability.toUpperCase()} Mod</div></div>
				<div class="ve-flex-col ve-flex-v-center"><div class="ve-charsheet__stat-val ve-charsheet__stat-val--sm">${CharSheetRolls.getHtml({s, bonus: grp.attack, tags: CharSheetRolls.getTagsSpellAttack(grp), name: `${grp.name} Spell Attack`, context: {type: "hit"}})}</div><div class="ve-charsheet__stat-lbl">Spell Attack</div></div>
				<div class="ve-flex-col ve-flex-v-center"><div class="ve-charsheet__stat-val ve-charsheet__stat-val--sm">${grp.dc}</div><div class="ve-charsheet__stat-lbl">Save DC</div></div>
			</div>
		</div>`);

		const wrpSlots = this._render_getSpellSlots(s);

		// Group all spells by level, across classes and other sources
		const isMulti = groups.length > 1;
		const byLevel = {};
		groups.forEach(grp => {
			grp.spells.forEach(entry => (byLevel[entry.sp.level] ||= []).push({...entry, grp}));
		});

		const wrpLevels = veT`<div class="ve-flex-col"></div>`;
		Object.keys(byLevel)
			.map(Number)
			.sort(SortUtil.ascSort)
			.forEach(lvl => {
				const spells = byLevel[lvl].sort((a, b) => SortUtil.ascSortLower(a.sp.name, b.sp.name));
				veT`<div class="ve-charsheet__spell-level-head">${lvl === 0 ? "Cantrips" : `${Parser.getOrdinalForm(lvl)} Level`}</div>`.vee.appendTo(wrpLevels);
				spells.forEach(entry => this._render_getSpellRow({s, entry, isMulti}).vee.appendTo(wrpLevels));
			});

		if (!Object.keys(byLevel).length) {
			veT`<div class="ve-muted ve-italic ve-small ve-mt-2">No spells chosen yet. Use <b>${groups.some(grp => grp.caster?.prepareMode) ? "Prepare" : "Manage Spells"}</b> to choose them.</div>`.vee.appendTo(wrpLevels);
		}

		return veT`<div class="ve-flex-col">
			${wrpVisibility}
			${casters.length ? veT`<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-flex ve-flex-wrap ve-flex-h-center ve-charsheet__casters">${casters}</div>
			</div>` : null}
			${wrpSlots}
			<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-flex-v-center ve-flex-wrap ve-charsheet__box-title">Spells${this._render_getPrepareds(groups)}</div>
				${wrpLevels}
			</div>
		</div>`;
	}

	_render_getSpellSlots (s) {
		const {slots, pact} = s.slots;
		const rows = [];

		slots.forEach((total, ix) => {
			if (!total) return;
			const spent = s.slotsSpent[ix] || 0;
			const pips = this._render_getUsePips({
				total,
				spent,
				title: `${Parser.getOrdinalForm(ix + 1)}-level slot`,
				fnSet: nxt => {
					const arr = [...(this._state.slotsSpent || [])];
					while (arr.length < 9) arr.push(0);
					arr[ix] = nxt;
					this._state.slotsSpent = arr;
				},
			});
			rows.push(veT`<div class="ve-flex-v-center ve-charsheet__slot-row">
				<div class="ve-charsheet__slot-lbl">${Parser.getOrdinalForm(ix + 1)}</div>
				${pips}
				<div class="ve-small ve-muted ve-ml-2">${total - spent}/${total}</div>
			</div>`);
		});

		if (pact?.count) {
			rows.push(veT`<div class="ve-flex-v-center ve-charsheet__slot-row" title="Pact Magic slots are regained on a short or long rest">
				<div class="ve-charsheet__slot-lbl">Pact (${Parser.getOrdinalForm(pact.level)})</div>
				${this._render_getUsePips({total: pact.count, spent: s.pactSpent, title: "Pact Magic slot", fnSet: nxt => this._state.pactSlotsSpent = nxt})}
				<div class="ve-small ve-muted ve-ml-2">${pact.count - s.pactSpent}/${pact.count}</div>
			</div>`);
		}

		if (!rows.length) return null;

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-charsheet__box-title">Spell Slots</div>
			<div class="ve-flex ve-flex-wrap ve-charsheet__slots">${rows}</div>
		</div>`;
	}

	/* -------------------------------------------- */

	// region Prepared spells

	/** The builder's Spells step, on its own: to choose spells, or prepare them. */
	_pDoOpenSpells () { return this._pFnOpenBuilder(CHARBUILDER_STEP_SPELLS, {isStepOnly: true}); }

	/**
	 * In the Spells header: for each class which prepares spells after a Long Rest, how many are prepared; and a button
	 *  to change them (or for other classes, to change spells).
	 */
	_render_getPrepareds (groups) {
		const casters = groups.map(grp => grp.caster).filter(Boolean);
		if (!casters.length) return null;
		const preparers = casters.filter(caster => caster.prepareMode && caster.uidsPrepared && caster.maxSpellLevel > 0);

		const btn = veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-print__hidden" title="${preparers.length ? "Change your prepared spells, e.g. after a Long Rest" : "Change your spells"}"><span class="fas fa-book-open ve-mr-1"></span>${preparers.length ? "Prepare" : "Manage Spells"}</button>`
			.vee.onn("click", () => this._pDoOpenSpells());

		return veT`<div class="ve-flex-v-center ve-flex-wrap ve-ml-auto ve-charsheet__prepareds">
			${preparers.map(caster => this._render_getPrepared(caster, {isMulti: preparers.length > 1})).join("")}
			${btn}
		</div>`;
	}

	_render_getPrepared (caster, {isMulti}) {
		const cnt = caster.uidsPrepared.size;
		const max = caster.cntPrepared;
		const clsCnt = max == null ? "" : cnt === max ? "text-success" : cnt > max ? "text-danger" : "text-warning";

		return `<span>${isMulti ? `${caster.cls.name.qq()} ` : ""}Prepared: <span class="${clsCnt}">${cnt}${max != null ? `/${max}` : ""}</span></span>`;
	}

	/** Toggle whether a spell from a spellbook is prepared. */
	_doTogglePrepared ({caster, sp}) {
		const uid = this._ui.constructor.getUid(sp);
		const uids = new Set(caster.uidsPrepared);
		if (uids.has(uid)) uids.delete(uid);
		else {
			if (caster.cntPrepared != null && uids.size >= caster.cntPrepared) {
				JqueryUtil.doToast({type: "warning", content: `You can prepare ${caster.cntPrepared} spell${caster.cntPrepared === 1 ? "" : "s"}; unprepare one first.`});
				return;
			}
			uids.add(uid);
		}
		this._ui.summary.doSetPreparedSpellUids(caster.cls, caster.prepareMode, uids);
	}

	// endregion

	_render_getSpellRow ({s, entry, isMulti}) {
		const {sp, grp, usage = null, useKey = null, usesMax = null} = entry;
		const flags = [
			sp.duration?.some(d => d.concentration) ? `<span class="ve-charsheet__spell-flag" title="Concentration">C</span>` : "",
			sp.meta?.ritual ? `<span class="ve-charsheet__spell-flag" title="Ritual">R</span>` : "",
		].join("");

		let ptHit = "";
		if (grp.attack != null && sp.spellAttack?.length) ptHit = CharSheetRolls.getHtml({s, bonus: grp.attack, tags: CharSheetRolls.getTagsSpellAttack(grp), name: sp.name, context: {type: "hit"}});
		else if (grp.dc != null && sp.savingThrow?.length) ptHit = `${sp.savingThrow.map(it => it.slice(0, 3).toUpperCase()).join("/")} ${grp.dc}`;

		let ptTime = "";
		let ptTimeShort = "";
		let ptRange = "";
		try {
			ptTime = sp.time ? Parser.spTimeListToFull(sp.time, sp.meta, {isStripTags: true}) : "";
			ptTimeShort = (sp.time || []).map(it => `${it.number || 1} ${Parser.spTimeUnitToFull(it.unit)}${(it.number || 1) > 1 ? "s" : ""}`).join(" or ");
			ptRange = sp.range ? Parser.spRangeToFull(sp.range) : "";
		} catch (e) {
			// Homebrew may have unusual data; show what we can
		}

		const metaParts = [
			isMulti ? grp.name.qq() : null,
			// ("Known" says nothing on the sheet, as every spell listed is known; nor "1/day" etc., shown by the pips)
			usage === "Known" || (useKey && usesMax) ? null : usage,
			ptTimeShort,
			ptRange,
			ptHit,
		].filter(Boolean);

		const ele = CharBuilderStepBase.getCollapsible({
			title: `${Renderer.get().render(`{@spell ${sp.name}|${sp.source}}`)}${flags}`,
			metaParts,
			fnGetEntries: () => [
				`{@i ${Parser.spLevelSchoolMetaToFull(sp.level, sp.school, sp.meta, sp.subschools)}}`,
				`{@b Casting Time:} ${ptTime || "\u2014"}; {@b Range:} ${ptRange || "\u2014"}; {@b Components:} ${sp.components ? Parser.spComponentsToFull(sp.components, sp.level, {isPlainText: true}) : "\u2014"}; {@b Duration:} ${sp.duration ? Parser.spDurationToFull(sp.duration, {isPlainText: true}) : "\u2014"}`,
				...(sp.entries || []),
				...(sp.entriesHigherLevel || []),
			],
		});

		// A Wizard's spellbook spells: prepared or not (click to change)
		// (Spells which a class feature grants, which have a usage, are always prepared)
		const caster = grp.caster;
		const isPreparable = caster?.prepareMode === CharBuilderUtil.PREPARE_MODE_SPELLBOOK && !!caster.uidsPrepared && sp.level > 0 && usage == null;
		const isPrepared = !isPreparable || caster.uidsPrepared.has(this._ui.constructor.getUid(sp));

		const eleEnd = ele.querySelector(".ve-charbuilder__collapsible-end");
		const btnCast = this._casting.getBtnCast({s, entry: {...entry, isUnprepared: !isPrepared}});
		if (btnCast) eleEnd.append(btnCast);

		// Spells cast a limited number of times, e.g. "1/day"
		if (useKey && usesMax) {
			const spent = Math.max(0, Math.min(usesMax, Number(this._state.usesSpent?.[useKey]) || 0));
			const pips = this._render_getUsePips({total: usesMax, spent, title: `${sp.name} (${usage})`, fnSet: nxt => this._setUsesSpent(useKey, nxt)});
			eleEnd.append(pips);
		}

		if (isPreparable) {
			const btn = veT`<button class="ve-charsheet__pip ve-charsheet__pip--prepared ${isPrepared ? "ve-charsheet__pip--filled" : ""} ve-mr-2 ve-no-shrink" title="${isPrepared ? "Prepared (click to unprepare)" : "Not prepared (click to prepare)"}"></button>`
				.vee.onn("click", evt => {
					evt.stopPropagation();
					this._doTogglePrepared({caster, sp});
				});
			ele.querySelector(".ve-charbuilder__collapsible-head")?.prepend(btn);
			ele.classList.toggle("ve-charsheet__spell--unprepared", !isPrepared);
		}

		return ele;
	}

	// endregion

	// region Inventory

	_render_tabInventory (s) {
		const entries = s.inventory.entries;
		const isAttunement = entries.some(entry => CharBuilderItemEffects.isAttunable(entry.item));
		const getResource = entry => s.resources.find(res => res.itemKey === entry.key);

		const rows = entries.map(entry => {
			const cbEquipped = CharBuilderSummary.isEquippable(entry.item)
				? veT`<input type="checkbox" title="Equipped">`
				: null;
			if (cbEquipped) {
				cbEquipped.checked = !!entry.isEquipped;
				cbEquipped.vee.onn("change", () => this._setItemState(entry.key, {isEquipped: cbEquipped.checked}));
			}

			const cbAttuned = CharBuilderItemEffects.isAttunable(entry.item)
				? veT`<input type="checkbox" title="Attuned${CharBuilderItemEffects.isAttunementNeeded(entry.item) ? " (its magic only works while you are)" : ""}">`
				: null;
			if (cbAttuned) {
				cbAttuned.checked = entry.isAttuned;
				cbAttuned.vee.onn("change", () => this._setItemState(entry.key, {isAttuned: cbAttuned.checked || undefined}));
			}
			const cellAttuned = isAttunement ? veT`<td class="ve-text-center">${cbAttuned}</td>` : null;

			const iptQuantity = this._getIptNumber({
				value: entry.quantity,
				min: 0,
				clazz: "ve-charsheet__ipt-qty",
				title: "Quantity",
				fnChange: nxt => {
					if (entry.customId) {
						this._state.customItems = (this._state.customItems || []).map(it => it.id === entry.customId ? {...it, quantity: nxt} : it);
						this._setItemState(entry.key, {quantity: undefined});
						return;
					}
					this._setItemState(entry.key, {quantity: nxt});
				},
			});

			const btnRemove = veT`<button class="ve-btn ve-btn-danger ve-btn-xxs" title="Remove"><span class="glyphicon glyphicon-trash"></span></button>`
				.vee.onn("click", () => {
					if (entry.customId) {
						this._state.customItems = (this._state.customItems || []).filter(it => it.id !== entry.customId);
						this._setItemState(entry.key, {quantity: undefined, isEquipped: undefined});
						return;
					}
					this._setItemState(entry.key, {isRemoved: true});
				});

			const qty = entry.quantity || 0;
			const weightTotal = entry.weight ? entry.weight * qty : null;
			const valueTotal = entry.valueCp ? entry.valueCp * qty : null;

			// An item made on the sheet: its name, weight, and value (of one) are edited in place
			if (entry.isHomebrew) {
				const fnSet = patch => this._setCustomItem(entry.customId, patch);
				const iptName = veT`<input class="ve-form-control ve-input-xs ve-charsheet__ipt-item-name" type="text" placeholder="Item name" title="Name" data-custom-id="${`${entry.customId}`.qq()}">`;
				iptName.value = entry.name;
				iptName.vee.onn("change", () => fnSet({name: iptName.value.trim()}));
				iptName.vee.onn("keydown", evt => { if (evt.key === "Enter") iptName.blur(); });

				const iptWeight = this._getIptDecimal({value: entry.weight, title: "Weight of one, in pounds", suffix: "lb.", fnChange: nxt => fnSet({weight: nxt})});
				const iptValue = this._getIptDecimal({value: entry.valueCp / 100, title: "Value of one, in gold pieces", suffix: "gp", fnChange: nxt => fnSet({value: Math.round(nxt * 100)})});

				return veT`<tr>
					<td class="ve-text-center"></td>
					${cellAttuned}
					<td>${iptName}</td>
					<td class="ve-text-center">${iptQuantity}</td>
					<td class="ve-text-center ve-small ve-no-wrap" title="${weightTotal != null && qty > 1 ? `${this.constructor._getWeightText(weightTotal)} in all` : ""}">${iptWeight}</td>
					<td class="ve-text-center ve-small ve-no-wrap" title="${valueTotal != null && qty > 1 ? `${this.constructor._getValueText(valueTotal)} in all` : ""}">${iptValue}</td>
					<td class="ve-text-center ve-print__hidden">${btnRemove}</td>
				</tr>`;
			}

			const htmlName = entry.item
				? Renderer.get().render(`{@item ${entry.item.name}|${entry.item.source}}`)
				: (entry.kind === "special" ? Renderer.get().render(entry.name) : entry.name.qq());

			// E.g. a Kensei's chosen weapons
			const marks = CharBuilderAttacks.getWeaponMarksForItem(s.weaponMarks, entry.item).map(({id, name, title}) => {
				const cb = veT`<input type="checkbox" class="ve-mr-1">`;
				cb.checked = entry.marks.includes(id);
				cb.vee.onn("change", () => {
					const nxt = [...entry.marks.filter(it => it !== id), ...(cb.checked ? [id] : [])];
					this._setItemState(entry.key, {marks: nxt.length ? nxt : undefined});
				});
				return veT`<label class="ve-flex-v-center ve-mb-0 ve-mr-2 ve-small ve-muted ve-clickable" title="${title.qq()}">${cb}${name}</label>`;
			});
			const res = getResource(entry);

			return veT`<tr class="${entry.isEquipped ? "ve-charsheet__row--equipped" : ""}">
				<td class="ve-text-center">${cbEquipped}</td>
				${cellAttuned}
				<td>
					${htmlName}
					${marks.length ? veT`<div class="ve-flex ve-flex-wrap">${marks}</div>` : ""}
					${res ? veT`<div class="ve-flex-v-center ve-flex-wrap"><span class="ve-small ve-muted ve-mr-1">Charges</span>${this._render_getResourcePips(res)}</div>` : ""}
				</td>
				<td class="ve-text-center">${iptQuantity}</td>
				<td class="ve-text-center ve-small ve-no-wrap" ${weightTotal != null && qty > 1 ? `title="${this.constructor._getWeightText(entry.weight)} each"` : ""}>${weightTotal != null ? this.constructor._getWeightText(weightTotal) : "\u2014"}</td>
				<td class="ve-text-center ve-small ve-no-wrap" ${valueTotal != null && qty > 1 ? `title="${this.constructor._getValueText(entry.valueCp)} each"` : ""}>${valueTotal != null ? this.constructor._getValueText(valueTotal) : "\u2014"}</td>
				<td class="ve-text-center ve-print__hidden">${btnRemove}</td>
			</tr>`;
		});

		const btnAdd = veT`<button class="ve-btn ve-btn-primary ve-btn-xs ve-print__hidden"><span class="glyphicon glyphicon-plus ve-mr-1"></span>Add Items</button>`
			.vee.onn("click", async () => {
				const selected = await this._ui.modalFilterItems.pGetUserSelection();
				if (!selected?.length) return;
				const toAdd = selected
					.map(li => this._ui.items.find(it => it.name === li.name && it.source === li.values.sourceJson))
					.filter(Boolean)
					.map(it => ({id: CryptUtil.uid(), uid: this._ui.constructor.getUid(it), quantity: 1}));
				this._state.customItems = [...(this._state.customItems || []), ...toAdd];
			});

		const btnAddCustom = veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-ml-1 ve-print__hidden" title="Add an item of your own, with a name, weight, and value"><span class="glyphicon glyphicon-pencil ve-mr-1"></span>Add Custom</button>`
			.vee.onn("click", () => {
				const id = CryptUtil.uid();
				this._state.customItems = [...(this._state.customItems || []), {id, isHomebrew: true, name: "", weight: 0, value: 0, quantity: 1}];
				// Name it straight away (once the sheet has re-rendered, which is debounced)
				setTimeout(() => this._wrpSheet?.querySelector(`.ve-charsheet__ipt-item-name[data-custom-id="${id}"]`)?.focus(), 100);
			});

		return veT`<div class="ve-flex-col">
			${this._render_getCurrency(s)}
			<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-flex-v-center ve-flex-wrap ve-charsheet__box-title">
					<span class="ve-mr-auto">Equipment</span>
					${btnAdd}
					${btnAddCustom}
				</div>
				${entries.length ? veT`<div class="ve-overflow-x-auto"><table class="ve-w-100 ve-charsheet__table ve-charsheet__table--inventory">
					<thead><tr><th title="Equipped">Eq.</th>${isAttunement ? `<th title="Attuned: ${s.attunement.count} of ${s.attunement.max}">Att. <span class="${s.attunement.count > s.attunement.max ? "text-danger" : ""}">${s.attunement.count}/${s.attunement.max}</span></th>` : ""}<th class="ve-text-left">Item</th><th>Qty</th><th>Weight</th><th>Value</th><th class="ve-print__hidden"></th></tr></thead>
					<tbody>${rows}</tbody>
				</table></div>` : `<div class="ve-muted ve-italic ve-small">No equipment.</div>`}
				${this._render_getEncumbrance(s)}
			</div>
		</div>`;
	}

	/** The weight carried, and whether it slows the character. */
	_render_getEncumbrance (s) {
		const {weight, weightCoins, capacity, mode, status} = s.encumbrance;

		let selMode = null;
		if (this._isEdit) {
			selMode = veT`<select class="ve-form-control ve-input-xs ve-ml-2 ve-charsheet__sel-encumbrance" title="Whether the weight you carry slows you">
				<option value="standard">Carrying capacity</option>
				<option value="variant">Variant encumbrance</option>
				<option value="off">Ignore weight</option>
			</select>`;
			selMode.value = mode;
			selMode.vee.onn("change", () => this._state.encumbranceMode = selMode.value);
		}

		const parts = [
			`Total weight: ${this.constructor._getWeightText(weight)}${weightCoins >= 0.01 ? ` <span title="50 coins weigh a pound">(coins ${this.constructor._getWeightText(weightCoins)})</span>` : ""}`,
			capacity ? `Carrying capacity: ${this.constructor._getWeightText(capacity)}` : null,
			status ? `<span class="text-danger" title="Slows you${s.encumbrance.isRollsPenalized ? ", and gives disadvantage on Strength, Dexterity, and Constitution rolls" : ""}">${status}</span>` : null,
		].filter(Boolean);
		return veT`<div class="ve-flex-v-center ve-flex-wrap ve-flex-h-right ve-small ve-muted ve-mt-1"><span>${parts.join(" \u2022 ")}</span>${selMode}</div>`;
	}

	static _getWeightText (lb) { return `${Math.round(lb * 100) / 100} lb.`; }

	static _getValueText (cp) { return Parser.itemValueToFullMultiCurrency({value: cp}, {isShortForm: true}); }

	_setCustomItem (id, patch) {
		this._state.customItems = (this._state.customItems || []).map(it => it.id === id ? {...it, ...patch} : it);
	}

	/** A number which may have decimals (e.g. 0.5 lb.), with a unit after it. */
	_getIptDecimal ({value, fnChange, title, suffix}) {
		const ipt = veT`<input class="ve-form-control ve-input-xs ve-text-center ve-charsheet__ipt-num ve-charsheet__ipt-decimal" type="number" inputmode="decimal" min="0" step="any" title="${title.qq()}">`;
		ipt.value = `${Math.round((value || 0) * 100) / 100}`;
		ipt.vee.onn("change", () => {
			let nxt = Number(ipt.value);
			if (!isFinite(nxt) || nxt < 0) nxt = value || 0;
			nxt = Math.round(nxt * 100) / 100;
			ipt.value = `${nxt}`;
			this._isRenderPending = true;
			fnChange(nxt);
		});
		ipt.vee.onn("keydown", evt => { if (evt.key === "Enter") ipt.blur(); });
		return veT`<span class="ve-flex-v-center ve-flex-h-center">${ipt}<span class="ve-muted ve-ml-1">${suffix}</span></span>`;
	}

	_render_getCurrency (s) {
		const currency = s.inventory.currency;
		const ipts = [...Parser.COIN_ABVS].reverse().map(abv => {
			const ipt = this._getIptNumber({
				value: currency[abv] || 0,
				min: 0,
				clazz: "ve-charsheet__ipt-coin",
				title: Parser.coinAbvToFull(abv),
				fnChange: nxt => this._state.coinsOverride = {...currency, [abv]: nxt},
			});
			return veT`<label class="ve-flex-col ve-flex-v-center ve-charsheet__coin"><span class="ve-charsheet__coin-lbl ve-charsheet__coin-lbl--${abv}">${abv.toUpperCase()}</span>${ipt}</label>`;
		});

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-flex-v-center ve-charsheet__box-title">Currency <span class="ve-ml-auto ve-small ve-muted">${CurrencyUtil.getAsCopper(currency) ? `Total ${Math.round(CurrencyUtil.getAsCopper(currency)) / 100} gp` : ""}</span></div>
			<div class="ve-flex ve-flex-wrap ve-charsheet__coins">${ipts}</div>
		</div>`;
	}

	// endregion

	// region Features

	_render_tabFeatures (s) {
		const wrp = veT`<div class="ve-flex-col"></div>`;

		const btnAdd = this._isEdit ? this._render_getBtnAddFeature() : null;

		if (!s.features.length) {
			veT`<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-muted ve-italic">No features yet.</div>
				${btnAdd ? veT`<div class="ve-mt-2">${btnAdd}</div>` : ""}
			</div>`.vee.appendTo(wrp);
			return wrp;
		}

		if (btnAdd) veT`<div class="ve-flex-v-center ve-mb-2 ve-print__hidden">${btnAdd}<span class="ve-small ve-muted ve-ml-2">Remove a feature with its <span class="fas fa-trash-can"></span> button.</span></div>`.vee.appendTo(wrp);

		const byOrigin = {};
		s.features.forEach(f => (byOrigin[f.origin] ||= []).push(f));

		Object.entries(byOrigin).forEach(([origin, features]) => {
			const eles = features.map(f => {
				const ele = CharBuilderStepBase.getCollapsible({
					title: f.name.qq(),
					metaParts: [f.level ? `Level ${f.level}` : f.isCustom ? `<span title="Added on the character sheet">Added</span>` : null].filter(Boolean),
					fnGetEntries: () => f.entity.entries || [],
				});

				// Its uses, e.g. Rage's
				this._doAddResourcePipsToHead(ele, CharBuilderResources.getResourcesForFeature(s.resources, f));

				// (An added feat's ability score increase, spells, etc.)
				if (f.customId && f.isFeat && CharSheetFeatureChoices.hasChoices(this._ui, f.customId)) {
					const isIncomplete = CharSheetFeatureChoices.isIncomplete(this._ui, f.customId);
					if (this._isEdit || isIncomplete) {
						const btnChoices = veT`<button class="ve-btn ${isIncomplete ? "ve-btn-warning" : "ve-btn-default"} ve-btn-xxs ve-print__hidden" title="${isIncomplete ? "This feat has choices still to make" : "Change what you chose for this feat"}">Choices</button>`
							.vee.onn("click", evt => {
								evt.stopPropagation();
								CharSheetFeatureChoices.show(this._ui, f.customId);
							});
						ele.querySelector(".ve-charbuilder__collapsible-end").prepend(btnChoices);
					}
				}

				if (!this._isEdit) return ele;

				const btnRemove = veT`<button class="ve-btn ve-btn-danger ve-btn-xxs ve-ml-2 ve-charsheet__btn-feature-remove" title="Remove this feature"><span class="fas fa-trash-can"></span></button>`
					.vee.onn("click", evt => {
						evt.stopPropagation();
						this._doRemoveFeature(f);
					});
				ele.querySelector(".ve-charbuilder__collapsible-end").append(btnRemove);
				return ele;
			});

			veT`<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-charsheet__box-title">${origin.qq()}</div>
				${eles}
			</div>`.vee.appendTo(wrp);
		});

		return wrp;
	}

	_doRemoveFeature (f) {
		this._isRenderPending = true;
		if (f.customId) {
			// (Along with the spells chosen for it)
			const grantedSpells = {...(this._state.grantedSpells || {})};
			delete grantedSpells[`feat__custom_${f.customId}`];
			this._ui.proxyAssignSimple("state", {
				featuresCustom: (this._state.featuresCustom || []).filter(it => it.id !== f.customId),
				grantedSpells,
			});
			return;
		}
		this._state.featuresRemoved = {...(this._state.featuresRemoved || {}), [f.key]: true};
	}

	_doAddCustomFeature (custom) {
		this._isRenderPending = true;
		const id = CryptUtil.uid();
		this._state.featuresCustom = [...(this._state.featuresCustom || []), {id, ...custom}];
		return id;
	}

	/** Offer the sheet's existing categories (Species, Background, Feat, each class…) plus a new one. */
	async _pGetCustomFeatureCategory () {
		const {CATEGORY_FEAT, CATEGORY_OTHER} = CharBuilderSummary;
		const s = this._ui.summary.getSummary();
		const valNew = "New category\u2026";
		const categories = [
			...new Set([
				...s.classes.map(it => it.cls.name),
				...s.features.map(f => f.origin),
				"Species",
				"Background",
				CATEGORY_FEAT,
			]),
		].filter(it => it !== CATEGORY_OTHER);
		categories.push(CATEGORY_OTHER);
		const category = await InputUiUtil.pGetUserEnum({
			title: "Category",
			values: [...categories, valNew],
			default: CATEGORY_OTHER,
			isResolveItem: true,
		});
		if (category == null || typeof category === "symbol") return null;
		if (category !== valNew) return category;
		const categoryNew = await InputUiUtil.pGetUserString({title: "New Category Name"});
		return categoryNew?.trim() || null;
	}

	_render_getBtnAddFeature () {
		const pAddFromModal = async ({modalFilter, entities, fnGetCustom}) => {
			const selected = await modalFilter.pGetUserSelection();
			if (!selected?.length) return;
			const ids = selected
				.map(li => entities.find(it => it.name === li.name && it.source === li.values.sourceJson))
				.filter(Boolean)
				.map(ent => this._doAddCustomFeature(fnGetCustom(ent)));
			// Its choices (e.g. of an ability to increase) are made straight away; those of several, one by one from their rows
			if (ids.length === 1 && CharSheetFeatureChoices.hasChoices(this._ui, ids[0])) CharSheetFeatureChoices.show(this._ui, ids[0]);
		};

		const menu = this._menuAddFeature ||= ContextUtil.getMenu([
			new ContextUtil.Action("Feat\u2026", () => pAddFromModal({
				modalFilter: this._ui.modalFilterFeats,
				entities: this._ui.feats,
				fnGetCustom: feat => ({featUid: this._ui.constructor.getUid(feat)}),
			})),
			new ContextUtil.Action("Class Option (e.g. Invocation, Fighting Style)\u2026", () => pAddFromModal({
				modalFilter: this._ui.modalFilterOptionalFeatures,
				entities: this._ui.optionalfeatures,
				fnGetCustom: of => ({optFeatureUid: this._ui.constructor.getUid(of)}),
			})),
			null,
			new ContextUtil.Action("Custom Feature\u2026", async () => {
				const name = await InputUiUtil.pGetUserString({title: "Feature Name"});
				if (!name?.trim()) return;
				const category = await this._pGetCustomFeatureCategory();
				if (category == null) return;
				const text = await InputUiUtil.pGetUserText({title: `${name.trim()}: Description (optional; 5etools tags such as {@spell fireball} work)`});
				this._doAddCustomFeature({name: name.trim(), category, text: text || ""});
			}),
		]);

		return veT`<button class="ve-btn ve-btn-primary ve-btn-xs ve-print__hidden"><span class="glyphicon glyphicon-plus ve-mr-1"></span>Add Feature <span class="caret"></span></button>`
			.vee.onn("click", evt => ContextUtil.pOpenMenu(evt, menu));
	}

	// endregion

	// region Notes

	/** A plain text editor, as in the DM Screen's Note Box: CTRL-Q on an inline roll or a tag rolls or shows it. */
	_render_tabNotes () {
		const ipt = this._getIptText({
			prop: "notes",
			isTextarea: true,
			rows: 20,
			clazz: "ve-charsheet__notes",
			placeholder: "Notes, e.g. quests, people met, loot to share...\nSupports inline rolls and content tags (CTRL-Q with the cursor on one to use it):\n \u2022 Inline rolls, [[1d20+2]]\n \u2022 Content tags, {@creature goblin}, {@spell fireball}\n \u2022 Links, {@link https://5e.tools}",
		});
		ipt.vee.onn("keydown", async evt => {
			if (!(EventUtil.isCtrlMetaKey(evt) && EventUtil.getKeyIgnoreCapsLock(evt) === "q")) return;
			evt.preventDefault();

			// An inline roll, e.g. [[1d20+2]], rolled as the character
			const pos = ipt.selectionStart;
			const ixStart = ipt.value.lastIndexOf("[[", pos);
			const ixEnd = ipt.value.indexOf("]]", Math.max(ixStart, pos - 1));
			const isInRoll = ~ixStart && ~ixEnd && !ipt.value.slice(ixStart, Math.max(ixStart, pos - 1)).includes("]]");
			if (isInRoll) {
				const toRoll = ipt.value.slice(ixStart + 2, ixEnd).trim();
				if (toRoll) await Renderer.dice.pRoll2(toRoll, {isUser: false, name: this._state.name || "Character"});
				return;
			}

			// A content tag, e.g. {@spell fireball}, as in the DM Screen
			await NoteBox.prototype._pDoHandleCtrlQ.call({_iptText: ipt});
		});

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-charsheet__box-title">Notes</div>
			${ipt}
		</div>`;
	}

	// endregion

	// region Biography (the background itself is linked in the header, and its features listed with the others)

	_render_tabBackground (s) {
		const physical = [
			["age", "Age"],
			["height", "Height"],
			["weight", "Weight"],
			["eyes", "Eyes"],
			["hair", "Hair"],
			["skin", "Skin"],
			["faith", "Faith"],
			["playerName", "Player"],
		];

		const texts = [
			["personality", "Personality Traits"],
			["ideals", "Ideals"],
			["bonds", "Bonds"],
			["flaws", "Flaws"],
			["appearance", "Appearance"],
			["backstory", "Backstory"],
		];

		return veT`<div class="ve-flex-col">
			<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-charsheet__box-title">Characteristics</div>
				<div class="ve-charsheet__grid-details">
					${physical.map(([prop, lbl]) => veT`<label class="ve-flex-col ve-small"><span class="ve-muted">${lbl}</span>${this._getIptText({prop})}</label>`)}
				</div>
			</div>
			<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-charsheet__box-title">Personality</div>
				${texts.map(([prop, lbl]) => veT`<label class="ve-flex-col ve-mb-2"><span class="ve-bold ve-small">${lbl}</span>${this._getIptText({prop, isTextarea: true, rows: prop === "backstory" ? 6 : 2})}</label>`)}
			</div>
			<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-charsheet__box-title">Allies &amp; Organizations</div>
				${this._getIptText({prop: "allies", isTextarea: true, rows: 4})}
			</div>
			<div class="ve-flex-col ve-charsheet__box">
				<div class="ve-charsheet__box-title">Other Proficiencies &amp; Languages</div>
				${this._getIptText({prop: "otherProficiencies", isTextarea: true, rows: 2, isRenderOnChange: true})}
			</div>
		</div>`;
	}

	// endregion

	// endregion

	/* -------------------------------------------- */

	// region Rests

	async _pDoShortRest () {
		const {eleModalInner, doClose} = UiUtil.getShowModal({
			title: "Short Rest",
			isHeaderBorder: true,
			isMaxWidth640p: true,
			isMinHeight0: true,
		});

		const wrpLog = veT`<div class="ve-flex-col ve-small ve-mt-2"></div>`;
		const wrpPools = veT`<div class="ve-flex-col"></div>`;
		const dispHp = veT`<div class="ve-mb-2"></div>`;

		const renderPools = () => {
			const s = this._ui.summary.getSummary();
			dispHp.vee.html(`<b>Hit Points:</b> ${s.hp.current}/${s.hp.max}`);
			wrpPools.vee.empty();

			if (!s.hp.hitDicePools.length) {
				veT`<div class="ve-muted ve-italic">No hit dice.</div>`.vee.appendTo(wrpPools);
				return;
			}

			s.hp.hitDicePools.forEach(pool => {
				const btnSpend = veT`<button class="ve-btn ve-btn-primary ve-btn-xs ve-ml-auto">Spend 1d${pool.faces}</button>`
					.vee.onn("click", () => {
						const sCur = this._ui.summary.getSummary();
						const poolCur = sCur.hp.hitDicePools.find(it => it.faces === pool.faces);
						if (!poolCur?.remaining) return;
						const roll = RollerUtil.randomise(pool.faces);
						const conMod = sCur.abilities.con.mod;
						// (The 2024 rules give at least 1 hit point per die)
						const healed = Math.max(this._isRules2024() ? 1 : 0, roll + conMod);
						const nxtCurrent = Math.min(sCur.hp.max, sCur.hp.current + healed);
						// Regaining hit points at 0 resets death saving throws, as when healed
						const isRevived = sCur.hp.current === 0 && nxtCurrent > 0;
						this._ui.proxyAssignSimple("state", {
							hitDiceSpent: {...(this._state.hitDiceSpent || {}), [pool.faces]: poolCur.spent + 1},
							hpCurrent: nxtCurrent >= sCur.hp.max ? null : nxtCurrent,
							...(isRevived ? {deathSaveSuccesses: 0, deathSaveFailures: 0} : {}),
						});
						veT`<div>Rolled 1d${pool.faces} (${roll}) ${conMod >= 0 ? "+" : "\u2212"} ${Math.abs(conMod)} = <b>${healed}</b> hit points regained.</div>`.vee.appendTo(wrpLog);
						renderPools();
					});
				if (!pool.remaining) btnSpend.vee.attr("disabled", true);

				veT`<div class="ve-flex-v-center ve-charsheet__row">
					<div class="ve-bold ve-mr-2">d${pool.faces}</div>
					<div>${pool.remaining} of ${pool.total} remaining</div>
					${btnSpend}
				</div>`.vee.appendTo(wrpPools);
			});
		};
		renderPools();

		const sStart = this._ui.summary.getSummary();
		const cbPact = sStart.slots.pact?.count ? veT`<input type="checkbox" class="ve-mr-2">` : null;
		if (cbPact) cbPact.checked = true;

		// Concentration may last through a rest (e.g. on Hex), unless the spell is over by then
		const {concentration} = sStart.play;
		const cbConcentration = concentration ? veT`<input type="checkbox" class="ve-mr-2">` : null;
		if (cbConcentration) cbConcentration.checked = this._isSpellLongerThanShortRest(concentration);

		// Uses regained, e.g. Channel Divinity, or one of a 2024 Barbarian's Rages
		const ptRegained = this.constructor._getRegainedText({s: sStart, isLong: false});

		const btnFinish = veT`<button class="ve-btn ve-btn-primary">Finish Short Rest</button>`
			.vee.onn("click", () => {
				const sCur = this._ui.summary.getSummary();
				this._ui.proxyAssignSimple("state", {
					...(cbPact?.checked ? {pactSlotsSpent: 0} : {}),
					...CharBuilderResources.getUsesAfterRest({resources: sCur.resources, grantedUses: sCur.grantedUses, usesSpent: this._state.usesSpent, usesRestsLeft: this._state.usesRestsLeft, isLong: false}),
					...this._getPatchEffectsAfterShortRest({isConcentrating: !!cbConcentration?.checked}),
				});
				doClose(true);
				JqueryUtil.doToast("Short rest complete.");
			});

		veT(eleModalInner)`<div class="ve-flex-col ve-py-2">
			<p class="ve-small ve-muted">Spend hit dice to regain hit points. Each die heals the amount rolled plus your Constitution modifier.</p>
			${dispHp}
			${wrpPools}
			${wrpLog}
			${cbPact ? veT`<label class="ve-flex-v-center ve-mt-2">${cbPact}Regain all expended Pact Magic spell slots</label>` : null}
			${cbConcentration ? veT`<label class="ve-flex-v-center ve-mt-2">${cbConcentration}Still concentrating on ${concentration.name.qq()} afterwards</label>` : null}
			${ptRegained ? `<div class="ve-small ve-mt-2"><b>You also regain:</b> ${ptRegained}</div>` : ""}
			<div class="ve-flex-h-right ve-mt-3">${btnFinish}</div>
		</div>`;
	}

	/** Whether a spell lasts longer than an hour, by itself or with a higher-level slot (as e.g. Hex does). */
	_isSpellLongerThanShortRest ({uid, level}) {
		const sp = this._ui.getSpellByUid(uid);
		if (!sp) return false;
		const isLong = (sp.duration || []).some(({duration}) => duration?.type === "day" || (duration?.type === "hour" && duration.amount > 1));
		return isLong || (level > sp.level && /\bconcentration\b[^.]*\bup to \d+ hours\b|\bduration\b[^.]*\bhours\b/i.test(CharBuilderUtil.getEntriesText(sp.entriesHigherLevel)));
	}

	/** (Effects such as Rage last no longer than a rest; others do, e.g. Mage Armor.) */
	_getPatchEffectsAfterShortRest ({isConcentrating}) {
		const {effectsActive, concentration} = this._state;
		const out = {effectsActive: CharBuilderEffects.getActiveAfterShortRest(effectsActive)};
		if (!isConcentrating) return {...out, concentration: null, concentrationDcs: []};
		CharBuilderEffects.getIdsForSpell(concentration)
			.filter(id => effectsActive?.[id])
			.forEach(id => out.effectsActive[id] = effectsActive[id]);
		return out;
	}

	/** What a rest restores, e.g. "Channel Divinity (1), Breath Weapon". */
	static _getRegainedText ({s, isLong}) {
		const {RECHARGE_SHORT, RECHARGE_SHORT_ONE, RECHARGE_DAWN, RECHARGE_RESTS, RECHARGE_NONE} = CharBuilderResources;
		const parts = s.resources
			.filter(res => res.spent)
			.map(res => {
				const name = res.name.qq();
				if (res.restsLeft || res.recharge === RECHARGE_RESTS) return isLong && res.restsLeft === 1 ? name : null;
				if (res.recharge === RECHARGE_NONE) return null;
				if (res.recharge === RECHARGE_DAWN) return isLong ? `${name}${res.rechargeAmount ? ` (${res.rechargeAmount})` : ""}` : null;
				if (isLong || res.recharge === RECHARGE_SHORT) return name;
				if (res.recharge === RECHARGE_SHORT_ONE) return `${name} (1)`;
				return null;
			})
			.filter(Boolean);
		const cntSpells = s.grantedUses.filter(it => it.spent && (isLong || it.recharge === RECHARGE_SHORT)).length;
		if (cntSpells) parts.push(`uses of ${cntSpells} spell${cntSpells === 1 ? "" : "s"} cast without a slot`);
		return parts.join(", ");
	}

	/** Whether the character's classes are all from the 2024 rules. */
	_isRules2024 () {
		const metas = this._ui.getClassMetas();
		return !!metas.length && metas.every(({cls}) => cls.edition === "one");
	}

	async _pDoLongRest () {
		// The 2024 rules restore all hit dice; the 2014 rules, half
		const isAllHitDice = this._isRules2024();

		const sStart = this._ui.summary.getSummary();
		const isDown = sStart.hp.current === 0;
		const ptDown = isDown ? `<br><span class="ve-muted">A character at 0 hit points gains no benefit from a long rest, unless your DM allows it.</span>` : "";
		const ptRegained = this.constructor._getRegainedText({s: sStart, isLong: true});

		if (!await InputUiUtil.pGetUserBoolean({
			title: "Long Rest",
			htmlDescription: `<div>You regain all lost hit points, all spell slots, and ${isAllHitDice ? "all spent" : "half your total"} hit dice${ptRegained ? `, as well as ${ptRegained}` : ""}. Your exhaustion level is reduced by 1.${ptDown}<br>Take a long rest?</div>`,
			textYes: "Long Rest",
			textNo: "Cancel",
		})) return;

		const s = this._ui.summary.getSummary();

		// Regain all spent hit dice, or up to half of the character's total (minimum one), largest dice first
		const totalDice = s.hp.hitDicePools.map(it => it.total).sum();
		let toRegain = isAllHitDice ? totalDice : Math.max(1, Math.floor(totalDice / 2));
		const hitDiceSpent = {};
		s.hp.hitDicePools.forEach(pool => {
			const regained = Math.min(pool.spent, toRegain);
			toRegain -= regained;
			const spentNxt = pool.spent - regained;
			if (spentNxt) hitDiceSpent[pool.faces] = spentNxt;
		});

		this._ui.proxyAssignSimple("state", {
			hpCurrent: null,
			hpTemp: 0,
			slotsSpent: [],
			pactSlotsSpent: 0,
			...CharBuilderResources.getUsesAfterRest({resources: s.resources, usesSpent: this._state.usesSpent, usesRestsLeft: this._state.usesRestsLeft, isLong: true}),
			effectsActive: {},
			concentration: null,
			concentrationDcs: [],
			wildShape: null,
			hitDiceSpent,
			deathSaveSuccesses: 0,
			deathSaveFailures: 0,
			exhaustion: Math.max(0, s.play.exhaustion - 1),
		});

		JqueryUtil.doToast("Long rest complete.");
	}

	// endregion
}
