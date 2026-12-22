import {CharBuilderEffects} from "./charbuilder-effects.js";
import {CharBuilderRollMods} from "./charbuilder-roll-mods.js";

/**
 * Switches effects (e.g. Rage, Bless) and conditions on and off on the character sheet, along with what goes with that:
 * a feature's uses, temporary hit points, and concentration.
 */
export class CharSheetEffects {
	/** @param ui The `CharBuilderUi` holding the character. */
	constructor ({ui}) { this._ui = ui; }

	get _state () { return this._ui.state; }

	/* -------------------------------------------- */

	// region Concentration

	/** Changes to the state which end the character's concentration, and whatever effects of the spell they have. */
	getPatchEndConcentration () {
		const {concentration} = this._state;
		if (!concentration) return {};
		const effectsActive = {...(this._state.effectsActive || {})};
		CharBuilderEffects.getIdsForSpell(concentration).forEach(id => delete effectsActive[id]);
		return {concentration: null, concentrationDcs: [], effectsActive};
	}

	doEndConcentration () { this._ui.proxyAssignSimple("state", this.getPatchEndConcentration()); }

	/**
	 * Damage either ends concentration (at 0 hit points), or needs a saving throw to keep it.
	 * @param s The summary.
	 * @param amount The damage taken, including that which temporary hit points absorbed.
	 * @param isDown If the character is now at 0 hit points.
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

	/** Switch on the effects of a spell, or a situation. */
	doStartGeneral (id, {level = null} = {}) {
		this._ui.proxyAssignSimple("state", {effectsActive: {...(this._state.effectsActive || {}), [id]: level ? {level} : true}});
		this._doApplyHitPoints([id]);
	}

	/** After spells' effects were switched on: the hit points they give, e.g. from Armor of Agathys. */
	doApplySpellHitPoints (ids) { this._doApplyHitPoints(ids); }

	_doApplyHitPoints (ids) {
		const s = this._ui.summary.getSummary();
		const effs = s.effects.filter(eff => ids.includes(eff.id) && !eff.blockedBy);

		// (Temporary hit points don't add up: the greater of them is kept)
		const temp = Math.max(0, ...effs.filter(eff => eff.tempHp).map(({tempHp}) => tempHp.bonus + (tempHp.dice ? Renderer.dice.parseRandomise2(tempHp.dice) : 0)));
		const patch = {};
		if (temp > (Number(this._state.hpTemp) || 0)) patch.hpTemp = temp;

		// (E.g. Aid, which also raises the current hit points)
		const hpMaxBonus = effs.map(eff => eff.hpMaxBonus || 0).sum();
		if (hpMaxBonus && this._state.hpCurrent != null) patch.hpCurrent = this._state.hpCurrent + hpMaxBonus;

		if (Object.keys(patch).length) this._ui.proxyAssignSimple("state", patch);
	}

	doEnd (id) { this._ui.setStateObjKey("effectsActive", id, undefined); }

	/**
	 * Switch a feature's or an item's effect on or off.
	 * @param eff
	 * @param [res] The resource which starting it uses.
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

	/** A menu (the browser's own) of conditions, situations, and spells which can be had. */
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

	/** The conditions, spells, and situations which now affect the character. */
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
	 * The features and items which can be switched on, e.g. Rage, and what they do while on.
	 * @param s The summary.
	 * @param fnGetPips `(resource) => HTMLElement`
	 */
	getBox ({s, fnGetPips}) {
		const effs = s.effects.filter(eff => eff.kind === CharBuilderEffects.KIND_FEATURE || eff.kind === CharBuilderEffects.KIND_ITEM);
		if (!effs.length) return null;

		const rows = effs.map(eff => {
			const res = eff.resourceKey ? s.resources.find(it => it.key === eff.resourceKey) : null;
			const titleCost = res ? ` (uses ${eff.cost} of your ${res.max - res.spent} remaining${res.name === eff.name ? "" : ` ${res.name}`})` : "";
			const btn = veT`<button class="ve-btn ve-btn-xs ${eff.isActive ? "ve-btn-danger" : "ve-btn-default"} ve-charsheet__btn-effect" title="${(eff.isActive ? `End ${eff.name}` : `Start ${eff.name}${titleCost}`).qq()}">${eff.isActive ? `<span class="fas fa-stop ve-mr-1"></span>End` : `<span class="fas fa-play ve-mr-1"></span>Start`}</button>`
				.vee.onn("click", () => this.doToggle(eff, res));
			const notes = eff.notes.map(it => Renderer.get().render(it));
			return veT`<div class="ve-flex-col ve-charsheet__row ${eff.isActive ? "ve-charsheet__effect--active" : ""}">
				<div class="ve-flex-v-center ve-flex-wrap">
					<span class="ve-bold ve-mr-2">${eff.name.qq()}</span>
					${eff.isActive ? `<span class="ve-small ve-charsheet__effect-on ve-mr-2">Active</span>` : ""}
					${res ? fnGetPips(res) : ""}
					<span class="ve-ml-auto">${btn}</span>
				</div>
				${eff.blockedBy ? `<div class="ve-small ve-charsheet__effect-on">Gives no benefit with ${eff.blockedBy} equipped.</div>` : eff.isActive ? `<ul class="ve-small ve-mb-0 ve-mt-1 ve-pl-3">${notes.map(it => `<li>${it}</li>`).join("")}</ul>` : `<div class="ve-small ve-muted">${notes[0] || ""}${notes.length > 1 ? "…" : ""}</div>`}
			</div>`;
		});

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-charsheet__box-title">Effects</div>
			${rows}
		</div>`;
	}
}
