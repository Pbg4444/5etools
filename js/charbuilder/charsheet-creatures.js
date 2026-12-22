import {CharBuilderCreatures} from "./charbuilder-creatures.js";
import {CharBuilderResources} from "./charbuilder-resources.js";
import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";

/** The sheet's tab with Wild Shape forms, and companions (e.g. a familiar, or a Steel Defender), with their stat blocks. */
export class CharSheetCreatures {
	/** Spells and features which name creatures, but don't give the character any. */
	static _NAMES_NO_COMPANIONS = new Set(["elemental wild shape", "favored enemy", "locate creature", "major image", "mass polymorph", "maze", "sequester", "the genie", "wild magic surge", "wild shape", "wild surge", "winter walker", "wish"]);

	static _UIDS_ELEMENTAL_FORMS = ["air elemental|mm", "earth elemental|mm", "fire elemental|mm", "water elemental|mm"];

	/**
	 * @param opts
	 * @param opts.ui The `CharBuilderUi` holding the character.
	 * @param opts.fnGetPips `(resource) => HTMLElement`
	 * @param opts.fnRender Called to re-render the sheet, once stat blocks are loaded.
	 */
	constructor ({ui, fnGetPips, fnRender}) {
		this._ui = ui;
		this._fnGetPips = fnGetPips;
		this._fnRender = fnRender;

		/** Creatures named by a spell or feature: entity → creatures. */
		this._namedCache = new WeakMap();
		/** Companions' stat blocks, with the character's numbers: companion ID → `{key, mon}`. */
		this._scaled = {};
		this._isLoading = false;
		/** The rows which are open. */
		this._open = new Set();

		this._modalForms = null;
		this._modalCompanions = null;
	}

	get _state () { return this._ui.state; }

	/* -------------------------------------------- */

	/** The tab's name, or `null` if the character has neither (outside of edit mode). */
	getTabName ({s, isEdit}) {
		const isWildShape = !!CharBuilderCreatures.getWildShapeMeta(s.classes);
		const isCompanions = isEdit || !!this._state.companions?.length || !!this._getCompanionSources(s).length;
		return isWildShape && isCompanions ? "Creatures" : isWildShape ? "Wild Shape" : isCompanions ? "Companions" : null;
	}

	render (s) {
		const wsMeta = CharBuilderCreatures.getWildShapeMeta(s.classes);
		this._doLoadMissing({s});
		return veT`<div class="ve-flex-col">
			${wsMeta ? this._render_getWildShape({s, wsMeta}) : null}
			${this._render_getCompanions({s})}
		</div>`;
	}

	/** Shown with the conditions: the Wild Shape form taken, if any. */
	getChipForm ({s}) {
		const {form} = s.play;
		if (!form) return null;
		const btnRevert = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-charsheet__chip-remove" title="Return to your own form"><span class="fas fa-xmark"></span></button>`
			.vee.onn("click", () => this._state.wildShape = null);
		return veT`<span class="ve-flex-v-center ve-charsheet__chip ve-charsheet__chip--effect" title="Wild Shape"><span class="fas fa-paw"></span><span>${this.constructor._getLinkHtml(form.uid, form.name)}</span>${btnRevert}</span>`;
	}

	/* -------------------------------------------- */

	// region Loading

	/** Load the stat blocks which are shown, but weren't loaded before; then render them. */
	_doLoadMissing ({s}) {
		if (this._isLoading) return;

		const uids = [...this._state.wildShapeForms || [], this._state.wildShape?.uid].filter(uid => uid && CharBuilderCreatures.getLoaded(uid) === undefined);
		const companions = (this._state.companions || []).filter(it => this._scaled[it.id]?.key !== this.constructor._getScaledKey(it, s));
		if (!uids.length && !companions.length) return;

		this._isLoading = true;
		Promise.all([
			...uids.map(uid => CharBuilderCreatures.pLoad(uid)),
			...companions.map(async it => {
				const key = this.constructor._getScaledKey(it, s);
				const mon = await CharBuilderCreatures.pLoad(it.uid);
				this._scaled[it.id] = {key, mon: mon ? await CharBuilderCreatures.pGetScaled(mon, {s, spellLevel: it.level}) : null};
			}),
		])
			.finally(() => {
				this._isLoading = false;
				this._fnRender();
			});
	}

