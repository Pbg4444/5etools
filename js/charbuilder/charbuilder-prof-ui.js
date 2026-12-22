import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";

/** Proficiency/expertise choices, shown in the step of the entity which grants them. */
export class CharBuilderProfUi {
	/**
	 * @param ui
	 * @param fnFilter `(src) => boolean`; sources have a `group`, and those from classes a `classIx`.
	 */
	static getSources (ui, fnFilter) {
		const summary = ui.summary;
		return {
			profSources: summary.getProfSources().filter(fnFilter),
			expertiseSources: summary.getExpertiseMeta().sources.filter(fnFilter),
		};
	}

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
	 * @param ui
	 * @param fnFilter As per `getSources`.
	 * @param fnRerender
	 * @param [title]
	 * @return {?HTMLElement}
	 */
	static render ({ui, fnFilter, fnRerender, title = "Proficiencies"}) {
		const summary = ui.summary;
		const {profSources, expertiseSources} = this.getSources(ui, fnFilter);
		if (!profSources.length && !expertiseSources.length) return null;

		// Track values across all sources, to flag duplicates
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

		return veT`<div class="ve-flex-col ve-mb-2">
			<div class="ve-bold ve-mb-1">${title}</div>
			${eles}
		</div>`;
	}

	/** Render to a wrapper, re-rendering on change. */
	static doRenderTo (wrp, opts) {
		const wrpScroll = CharBuilderUtil.getScrollParent(wrp);
		const scrollTop = wrpScroll?.scrollTop;

		wrp.vee.empty();
		this.render({...opts, fnRerender: () => this.doRenderTo(wrp, opts)})?.vee.appendTo(wrp);

		if (wrpScroll && scrollTop != null) wrpScroll.scrollTop = scrollTop;
	}

	/* -------------------------------------------- */

	static getHtmlProficiencies ({proficiencies}) {
		return [
			["Armor", proficiencies.armor.map(it => Renderer.get().render(`${it}`))],
			["Weapons", proficiencies.weapons.map(it => Renderer.get().render(`${it}`))],
			["Tools", [...[...proficiencies.tools].map(it => it.toTitleCase()), ...proficiencies.toolsText.map(it => Renderer.get().render(it))]],
			["Languages", [...proficiencies.languages].map(it => it.toTitleCase())],
		]
			.map(([name, vals]) => `<div class="ve-mb-1"><b>${name}:</b> ${vals.length ? vals.join(", ") : `<span class="ve-muted">\u2014</span>`}</div>`)
			.join("");
	}

	static getHtmlDefenses ({resist, immune, conditionImmune}) {
		return [
			["Resistances", resist?.length && Parser.getFullImmRes(resist)],
			["Immunities", immune?.length && Parser.getFullImmRes(immune)],
			["Condition Immunities", conditionImmune?.length && Parser.getFullCondImm(conditionImmune)],
		]
			.filter(([, text]) => text)
			.map(([name, text]) => `<div class="ve-mb-1"><b>${name}:</b> ${text}</div>`)
			.join("");
	}

	/* -------------------------------------------- */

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
			selSet = CharBuilderStepBase.getSelSearchable({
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
			const picksCur = picks[ixChoice].filter(Boolean);

			return CharBuilderStepBase.getChoiceList({
				title: this._getChoiceTitle({choice, src, summary}),
				count: choice.count,
				options: options.map(val => {
					// Already granted by another source/choice
					const isTakenElsewhere = (grantCounts[val] || 0) - (picksCur.includes(val) ? 1 : 0) > 0;
					return {
						uid: val,
						html: this._getProfHtml(val, summary._getPickCategory(val, src.type)),
						htmlPost: isTakenElsewhere ? this._HTML_TAKEN : "",
					};
				}),
				picks: picksCur,
				fnIsLocked: val => ui.isLocked(({builder}) => (builder.profChoices?.[key] || []).includes(val)),
				fnSetPicks: nxt => {
					ui.setStateObjKey("profChoices", key, nxt);
					fnRerender();
				},
			});
		});

