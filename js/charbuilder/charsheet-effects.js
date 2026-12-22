import {CharBuilderEffects} from "./charbuilder-effects.js";
import {CharBuilderRollMods} from "./charbuilder-roll-mods.js";

/** Toggles effects and conditions, and applies any associated uses, temporary hit points, and concentration. */
export class CharSheetEffects {
	constructor ({ui}) { this._ui = ui; }

	get _state () { return this._ui.state; }

	/* -------------------------------------------- */

	// region Concentration

	/** Get state changes which end concentration, along with the spell's effects. */
	getPatchEndConcentration () {
		const {concentration} = this._state;
		if (!concentration) return {};
		const effectsActive = {...(this._state.effectsActive || {})};
		CharBuilderEffects.getIdsForSpell(concentration).forEach(id => delete effectsActive[id]);
		return {concentration: null, concentrationDcs: [], effectsActive};
	}

	doEndConcentration () { this._ui.proxyAssignSimple("state", this.getPatchEndConcentration()); }

	/**
	 * Damage ends concentration at 0 hit points, or otherwise requires a saving throw.
	 * @param opts
	 * @param opts.s Character summary.
	 * @param opts.amount Damage taken, including that absorbed by temporary hit points.
	 * @param opts.isDown If the character is at 0 hit points.
	 */
	getPatchDamage ({s, amount, isDown}) {
		if (!s.play.concentration || amount <= 0) return {};
		if (isDown) return this.getPatchEndConcentration();
		const dc = Math.max(10, Math.floor(amount / 2));
		return {concentrationDcs: [...s.play.concentrationDcs, s.isRules2024 ? Math.min(30, dc) : dc]};
	}

	// endregion

	/* -------------------------------------------- */

	// region Conditions

	doAddCondition (condition) {
		this._ui.proxyAssignSimple("state", {
			conditions: [...(this._state.conditions || []).filter(it => it !== condition), condition],
			...(CharBuilderRollMods.isIncapacitating(condition) ? this.getPatchEndConcentration() : {}),
		});
	}

	doRemoveCondition (condition) { this._state.conditions = (this._state.conditions || []).filter(it => it !== condition); }

	// endregion

	/* -------------------------------------------- */

	// region Effects

	doStartGeneral (id) {
		this._ui.proxyAssignSimple("state", {effectsActive: {...(this._state.effectsActive || {}), [id]: true}});
		this._doApplyHitPoints([id]);
	}

	doApplySpellHitPoints (ids) { this._doApplyHitPoints(ids); }

	_doApplyHitPoints (ids) {
		const s = this._ui.summary.getSummary();
		const effs = s.effects.filter(eff => ids.includes(eff.id) && !eff.blockedBy);

		// Temporary hit points do not stack
		const temp = Math.max(0, ...effs.filter(eff => eff.tempHp).map(({tempHp}) => tempHp.bonus + (tempHp.dice ? Renderer.dice.parseRandomise2(tempHp.dice) : 0)));
		const patch = {};
		if (temp > (Number(this._state.hpTemp) || 0)) patch.hpTemp = temp;

		// E.g. Aid also increases current hit points
		const hpMaxBonus = effs.map(eff => eff.hpMaxBonus || 0).sum();
		if (hpMaxBonus && this._state.hpCurrent != null) patch.hpCurrent = this._state.hpCurrent + hpMaxBonus;

		if (Object.keys(patch).length) this._ui.proxyAssignSimple("state", patch);
	}

	doEnd (id) { this._ui.setStateObjKey("effectsActive", id, undefined); }

	/**
	 * @param eff
	 * @param [res] The resource used by the effect.
	 */
	doToggle (eff, res) {
		if (eff.isActive) return this.doEnd(eff.id);

		const cost = eff.cost || 1;
		if (res && res.max - res.spent < cost) {
			JqueryUtil.doToast({type: "warning", content: `You don't have enough uses of ${res.name} left. Regain them with a rest, or click a spent pip to regain one.`});
			return;
		}

		const patchConcentration = eff.isNoCasting ? this.getPatchEndConcentration() : {};
		this._ui.proxyAssignSimple("state", {
			...patchConcentration,
			...(res ? {usesSpent: {...(this._state.usesSpent || {}), [res.key]: res.spent + cost}} : {}),
			effectsActive: {...(patchConcentration.effectsActive || this._state.effectsActive || {}), [eff.id]: true},
		});
		this._doApplyHitPoints([eff.id]);
	}

	// endregion

	/* -------------------------------------------- */

	// region Conditions box

