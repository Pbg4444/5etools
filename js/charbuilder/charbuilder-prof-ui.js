import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";

/**
 * Proficiency and expertise choices, shown in the step where whatever grants them (a class, species, background, or
 * feat) is chosen.
 */
export class CharBuilderProfUi {
	/**
	 * @param ui The builder.
	 * @param fnFilter `(src) => boolean`, for both proficiency sources and expertise sources (each has `group` and,
	 *   for those from a class, `classIx`).
	 */
	static getSources (ui, fnFilter) {
		const summary = ui.summary;
		return {
			profSources: summary.getProfSources().filter(fnFilter),
			expertiseSources: summary.getExpertiseMeta().sources.filter(fnFilter),
		};
	}

	/** A message describing the proficiency/expertise choices still to make, or `null`. */
	static getMissingMessage (ui, fnFilter) {
		const summary = ui.summary;
		const {profSources, expertiseSources} = this.getSources(ui, fnFilter);

		if (profSources.some(src => summary.isProfSourceIncomplete(src))) return "Choose your remaining proficiencies.";

		if (expertiseSources.some(src => src.count)) {
			const profs = summary.getProficiencies();
			const cntEligible = [...profs.skills].filter(sk => !profs.expertiseFixed.includes(sk) && !profs.expertiseChosen.includes(sk)).length;
			const isMissing = expertiseSources.some(src => {
				const cntChosen = profs.expertiseBySource[src.key]?.length || 0;
				return cntChosen < src.count && cntEligible > 0;
			});
			if (isMissing) return "Choose your expertise.";
		}

		return null;
	}

	/**
	 * @param ui The builder.
	 * @param fnFilter See `getSources`.
	 * @param fnRerender Called after a choice is changed.
	 * @param [title] Heading for the section.
	 * @return {?HTMLElement}
	 */
	static render ({ui, fnFilter, fnRerender, title = "Proficiencies"}) {
		const summary = ui.summary;
		const {profSources, expertiseSources} = this.getSources(ui, fnFilter);
		if (!profSources.length && !expertiseSources.length) return null;

		// Track which values are granted by which source/choice (across all sources), to flag duplicates
		const grantCounts = {};
		summary.getProfSources().forEach(src => {
			const {meta, picks} = summary.getResolvedProfSource(src);
			[...meta.fixed, ...picks.flat().filter(Boolean)].forEach(val => grantCounts[val] = (grantCounts[val] || 0) + 1);
		});

		const profs = summary.getProficiencies();

		const eles = [
			...profSources.map(src => this._render_getSource({ui, src, grantCounts, fnRerender})),
			...expertiseSources.map(src => this._render_getExpertise({ui, src, profs, fnRerender})),
		];

		return veT`<div class="ve-flex-col ve-mb-2 ve-charbuilder__profs">
			<div class="ve-bold ve-mb-1">${title}</div>
			${eles}
		</div>`;
	}

	static _getTypeName (type) {
		switch (type) {
			case CharBuilderUtil.PROF_TYPE_SKILL: return "Skills";
			case CharBuilderUtil.PROF_TYPE_TOOL: return "Tools";
			case CharBuilderUtil.PROF_TYPE_LANGUAGE: return "Languages";
			default: return "Skills, Tools & Languages";
		}
	}