		return veT`<div class="ve-flex-col ve-mb-2 ve-p-2 ve-charbuilder__prof-source">
			<div class="ve-bold ve-mb-1">${src.label} <span class="ve-muted ve-small">\u2014 ${this._getTypeName(src.type)}</span></div>
			${selSet}
			${htmlFixed}
			${wrpChoices}
		</div>`;
	}

	static _HTML_TAKEN = ` <span class="fas fa-check ve-charbuilder__icn-taken" title="You already have this proficiency from another source"></span>`;
	static _HTML_TAKEN_EXPERTISE = ` <span class="fas fa-check ve-charbuilder__icn-taken" title="You already have expertise in this skill"></span>`;

	static _getCountText (count) {
		return count <= 10 ? Parser.numberToText(count) : `${count}`;
	}

	/** E.g. "Choose three Skill Proficiencies" */
	static _getChoiceTitle ({choice, src, summary}) {
		const options = summary.getChoiceOptions(choice);
		const categories = new Set(options.map(val => summary._getPickCategory(val, src.type)));
		const noun = categories.size === 1
			? {skill: "Skill Proficienc", tool: "Tool Proficienc", language: "Language"}[[...categories][0]]
			: "Proficienc";
		const isPlural = choice.count !== 1;
		const name = noun.endsWith("Proficienc") ? `${noun}${isPlural ? "ies" : "y"}` : `${noun}${isPlural ? "s" : ""}`;
		return `Choose ${this._getCountText(choice.count)} ${name}`;
	}

	static _getProfHtml (val, category) {
		if (category === "skill") {
			const abv = Parser.SKILL_TO_ATB_ABV[val];
			const html = Renderer.get().render(`{@skill ${val.toTitleCase()}}`);
			return `${html}${abv ? ` <span class="ve-muted">(${abv.uppercaseFirst()})</span>` : ""}`;
		}
		return val.toTitleCase();
	}

	static _getProfDisplay (val, grantCounts) {
		const isDupe = (grantCounts[val] || 0) > 1;
		return `<span ${isDupe ? `class="text-warning" title="Granted by more than one source; you may wish to choose a different option elsewhere."` : ""}>${val.toTitleCase()}</span>`;
	}

	static _render_getExpertise ({ui, src, profs, fnRerender}) {
		const picks = profs.expertiseBySource[src.key] || [];
		const fixed = src.fixed.filter(sk => profs.skills.has(sk));
		const skillsProficient = [...profs.skills].sort(SortUtil.ascSortLower);

		// Disable skills with expertise from another source, or fixed expertise from this source
		const takenElsewhere = new Set([...profs.expertiseFixed, ...profs.expertiseChosen].filter(sk => !picks.includes(sk)));

		const list = !src.count ? null : CharBuilderStepBase.getChoiceList({
			title: `Choose ${this._getCountText(src.count)} Skill${src.count === 1 ? "" : "s"} for Expertise`,
			count: src.count,
			options: skillsProficient.map(sk => ({
				uid: sk,
				html: this._getProfHtml(sk, "skill"),
				htmlPost: takenElsewhere.has(sk) ? this._HTML_TAKEN_EXPERTISE : "",
				isDisabled: takenElsewhere.has(sk),
			})),
			picks,
			fnIsLocked: sk => ui.isLocked(({builder}) => {
				if (builder.expertiseChoices?.[src.key]) return builder.expertiseChoices[src.key].includes(sk);
				return (builder.expertise || []).includes(sk);
			}),
			fnSetPicks: nxt => {
				// Pin the current picks of every source, to avoid these shifting on change
				const nxtAll = MiscUtil.copyFast({...profs.expertiseBySource});
				nxtAll[src.key] = nxt;
				ui.state.expertiseChoices = nxtAll;
				fnRerender();
			},
		});

		return veT`<div class="ve-flex-col ve-mb-2 ve-p-2 ve-charbuilder__prof-source">
			<div class="ve-bold ve-mb-1">${src.label} <span class="ve-muted ve-small">\u2014 Expertise</span></div>
			${fixed.length ? `<div class="ve-mb-1">${fixed.map(it => it.toTitleCase()).join(", ")}</div>` : ""}
			${src.count ? `<div class="ve-small ve-muted ve-mb-1">Choose from the skills you are proficient in; your proficiency bonus is doubled for ${src.count === 1 ? "it" : "them"}.</div>` : ""}
			${list}
		</div>`;
	}
}
