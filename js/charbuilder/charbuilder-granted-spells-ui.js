import {CharBuilderGrantedSpells} from "./charbuilder-granted-spells.js";
import {CharBuilderStepBase} from "./charbuilder-step-base.js";

/** The choices of a source of granted spells, e.g. the Magic Initiate feat's spell list, ability, and spells. */
export class CharBuilderGrantedSpellsUi {
	/**
	 * @param ui The `CharBuilderUi`.
	 * @param src The source; see `CharBuilderGrantedSpells`.
	 * @param resolved The source, with its choices applied.
	 * @param pb Proficiency bonus.
	 * @param fnRerender Called after a choice is changed.
	 * @return {Array<HTMLElement>}
	 */
	static getRows ({ui, src, resolved, pb, fnRerender}) {
		const granted = ui.summary.grantedSpells;
		const isLockedSaved = fn => ui.isLocked(({builder}) => fn(builder.grantedSpells?.[src.key] || {}));
		const doUpdate = toAssign => {
			granted.doUpdateSaved(src.key, toAssign);
			fnRerender();
		};

		const out = [];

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
			out.push(veT`<div class="ve-flex-v-center ve-mb-1"><span class="ve-bold ve-mr-2 ve-no-wrap">Spells:</span>${sel}</div>`);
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
			out.push(veT`<div class="ve-flex-v-center ve-flex-wrap ve-mb-1"><span class="ve-bold ve-mr-2 ve-no-wrap">Spellcasting Ability:</span>${sel}${htmlNote}</div>`);
		}

		if (!resolved.block) return [...out, veT`<div class="ve-italic ve-muted ve-small">Choose which spells to gain.</div>`];
		return [...out, ...resolved.grants.map(grant => this._getGrant({ui, src, grant, pb, fnRerender}))];
	}

	static _getLevelReqText (src, levelReq) {
		if (levelReq <= 1) return "";
		return src.isClass ? `From ${src.prefix} level ${levelReq}` : `From level ${levelReq}`;
	}

	static _getGrant ({ui, src, grant, pb, fnRerender}) {
		const usage = CharBuilderGrantedSpells.getUsageText({...grant, pb});
		const ptLevel = this._getLevelReqText(src, grant.levelReq);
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
		const levelsSpells = [...new Set(options.map(sp => sp.level))].sort(SortUtil.ascSort);
		const ptWhat = levelsSpells.length === 1
			? levelsSpells[0] === 0 ? `cantrip${count === 1 ? "" : "s"}` : `${Parser.getOrdinalForm(levelsSpells[0])}-level spell${count === 1 ? "" : "s"}`
			: `spell${count === 1 ? "" : "s"}`;
		const title = `Choose ${count === 1 ? "a" : count} ${ptWhat} <span class="ve-small ve-muted">(${[usage, ptLevel].filter(Boolean).join("; ")})</span>`;

		const list = CharBuilderStepBase.getChoiceList({
			title,
			count: Math.min(count, options.length),
			options: options.map(sp => ({
				uid: ui.constructor.getUid(sp),
				html: `${Renderer.get().render(`{@spell ${sp.name}|${sp.source}}`)} <span class="ve-small ve-muted">${sp.level === 0 ? "Cantrip" : Parser.getOrdinalForm(sp.level)}</span>`,
				source: sp.source,
			})),
			picks,
			// (As with class spells, picks can be swapped, e.g. a High Elf's cantrip after a Long Rest)
			fnIsLocked: () => false,
			fnSetPicks: uids => {
				ui.summary.grantedSpells.doSetPicks(src.key, grant.key, uids);
				fnRerender();
			},
		});
		if (!grant.isAvailable) list.title = `Gained at ${CharBuilderGrantedSpells.getLevelReqText(src, grant.levelReq)}`;
		return veT`<div class="ve-flex-col ve-mt-1 ${clsMuted}">${list}</div>`;
	}
}
