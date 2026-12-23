import {CharBuilderEffects} from "./charbuilder-effects.js";
import {CharBuilderSpellRolls} from "./charbuilder-spell-rolls.js";
import {CharSheetRolls} from "./charsheet-rolls.js";

export class CharSheetCasting {
	constructor ({ui, effects}) {
		this._ui = ui;
		this._effects = effects;
	}

	get _state () { return this._ui.state; }

	static _isConcentration (sp) { return !!sp.duration?.some(it => it.concentration); }

	/* -------------------------------------------- */

	// region Ways to cast

	/**
	 * Get the ways in which a spell can be cast, e.g. one per level of slot.
	 * @param opts
	 * @param opts.s Character summary.
	 * @param opts.entry Spell group entry, as `{sp, grp, usage, useKey, usesMax, recharge, isSlots, cost, resourceName}`.
	 * @return {Array<{name: string, level: number, remaining: ?number, isRitual?: boolean, patch: object}>} `remaining` is
	 *   `null` if unlimited; `patch` is the state to apply on casting.
	 */
	_getWays ({s, entry}) {
		const {sp, grp, type, useKey, usesMax, recharge, isSlots, cost, resourceName, isUnprepared} = entry;
		if (sp.level === 0) return [{name: "Cast", level: 0, remaining: null, patch: {}}];

		const out = [];
		const usesSpent = this._state.usesSpent;
		const ritual = {name: "As a ritual (10 minutes longer)", level: sp.level, remaining: null, isRitual: true, patch: {}};

		if (recharge === "will") return [{name: "At will", level: sp.level, remaining: null, patch: {}}];
		if (recharge === "ritual") return [ritual];
		if (type === "innate" && !recharge) return [{name: "Cast", level: sp.level, remaining: null, patch: {}}];
		if (isUnprepared) return sp.meta?.ritual ? [ritual] : [];

		if (useKey && usesMax) {
			const spent = Math.max(0, Math.min(usesMax, Number(usesSpent[useKey]) || 0));
			out.push({name: "Without a slot", level: sp.level, remaining: usesMax - spent, patch: {usesSpent: {...usesSpent, [useKey]: spent + 1}}});
		} else if (cost && resourceName) {
			const rx = new RegExp(`^${RegExp.escape(resourceName)}(?:s| points)?$`, "i");
			const res = s.resources.find(it => rx.test(it.name)) || (resourceName === "Ki" ? s.resources.find(it => it.name === "Focus Points") : null);
			if (res) out.push({name: `With ${cost} ${res.name}`, level: sp.level, remaining: Math.floor((res.max - res.spent) / cost), patch: {usesSpent: {...usesSpent, [res.key]: res.spent + cost}}});
		}

		if (isSlots !== false) {
			const {slots, pact} = s.slots;
			slots.forEach((total, ix) => {
				const level = ix + 1;
				if (!total || level < sp.level) return;
				const slotsSpent = Array.from({length: 9}, (_, i) => s.slotsSpent[i] || 0);
				const remaining = total - slotsSpent[ix];
				slotsSpent[ix]++;
				out.push({name: `${Parser.getOrdinalForm(level)}-level slot`, level, remaining, patch: {slotsSpent}});
			});
			if (pact?.count && pact.level >= sp.level) {
				const way = {name: `Pact Magic slot (${Parser.getOrdinalForm(pact.level)} level)`, level: pact.level, remaining: pact.count - s.pactSpent, patch: {pactSlotsSpent: s.pactSpent + 1}};
				// Warlocks prefer Pact Magic slots
				if (grp.caster?.isPact) out.unshift(way);
				else out.push(way);
			}
		}

		if (sp.meta?.ritual && isSlots !== false) out.push(ritual);
		return out;
	}

	// endregion

	/* -------------------------------------------- */

	// region Casting

	/** @return {?HTMLElement} `null` if there is nothing to track or roll, e.g. for some cantrips. */
	getBtnCast ({s, entry}) {
		const {sp} = entry;
		if (sp.level === 0 && !this.constructor._isConcentration(sp) && !CharBuilderEffects.getIdsForSpell(sp).length && !this._getRollMeta({s, entry, level: 0})) return null;

		const ways = this._getWays({s, entry});
		if (!ways.length) return null;

		const blockedBy = entry.isCastableInForm && s.castingBlockedBy === "Wild Shape" ? null : s.castingBlockedBy;
		const isNone = !ways.some(way => way.remaining !== 0);
		const title = blockedBy ? `You can't cast spells now: ${blockedBy}` : isNone ? "No slots or uses left" : `Cast ${sp.name}`;
		const btn = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-print__hidden ve-charsheet__btn-cast" title="${title.qq()}">Cast</button>`
			.vee.onn("click", evt => {
				evt.stopPropagation();
				const available = ways.filter(way => way.remaining !== 0);
				if (available.length === 1) return this._doCast({s, entry, way: available[0], evt});
				const menu = ContextUtil.getMenu(ways.map(way => new ContextUtil.Action(
					`${way.name}${way.remaining == null ? "" : ` (${way.remaining} left)`}`,
					evt => this._doCast({s, entry, way, evt}),
					{isDisabled: way.remaining === 0},
				)));
				ContextUtil.pOpenMenu(evt, menu);
			});
		if (blockedBy || isNone) btn.vee.attr("disabled", true);
		return btn;
	}