	static _render_getSource ({ui, src, grantCounts, fnRerender}) {
		const summary = ui.summary;
		const {ixSet, meta, picks} = summary.getResolvedProfSource(src);

		let selSet = null;
		if (src.blocks.length > 1) {
			selSet = CharBuilderStepBase.getSelect({
				isLocked: ui.isLocked(({builder}) => builder.profSetIxs?.[src.key] != null),
				values: src.blocks.map((_, i) => i),
				value: ixSet,
				isAllowNull: false,
				fnDisplay: i => summary.getProfSetSummaryText(src.blocks[i], src.type),
				clazz: "ve-mb-1",
				fnChange: ix => {
					ui.setStateObjKey("profSetIxs", src.key, ix);
					fnRerender();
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
					isLocked: ui.isLocked(({builder}) => builder.profChoices?.[key]?.[ixPick] != null),
					values: options,
					value: cur,
					fnDisplay: it => `${it.toTitleCase()}${it !== cur && grantCounts[it] ? " (already proficient)" : ""}`,
					nullDisplay: "Choose\u2026",
					clazz: "ve-charbuilder__sel-prof ve-mr-2 ve-mb-1",
					fnChange: val => {
						const nxt = [...(ui.state.profChoices?.[key] || [])];
						while (nxt.length < choice.count) nxt.push(null);
						nxt[ixPick] = val;
						ui.setStateObjKey("profChoices", key, nxt);
						fnRerender();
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

		return veT`<div class="ve-flex-col ve-mb-2 ve-p-2 ve-charbuilder__prof-source">
			<div class="ve-bold ve-mb-1">${src.label} <span class="ve-muted ve-small">\u2014 ${this._getTypeName(src.type)}</span></div>
			${selSet}
			${htmlFixed}
			${wrpChoices}
		</div>`;
	}

	static _getProfDisplay (val, grantCounts) {
		const isDupe = (grantCounts[val] || 0) > 1;
		return `<span ${isDupe ? `class="text-warning" title="Granted by more than one source; you may wish to choose a different option elsewhere."` : ""}>${val.toTitleCase()}</span>`;
	}

	static _render_getExpertise ({ui, src, profs, fnRerender}) {
		const picks = profs.expertiseBySource[src.key] || [];
		const fixed = src.fixed.filter(sk => profs.skills.has(sk));
		const skillsProficient = [...profs.skills].sort(SortUtil.ascSortLower);

		const sels = [...new Array(src.count)].map((_, ixPick) => {
			const cur = picks[ixPick] || null;
			// Skills which already have expertise (from this or another source) can't be picked again
			const taken = new Set([...profs.expertiseFixed, ...profs.expertiseChosen].filter(sk => sk !== cur));
			const options = skillsProficient.filter(sk => !taken.has(sk));
			return CharBuilderStepBase.getSelect({
				isLocked: cur != null && ui.isLocked(({builder}) => {
					if (builder.expertiseChoices?.[src.key]) return builder.expertiseChoices[src.key].includes(cur);
					return (builder.expertise || []).includes(cur);
				}),
				values: options,
				value: cur,
				fnDisplay: it => it.toTitleCase(),
				nullDisplay: "Choose a proficient skill\u2026",
				clazz: "ve-charbuilder__sel-prof ve-mr-2 ve-mb-1",
				fnChange: val => {
					// Tie every source's current picks to it, so that changing this one doesn't shift the others
					const nxtAll = MiscUtil.copyFast({...profs.expertiseBySource});
					const nxt = [...(nxtAll[src.key] || [])];
					while (nxt.length < src.count) nxt.push(null);
					nxt[ixPick] = val;
					nxtAll[src.key] = nxt.filter(Boolean);
					ui.state.expertiseChoices = nxtAll;
					fnRerender();
				},
			});
		});

		return veT`<div class="ve-flex-col ve-mb-2 ve-p-2 ve-charbuilder__prof-source">
			<div class="ve-bold ve-mb-1">${src.label} <span class="ve-muted ve-small">\u2014 Expertise</span></div>
			${fixed.length ? `<div class="ve-mb-1">${fixed.map(it => it.toTitleCase()).join(", ")}</div>` : ""}
			${src.count ? `<div class="ve-small ve-muted ve-mb-1">Choose ${src.count} skill${src.count === 1 ? "" : "s"} you are proficient in; your proficiency bonus is doubled for ${src.count === 1 ? "it" : "them"}.</div>` : ""}
			<div class="ve-flex ve-flex-wrap">${sels}</div>
		</div>`;
	}
}