	/** What a companion's stat block depends on. */
	static _getScaledKey (companion, s) {
		return JSON.stringify([
			companion.uid,
			companion.level,
			s.pb,
			s.classes.map(({cls, level}) => [cls.name, level]),
			Parser.ABIL_ABVS.map(ab => s.abilities[ab].mod),
			s.spellcasting.map(({attack, dc}) => [attack, dc]),
		]);
	}

	// endregion

	/* -------------------------------------------- */

	// region Rows

	static _getLinkHtml (uid, name) {
		const [uidName, source] = uid.split("|");
		return Renderer.get().render(`{@creature ${uidName}|${source}|${name.qq()}}`);
	}

	static _getNameFromUid (uid) { return uid.split("|")[0].toTitleCase(); }

	_getRow ({id, title, mon, metaParts, elesEnd, elesBody = []}) {
		const row = CharBuilderStepBase.getCollapsible({
			title,
			metaParts,
			isOpen: this._open.has(id),
			fnOnToggle: isOpen => isOpen ? this._open.add(id) : this._open.delete(id),
			fnGetBody: () => veT`<div class="ve-flex-col ve-w-100">
				${elesBody}
				${mon ? veT`<div class="ve-charsheet__stat-block">${Renderer.hover.getHoverContent_stats(UrlUtil.PG_BESTIARY, mon, {isStatic: true})}</div>` : `<div class="ve-small ve-muted ve-italic">${this._isLoading ? "Loading\u2026" : "This creature isn't available. If it is from homebrew, load that homebrew again."}</div>`}
			</div>`,
		});
		const eleEnd = row.querySelector(".ve-charbuilder__collapsible-end");
		// (Its buttons and fields don't open the row)
		eleEnd.addEventListener("click", evt => evt.stopPropagation());
		eleEnd.append(...elesEnd.filter(Boolean));
		return row;
	}

	static _getMetaParts (mon) {
		if (!mon) return [];
		return [
			mon.cr ? `CR ${CharBuilderCreatures.getCrText(mon)}` : null,
			`AC ${CharBuilderCreatures.getAc(mon)}`,
			`${CharBuilderCreatures.getHpMax(mon)} HP`,
			CharBuilderCreatures.getSpeedText(mon),
		].filter(Boolean);
	}

	static _getBtnRemove ({title, fnRemove}) {
		return veT`<button class="ve-btn ve-btn-danger ve-btn-xxs ve-ml-1 ve-print__hidden" title="${title.qq()}"><span class="fas fa-trash-can"></span></button>`
			.vee.onn("click", () => fnRemove());
	}

	// endregion

	/* -------------------------------------------- */

	// region Wild Shape

