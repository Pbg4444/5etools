import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";
import {CharBuilderGrantedSpells} from "./charbuilder-granted-spells.js";

export class CharBuilderStepSpells extends CharBuilderStepBase {
	_getCasterMetas () {
		const mods = this._parent.getAbilityMods();
		return this._parent.getClassMetas()
			.map(meta => {
				const spellMeta = CharBuilderUtil.getClassSpellcastingMeta({...meta, abilityMods: mods});
				if (!spellMeta) return null;
				return {...meta, spellMeta};
			})
			.filter(Boolean);
	}

	static _getSpellTarget (spellMeta) {
		if (spellMeta.cntSpellbook != null) return {cnt: spellMeta.cntSpellbook, label: "Spellbook"};
		if (spellMeta.cntKnown != null) return {cnt: spellMeta.cntKnown, label: "Spells Known"};
		if (spellMeta.cntPrepared != null) return {cnt: spellMeta.cntPrepared, label: "Prepared Spells"};
		return {cnt: null, label: "Spells"};
	}

	static _TITLE_MAX = "Maximum reached. Untick a spell to choose a different one.";
	static _TITLE_ALWAYS = "A class feature already gives you this spell (see Spells from Class Features).";

	_isAtMax ({meta, target, sp}) {
		const {cntCantrips, cntSpells} = this._getCounts(meta);
		if (sp.level === 0) return !!meta.spellMeta.cntCantrips && cntCantrips >= meta.spellMeta.cntCantrips;
		return target.cnt != null && cntSpells >= target.cnt;
	}

	_getCounts (meta) {
		const chosen = this._parent.summary.getChosenSpells(meta.cls);
		return {
			cntCantrips: chosen.filter(sp => sp.level === 0).length,
			cntSpells: chosen.filter(sp => sp.level > 0).length,
		};
	}

	_isCasterIncomplete (meta) {
		const {cntCantrips, cntSpells} = this._getCounts(meta);
		const target = this.constructor._getSpellTarget(meta.spellMeta);
		if (cntCantrips < (meta.spellMeta.cntCantrips || 0)) return true;
		return meta.spellMeta.maxSpellLevel > 0 && target.cnt != null && cntSpells < target.cnt;
	}

	/** Which sections are open (by key), kept while the character is edited; once toggled, a section stays as it was left. */
	_sectionOpenStates = {};

	/**
	 * A section (one class's spells, or those a species/background/feat grants) which can be collapsed by its header.
	 * @param key
	 * @param htmlTitle
	 * @param [htmlMeta] E.g. the spellcasting ability, save DC and attack bonus.
	 * @param isOpenDefault Whether it starts open.
	 * @param body The section's content.
	 * @return {{wrp: HTMLElement, setIsComplete: function(boolean): void}}
	 */
	_getSection ({key, htmlTitle, htmlMeta = "", isOpenDefault, body}) {
		const icnStatus = veT`<span class="fas ve-mr-2"></span>`;
		const icnToggle = veT`<span class="glyphicon ve-charbuilder__collapsible-icn ve-mr-2"></span>`;
		const head = veT`<div class="ve-flex-v-center ve-flex-wrap ve-clickable ve-charbuilder__caster-head" title="Show or hide">
			${icnToggle}
			<h4 class="ve-my-0 ve-mr-2">${htmlTitle}</h4>
			${icnStatus}
			${htmlMeta}
		</div>`;
		const wrpBody = veT`<div class="ve-flex-col ve-mt-1">${body.filter(Boolean)}</div>`;

		const doToggle = isOpen => {
			this._sectionOpenStates[key] = isOpen;
			wrpBody.vee.toggle(isOpen);
			icnToggle.vee.toggleClass("glyphicon-chevron-right", !isOpen).vee.toggleClass("glyphicon-chevron-down", isOpen);
		};
		head.vee.onn("click", evt => {
			// Allow links within the title to be clicked
			if (evt.target.closest("a")) return;
			doToggle(!this._sectionOpenStates[key]);
		});
		doToggle(this._sectionOpenStates[key] ?? isOpenDefault);

		const setIsComplete = isComplete => {
			icnStatus.className = `fas ve-mr-2 ${isComplete ? "fa-circle-check ve-charbuilder__icn-complete" : "fa-circle-exclamation ve-charbuilder__icn-incomplete"}`;
			icnStatus.title = isComplete ? "Complete" : "Choices to make";
		};

		return {wrp: veT`<div class="ve-flex-col ve-mt-2 ve-p-2 ve-charbuilder__caster">${head}${wrpBody}</div>`, setIsComplete};
	}

