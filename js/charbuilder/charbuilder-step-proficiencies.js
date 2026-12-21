import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

export class CharBuilderStepProficiencies extends CharBuilderStepBase {
	getStatus () {
		const summary = this._parent.summary;
		const srcs = summary.getProfSources();
		const isMissing = srcs.some(src => {
			const {picks} = summary.getResolvedProfSource(src);
			return picks.flat().some(it => it == null);
		});
		if (isMissing) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Choose your remaining proficiencies."};
		const {cntChoosable} = summary.getExpertiseMeta();
		if (cntChoosable) {
			const profs = summary.getProficiencies();
			const cntEligible = [...profs.skills].filter(sk => !profs.expertiseFixed.includes(sk)).length;
			if (profs.expertiseChosen.length < Math.min(cntChoosable, cntEligible)) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Choose your expertise."};
		}
		if (!this._parent.getClassMetas().length) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Choose a class first."};
		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	render (wrp) {
		const summary = this._parent.summary;
		const srcs = summary.getProfSources();
		const profs = summary.getProficiencies();

		const wrpSources = veT`<div class="ve-flex-col"></div>`;
		if (!srcs.length) {
			veT`<div class="ve-italic ve-muted">Choose a class, species, and background to see the proficiencies they grant.</div>`.vee.appendTo(wrpSources);
		}

		// Track which values are granted by which source/choice, to flag duplicates
		const grantCounts = {};
		srcs.forEach(src => {
			const {meta, picks} = summary.getResolvedProfSource(src);
			[...meta.fixed, ...picks.flat().filter(Boolean)].forEach(val => grantCounts[val] = (grantCounts[val] || 0) + 1);
		});

		srcs.forEach(src => this._render_source({wrpSources, src, grantCounts}));

		veT(wrp)`
			${CharBuilderStepBase.getHeader("Proficiencies", "Choose the skills, tools, and languages granted by your class, species, background, and feats.")}
			${this._render_getSaves(profs)}
			${wrpSources}
			${this._render_getSkillTable()}
			${this._render_getOtherProfs(profs)}
		`;
	}

	_render_getSaves (profs) {
		if (!profs.saves.size) return null;
		return veT`<div class="ve-mb-2"><b>Saving Throws:</b> ${[...profs.saves].map(ab => Parser.attAbvToFull(ab)).join(", ")} <span class="ve-muted ve-small ve-italic">(from your starting class)</span></div>`;
	}

	_getTypeName (type) {
		switch (type) {
			case CharBuilderUtil.PROF_TYPE_SKILL: return "Skills";
			case CharBuilderUtil.PROF_TYPE_TOOL: return "Tools";
			case CharBuilderUtil.PROF_TYPE_LANGUAGE: return "Languages";
			default: return "Skills, Tools & Languages";
		}
	}

	_render_source ({wrpSources, src, grantCounts}) {
		const summary = this._parent.summary;
		const {ixSet, meta, picks} = summary.getResolvedProfSource(src);

		let selSet = null;
		if (src.blocks.length > 1) {
			selSet = CharBuilderStepBase.getSelect({
				isLocked: this._parent.isLocked(({builder}) => builder.profSetIxs?.[src.key] != null),
				values: src.blocks.map((_, i) => i),
				value: ixSet,
				isAllowNull: false,
				fnDisplay: i => summary.getProfSetSummaryText(src.blocks[i], src.type),
				clazz: "ve-mb-1",
				fnChange: ix => {
					this._parent.setStateObjKey("profSetIxs", src.key, ix);
					this._parent.doRenderActiveStep();
				},
			});
		}

		const htmlFixed = meta.fixed.length
			? `<div class="ve-mb-1">${meta.fixed.map(it => this._getProfDisplay(it, grantCounts)).join(", ")}</div>`
			: "";

		const wrpChoices = meta.choices.map((choice, ixChoice) => {
			const options = summary.getChoiceOptions(choice);
			const key = summary.getProfChoiceKey(src, ixSet, ixChoice);
			const sels = picks[ixChoice].map((cur, ixPick) => {
				return CharBuilderStepBase.getSelect({
					isLocked: this._parent.isLocked(({builder}) => builder.profChoices?.[key]?.[ixPick] != null),
					values: options,
					value: cur,
					fnDisplay: it => `${it.toTitleCase()}${it !== cur && grantCounts[it] ? " (already proficient)" : ""}`,
					nullDisplay: "Choose\u2026",
					clazz: "ve-charbuilder__sel-prof ve-mr-2 ve-mb-1",
					fnChange: val => {
						const nxt = [...(this._state.profChoices?.[key] || [])];
						while (nxt.length < choice.count) nxt.push(null);
						nxt[ixPick] = val;
						this._parent.setStateObjKey("profChoices", key, nxt);
						this._parent.doRenderActiveStep();
					},
				});
			});

			const fromText = [
				...(choice.from || []).map(it => it.toTitleCase()),
				...(choice.pools || []).map(pool => summary.constructor._POOL_TO_NAME[pool] || pool),
			];
			return veT`<div class="ve-flex-col ve-mb-1">
				<div class="ve-small ve-muted ve-mb-1">Choose ${choice.count} from ${fromText.length > 8 ? `${fromText.slice(0, 8).join(", ")}, \u2026` : fromText.joinConjunct(", ", " or ")}</div>
				<div class="ve-flex ve-flex-wrap">${sels}</div>
			</div>`;
		});

		veT`<div class="ve-flex-col ve-mb-2 ve-p-2 ve-charbuilder__prof-source">
			<div class="ve-bold ve-mb-1">${src.label} <span class="ve-muted ve-small">\u2014 ${this._getTypeName(src.type)}</span></div>
			${selSet}
			${htmlFixed}
			${wrpChoices}
		</div>`.vee.appendTo(wrpSources);
	}

	_getProfDisplay (val, grantCounts) {
		const isDupe = (grantCounts[val] || 0) > 1;
		return `<span ${isDupe ? `class="text-warning" title="Granted by more than one source; you may wish to choose a different option elsewhere."` : ""}>${val.toTitleCase()}</span>`;
	}

	_render_getSkillTable () {
		const summary = this._parent.summary;
		const summ = summary.getSummary();
		const expertiseMeta = summary.getExpertiseMeta();
		const {expertiseChosen, expertiseFixed} = summ.proficiencies;
		const isAtMax = expertiseChosen.length >= expertiseMeta.cntChoosable;

		const rows = Object.entries(summ.skills).map(([skill, meta]) => {
			const isFixed = expertiseFixed.includes(skill);
			const cbExpertise = veT`<input type="checkbox" title="Expertise (double proficiency bonus)">`;
			cbExpertise.checked = meta.isExpertise;
			const isLocked = this._parent.isLocked(({builder}) => (builder.expertise || []).includes(skill));
			cbExpertise.disabled = isLocked || !meta.isProficient || isFixed || (!meta.isExpertise && isAtMax);
			if (isFixed) cbExpertise.title = "Expertise granted by a feature";
			else if (!meta.isProficient) cbExpertise.title = "Expertise requires proficiency in the skill";
			else if (!meta.isExpertise && isAtMax) cbExpertise.title = expertiseMeta.cntChoosable ? "You have chosen all your expertise; untick another skill first" : "None of your features grant expertise";
			if (isLocked) cbExpertise.title = CharBuilderStepBase.LOCK_TITLE;
			cbExpertise.vee.onn("change", () => {
				// Start from the currently-effective picks, dropping any stale picks beyond the limit
				const cur = new Set(expertiseChosen);
				if (cbExpertise.checked) cur.add(skill);
				else cur.delete(skill);
				this._state.expertise = [...cur];
				this._parent.doRenderActiveStep();
			});

			return veT`<div class="ve-flex-v-center ve-charbuilder__skill-row">
				<div class="ve-w-20p ve-text-center">${meta.isProficient ? `<span class="fas fa-circle ve-charbuilder__icn-prof"></span>` : `<span class="far fa-circle ve-muted"></span>`}</div>
				<div class="ve-col-6">${Renderer.get().render(`{@skill ${skill.toTitleCase()}}`)} <span class="ve-muted ve-small">(${meta.ability.toUpperCase()})</span></div>
				<div class="ve-col-2 ve-text-center">${CharBuilderUtil.getSignedNumber(meta.bonus)}</div>
				<label class="ve-col-3 ve-flex-v-center ve-small ${cbExpertise.disabled && !meta.isExpertise ? "ve-muted" : ""}">${cbExpertise}<span class="ve-ml-1">Expertise</span></label>
			</div>`;
		});

		const getCntCls = () => expertiseChosen.length === expertiseMeta.cntChoosable ? "text-success" : "text-warning";
		const htmlExpertise = expertiseMeta.sources.length
			? `<div class="ve-mb-1"><b>Expertise:</b> ${expertiseMeta.cntChoosable ? `<span class="${getCntCls()}">${expertiseChosen.length}/${expertiseMeta.cntChoosable}</span> chosen` : ""}${expertiseFixed.length ? `${expertiseMeta.cntChoosable ? "; " : ""}always: ${expertiseFixed.map(it => it.toTitleCase()).join(", ")}` : ""} <span class="ve-muted ve-small">(from ${expertiseMeta.sources.map(it => `${it.label}${it.count ? ` ×${it.count}` : ""}`).join(", ")})</span></div>`
			: `<div class="ve-mb-1 ve-muted ve-small">None of your features or feats grant expertise.</div>`;

		return veT`<div class="ve-flex-col ve-mt-2">
			${CharBuilderStepBase.getSectionHeader("Skills")}
			<div class="ve-small ve-muted ve-italic ve-mb-1">Bonuses include your current ability modifiers and proficiency bonus (+${summ.pb}).${summ.isJackOfAllTrades ? " Jack of All Trades is applied to skills you are not proficient in." : ""}</div>
			${htmlExpertise}
			<div class="ve-flex-col ve-charbuilder__skill-table">${rows}</div>
		</div>`;
	}

	_render_getOtherProfs (profs) {
		const parts = [];
		if (profs.armor.length) parts.push(`<div><b>Armor:</b> ${profs.armor.map(it => Renderer.get().render(`${it}`)).join(", ")}</div>`);
		if (profs.weapons.length) parts.push(`<div><b>Weapons:</b> ${profs.weapons.map(it => Renderer.get().render(`${it}`)).join(", ")}</div>`);
		const tools = [...[...profs.tools].map(it => it.toTitleCase()), ...profs.toolsText.map(it => Renderer.get().render(it))];
		if (tools.length) parts.push(`<div><b>Tools:</b> ${tools.join(", ")}</div>`);
		if (profs.languages.size) parts.push(`<div><b>Languages:</b> ${[...profs.languages].map(it => it.toTitleCase()).join(", ")}</div>`);
		if (!parts.length) return null;

		return veT`<div class="ve-flex-col ve-mt-2">
			${CharBuilderStepBase.getSectionHeader("Other Proficiencies")}
			${parts.join("")}
		</div>`;
	}
}