	_render_getWildShape ({s, wsMeta}) {
		const res = s.resources.find(it => it.name === "Wild Shape");
		const {form} = s.play;
		const uids = this._state.wildShapeForms || [];

		const speeds = [wsMeta.isSwim ? null : "swimming", wsMeta.isFly ? null : "flying"].filter(Boolean);
		const ptsLimits = [
			`Beasts of challenge rating ${wsMeta.crMaxText} or lower${speeds.length ? `, without a ${speeds.join(" or ")} speed` : ""}${wsMeta.isElemental ? "; or, for two uses, an elemental" : ""}.`,
			wsMeta.cntForms ? `You know ${uids.length > wsMeta.cntForms ? `<span class="text-danger">${uids.length}</span>` : uids.length} of ${wsMeta.cntForms} forms.` : null,
		].filter(Boolean);

		const btnAdd = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-print__hidden" title="Add forms you can take"><span class="glyphicon glyphicon-plus ve-mr-1"></span>Forms</button>`
			.vee.onn("click", () => this._pAddForms({wsMeta}));
		const uidsElemental = wsMeta.isElemental ? this.constructor._UIDS_ELEMENTAL_FORMS.filter(uid => !uids.includes(uid)) : [];
		const btnAddElementals = uidsElemental.length
			? veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-ml-1 ve-print__hidden" title="Add the elementals you can turn into"><span class="glyphicon glyphicon-plus ve-mr-1"></span>Elementals</button>`
				.vee.onn("click", () => this._state.wildShapeForms = [...uids, ...uidsElemental])
			: null;

		const rows = uids
			.map(uid => ({uid, mon: CharBuilderCreatures.getLoaded(uid) || null, name: CharBuilderCreatures.getLoaded(uid)?.name || this.constructor._getNameFromUid(uid)}))
			.sort((a, b) => SortUtil.ascSortLower(a.name, b.name))
			.map(({uid, mon, name}) => {
				const isTaken = form?.uid === uid;
				return this._getRow({
					id: `form__${uid}`,
					title: `${this.constructor._getLinkHtml(uid, name)}${isTaken ? ` <span class="ve-small ve-charsheet__effect-on">Active</span>` : ""}`,
					mon,
					metaParts: this.constructor._getMetaParts(mon),
					elesEnd: [
						isTaken ? this._getBtnRevert() : mon ? this._getBtnTransform({s, wsMeta, mon, res}) : null,
						this.constructor._getBtnRemove({title: `Remove ${name} from your forms`, fnRemove: () => this._state.wildShapeForms = uids.filter(it => it !== uid)}),
					],
				});
			});

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-flex-v-center ve-charsheet__box-title"><span class="ve-mr-auto">Wild Shape</span>${btnAdd}${btnAddElementals}</div>
			<div class="ve-flex-v-center ve-mb-1">
				<div class="ve-small ve-muted ve-mr-auto">${ptsLimits.join(" ")}</div>
				${res ? this._fnGetPips(res) : null}
			</div>
			${form ? this._render_getFormActive({s, form, isListed: uids.includes(form.uid)}) : null}
			${rows.length ? rows : `<div class="ve-small ve-muted ve-italic">No forms yet. Add those your character ${wsMeta.isOne ? "knows" : "has seen"}.</div>`}
		</div>`;
	}

	/** What the sheet shows while in a form; and a form's row, if it was since removed from the list. */
	_render_getFormActive ({s, form, isListed}) {
		const note = form.hpMax
			? "Your hit points, armor class, speed, Strength, Dexterity, Constitution and attacks are now the form's. You return to your own form at 0 of its hit points."
			: "Your armor class, speed, Strength, Dexterity, Constitution and attacks are now the form's; your hit points are your own.";
		return veT`<div class="ve-flex-col ve-charsheet__row ve-charsheet__effect--active">
			<div class="ve-flex-v-center"><span class="ve-bold ve-mr-auto">You are ${Parser.getArticle(form.name)} ${form.name.qq()}</span>${isListed ? "" : this._getBtnRevert()}</div>
			<div class="ve-small ve-muted">${note}${s.castingBlockedBy ? ` You can't cast spells${s.grantedSpells.some(gs => gs.spells.some(it => it.isCastableInForm)) ? ", other than those of your circle" : ""}.` : ""}</div>
		</div>`;
	}

	_getBtnRevert () {
		return veT`<button class="ve-btn ve-btn-danger ve-btn-xxs ve-print__hidden" title="Return to your own form">Revert</button>`
			.vee.onn("click", () => this._state.wildShape = null);
	}

	_getBtnTransform ({s, wsMeta, mon, res}) {
		const cost = res ? CharBuilderCreatures.getWildShapeCost(mon) : 0;
		const blockedBy = CharBuilderCreatures.getWildShapeBlockedBy(mon, wsMeta);
		const isNone = res && res.max - res.spent < cost;
		const title = isNone
			? `Not enough uses of Wild Shape left${cost > 1 ? ` (it takes ${cost})` : ""}`
			: `Turn into this creature${cost > 1 ? ` (${cost} uses)` : ""}${blockedBy ? `. By the rules you can't: ${blockedBy}.` : ""}`;
		const btn = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-print__hidden ${blockedBy ? "ve-muted" : ""}" title="${title.qq()}">Transform</button>`
			.vee.onn("click", () => this._doTransform({s, wsMeta, mon, res, cost}));
		if (isNone) btn.vee.attr("disabled", true);
		return btn;
	}