	get _granted () { return this._parent.summary.grantedSpells; }

	getStatus () {
		const msgGranted = this._granted.getMissingMessage({level: this._parent.getTotalLevel()});
		if (msgGranted) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: msgGranted};

		const casters = this._getCasterMetas();
		const casterNoAbility = casters.find(meta => !meta.spellMeta.ability);
		if (casterNoAbility) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: `Choose the spellcasting ability for your ${casterNoAbility.cls.name}.`};
		// Nothing to choose for characters who can't cast spells
		if (!casters.length) {
			if (this._granted.getSources().length) return {status: CHARBUILDER_STATUS_COMPLETE};
			return {status: CHARBUILDER_STATUS_COMPLETE, message: "No spellcasting classes."};
		}

		if (casters.some(meta => this._isCasterIncomplete(meta))) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Choose your spells."};
		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	render (wrp) {
		const casters = this._getCasterMetas();

		const sourcesGranted = this._granted.getSources();

		veT(wrp)`${CharBuilderStepBase.getHeader("Spells", "Choose cantrips and spells from your class spell lists, and those your species, background, and feats grant. Counts are shown as a guide; your table may use different rules.")}`;

		if (sourcesGranted.length) this._render_granted({wrp, sources: sourcesGranted});

		if (!casters.length) {
			veT`<div class="ve-italic ve-muted ${sourcesGranted.length ? "ve-mt-3" : ""}">Your character has no spellcasting classes.</div>`.vee.appendTo(wrp);
			return;
		}

		if (sourcesGranted.length) CharBuilderStepBase.getSectionHeader("Class Spells").vee.appendTo(wrp);

		const summ = this._parent.summary.getSummary();
		this._render_slots({wrp, summ});

		casters.forEach(meta => this._render_caster({wrp, meta, summ}));
	}

	/* -------------------------------------------- */

	// region Granted spells

	/** Spells from class features (e.g. Domain Spells), the species, the background, and feats. */
	_render_granted ({wrp, sources}) {
		const kinds = [
			sources.some(src => src.isClass) ? "Class Features" : null,
			sources.some(src => src.prefix === "Species") ? "Species" : null,
			sources.some(src => src.prefix === "Background") ? "Background" : null,
			sources.some(src => src.prefix === "Feat") ? "Feats" : null,
		].filter(Boolean);
		CharBuilderStepBase.getSectionHeader(`Spells from ${kinds.joinConjunct(", ", " & ")}`).vee.appendTo(wrp);

		const level = this._parent.getTotalLevel();
		const pb = CharBuilderUtil.getProficiencyBonus(level);
		const mods = this._parent.getAbilityMods();

		sources.forEach(src => {
			const resolved = this._granted.getResolved(src, {level});
			const isLockedSaved = fn => this._parent.isLocked(({builder}) => fn(builder.grantedSpells?.[src.key] || {}));

			const doUpdate = toAssign => {
				this._granted.doUpdateSaved(src.key, toAssign);
				this._parent.doRenderActiveStep();
			};

			const rowsTop = [];

			if (resolved.isBlockChoice) {
				const sel = CharBuilderStepBase.getSelSearchable({
					values: src.blocks.map((_, ix) => ix),
					value: resolved.ixBlock,
					fnDisplay: ix => CharBuilderGrantedSpells.getBlockName(src.blocks[ix], ix),
					nullDisplay: "(Choose)",
					fnChange: ixBlock => doUpdate({ixBlock, ability: null, picks: {}}),
					isLocked: resolved.ixBlock != null && isLockedSaved(saved => saved.ixBlock === resolved.ixBlock),
					clazz: "ve-charbuilder__sel-granted",
				});
				rowsTop.push(veT`<div class="ve-flex-v-center ve-mb-1"><span class="ve-bold ve-mr-2 ve-no-wrap">Spells:</span>${sel}</div>`);
			}

			if (resolved.abilityOptions) {
				const sel = CharBuilderStepBase.getSelSearchable({
					values: resolved.abilityOptions,
					value: resolved.ability,
					fnDisplay: ab => Parser.attAbvToFull(ab),
					nullDisplay: "(Choose)",
					fnChange: ability => doUpdate({ability}),
					isLocked: resolved.ability != null && isLockedSaved(saved => saved.ability === resolved.ability),
					clazz: "ve-charbuilder__sel-granted",
				});
				const htmlNote = resolved.isAbilityInherited ? `<span class="ve-small ve-muted ve-ml-2">The ability this feat increases</span>` : "";
				rowsTop.push(veT`<div class="ve-flex-v-center ve-flex-wrap ve-mb-1"><span class="ve-bold ve-mr-2 ve-no-wrap">Spellcasting Ability:</span>${sel}${htmlNote}</div>`);
			}

			const abilityMod = resolved.ability ? mods[resolved.ability] || 0 : null;
			const htmlCasting = resolved.ability
				? `<div class="ve-small">
					<b>Ability:</b> ${Parser.attAbvToFull(resolved.ability)}
					<span class="ve-muted">|</span> <b>Save DC:</b> ${CharBuilderUtil.getSpellSaveDc({pb, abilityMod})}
					<span class="ve-muted">|</span> <b>Attack:</b> ${CharBuilderUtil.getSignedNumber(CharBuilderUtil.getSpellAttackBonus({pb, abilityMod}))}
				</div>`
				: "";

			const rowsGrants = resolved.grants.map(grant => this._render_granted_getGrant({src, grant, pb}));

			// Closed unless there's something to choose
			const isComplete = !this._granted.getSourceMissingMessage(src, {level, resolved});
			const {wrp: wrpSection, setIsComplete} = this._getSection({
				key: `granted__${src.key}`,
				htmlTitle: src.tag ? `${src.prefix}: ${Renderer.get().render(`{@${src.tag} ${src.ent.name}|${src.ent.source}|${src.name}}`)}` : src.label.qq(),
				htmlMeta: htmlCasting,
				isOpenDefault: !isComplete,
				body: [
					...rowsTop,
					...(resolved.block ? rowsGrants : [veT`<div class="ve-italic ve-muted ve-small">Choose which spells to gain.</div>`]),
				],
			});
			setIsComplete(isComplete);
			wrpSection.vee.appendTo(wrp);
		});
	}

	static _getLevelReqText (src, levelReq) {
		if (levelReq <= 1) return "";
		return src.isClass ? `From ${src.prefix} level ${levelReq}` : `From level ${levelReq}`;
	}

	_render_granted_getGrant ({src, grant, pb}) {
		const usage = CharBuilderGrantedSpells.getUsageText({...grant, pb});
		const ptLevel = this.constructor._getLevelReqText(src, grant.levelReq);
		const clsMuted = grant.isAvailable ? "" : "ve-muted";
		const titleMuted = grant.isAvailable ? "" : `title="Gained at ${CharBuilderGrantedSpells.getLevelReqText(src, grant.levelReq).qq()}"`;

		if (!grant.choice) {
			return veT`<div class="ve-flex-v-center ve-flex-wrap ve-py-1 ve-charbuilder__spell-row ${clsMuted}" ${titleMuted}>
				<div class="ve-col-6">${grant.spells.map(sp => Renderer.get().render(`{@spell ${sp.name}|${sp.source}}`)).join(", ")}</div>
				<div class="ve-col-3 ve-small">${usage}</div>
				<div class="ve-col-3 ve-small ve-muted ve-text-right">${ptLevel}</div>
			</div>`;
		}

		const {count, options, picks} = grant.choice;
		const ptLevelSpells = [...new Set(options.map(sp => sp.level))].sort(SortUtil.ascSort);
		const ptWhat = ptLevelSpells.length === 1
			? ptLevelSpells[0] === 0 ? `cantrip${count === 1 ? "" : "s"}` : `${Parser.getOrdinalForm(ptLevelSpells[0])}-level spell${count === 1 ? "" : "s"}`
			: `spell${count === 1 ? "" : "s"}`;
		const title = `Choose ${count === 1 ? "a" : count} ${ptWhat} <span class="ve-small ve-muted">(${[usage, ptLevel].filter(Boolean).join("; ")})</span>`;

		const list = CharBuilderStepBase.getChoiceList({
			title,
			count: Math.min(count, options.length),
			options: options.map(sp => ({
				uid: this._parent.constructor.getUid(sp),
				html: `${Renderer.get().render(`{@spell ${sp.name}|${sp.source}}`)} <span class="ve-small ve-muted">${sp.level === 0 ? "Cantrip" : Parser.getOrdinalForm(sp.level)}</span>`,
				source: sp.source,
			})),
			picks,
			// (As with class spells, picks can be swapped, e.g. a High Elf's cantrip after a Long Rest)
			fnIsLocked: () => false,
			fnSetPicks: uids => {
				this._granted.doSetPicks(src.key, grant.key, uids);
				this._parent.doRenderActiveStep();
			},
		});
		if (!grant.isAvailable) list.title = `Gained at ${CharBuilderGrantedSpells.getLevelReqText(src, grant.levelReq)}`;
		return veT`<div class="ve-flex-col ve-mt-1 ${clsMuted}">${list}</div>`;
	}

	// endregion

	_render_slots ({wrp, summ}) {
		const {slots, pact} = summ.slots;
		const cells = slots
			.map((cnt, ix) => cnt ? `<div class="ve-charbuilder__slot ve-flex-col ve-flex-vh-center ve-mr-2"><div class="ve-small ve-muted">${Parser.getOrdinalForm(ix + 1)}</div><div class="ve-bold">${cnt}</div></div>` : null)
			.filter(Boolean);
		if (pact) cells.push(`<div class="ve-charbuilder__slot ve-flex-col ve-flex-vh-center ve-mr-2" title="Pact Magic"><div class="ve-small ve-muted">Pact (${Parser.getOrdinalForm(pact.level)})</div><div class="ve-bold">${pact.count}</div></div>`);
		if (!cells.length) return;

		veT`<div class="ve-flex-col ve-mb-2">
			<div class="ve-bold ve-mb-1">Spell Slots</div>
			<div class="ve-flex ve-flex-wrap">${cells.join("")}</div>
		</div>`.vee.appendTo(wrp);
	}

	/** For a class whose spellcasting ability is chosen (e.g. a Spellcaster Sidekick's, by its role). */
	_render_caster_getSelAbility (meta) {
		if (!CharBuilderUtil.isSpellcastingAbilityChosen(meta)) return null;
		const sel = CharBuilderStepBase.getSelSearchable({
			values: ["int", "wis", "cha"],
			value: meta.spellcastingAbility,
			fnDisplay: ab => Parser.attAbvToFull(ab),
			nullDisplay: "(Choose)",
			fnChange: ab => {
				this._state.classes = this._state.classes.map(it => it.id === meta.id ? {...it, spellcastingAbility: ab} : it);
				this._parent.doRenderActiveStep();
			},
			clazz: "ve-charbuilder__sel-granted",
		});
		return veT`<div class="ve-flex-v-center ve-flex-wrap ve-mb-1"><span class="ve-bold ve-mr-2 ve-no-wrap">Spellcasting Ability:</span>${sel}<span class="ve-small ve-muted ve-ml-2">e.g. by a sidekick's role</span></div>`;
	}

	_render_caster ({wrp, meta, summ}) {
		const {cls, sc, spellMeta} = meta;
		const key = this._parent.summary.getSpellClassKey(cls);
		const target = this.constructor._getSpellTarget(spellMeta);
		const castingSumm = summ.spellcasting.find(it => it.cls === cls);

		const selected = new Set(this._state.spells?.[key] || []);

		const spellsAvailable = this._parent.summary.getClassSpellList(cls, sc, {level: meta.level})
			.filter(sp => sp.level <= spellMeta.maxSpellLevel);
		// Spells chosen before which are no longer available (e.g. after lowering the class's level, or changing its
		//  subclass) are still listed, so that they can be unticked
		const uidsAvailable = new Set(spellsAvailable.map(sp => this._parent.constructor.getUid(sp)));
		const spellsUnavailable = this._parent.summary.getChosenSpells(cls).filter(sp => !uidsAvailable.has(this._parent.constructor.getUid(sp)));
		const setUnavailable = new Set(spellsUnavailable);
		const allSpells = [...spellsAvailable, ...spellsUnavailable]
			.sort((a, b) => SortUtil.ascSort(a.level, b.level) || SortUtil.ascSortLower(a.name, b.name) || SortUtil.ascSortLower(a.source, b.source));
		const isSpellbook = spellMeta.prepareMode === CharBuilderUtil.PREPARE_MODE_SPELLBOOK;
		const getUidsPrepared = () => this._parent.summary.getPreparedSpellUids(cls, spellMeta.prepareMode);

		// Spells the class's features always give (e.g. Domain Spells), which needn't be chosen too
		const uidsAlways = new Set(
			summ.grantedSpells
				.filter(gs => gs.cls === cls)
				.flatMap(gs => gs.spells)
				.filter(({type, recharge}) => (type === "prepared" || type === "known") && !recharge)
				.map(({sp}) => this._parent.constructor.getUid(sp)),
		);

		const dispCounts = veT`<div class="ve-flex-v-center ve-flex-wrap"></div>`;
		const hkCounts = () => {
			const {cntCantrips, cntSpells} = this._getCounts(meta);
			const getCls = (cnt, max) => max == null ? "" : cnt === max ? "text-success" : cnt > max ? "text-danger" : "text-warning";
			dispCounts.vee.html([
				spellMeta.cntCantrips ? `<span class="ve-mr-3"><b>Cantrips:</b> <span class="${getCls(cntCantrips, spellMeta.cntCantrips)}">${cntCantrips}/${spellMeta.cntCantrips}</span></span>` : "",
				spellMeta.maxSpellLevel > 0 ? `<span class="ve-mr-3"><b>${target.label}:</b> <span class="${getCls(cntSpells, target.cnt)}">${cntSpells}${target.cnt != null ? `/${target.cnt}` : ""}</span></span>` : "",
				isSpellbook && spellMeta.maxSpellLevel > 0 && spellMeta.cntPrepared != null ? `<span class="ve-mr-3" title="Spells from your spellbook which you have prepared; you can change them after a Long Rest"><b>Prepared:</b> <span class="${getCls(getUidsPrepared().size, spellMeta.cntPrepared)}">${getUidsPrepared().size}/${spellMeta.cntPrepared}</span></span>` : "",
				spellMeta.maxSpellLevel > 0 ? `<span class="ve-mr-3 ve-muted"><b>Max spell level:</b> ${Parser.getOrdinalForm(spellMeta.maxSpellLevel)}</span>` : `<span class="ve-mr-3 ve-muted ve-italic">No spell slots at this level</span>`,
			].join(""));
			doApplyLimits();
			doUpdatePrepareButtons();
			doUpdateLevelCounts();
			fnSetIsComplete?.(!this._isCasterIncomplete(meta));
		};

		// A Wizard prepares spells from their spellbook
		const doUpdatePrepareButtons = () => {
			if (!isSpellbook) return;
			const uidsPrepared = getUidsPrepared();
			rowMetas.forEach(({sp, uid, cb, btnPrepare}) => {
				if (!btnPrepare) return;
				const isPrepared = uidsPrepared.has(uid);
				btnPrepare.vee.toggle(cb.checked && sp.level > 0 && !setUnavailable.has(sp));
				btnPrepare.vee.toggleClass("ve-btn-primary", isPrepared).vee.toggleClass("ve-btn-default", !isPrepared);
				btnPrepare.vee.txt(isPrepared ? "Prepared" : "Prepare");
				btnPrepare.title = isPrepared ? "Prepared; click to unprepare" : "Not prepared; click to prepare";
			});
		};
		let fnSetIsComplete = null;

		// Once a count is full, the other spells of that kind can't be ticked
		const doApplyLimits = () => {
			const {cntCantrips, cntSpells} = this._getCounts(meta);
			const isCantripsFull = !!spellMeta.cntCantrips && cntCantrips >= spellMeta.cntCantrips;
			const isSpellsFull = target.cnt != null && cntSpells >= target.cnt;
			rowMetas.forEach(({sp, uid, cb, row}) => {
				if (cb.checked) return;
				if (uidsAlways.has(uid)) {
					cb.disabled = true;
					cb.title = this.constructor._TITLE_ALWAYS;
					return;
				}
				const isFull = sp.level === 0 ? isCantripsFull : isSpellsFull;
				cb.disabled = isFull;
				cb.title = isFull ? this.constructor._TITLE_MAX : "";
				row.classList.toggle("ve-charbuilder__spell-row--full", isFull);
			});
		};

		const iptSearch = veT`<input class="ve-form-control ve-input-xs ve-charbuilder__ipt-search" type="search" placeholder="Search spells\u2026">`;
		const cbSelectedOnly = veT`<input type="checkbox">`;

		const rowMetas = allSpells.map(sp => {
			const uid = this._parent.constructor.getUid(sp);
			const cb = veT`<input type="checkbox" class="ve-mr-2">`;
			// (Spells the character had when opened aren't locked: the rules allow them to be swapped, e.g. on levelling up)
			cb.checked = selected.has(uid);
			cb.vee.onn("change", () => {
				const cur = new Set(this._state.spells?.[key] || []);
				if (cb.checked && this._isAtMax({meta, target, sp})) {
					cb.checked = false;
					return;
				}
				if (cb.checked) cur.add(uid);
				else cur.delete(uid);
				this._parent.setStateObjKey("spells", key, [...cur]);
				// A spell removed from a spellbook is no longer prepared
				if (!cb.checked && isSpellbook && (this._state.spellsPrepared?.[key] || []).includes(uid)) {
					this._parent.setStateObjKey("spellsPrepared", key, this._state.spellsPrepared[key].filter(it => it !== uid));
				}
				hkCounts();
			});

			const btnPrepare = isSpellbook && sp.level > 0
				? veT`<button type="button" class="ve-btn ve-btn-default ve-btn-xxs ve-charbuilder__btn-prepare">Prepare</button>`
					.vee.onn("click", evt => {
						evt.preventDefault();
						evt.stopPropagation();
						const uidsPrepared = getUidsPrepared();
						if (uidsPrepared.has(uid)) uidsPrepared.delete(uid);
						else {
							if (spellMeta.cntPrepared != null && uidsPrepared.size >= spellMeta.cntPrepared) {
								JqueryUtil.doToast({type: "warning", content: `You can prepare ${spellMeta.cntPrepared} spell${spellMeta.cntPrepared === 1 ? "" : "s"}; unprepare one first.`});
								return;
							}
							uidsPrepared.add(uid);
						}
						this._parent.summary.doSetPreparedSpellUids(cls, spellMeta.prepareMode, uidsPrepared);
						hkCounts();
					})
				: null;

			const isUnavailable = setUnavailable.has(sp);
			const markers = [
				sp.meta?.ritual ? `<span class="ve-muted ve-small" title="Ritual">(R)</span>` : "",
				sp.duration?.some(d => d.concentration) ? `<span class="ve-muted ve-small" title="Concentration">(C)</span>` : "",
				uidsAlways.has(uid) ? `<span class="ve-small ve-muted" title="${this.constructor._TITLE_ALWAYS}">(always ${spellMeta.prepareMode || sp.level === 0 ? "prepared" : "known"})</span>` : "",
				isUnavailable ? `<span class="ve-small text-danger" title="${sp.level > spellMeta.maxSpellLevel ? `Above the highest spell level this class can cast (${Parser.getOrdinalForm(spellMeta.maxSpellLevel)})` : "Not on this class's spell list"}; untick it to remove it">(unavailable)</span>` : "",
			].filter(Boolean).join(" ");

			const row = veT`<label class="ve-flex-v-center ve-charbuilder__spell-row ve-py-1">
				${cb}
				<div class="ve-col-5">${Renderer.get().render(`{@spell ${sp.name}|${sp.source}}`)} ${markers}</div>
				<div class="ve-col-3 ve-small ${Parser.spSchoolAbvToStyleClass(sp.school)}">${Parser.spSchoolAbvToFull(sp.school)}</div>
				${isSpellbook ? veT`<div class="ve-col-2 ve-flex-v-center">${btnPrepare}</div>` : null}
				<div class="${isSpellbook ? "ve-col-1" : "ve-col-3"} ve-small ve-muted ve-text-right">${Parser.sourceJsonToAbv(sp.source)}</div>
			</label>`;

			return {sp, uid, row, cb, btnPrepare, searchName: sp.name.toLowerCase()};
		});

		const byLevel = {};
		rowMetas.forEach(rm => (byLevel[rm.sp.level] ||= []).push(rm));
		// Each level can be collapsed by its header (a search shows the matches regardless)
		const levelWrps = Object.entries(byLevel)
			.map(([lvl, rms]) => {
				const keyOpen = `class__${key}__level__${lvl}`;
				const icnToggle = veT`<span class="glyphicon ve-charbuilder__collapsible-icn ve-mr-2"></span>`;
				const dispCnt = veT`<span class="ve-small ve-muted ve-ml-2"></span>`;
				const head = veT`<div class="ve-flex-v-center ve-bold ve-mt-2 ve-mb-1 ve-clickable ve-charbuilder__spell-level" title="Show or hide">
					${icnToggle}${Number(lvl) === 0 ? "Cantrips" : `${Parser.getOrdinalForm(Number(lvl))}-Level Spells`}${dispCnt}
				</div>`;
				const wrpRows = veT`<div class="ve-flex-col">${rms.map(rm => rm.row)}</div>`;
				const wrpLvl = veT`<div class="ve-flex-col">${head}${wrpRows}</div>`;
				const meta = {lvl, wrpLvl, wrpRows, rms, keyOpen, icnToggle, dispCnt};
				head.vee.onn("click", () => {
					this._sectionOpenStates[keyOpen] = !(this._sectionOpenStates[keyOpen] ?? true);
					doUpdateLevelOpen(meta);
				});
				return meta;
			});

		const doUpdateLevelOpen = ({wrpRows, keyOpen, icnToggle}) => {
			const isOpen = (this._sectionOpenStates[keyOpen] ?? true) || !!iptSearch.vee.val().trim();
			wrpRows.vee.toggle(isOpen);
			icnToggle.vee.toggleClass("glyphicon-chevron-right", !isOpen).vee.toggleClass("glyphicon-chevron-down", isOpen);
		};

		// e.g. "(2 chosen)", so that a collapsed level still shows what's chosen
		const doUpdateLevelCounts = () => {
			const uidsPrepared = isSpellbook ? getUidsPrepared() : null;
			levelWrps.forEach(({lvl, rms, dispCnt}) => {
				const cnt = rms.filter(rm => rm.cb.checked).length;
				const cntPrepared = uidsPrepared && Number(lvl) > 0 ? rms.filter(rm => rm.cb.checked && uidsPrepared.has(rm.uid)).length : null;
				dispCnt.vee.txt(cnt ? `(${cnt} chosen${cntPrepared != null ? `, ${cntPrepared} prepared` : ""})` : "");
			});
		};

		const doFilter = () => {
			const search = iptSearch.vee.val().trim().toLowerCase();
			const isSelectedOnly = cbSelectedOnly.checked;
			levelWrps.forEach(meta => {
				let cntVisible = 0;
				meta.rms.forEach(rm => {
					const isVisible = (!search || rm.searchName.includes(search)) && (!isSelectedOnly || rm.cb.checked);
					rm.row.vee.toggle(isVisible);
					if (isVisible) cntVisible++;
				});
				meta.wrpLvl.vee.toggle(!!cntVisible);
				doUpdateLevelOpen(meta);
			});
		};
		iptSearch.vee.onn("input", () => doFilter());
		cbSelectedOnly.vee.onn("change", () => doFilter());

		const {wrp: wrpSection, setIsComplete} = this._getSection({
			key: `class__${key}`,
			htmlTitle: `${cls.name}${sc ? ` (${sc.shortName || sc.name})` : ""}`,
			htmlMeta: `<div class="ve-small">
				<b>Ability:</b> ${spellMeta.ability ? Parser.attAbvToFull(spellMeta.ability) : "\u2014"}
				<span class="ve-muted">|</span> <b>Save DC:</b> ${castingSumm?.dc ?? "\u2014"}
				<span class="ve-muted">|</span> <b>Attack:</b> ${castingSumm ? CharBuilderUtil.getSignedNumber(castingSumm.attack) : "\u2014"}
			</div>`,
			isOpenDefault: true,
			body: [
				this._render_caster_getSelAbility(meta),
				dispCounts,
				spellMeta.prepareMode && spellMeta.maxSpellLevel > 0
					? veT`<div class="ve-small ve-muted ve-italic">${isSpellbook ? "Choose the spells in your spellbook, and which of them you have prepared." : "These are your prepared spells."} You can change your prepared spells after a Long Rest, here or with <b>Prepare</b> on the character sheet's Spells tab.</div>`
					: null,
				veT`<div class="ve-flex-v-center ve-my-2">
					${iptSearch}
					<label class="ve-flex-v-center ve-ml-3 ve-no-wrap ve-small">${cbSelectedOnly}<span class="ve-ml-1">Selected only</span></label>
				</div>`,
				veT`<div class="ve-flex-col ve-charbuilder__spell-list">
					${allSpells.length ? levelWrps.map(it => it.wrpLvl) : `<div class="ve-italic ve-muted">No spells found for this class.</div>`}
				</div>`,
			],
		});
		fnSetIsComplete = setIsComplete;

		levelWrps.forEach(meta => doUpdateLevelOpen(meta));
		hkCounts();

		wrpSection.vee.appendTo(wrp);
	}
}
