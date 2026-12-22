import {CharBuilderResources} from "./charbuilder-resources.js";

/** The user's own counters, e.g. for a boon's uses: made and changed in the sheet's list of limited uses. */
export class CharSheetCounters {
	static _RECHARGES = [
		{recharge: CharBuilderResources.RECHARGE_LONG, name: "Long Rest"},
		{recharge: CharBuilderResources.RECHARGE_SHORT, name: "Short Rest"},
		{recharge: CharBuilderResources.RECHARGE_DAWN, name: "Dawn"},
		{recharge: CharBuilderResources.RECHARGE_NONE, name: "By hand"},
	];

	/**
	 * @param ui The `CharBuilderUi` holding the character.
	 * @param fnRender Called to re-render the sheet, when nothing but which counter is being edited changed.
	 */
	constructor ({ui, fnRender}) {
		this._ui = ui;
		this._fnRender = fnRender;
		this._idEditing = null;
	}

	get _state () { return this._ui.state; }

	isEditing (id) { return this._idEditing === id; }

	getBtnAdd () {
		return veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-print__hidden" title="Add a counter of your own, e.g. for the uses of a boon"><span class="glyphicon glyphicon-plus ve-mr-1"></span>Counter</button>`
			.vee.onn("click", () => {
				const id = CryptUtil.uid();
				this._idEditing = id;
				this._state.counters = [...(this._state.counters || []), {id, name: "", max: 1, recharge: CharBuilderResources.RECHARGE_LONG}];
			});
	}

	getBtnEdit (id) {
		return veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-print__hidden" title="Change this counter"><span class="fas fa-pen"></span></button>`
			.vee.onn("click", evt => {
				evt.stopPropagation();
				this._idEditing = id;
				this._fnRender();
			});
	}

	_doUpdate (id, patch) { this._state.counters = this._state.counters.map(it => it.id === id ? {...it, ...patch} : it); }

	_doDelete (id) {
		this._idEditing = null;
		const usesSpent = {...(this._state.usesSpent || {})};
		delete usesSpent[CharBuilderResources.getCounterKey(id)];
		this._ui.proxyAssignSimple("state", {counters: this._state.counters.filter(it => it.id !== id), usesSpent});
	}

	/** The fields of the counter being edited, in place of its row. */
	getRowEdit (id) {
		const counter = (this._state.counters || []).find(it => it.id === id);
		if (!counter) return null;

		const iptName = veT`<input class="ve-form-control ve-input-xs ve-charsheet__ipt-counter-name" type="text" placeholder="Name, e.g. Blessing of Luck" title="Name">`;
		iptName.value = counter.name || "";
		iptName.vee.onn("change", () => this._doUpdate(id, {name: iptName.value.trim()}));

		const iptMax = veT`<input class="ve-form-control ve-input-xs ve-text-center ve-charsheet__ipt-num ve-charsheet__ipt-uses" type="number" inputmode="numeric" min="1" max="999" title="Number of uses">`;
		iptMax.value = `${counter.max || 1}`;
		iptMax.vee.onn("change", () => this._doUpdate(id, {max: Math.max(1, Math.min(999, Math.round(Number(iptMax.value)) || 1))}));

		const selRecharge = veT`<select class="ve-form-control ve-input-xs ve-charsheet__sel-recharge" title="When its uses are regained">
			${this.constructor._RECHARGES.map(it => `<option value="${it.recharge}">${it.name}</option>`).join("")}
		</select>`;
		selRecharge.value = counter.recharge;
		selRecharge.vee.onn("change", () => this._doUpdate(id, {recharge: selRecharge.value}));

		const doFinish = () => {
			document.activeElement?.blur();
			this._idEditing = null;
			this._fnRender();
		};
		[iptName, iptMax].forEach(ipt => ipt.vee.onn("keydown", evt => { if (evt.key === "Enter") doFinish(); }));

		const btnDone = veT`<button class="ve-btn ve-btn-success ve-btn-xxs" title="Done"><span class="fas fa-check"></span></button>`.vee.onn("click", () => doFinish());
		const btnDelete = veT`<button class="ve-btn ve-btn-danger ve-btn-xxs" title="Delete this counter"><span class="fas fa-trash-can"></span></button>`.vee.onn("click", () => this._doDelete(id));

		return veT`<div class="ve-flex-v-center ve-flex-wrap ve-py-1 ve-charsheet__counter-edit">${iptName}${iptMax}${selRecharge}${btnDone}${btnDelete}</div>`;
	}
}
