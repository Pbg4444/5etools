/**
 * Undo/redo for a character, by snapshots of its saved state.
 *
 * Changes are recorded once they settle (so e.g. typing a name is one step), and UI-only state (such as the active
 * builder step) is neither recorded nor restored.
 */
export class CharBuilderHistory {
	static _LIMIT = 200;
	static _DEBOUNCE_MS = 500;

	/**
	 * @param fnGetState Returns the character's current saveable state.
	 * @param fnSetState Applies a saveable state.
	 * @param [fnOnChange] Called when undo/redo availability changes.
	 */
	constructor ({fnGetState, fnSetState, fnOnChange = null}) {
		this._fnGetState = fnGetState;
		this._fnSetState = fnSetState;
		this._fnOnChange = fnOnChange;

		this._stackUndo = [];
		this._stackRedo = [];
		this._cur = null;
		this._isApplying = false;

		this._recordDebounced = MiscUtil.debounce(() => this.doRecord(), this.constructor._DEBOUNCE_MS);

		/** Undo/redo buttons, e.g. in the builder's toolbar and on the sheet. */
		this._btnMetas = [];
	}

	static _getComparable (state) {
		const cpy = MiscUtil.copyFast(state);
		if (cpy?.builder?.state) {
			delete cpy.builder.state.ixStep;
			delete cpy.builder.state.statgenIxTab;
		}
		return cpy;
	}

	_getCurrentSerialized () { return JSON.stringify(this.constructor._getComparable(this._fnGetState())); }

	/** Forget all history, e.g. when a different character is loaded. */
	reset () {
		this._stackUndo = [];
		this._stackRedo = [];
		this._cur = this._getCurrentSerialized();
		this._doUpdateButtons();
	}

	/** Call on every change; the change is recorded once changes settle. */
	onChange () {
		if (this._isApplying) return;
		this._recordDebounced();
	}

	doRecord () {
		if (this._isApplying) return;
		const nxt = this._getCurrentSerialized();
		if (this._cur == null) {
			this._cur = nxt;
			return;
		}
		if (nxt === this._cur) return;

		this._stackUndo.push(this._cur);
		if (this._stackUndo.length > this.constructor._LIMIT) this._stackUndo.shift();
		this._stackRedo = [];
		this._cur = nxt;
		this._doUpdateButtons();
	}

	get canUndo () { return !!this._stackUndo.length; }
	get canRedo () { return !!this._stackRedo.length; }

	undo () {
		this.doRecord(); // Include any change still waiting to be recorded
		if (!this._stackUndo.length) return false;
		this._stackRedo.push(this._cur);
		this._doApply(this._stackUndo.pop());
		return true;
	}

	redo () {
		this.doRecord();
		if (!this._stackRedo.length) return false;
		this._stackUndo.push(this._cur);
		this._doApply(this._stackRedo.pop());
		return true;
	}

	_doApply (serialized) {
		// Keep UI-only state as it is now
		const state = JSON.parse(serialized);
		const stateNow = this._fnGetState();
		if (state.builder?.state && stateNow.builder?.state) {
			state.builder.state.ixStep = stateNow.builder.state.ixStep;
			state.builder.state.statgenIxTab = stateNow.builder.state.statgenIxTab;
		}

		this._isApplying = true;
		try {
			this._fnSetState(state);
		} finally {
			this._isApplying = false;
		}
		// Loading may normalize the state slightly; compare future changes against what was actually loaded
		this._cur = this._getCurrentSerialized();
		this._doUpdateButtons();
	}

	/* -------------------------------------------- */

	// region UI

	getButtons ({clazzBtn = "ve-btn-sm"} = {}) {
		const btnUndo = veT`<button class="ve-btn ve-btn-default ${clazzBtn}" title="Undo (Ctrl+Z)"><span class="fas fa-rotate-left"></span></button>`
			.vee.onn("click", () => this.undo());
		const btnRedo = veT`<button class="ve-btn ve-btn-default ${clazzBtn}" title="Redo (Ctrl+Y or Ctrl+Shift+Z)"><span class="fas fa-rotate-right"></span></button>`
			.vee.onn("click", () => this.redo());
		const btnMeta = {btnUndo, btnRedo, isSeen: false};
		this._btnMetas.push(btnMeta);
		this._doUpdateButtonPair(btnMeta);
		return veT`<div class="ve-btn-group">${btnUndo}${btnRedo}</div>`;
	}

	_doUpdateButtonPair ({btnUndo, btnRedo}) {
		btnUndo.vee.attr("disabled", !this.canUndo);
		btnRedo.vee.attr("disabled", !this.canRedo);
	}

	_doUpdateButtons () {
		// Forget buttons which were shown, but have since been removed (e.g. by re-rendering the sheet)
		this._btnMetas = this._btnMetas.filter(meta => {
			if (!meta.btnUndo.isConnected) return !meta.isSeen;
			meta.isSeen = true;
			return true;
		});
		this._btnMetas.forEach(meta => this._doUpdateButtonPair(meta));
		this._fnOnChange?.();
	}

	/**
	 * Handle Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z, except while typing (where the browser's own text undo applies).
	 * @param [fnIsActive] Whether the shortcuts should currently apply.
	 */
	bindKeyboardShortcuts ({fnIsActive = null} = {}) {
		document.addEventListener("keydown", evt => {
			if (!(evt.ctrlKey || evt.metaKey) || evt.altKey) return;
			const key = evt.key.toLowerCase();
			const isUndo = key === "z" && !evt.shiftKey;
			const isRedo = key === "y" || (key === "z" && evt.shiftKey);
			if (!isUndo && !isRedo) return;

			const tgt = evt.target;
			if (tgt?.isContentEditable) return;
			if (tgt?.tagName === "TEXTAREA") return;
			if (tgt?.tagName === "INPUT" && !["checkbox", "radio", "button"].includes(tgt.type)) return;
			if (fnIsActive && !fnIsActive()) return;

			evt.preventDefault();
			if (isUndo) this.undo();
			else this.redo();
		});
	}

	// endregion
}