	_doTransform ({s, wsMeta, mon, res, cost}) {
		const form = CharBuilderCreatures.getForm(mon, {wsMeta, modWis: s.abilities.wis.mod});
		const isTempHp = wsMeta.tempHp > s.hp.temp;
		this._ui.proxyAssignSimple("state", {
			wildShape: form,
			...(res ? {usesSpent: {...(this._state.usesSpent || {}), [res.key]: res.spent + cost}} : {}),
			// (Temporary hit points don't add up)
			...(isTempHp ? {hpTemp: wsMeta.tempHp} : {}),
		});
		JqueryUtil.doToast(`You turn into ${Parser.getArticle(mon.name)} ${mon.name}.${isTempHp ? ` You gain ${wsMeta.tempHp} temporary hit points.` : ""}`);
	}

	async _pAddForms ({wsMeta}) {
		if (!this._modalForms) {
			const isForm = mon => ["beast", "elemental"].includes(mon.type?.type ?? mon.type);
			this._modalForms = new ModalFilterBestiary({
				namespace: "charbuilder.wildshape",
				allData: (await this.constructor._pGetAll()).filter(isForm),
			});
		}
		const uidsNew = await this._pGetPicked(this._modalForms, {filterExpression: CharBuilderCreatures.getWildShapeFilterExpression(wsMeta)});
		const uids = this._state.wildShapeForms || [];
		const toAdd = uidsNew.filter(uid => !uids.includes(uid));
		if (toAdd.length) this._state.wildShapeForms = [...uids, ...toAdd];
	}

	// endregion

	/* -------------------------------------------- */

	// region Companions

	/** The character's spells and features which give them companions, with the creatures they name. */
	_getCompanionSources (s) {
		const out = [];
		const uidsSeen = new Set();
		const isNone = name => this.constructor._NAMES_NO_COMPANIONS.has(name.toLowerCase());
		const getNamed = ent => {
			if (!this._namedCache.has(ent)) this._namedCache.set(ent, CharBuilderCreatures.getNamed(ent.entries));
			return this._namedCache.get(ent);
		};
		const add = ({name, ent, level = null, uidsNone = null}) => {
			if (isNone(name)) return;
			// (E.g. a Battle Smith's later features also name their Steel Defender)
			const creatures = getNamed(ent).filter(({uid}) => !uidsSeen.has(uid) && !uidsNone?.has(uid));
			if (!creatures.length) return;
			creatures.forEach(({uid}) => uidsSeen.add(uid));
			out.push({name, level, creatures});
		};
		s.features.filter(f => f.entity).forEach(f => {
			// The innermost first, e.g. "Primal Companion" rather than the "Beast Master" it is in
			const inner = [...CharBuilderResources.getFeatureEntries(f.entity, {name: f.name})].reverse();
			const uidsNone = new Set(inner.filter(({name}) => isNone(name)).flatMap(({entry}) => getNamed(entry).map(({uid}) => uid)));
			inner.forEach(({name, entry}) => add({name, ent: entry, uidsNone}));
		});
		[...s.spellcasting, ...s.grantedSpells]
			.flatMap(it => it.spells.map(sp => sp.sp || sp))
			.sort((a, b) => SortUtil.ascSortLower(a.name, b.name))
			.forEach(sp => add({name: sp.name, ent: sp, level: sp.level}));
		return out;
	}

