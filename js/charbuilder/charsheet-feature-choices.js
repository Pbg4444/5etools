import {CharBuilderFeatAbility} from "./charbuilder-feat-ability.js";
import {CharBuilderGrantedSpellsUi} from "./charbuilder-granted-spells-ui.js";
import {CharBuilderProfUi} from "./charbuilder-prof-ui.js";
import {CharBuilderUtil} from "./charbuilder-util.js";

/** The choices of a feat added on the character sheet: an ability score increase, proficiencies, and spells. */
export class CharSheetFeatureChoices {
	static _getMeta (ui, customId) {
		const custom = (ui.state.featuresCustom || []).find(it => it.id === customId);
		const feat = custom?.featUid ? ui.getFeatByUid(custom.featUid) : null;
		if (!feat) return null;
		return {
			custom,
			feat,
			fnFilterProfs: src => src.key.startsWith(`feat_custom_${customId}_`),
			srcSpells: ui.summary.grantedSpells.getSources().find(src => src.key === `feat__custom_${customId}`),
			level: ui.getTotalLevel(),
		};
	}

	/** Whether a feat has anything to choose. */
	static hasChoices (ui, customId) {
		const meta = this._getMeta(ui, customId);
		if (!meta) return false;
		const {feat, fnFilterProfs, srcSpells, level} = meta;

		const sets = CharBuilderFeatAbility.getSets(feat);
		if (sets.length > 1 || sets.some(set => set.choices.length)) return true;

		const {profSources, expertiseSources} = CharBuilderProfUi.getSources(ui, fnFilterProfs);
		if (profSources.some(src => src.blocks.length > 1 || ui.summary.getResolvedProfSource(src).meta.choices.length)) return true;
		if (expertiseSources.some(src => src.count)) return true;

		if (!srcSpells) return false;
		const resolved = ui.summary.grantedSpells.getResolved(srcSpells, {level});
		return resolved.isBlockChoice || !!resolved.abilityOptions || resolved.grants.some(grant => grant.choice);
	}

	/** Whether any of its choices is still to be made. */
	static isIncomplete (ui, customId) {
		const meta = this._getMeta(ui, customId);
		if (!meta) return false;
		const {custom, feat, fnFilterProfs, srcSpells, level} = meta;
		return CharBuilderFeatAbility.isIncomplete(feat, custom.abilityChoice)
			|| !!CharBuilderProfUi.getMissingMessage(ui, fnFilterProfs)
			|| (!!srcSpells && !!ui.summary.grantedSpells.getSourceMissingMessage(srcSpells, {level}));
	}

	/* -------------------------------------------- */

	static show (ui, customId) {
		const meta = this._getMeta(ui, customId);
		if (!meta) return;

		const {eleModalInner, doClose} = UiUtil.getShowModal({
			title: `${CharBuilderUtil.getEntityDisplayName(meta.feat)}: Choices`,
			isHeaderBorder: true,
			isMaxWidth640p: true,
			isMinHeight0: true,
		});
		const wrp = veT`<div class="ve-flex-col ve-py-2 ve-overflow-y-auto"></div>`;
		const btnDone = veT`<button class="ve-btn ve-btn-primary">Done</button>`.vee.onn("click", () => doClose(true));
		veT(eleModalInner)`${wrp}<div class="ve-flex-h-right ve-py-2 ve-no-shrink">${btnDone}</div>`;

		const render = () => {
			const {scrollTop} = wrp;
			wrp.vee.empty();
			// (The feat may have been removed since, e.g. with "Undo")
			const metaCur = this._getMeta(ui, customId);
			if (!metaCur) return doClose(false);
			ui.withoutLocks(() => this._render({ui, customId, meta: metaCur, wrp, fnRerender: render}));
			wrp.scrollTop = scrollTop;
		};
		render();
	}

	static _render ({ui, customId, meta, wrp, fnRerender}) {
		const {custom, feat, fnFilterProfs, srcSpells, level} = meta;

		this._getAbility({
			feat,
			abilityChoice: custom.abilityChoice,
			fnSet: abilityChoice => {
				ui.state.featuresCustom = ui.state.featuresCustom.map(it => it.id === customId ? {...it, abilityChoice} : it);
				fnRerender();
			},
		})?.vee.appendTo(wrp);

		CharBuilderProfUi.render({ui, fnFilter: fnFilterProfs, fnRerender})?.vee.appendTo(wrp);

		if (srcSpells) {
			const resolved = ui.summary.grantedSpells.getResolved(srcSpells, {level});
			veT`<div class="ve-flex-col ve-mb-2">
				<div class="ve-bold ve-mb-1">Spells</div>
				${CharBuilderGrantedSpellsUi.getRows({ui, src: srcSpells, resolved, pb: CharBuilderUtil.getProficiencyBonus(level), fnRerender})}
			</div>`.vee.appendTo(wrp);
		}
	}

	/* -------------------------------------------- */

	/** E.g. "+1 Strength, +1 to one of Dexterity or Constitution". */
	static _getSetText ({fixed, choices}) {
		return [
			...Object.entries(fixed).map(([ab, amount]) => `${UiUtil.intToBonus(amount)} ${Parser.attAbvToFull(ab)}`),
			...choices.map(({from, amount}) => `${UiUtil.intToBonus(amount)} to ${from.length === Parser.ABIL_ABVS.length ? "any ability" : from.map(ab => Parser.attAbvToFull(ab)).joinConjunct(", ", " or ")}`),
		].join(", ");
	}

	static _getAbility ({feat, abilityChoice, fnSet}) {
		const sets = CharBuilderFeatAbility.getSets(feat);
		if (!sets.length) return null;

		const ixSet = sets[abilityChoice?.ixSet] ? abilityChoice.ixSet : 0;
		const set = sets[ixSet];
		const picks = set.choices.map((_, ix) => abilityChoice?.picks?.[ix] || null);

		let selSet = null;
		if (sets.length > 1) {
			selSet = veT`<select class="ve-form-control ve-input-xs ve-mb-1" title="Which increase">${sets.map((it, ix) => `<option value="${ix}">${this._getSetText(it)}</option>`).join("")}</select>`;
			selSet.value = `${ixSet}`;
			selSet.vee.onn("change", () => fnSet({ixSet: Number(selSet.value), picks: []}));
		}

		const sels = set.choices.map(({from, amount}, ix) => {
			// (Two increases of a feat are to different abilities)
			const options = from.filter(ab => !picks.some((it, i) => i !== ix && it === ab));
			const sel = veT`<select class="ve-form-control ve-input-xs ve-charsheet__sel-feat-ability"><option value="">(Choose)</option>${options.map(ab => `<option value="${ab}">${Parser.attAbvToFull(ab)}</option>`).join("")}</select>`;
			sel.value = options.includes(picks[ix]) ? picks[ix] : "";
			sel.vee.onn("change", () => fnSet({ixSet, picks: picks.map((it, i) => i === ix ? sel.value || null : it)}));
			return veT`<label class="ve-flex-v-center ve-mb-1 ve-mr-3"><span class="ve-mr-2">${UiUtil.intToBonus(amount)}</span>${sel}</label>`;
		});

		return veT`<div class="ve-flex-col ve-mb-2">
			<div class="ve-bold ve-mb-1">Ability Score Increase</div>
			${selSet}
			${Object.keys(set.fixed).length ? `<div class="ve-mb-1">${this._getSetText({fixed: set.fixed, choices: []})}</div>` : ""}
			<div class="ve-flex ve-flex-wrap">${sels}</div>
		</div>`;
	}
}