	_doCast ({s, entry, way, evt = null}) {
		const {sp} = entry;
		const isConcentration = this.constructor._isConcentration(sp);
		const {concentration: concentrationPrev} = this._state;
		const patch = {...(isConcentration ? this._effects.getPatchEndConcentration() : {}), ...way.patch};

		if (isConcentration) {
			patch.concentration = {uid: this._ui.constructor.getUid(sp), name: sp.name, level: way.level};
			patch.concentrationDcs = [];
		}

		// Apply effects which always affect the caster, e.g. Shield
		const ids = CharBuilderEffects.getIdsForSpell(sp, {isCasterOnly: true});
		if (ids.length) {
			patch.effectsActive = {
				...(patch.effectsActive || this._state.effectsActive),
				...Object.fromEntries(ids.map(id => [id, {level: way.level}])),
			};
		}

		this._ui.proxyAssignSimple("state", patch);
		if (ids.length) this._effects.doApplySpellHitPoints(ids);

		const ptHow = way.isRitual ? " as a ritual" : way.patch.slotsSpent || way.patch.pactSlotsSpent != null ? ` with a ${Parser.getOrdinalForm(way.level)}-level slot` : "";
		const ptEnded = isConcentration && concentrationPrev ? ` You no longer concentrate on ${concentrationPrev.name}.` : "";

		const rollMeta = this._getRollMeta({s, entry, level: way.level});
		if (sp.level || ptEnded || !rollMeta) JqueryUtil.doToast(`Cast ${sp.name}${ptHow}.${ptEnded}`);
		if (rollMeta) this._pRollSpell({s, entry, rollMeta, evt}).then(null);
	}

	/** @return {?object} `null` if there is nothing to roll, or an object as per `CharBuilderSpellRolls.getMeta`. */
	_getRollMeta ({s, entry, level}) {
		const {sp, grp} = entry;
		const isAgonizingBlast = sp.name === "Eldritch Blast" && s.features.some(({name}) => name === "Agonizing Blast");
		const out = CharBuilderSpellRolls.getMeta({
			sp,
			level,
			totalLevel: s.totalLevel,
			abilityMod: s.abilities[grp.ability]?.mod || 0,
			damageBonus: isAgonizingBlast ? s.abilities.cha.mod : 0,
		});
		if (grp.attack == null) out.isAttack = false;
		return out.isAttack || out.rolls.length ? out : null;
	}

	async _pRollSpell ({s, entry: {sp, grp}, rollMeta: {isAttack, count, rolls}, evt}) {
		const pRollDice = async ({name, label, formula}) => Renderer.dice.pRoll2(formula, {isUser: false, name: s.name || "Character", label: `${name} (${label})`});

		const cntAttacks = isAttack ? count : 0;
		for (let i = 0; i < cntAttacks; ++i) {
			const name = cntAttacks > 1 ? `${sp.name} ${i + 1}` : sp.name;
			const res = await CharSheetRolls.pRoll({
				s,
				bonus: grp.attack,
				tags: CharSheetRolls.getTagsSpellAttack(grp),
				name: `${name} (attack)`,
				evt,
				fnGetHtmlResult: ({natural}) => natural === 20 ? "<b>critical hit</b>" : natural === 1 ? "miss" : "",
			});
			if (!res) return;
			if (res.natural === 1) continue;
			for (const {label, formula, formulaCrit} of rolls.filter(it => it.isOnHit)) {
				await pRollDice({name, label, formula: res.natural === 20 ? formulaCrit : formula});
			}
		}

		for (const {label, formula} of rolls.filter(it => !isAttack || !it.isOnHit)) await pRollDice({name: sp.name, label, formula});
	}

	// endregion

	/* -------------------------------------------- */

	// region Concentration

	getChipConcentration ({s}) {
		const {concentration, concentrationDcs} = s.play;
		if (!concentration) return null;

		const sp = this._ui.getSpellByUid(concentration.uid);
		const htmlName = sp ? Renderer.get().render(`{@spell ${sp.name}|${sp.source}}`) : concentration.name.qq();

		const btnsSave = concentrationDcs.map((dc, ix) => veT`<button class="ve-btn ve-btn-warning ve-btn-xxs ve-print__hidden" title="You took damage: roll a Constitution saving throw to keep concentrating">Save DC ${dc}</button>`
			.vee.onn("click", evt => this._pRollConcentration({evt, s, dc, ix})));

		const btnEnd = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-charsheet__chip-remove" title="Stop concentrating"><span class="fas fa-xmark"></span></button>`
			.vee.onn("click", () => this._effects.doEndConcentration());

		const ptLevel = concentration.level && sp && concentration.level > sp.level ? ` (${Parser.getOrdinalForm(concentration.level)})` : "";
		return veT`<span class="ve-flex-v-center ve-charsheet__chip ve-charsheet__chip--concentration" title="Concentrating"><span class="fas fa-brain"></span><span>${htmlName}${ptLevel}</span>${btnsSave}${btnEnd}</span>`;
	}

	async _pRollConcentration ({evt, s, dc, ix}) {
		const tags = CharSheetRolls.getTagsConcentration();
		const {isFail} = s.rollMods.get(tags);
		const isKept = ({total}) => !isFail && total >= dc;

		const res = await CharSheetRolls.pRoll({
			s,
			bonus: s.concentrationSave.bonus,
			tags,
			name: "Concentration",
			evt,
			fnGetHtmlResult: res => isKept(res) ? `kept (DC ${dc})` : `<b>lost</b> (DC ${dc})`,
		});
		if (!res) return;
		if (!isKept(res)) return this._effects.doEndConcentration();
		this._state.concentrationDcs = this._state.concentrationDcs.filter((_, i) => i !== ix);
	}

	// endregion
}