	_render_getCompanions ({s}) {
		const companions = this._state.companions || [];

		const btnAdd = veT`<button class="ve-btn ve-btn-default ve-btn-xxs ve-print__hidden" title="Add a companion, e.g. a familiar or a summoned creature"><span class="glyphicon glyphicon-plus ve-mr-1"></span>Companion</button>`
			.vee.onn("click", evt => {
				const sources = this._getCompanionSources(s);
				if (!sources.length) return this._pAddOther();
				ContextUtil.pOpenMenu(evt, ContextUtil.getMenu([
					...sources.map(({name, level, creatures}) => creatures.length === 1
						? new ContextUtil.Action(creatures[0].name === name ? name : `${name}: ${creatures[0].name}`, () => this._doAdd([{...creatures[0], level}]))
						: new ContextUtil.ActionSubMenu(name.qq(), creatures.map(it => new ContextUtil.Action(it.name, () => this._doAdd([{...it, level}]))))),
					null,
					new ContextUtil.Action("Other Creature\u2026", () => this._pAddOther()),
				]));
			});

		return veT`<div class="ve-flex-col ve-charsheet__box">
			<div class="ve-flex-v-center ve-charsheet__box-title"><span class="ve-mr-auto">Companions</span>${btnAdd}</div>
			${companions.length ? companions.map(it => this._render_getCompanion({companion: it})) : `<div class="ve-small ve-muted ve-italic">No companions, e.g. a familiar or a summoned creature.</div>`}
		</div>`;
	}

	_doAdd (creatures) {
		const toAdd = creatures.map(({uid, level}) => ({id: CryptUtil.uid(), uid, name: "", ...(level ? {level} : {})}));
		this._state.companions = [...(this._state.companions || []), ...toAdd];
	}

	async _pAddOther () {
		this._modalCompanions ||= new ModalFilterBestiary({namespace: "charbuilder.companions"});
		const uids = await this._pGetPicked(this._modalCompanions);
		if (uids.length) this._doAdd(uids.map(uid => ({uid})));
	}

	_doUpdate (id, patch) { this._state.companions = this._state.companions.map(it => it.id === id ? {...it, ...patch} : it); }