	getSelAdd ({s, spellNamesKnown}) {
		const options = CharBuilderEffects.getGeneralOptions().filter(({id}) => !this._state.effectsActive?.[id]);
		const spells = options.filter(it => it.kind === CharBuilderEffects.KIND_SPELL);
		const isKnown = it => spellNamesKnown.has(it.spellName.toLowerCase());
		const groups = [
			{name: "Conditions", options: Parser.CONDITIONS.filter(it => it !== "exhaustion" && !s.play.conditions.includes(it)).map(it => ({id: `condition__${it}`, name: it.toTitleCase()}))},
			{name: "Situations", options: options.filter(it => it.kind === CharBuilderEffects.KIND_SITUATION)},
			{name: "Your Spells", options: spells.filter(isKnown)},
			{name: spells.some(isKnown) ? "Other Spells" : "Spells", options: spells.filter(it => !isKnown(it))},
		].filter(grp => grp.options.length);

		const sel = veT`<select title="Add a condition, or an effect such as a spell cast on you" aria-label="Add a condition or effect">
			<option value="">Add...</option>
			${groups.map(grp => `<optgroup label="${grp.name}">${grp.options.map(({id, name}) => `<option value="${id.qq()}">${name.qq()}</option>`).join("")}</optgroup>`).join("")}
		</select>`
			.vee.onn("change", () => {
				const id = sel.value;
				if (!id) return;
				sel.value = "";
				if (id.startsWith("condition__")) return this.doAddCondition(id.slice("condition__".length));
				this.doStartGeneral(id);
			});
		return veT`<span class="ve-btn ve-btn-default ve-btn-xxs ve-print__hidden ve-charsheet__sel-add"><span class="glyphicon glyphicon-plus"></span>${sel}</span>`;
	}

	static _getChip ({html, title = "", fnRemove, titleRemove = "Remove", clazz = ""}) {
		const btnRemove = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-charsheet__chip-remove" title="${titleRemove.qq()}"><span class="fas fa-xmark"></span></button>`
			.vee.onn("click", () => fnRemove());
		return veT`<span class="ve-flex-v-center ve-charsheet__chip ${clazz}" ${title ? `title="${title.qq()}"` : ""}>${html}${btnRemove}</span>`;
	}

	getChips ({s}) {
		return [
			...s.play.conditions.map(cond => this.constructor._getChip({
				html: Renderer.get().render(`{@condition ${cond.toTitleCase()}${s.isRules2024 ? "|XPHB" : ""}}`),
				fnRemove: () => this.doRemoveCondition(cond),
			})),
			...s.effects
				.filter(eff => eff.isActive && (eff.kind === CharBuilderEffects.KIND_SPELL || eff.kind === CharBuilderEffects.KIND_SITUATION))
				.map(eff => this.constructor._getChip({
					html: `<span>${eff.name.qq()}</span>`,
					title: [eff.blockedBy ? `Gives no benefit with ${eff.blockedBy}.` : null, ...eff.notes].filter(Boolean).join("\n"),
					fnRemove: () => this.doEnd(eff.id),
					titleRemove: `End ${eff.name}`,
					clazz: eff.isPenalty ? "ve-charsheet__chip--penalty" : "ve-charsheet__chip--effect",
				})),
		];
	}

	// endregion

	/* -------------------------------------------- */

	/**
	 * @param opts
	 * @param opts.s Character summary.
	 * @param opts.fnGetPips `(resource) => HTMLElement`
	 */
	getBox ({s, fnGetPips}) {
		const effs = s.effects.filter(eff => eff.kind === CharBuilderEffects.KIND_FEATURE || eff.kind === CharBuilderEffects.KIND_ITEM);
		if (!effs.length) return null;

		const rows = effs.map(eff => {
			const res = eff.resourceKey ? s.resources.find(it => it.key === eff.resourceKey) : null;
			const titleCost = res ? ` (uses ${eff.cost} of your ${res.max - res.spent} remaining${res.name === eff.name ? "" : ` ${res.name}`})` : "";
			const {clazz, icon, text, title} = eff.isActive
				? {clazz: "ve-btn-danger", icon: "fa-stop", text: "End", title: `End ${eff.name}`}
				: {clazz: "ve-btn-default", icon: "fa-play", text: "Start", title: `Start ${eff.name}${titleCost}`};
			const btn = veT`<button class="ve-btn ve-btn-xs ${clazz} ve-charsheet__btn-effect" title="${title.qq()}"><span class="fas ${icon} ve-mr-1"></span>${text}</button>`
				.vee.onn("click", () => this.doToggle(eff, res));

			const notes = eff.notes.map(it => Renderer.get().render(it));
			let htmlNotes = `<div class="ve-small ve-muted">${notes[0] || ""}${notes.length > 1 ? "\u2026" : ""}</div>`;
			if (eff.blockedBy) htmlNotes = `<div class="ve-small ve-charsheet__effect-on">Gives no benefit with ${eff.blockedBy} equipped.</div>`;
			else if (eff.isActive) htmlNotes = `<ul class="ve-small ve-mb-0 ve-mt-1 ve-pl-3">${notes.map(it => `<li>${it}</li>`).join("")}</ul>`;

			return veT`<div class="ve-flex-col ve-charsheet__row ${eff.isActive ? "ve-charsheet__effect--active" : ""}">
				<div class="ve-flex-v-center ve-flex-wrap">
					<span class="ve-bold ve-mr-2">${eff.name.qq()}</span>
					${eff.isActive ? `<span class="ve-small ve-charsheet__effect-on ve-mr-2">Active</span>` : ""}
					${res ? fnGetPips(res) : ""}
					<span class="ve-ml-auto">${btn}</span>
				</div>
				${htmlNotes}
			</div>`;
		});

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-charsheet__box-title">Effects</div>
			${rows}
		</div>`;
	}
}
