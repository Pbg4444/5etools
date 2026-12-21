import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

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

	getStatus () {
		const casters = this._getCasterMetas();
		// Nothing to choose for characters who can't cast spells
		if (!casters.length) return {status: CHARBUILDER_STATUS_COMPLETE, message: "No spellcasting classes."};

		const isIncomplete = casters.some(meta => {
			const {cntCantrips, cntSpells} = this._getCounts(meta);
			const target = this.constructor._getSpellTarget(meta.spellMeta);
			if (cntCantrips < (meta.spellMeta.cntCantrips || 0)) return true;
			if (meta.spellMeta.maxSpellLevel > 0 && target.cnt != null && cntSpells < target.cnt) return true;
			return false;
		});
		if (isIncomplete) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Choose your spells."};
		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	render (wrp) {
		const casters = this._getCasterMetas();

		veT(wrp)`${CharBuilderStepBase.getHeader("Spells", "Choose cantrips and spells from your class spell lists. Counts are shown as a guide; your table may use different rules.")}`;

		if (!casters.length) {
			veT`<div class="ve-italic ve-muted">Your character has no spellcasting classes. Spells granted by species, backgrounds, or feats are listed on the character sheet with their source.</div>`.vee.appendTo(wrp);
			return;
		}

		const summ = this._parent.summary.getSummary();
		this._render_slots({wrp, summ});

		casters.forEach(meta => this._render_caster({wrp, meta, summ}));
	}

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

	_render_caster ({wrp, meta, summ}) {
		const {cls, sc, spellMeta} = meta;
		const key = this._parent.summary.getSpellClassKey(cls);
		const target = this.constructor._getSpellTarget(spellMeta);
		const castingSumm = summ.spellcasting.find(it => it.cls === cls);

		const allSpells = this._parent.summary.getClassSpellList(cls, sc)
			.filter(sp => sp.level <= spellMeta.maxSpellLevel)
			.sort((a, b) => SortUtil.ascSort(a.level, b.level) || SortUtil.ascSortLower(a.name, b.name) || SortUtil.ascSortLower(a.source, b.source));

		const selected = new Set(this._state.spells?.[key] || []);

		const dispCounts = veT`<div class="ve-flex-v-center ve-flex-wrap"></div>`;
		const hkCounts = () => {
			const {cntCantrips, cntSpells} = this._getCounts(meta);
			const getCls = (cnt, max) => max == null ? "" : cnt === max ? "text-success" : cnt > max ? "text-danger" : "text-warning";
			dispCounts.vee.html([
				spellMeta.cntCantrips ? `<span class="ve-mr-3"><b>Cantrips:</b> <span class="${getCls(cntCantrips, spellMeta.cntCantrips)}">${cntCantrips}/${spellMeta.cntCantrips}</span></span>` : "",
				spellMeta.maxSpellLevel > 0 ? `<span class="ve-mr-3"><b>${target.label}:</b> <span class="${getCls(cntSpells, target.cnt)}">${cntSpells}${target.cnt != null ? `/${target.cnt}` : ""}</span></span>` : "",
				spellMeta.cntSpellbook != null && spellMeta.cntPrepared != null ? `<span class="ve-mr-3 ve-muted"><b>Prepared each day:</b> ${spellMeta.cntPrepared}</span>` : "",
				spellMeta.maxSpellLevel > 0 ? `<span class="ve-mr-3 ve-muted"><b>Max spell level:</b> ${Parser.getOrdinalForm(spellMeta.maxSpellLevel)}</span>` : `<span class="ve-mr-3 ve-muted ve-italic">No spell slots at this level</span>`,
			].join(""));
			doApplyLimits();
		};

		// Once a count is full, the other spells of that kind can't be ticked
		const doApplyLimits = () => {
			const {cntCantrips, cntSpells} = this._getCounts(meta);
			const isCantripsFull = !!spellMeta.cntCantrips && cntCantrips >= spellMeta.cntCantrips;
			const isSpellsFull = target.cnt != null && cntSpells >= target.cnt;
			rowMetas.forEach(({sp, cb, row}) => {
				if (cb.checked) return;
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
			cb.checked = selected.has(uid);
			// Spells the character had when opened stay chosen
			if (cb.checked && this._parent.isLocked(({builder}) => (builder.spells?.[key] || []).includes(uid))) {
				cb.disabled = true;
				cb.title = CharBuilderStepBase.LOCK_TITLE;
			}
			cb.vee.onn("change", () => {
				const cur = new Set(this._state.spells?.[key] || []);
				if (cb.checked && this._isAtMax({meta, target, sp})) {
					cb.checked = false;
					return;
				}
				if (cb.checked) cur.add(uid);
				else cur.delete(uid);
				this._parent.setStateObjKey("spells", key, [...cur]);
				hkCounts();
			});

			const markers = [
				sp.meta?.ritual ? `<span class="ve-muted ve-small" title="Ritual">(R)</span>` : "",
				sp.duration?.some(d => d.concentration) ? `<span class="ve-muted ve-small" title="Concentration">(C)</span>` : "",
			].filter(Boolean).join(" ");

			const row = veT`<label class="ve-flex-v-center ve-charbuilder__spell-row ve-py-1">
				${cb}
				<div class="ve-col-5">${Renderer.get().render(`{@spell ${sp.name}|${sp.source}}`)} ${markers}</div>
				<div class="ve-col-3 ve-small ${Parser.spSchoolAbvToStyleClass(sp.school)}">${Parser.spSchoolAbvToFull(sp.school)}</div>
				<div class="ve-col-3 ve-small ve-muted ve-text-right">${Parser.sourceJsonToAbv(sp.source)}</div>
			</label>`;

			return {sp, row, cb, searchName: sp.name.toLowerCase()};
		});

		const byLevel = {};
		rowMetas.forEach(rm => (byLevel[rm.sp.level] ||= []).push(rm));
		const levelWrps = Object.entries(byLevel)
			.map(([lvl, rms]) => {
				const head = veT`<div class="ve-bold ve-mt-2 ve-mb-1 ve-charbuilder__spell-level">${Number(lvl) === 0 ? "Cantrips" : `${Parser.getOrdinalForm(Number(lvl))}-Level Spells`}</div>`;
				const wrpLvl = veT`<div class="ve-flex-col">${head}${rms.map(rm => rm.row)}</div>`;
				return {wrpLvl, rms};
			});

		const doFilter = () => {
			const search = iptSearch.vee.val().trim().toLowerCase();
			const isSelectedOnly = cbSelectedOnly.checked;
			levelWrps.forEach(({wrpLvl, rms}) => {
				let cntVisible = 0;
				rms.forEach(rm => {
					const isVisible = (!search || rm.searchName.includes(search)) && (!isSelectedOnly || rm.cb.checked);
					rm.row.vee.toggle(isVisible);
					if (isVisible) cntVisible++;
				});
				wrpLvl.vee.toggle(!!cntVisible);
			});
		};
		iptSearch.vee.onn("input", () => doFilter());
		cbSelectedOnly.vee.onn("change", () => doFilter());

		hkCounts();

		veT`<div class="ve-flex-col ve-mt-2 ve-p-2 ve-charbuilder__caster">
			<div class="ve-flex-v-center ve-flex-wrap ve-mb-1">
				<h4 class="ve-my-0 ve-mr-3">${cls.name}${sc ? ` (${sc.shortName || sc.name})` : ""}</h4>
				<div class="ve-small">
					<b>Ability:</b> ${Parser.attAbvToFull(spellMeta.ability)}
					<span class="ve-muted">|</span> <b>Save DC:</b> ${castingSumm?.dc ?? "\u2014"}
					<span class="ve-muted">|</span> <b>Attack:</b> ${castingSumm ? CharBuilderUtil.getSignedNumber(castingSumm.attack) : "\u2014"}
				</div>
			</div>
			${dispCounts}
			<div class="ve-flex-v-center ve-my-2">
				${iptSearch}
				<label class="ve-flex-v-center ve-ml-3 ve-no-wrap ve-small">${cbSelectedOnly}<span class="ve-ml-1">Selected only</span></label>
			</div>
			<div class="ve-flex-col ve-charbuilder__spell-list">
				${allSpells.length ? levelWrps.map(it => it.wrpLvl) : `<div class="ve-italic ve-muted">No spells found for this class.</div>`}
			</div>
		</div>`.vee.appendTo(wrp);
	}
}