	_render_getCompanion ({companion}) {
		const {id, uid} = companion;
		const mon = this._scaled[id]?.mon || null;
		const nameCreature = mon?.name || CharBuilderCreatures.getLoaded(uid)?.name || this.constructor._getNameFromUid(uid);
		const hpMax = companion.hpMax || (mon ? CharBuilderCreatures.getHpMax(mon) : 0);
		const hpCurrent = Math.max(0, Math.min(hpMax, companion.hpCurrent ?? hpMax));

		const getIptNumber = ({value, min, max = 9999, title, fnChange}) => {
			const ipt = veT`<input class="ve-form-control ve-input-xs ve-text-center ve-charsheet__ipt-num ve-charsheet__ipt-uses" type="number" inputmode="numeric" min="${min}" max="${max}" title="${title.qq()}">`;
			ipt.value = `${value}`;
			ipt.vee.onn("change", () => fnChange(Math.max(min, Math.min(max, Math.round(Number(ipt.value)) || 0))));
			ipt.vee.onn("keydown", evt => { if (evt.key === "Enter") ipt.blur(); });
			return ipt;
		};

		const eleHp = mon
			? veT`<div class="ve-flex-v-center ve-no-wrap ve-small ${hpCurrent ? "" : "text-danger"}">HP${getIptNumber({
				value: hpCurrent,
				min: 0,
				max: hpMax,
				title: "Current hit points",
				fnChange: nxt => this._doUpdate(id, {hpCurrent: nxt >= hpMax ? null : nxt}),
			})}/ ${hpMax}</div>`
			: null;

		const iptName = veT`<input class="ve-form-control ve-input-xs ve-charsheet__ipt-counter-name" type="text" placeholder="${nameCreature.qq()}">`;
		iptName.value = companion.name || "";
		iptName.vee.onn("change", () => this._doUpdate(id, {name: iptName.value.trim()}));
		iptName.vee.onn("keydown", evt => { if (evt.key === "Enter") iptName.blur(); });

		// E.g. Summon Fey: as strong as the slot it was cast with
		const levelMin = mon ? CharBuilderCreatures.getSummonSpellLevel(mon) : null;
		let selLevel = null;
		if (levelMin) {
			selLevel = veT`<select class="ve-form-control ve-input-xs ve-charsheet__sel-recharge">${Array.from({length: 10 - levelMin}, (_, i) => `<option value="${levelMin + i}">${Parser.getOrdinalForm(levelMin + i)}</option>`).join("")}</select>`;
			selLevel.value = `${Math.max(levelMin, companion.level || 0)}`;
			selLevel.vee.onn("change", () => this._doUpdate(id, {level: Number(selLevel.value), hpMax: null, hpCurrent: null}));
		}

		// E.g. an Elemental Spirit of Air, or Earth
		const kinds = mon ? CharBuilderCreatures.getKinds(mon) : [];
		let selKind = null;
		if (kinds.length) {
			selKind = veT`<select class="ve-form-control ve-input-xs ve-charsheet__sel-recharge">${kinds.map(it => `<option value="${it.uid.qq()}">${it.name.qq()}</option>`).join("")}</select>`;
			selKind.value = uid;
			selKind.vee.onn("change", () => this._doUpdate(id, {uid: selKind.value, hpMax: null, hpCurrent: null}));
		}

		const eleFields = veT`<div class="ve-flex-v-center ve-flex-wrap ve-small ve-py-1 ve-print__hidden ve-charsheet__counter-edit">
			<label class="ve-flex-v-center ve-mb-0"><span class="ve-mr-1">Name</span>${iptName}</label>
			${selKind ? veT`<label class="ve-flex-v-center ve-mb-0"><span class="ve-mr-1">Kind</span>${selKind}</label>` : null}
			${selLevel ? veT`<label class="ve-flex-v-center ve-mb-0"><span class="ve-mr-1">Spell level</span>${selLevel}</label>` : null}
			${mon ? veT`<label class="ve-flex-v-center ve-mb-0">Maximum HP${getIptNumber({value: hpMax, min: 1, title: "Hit point maximum", fnChange: nxt => this._doUpdate(id, {hpMax: nxt === CharBuilderCreatures.getHpMax(mon) ? null : nxt})})}</label>` : null}
		</div>`;

		return this._getRow({
			id: `companion__${id}`,
			title: companion.name ? `${companion.name.qq()} <span class="ve-small ve-muted">(${this.constructor._getLinkHtml(uid, nameCreature)})</span>` : this.constructor._getLinkHtml(uid, nameCreature),
			mon,
			// (Hit points are on the right)
			metaParts: mon ? [`AC ${CharBuilderCreatures.getAc(mon)}`, CharBuilderCreatures.getSpeedText(mon)] : [],
			elesEnd: [
				eleHp,
				this.constructor._getBtnRemove({
					title: `Remove ${companion.name || nameCreature}`,
					fnRemove: () => {
						delete this._scaled[id];
						this._state.companions = this._state.companions.filter(it => it.id !== id);
					},
				}),
			],
			elesBody: [eleFields],
		});
	}

	// endregion

	/* -------------------------------------------- */

	// region Picking creatures

	static async _pGetAll () {
		return [
			...(await DataLoader.pCacheAndGetAllSite(UrlUtil.PG_BESTIARY)),
			...((await PrereleaseUtil.pGetBrewProcessed()).monster || []),
			...((await BrewUtil2.pGetBrewProcessed()).monster || []),
		];
	}

	/** @return {Promise<Array<string>>} UIDs. */
	async _pGetPicked (modalFilter, {filterExpression = null} = {}) {
		const selected = await modalFilter.pGetUserSelection({filterExpression});
		return (selected || []).map(li => CharBuilderCreatures.getUid({name: li.name, source: li.values.sourceJson}));
	}

	// endregion
}
