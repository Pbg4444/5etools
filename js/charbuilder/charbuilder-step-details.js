import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

export class CharBuilderStepDetails extends CharBuilderStepBase {
	isPersistent = true;

	static _ALIGNMENTS = [
		["L", "G"],
		["N", "G"],
		["C", "G"],
		["L", "N"],
		["N"],
		["C", "N"],
		["L", "E"],
		["N", "E"],
		["C", "E"],
		["U"],
	];

	getStatus () {
		if (!this._state.name?.trim()) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Give your character a name."};
		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	_getIptStr (prop, {placeholder = ""} = {}) {
		return ComponentUiUtil.getIptStr(this._parent, prop, {html: `<input class="ve-form-control ve-input-sm" type="text" placeholder="${placeholder}">`});
	}

	_getTextArea (prop, {placeholder = "", rows = 3} = {}) {
		const ta = veT`<textarea class="ve-form-control ve-charbuilder__textarea" rows="${rows}" placeholder="${placeholder}"></textarea>`;
		const hk = () => {
			if (ta.vee.val() !== (this._state[prop] || "")) ta.vee.val(this._state[prop] || "");
		};
		this._parent.addHookBase(prop, hk);
		hk();
		ta.vee.onn("change", () => this._state[prop] = ta.vee.val());
		return ta;
	}

	_getRow (label, ele) {
		return veT`<label class="ve-flex-v-center ve-mb-2 ve-charbuilder__detail-row">
			<div class="ve-bold ve-charbuilder__detail-lbl ve-no-shrink">${label}</div>
			<div class="ve-w-100">${ele}</div>
		</label>`;
	}

	render (wrp) {
		CharBuilderStepBase.doInitSelCloseOnSelect();

		const selAlignment = ComponentUiUtil.getSelSearchable(
			this._parent,
			"alignment",
			{
				values: this.constructor._ALIGNMENTS.map(it => it.join("")),
				isAllowNull: true,
				fnDisplay: it => CharBuilderUtil.getAlignmentDisplay(it),
				displayNullAs: "\u2014",
			},
		);

		const selSize = ComponentUiUtil.getSelSearchable(
			this._parent,
			"size",
			{
				values: [Parser.SZ_TINY, Parser.SZ_SMALL, Parser.SZ_MEDIUM, Parser.SZ_LARGE],
				isAllowNull: true,
				fnDisplay: it => Parser.sizeAbvToFull(it),
				displayNullAs: "(From species)",
			},
		);

		const iptXp = ComponentUiUtil.getIptInt(this._parent, "xp", 0, {min: 0, html: `<input class="ve-form-control ve-input-sm ve-text-right" type="text">`});

		const cbDeceased = ComponentUiUtil.getCbBool(this._parent, "isDeceased");

		const getIptAdjust = (prop, title) => this._getRow(
			title,
			ComponentUiUtil.getIptInt(this._parent, prop, 0, {html: `<input class="ve-form-control ve-input-sm ve-text-right ve-charbuilder__ipt-num" type="text">`}),
		);

		veT(wrp)`
			${CharBuilderStepBase.getHeader("Details", "Describe your character. All fields are optional, but a name is recommended.")}

			<div class="ve-flex ve-mobile-lg__flex-col">
				<div class="ve-flex-col ve-w-50 ve-mobile-lg__w-100 ve-pr-3 ve-mobile-lg__pr-0">
					${this._getRow("Character Name", this._getIptStr("name", {placeholder: "e.g. Elara Moonwhisper"}))}
					${this._getRow("Player Name", this._getIptStr("playerName"))}
					${this._getRow("Alignment", selAlignment)}
					${this._getRow("Experience", iptXp)}
					${this._getRow("Size", selSize)}
					${this._getRow("Faith/Deity", this._getIptStr("faith"))}
				</div>
				<div class="ve-flex-col ve-w-50 ve-mobile-lg__w-100">
					${this._getRow("Age", this._getIptStr("age"))}
					${this._getRow("Height", this._getIptStr("height"))}
					${this._getRow("Weight", this._getIptStr("weight"))}
					${this._getRow("Eyes", this._getIptStr("eyes"))}
					${this._getRow("Hair", this._getIptStr("hair"))}
					${this._getRow("Skin", this._getIptStr("skin"))}
				</div>
			</div>

			${CharBuilderStepBase.getSectionHeader("Personality")}
			<div class="ve-flex ve-mobile-lg__flex-col">
				<div class="ve-flex-col ve-w-50 ve-mobile-lg__w-100 ve-pr-3 ve-mobile-lg__pr-0">
					<div class="ve-bold ve-mb-1">Personality Traits</div>${this._getTextArea("personality")}
					<div class="ve-bold ve-mt-2 ve-mb-1">Ideals</div>${this._getTextArea("ideals")}
				</div>
				<div class="ve-flex-col ve-w-50 ve-mobile-lg__w-100">
					<div class="ve-bold ve-mb-1">Bonds</div>${this._getTextArea("bonds")}
					<div class="ve-bold ve-mt-2 ve-mb-1">Flaws</div>${this._getTextArea("flaws")}
				</div>
			</div>

			${CharBuilderStepBase.getSectionHeader("Story")}
			<div class="ve-bold ve-mb-1">Appearance</div>${this._getTextArea("appearance")}
			<div class="ve-bold ve-mt-2 ve-mb-1">Backstory</div>${this._getTextArea("backstory", {rows: 6})}
			<div class="ve-bold ve-mt-2 ve-mb-1">Allies &amp; Organizations</div>${this._getTextArea("allies")}
			<div class="ve-bold ve-mt-2 ve-mb-1">Notes</div>${this._getTextArea("notes", {placeholder: "Supports 5etools tags, e.g. {@spell fireball}"})}

			${CharBuilderStepBase.getSectionHeader("Adjustments")}
			<div class="ve-small ve-muted ve-italic ve-mb-2">Apply bonuses from features, items, or house rules that the builder does not calculate automatically. The Tough and Alert feats are already accounted for.</div>
			<div class="ve-flex ve-mobile-lg__flex-col">
				<div class="ve-flex-col ve-w-50 ve-mobile-lg__w-100 ve-pr-3 ve-mobile-lg__pr-0">
					${getIptAdjust("hpBonus", "Max HP Bonus")}
					${getIptAdjust("hpPerLevelBonus", "HP Bonus per Level")}
					${getIptAdjust("acBonus", "AC Bonus")}
				</div>
				<div class="ve-flex-col ve-w-50 ve-mobile-lg__w-100">
					${getIptAdjust("initiativeBonus", "Initiative Bonus")}
					${getIptAdjust("speedBonus", "Speed Bonus (ft.)")}
					<label class="ve-flex-v-center ve-mb-2 ve-charbuilder__detail-row">
						<div class="ve-bold ve-charbuilder__detail-lbl ve-no-shrink">Deceased</div>
						<div class="ve-flex-v-center">${cbDeceased}<span class="ve-ml-2 ve-small ve-muted">Marks the character sheet as deceased</span></div>
					</label>
				</div>
			</div>
		`;
	}
}
