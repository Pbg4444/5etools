import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CharBuilderSummary} from "./charbuilder-summary.js";
import {CharBuilderFoundry} from "./charbuilder-foundry.js";
import {CHARBUILDER_STEPS, CHARBUILDER_STEP_OVERVIEW} from "./charbuilder-consts.js";

export class CharBuilderStepOverview extends CharBuilderStepBase {
	render (wrp) {
		const s = this._parent.summary.getSummary();

		const btnPrint = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-mr-2"><span class="fas fa-print"></span> Print</button>`
			.vee.onn("click", () => window.print());

		const btnExport = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-mr-2" title="Download a plain JSON summary of this character, for use with other tools"><span class="fas fa-file-export"></span> Export Summary</button>`
			.vee.onn("click", () => {
				const name = (s.name || "character").replace(/[^a-z0-9-_ ]/gi, "").trim() || "character";
				DataUtil.userDownload(`${name}-summary`, this._parent.summary.getExportableSummary(), {fileType: "charbuilder-summary"});
			});

		const btnFoundry = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-mr-2" title="Download a Foundry VTT (dnd5e system) actor. In Foundry, create a character actor, right-click it in the Actors sidebar, and choose &quot;Import Data&quot;."><span class="fas fa-dice-d20"></span> Export to Foundry VTT</button>`
			.vee.onn("click", () => {
				const name = (s.name || "character").replace(/[^a-z0-9-_ ]/gi, "").trim() || "character";
				DataUtil.userDownload(`fvtt-Actor-${name}`, CharBuilderFoundry.getActor(this._parent), {isSkipAdditionalMetadata: true});
				JqueryUtil.doToast(`Exported! In Foundry, right-click an actor in the Actors sidebar and choose "Import Data".`);
			});

		const btnCopyMd = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Copy a Markdown version of this character sheet"><span class="fas fa-copy"></span> Copy as Markdown</button>`
			.vee.onn("click", async () => {
				await MiscUtil.pCopyTextToClipboard(this.constructor.getMarkdown(s));
				JqueryUtil.showCopiedEffect(btnCopyMd);
			});

		const warnings = this._getWarnings();

		veT(wrp)`
			<div class="ve-flex-v-center ve-flex-wrap ve-mb-2 ve-print__hidden ve-charbuilder__sheet-actions">
				${btnPrint}
				${btnFoundry}
				${btnExport}
				${btnCopyMd}
			</div>
			${warnings.length ? veT`<div class="ve-flex-col ve-mb-2 ve-p-2 ve-charbuilder__warnings ve-print__hidden">
				<div class="ve-bold ve-mb-1"><span class="fas fa-circle-exclamation ve-charbuilder__icn-incomplete"></span> Incomplete steps</div>
				${warnings}
			</div>` : null}
			<div class="ve-flex-col ve-charbuilder-sheet ${s.isDeceased ? "ve-charbuilder-sheet--deceased" : ""}">
				${this._render_getHeader(s)}
				${this._render_getTopStats(s)}
				${this._render_getAbilities(s)}
				<div class="ve-flex ve-mobile-lg__flex-col ve-mt-2">
					<div class="ve-flex-col ve-charbuilder-sheet__col-left ve-mr-3 ve-mobile-lg__mr-0">
						${this._render_getSaves(s)}
						${this._render_getSkills(s)}
						${this._render_getProficiencies(s)}
					</div>
					<div class="ve-flex-col ve-w-100 ve-min-w-0">
						${this._render_getAttacks(s)}
						${this._render_getSpellcasting(s)}
						${this._render_getEquipment(s)}
						${this._render_getFeatures(s)}
						${this._render_getPersonality(s)}
					</div>
				</div>
			</div>
		`;
	}

	_getWarnings () {
		return CHARBUILDER_STEPS
			.filter(({id}) => id !== CHARBUILDER_STEP_OVERVIEW)
			.map(({id, name}) => {
				const status = this._parent.getStepStatus(id);
				if (status?.status !== "incomplete") return null;
				return veT`<div class="ve-small"><a href="javascript:void(0)">${name}</a>: ${status.message || "Incomplete."}</div>`
					.vee.onn("click", evt => {
						evt.preventDefault();
						this._parent.setStepById(id);
					});
			})
			.filter(Boolean);
	}

	static _getEntityLink (ent, page) {
		if (!ent) return "\u2014";
		const tag = {
			[UrlUtil.PG_RACES]: "race",
			[UrlUtil.PG_BACKGROUNDS]: "background",
			[UrlUtil.PG_CLASSES]: "class",
		}[page];
		return Renderer.get().render(`{@${tag} ${ent.name}|${ent.source}}`);
	}

	_render_getHeader (s) {
		const classLine = s.classes.length
			? s.classes.map(({cls, sc, level}) => `${Renderer.get().render(`{@class ${cls.name}|${cls.source}}`)}${sc ? ` (${Renderer.get().render(`{@class ${cls.name}|${cls.source}|${sc.shortName || sc.name}|${sc.shortName || sc.name}|${sc.source}}`)})` : ""} ${level}`).join(" / ")
			: `<i class="ve-muted">No class</i>`;

		const meta = [
			["Background", s.background ? this.constructor._getEntityLink(s.background, UrlUtil.PG_BACKGROUNDS) : "\u2014"],
			["Species", s.race ? this.constructor._getEntityLink(s.race, UrlUtil.PG_RACES) : "\u2014"],
			["Alignment", s.alignment ? CharBuilderUtil.getAlignmentDisplay(s.alignment) : "\u2014"],
			["Player", s.playerName ? s.playerName.qq() : "\u2014"],
			["Experience", s.xp ? s.xp.toLocaleString() : "\u2014"],
		];

		return veT`<div class="ve-flex-col ve-charbuilder-sheet__header ve-mb-2">
			<div class="ve-flex-v-center ve-flex-wrap">
				<h2 class="ve-my-0 ve-mr-3 ve-charbuilder-sheet__name">${s.name ? s.name.qq() : `<i class="ve-muted">Unnamed Character</i>`}</h2>
				${s.isDeceased ? `<div class="ve-charbuilder-sheet__deceased"><span class="fas fa-skull ve-mr-1"></span>Deceased</div>` : ""}
			</div>
			<div class="ve-mb-1">Level ${s.totalLevel || 0} \u2014 ${classLine}</div>
			<div class="ve-flex ve-flex-wrap ve-small">
				${meta.map(([k, v]) => `<div class="ve-mr-3"><span class="ve-muted">${k}:</span> ${v}</div>`).join("")}
			</div>
		</div>`;
	}

	_render_getTopStats (s) {
		const acTitle = [
			s.ac.armor ? `Armor: ${s.ac.armor.name}` : "Unarmored",
			s.ac.shield ? `Shield: ${s.ac.shield.name}` : null,
		].filter(Boolean).join("; ");

		const stats = [
			{lbl: "Armor Class", val: s.ac.ac, title: acTitle},
			{lbl: "Hit Points", val: s.hp.max || "\u2014", title: "Average hit points per level"},
			{lbl: "Hit Dice", val: s.hp.hitDice || "\u2014"},
			{lbl: "Initiative", val: CharBuilderUtil.getSignedNumber(s.initiative)},
			{lbl: "Speed", val: `${s.speedWalk} ft.`, title: s.race ? Parser.getSpeedString(s.race) : ""},
			{lbl: "Proficiency", val: CharBuilderUtil.getSignedNumber(s.pb)},
			{lbl: "Passive Perception", val: s.passivePerception},
		];

		return veT`<div class="ve-flex ve-flex-wrap ve-charbuilder-sheet__top-stats ve-mb-2">
			${stats.map(({lbl, val, title}) => `<div class="ve-flex-col ve-flex-vh-center ve-charbuilder-sheet__stat" ${title ? `title="${title.qq()}"` : ""}>
				<div class="ve-charbuilder-sheet__stat-val">${val}</div>
				<div class="ve-charbuilder-sheet__stat-lbl">${lbl}</div>
			</div>`).join("")}
		</div>`;
	}

	_render_getAbilities (s) {
		return veT`<div class="ve-flex ve-flex-wrap ve-charbuilder-sheet__abilities">
			${Parser.ABIL_ABVS.map(ab => `<div class="ve-flex-col ve-flex-vh-center ve-charbuilder-sheet__ability">
				<div class="ve-charbuilder-sheet__ability-lbl" title="${Parser.attAbvToFull(ab)}">${ab.toUpperCase()}</div>
				<div class="ve-charbuilder-sheet__ability-mod">${CharBuilderUtil.getSignedNumber(s.abilities[ab].mod)}</div>
				<div class="ve-charbuilder-sheet__ability-score">${s.abilities[ab].score}</div>
			</div>`).join("")}
		</div>`;
	}

	static _getProfIcon (isProf, isExpertise = false) {
		if (isExpertise) return `<span class="fas fa-circle-dot ve-charbuilder__icn-prof" title="Expertise"></span>`;
		if (isProf) return `<span class="fas fa-circle ve-charbuilder__icn-prof" title="Proficient"></span>`;
		return `<span class="far fa-circle ve-muted"></span>`;
	}

	_render_getSaves (s) {
		return veT`<div class="ve-flex-col ve-charbuilder-sheet__box ve-mb-2">
			<div class="ve-charbuilder-sheet__box-title">Saving Throws</div>
			${Parser.ABIL_ABVS.map(ab => `<div class="ve-flex-v-center ve-charbuilder-sheet__row">
				<div class="ve-mr-2">${this.constructor._getProfIcon(s.saves[ab].isProficient)}</div>
				<div class="ve-charbuilder-sheet__row-bonus">${CharBuilderUtil.getSignedNumber(s.saves[ab].bonus)}</div>
				<div>${Parser.attAbvToFull(ab)}</div>
			</div>`).join("")}
		</div>`;
	}

	_render_getSkills (s) {
		return veT`<div class="ve-flex-col ve-charbuilder-sheet__box ve-mb-2">
			<div class="ve-charbuilder-sheet__box-title">Skills</div>
			${Object.entries(s.skills).map(([skill, meta]) => `<div class="ve-flex-v-center ve-charbuilder-sheet__row">
				<div class="ve-mr-2">${this.constructor._getProfIcon(meta.isProficient, meta.isExpertise)}</div>
				<div class="ve-charbuilder-sheet__row-bonus">${CharBuilderUtil.getSignedNumber(meta.bonus)}</div>
				<div>${Renderer.get().render(`{@skill ${skill.toTitleCase()}}`)} <span class="ve-muted ve-small">(${meta.ability.toUpperCase()})</span></div>
			</div>`).join("")}
			<div class="ve-small ve-muted ve-mt-1">Passive Investigation ${s.passiveInvestigation} \u2022 Passive Insight ${s.passiveInsight}</div>
		</div>`;
	}

	_render_getProficiencies (s) {
		const p = s.proficiencies;
		const parts = [
			["Armor", p.armor.map(it => Renderer.get().render(`${it}`))],
			["Weapons", p.weapons.map(it => Renderer.get().render(`${it}`))],
			["Tools", [...[...p.tools].map(it => it.toTitleCase()), ...p.toolsText.map(it => Renderer.get().render(it))]],
			["Languages", [...p.languages].map(it => it.toTitleCase())],
		];

		const senses = [];
		if (s.darkvision) senses.push(`Darkvision ${s.darkvision} ft.`);
		if (s.size) senses.push(`Size: ${Parser.sizeAbvToFull(s.size)}`);

		const defenses = [];
		if (s.resist?.length) defenses.push(`<div><b>Resistances:</b> ${Parser.getFullImmRes(s.resist)}</div>`);
		if (s.immune?.length) defenses.push(`<div><b>Immunities:</b> ${Parser.getFullImmRes(s.immune)}</div>`);
		if (s.conditionImmune?.length) defenses.push(`<div><b>Condition Immunities:</b> ${Parser.getFullCondImm(s.conditionImmune)}</div>`);

		return veT`<div class="ve-flex-col ve-charbuilder-sheet__box ve-mb-2">
			<div class="ve-charbuilder-sheet__box-title">Proficiencies &amp; Traits</div>
			${parts.map(([k, arr]) => `<div class="ve-mb-1"><b>${k}:</b> ${arr.length ? arr.join(", ") : `<span class="ve-muted">\u2014</span>`}</div>`).join("")}
			${senses.length ? `<div class="ve-mb-1"><b>Senses:</b> ${senses.join(", ")}</div>` : ""}
			${defenses.join("")}
		</div>`;
	}

	_render_getAttacks (s) {
		if (!s.attacks.length) return null;
		return veT`<div class="ve-flex-col ve-charbuilder-sheet__box ve-mb-2">
			<div class="ve-charbuilder-sheet__box-title">Attacks</div>
			<table class="ve-w-100 ve-charbuilder-sheet__table">
				<thead><tr><th class="ve-text-left">Weapon</th><th class="ve-text-center">To Hit</th><th class="ve-text-left">Damage</th></tr></thead>
				<tbody>
					${s.attacks.map(atk => `<tr>
						<td>${Renderer.get().render(`{@item ${atk.item.name}|${atk.item.source}}`)}${atk.isProficient ? "" : ` <span class="ve-muted ve-small" title="Not proficient">(not proficient)</span>`}</td>
						<td class="ve-text-center">${Renderer.get().render(`{@hit ${atk.toHit}}`)}</td>
						<td>${atk.damage ? `${Renderer.get().render(`{@damage ${atk.damage}}`)} ${atk.damageType ? Parser.dmgTypeToFull(atk.damageType) : ""}` : "\u2014"}${atk.damageVersatile ? ` <span class="ve-muted ve-small">(${Renderer.get().render(`{@damage ${atk.damageVersatile}}`)} two-handed)</span>` : ""}</td>
					</tr>`).join("")}
				</tbody>
			</table>
		</div>`;
	}

	_render_getSpellcasting (s) {
		if (!s.spellcasting.length) return null;

		const {slots, pact} = s.slots;
		const slotParts = slots.map((cnt, ix) => cnt ? `${Parser.getOrdinalForm(ix + 1)}: ${cnt}` : null).filter(Boolean);
		if (pact) slotParts.push(`Pact (${Parser.getOrdinalForm(pact.level)}): ${pact.count}`);

		const htmlCasters = s.spellcasting
			.map(sc => {
				const byLevel = {};
				sc.spells.forEach(sp => (byLevel[sp.level] ||= []).push(sp));

				const htmlSpells = Object.keys(byLevel).length
					? Object.entries(byLevel)
						.map(([lvl, sps]) => `<div class="ve-small"><span class="ve-muted">${Number(lvl) === 0 ? "Cantrips" : Parser.getOrdinalForm(Number(lvl))}:</span> ${sps.map(sp => Renderer.get().render(`{@spell ${sp.name}|${sp.source}}`)).join(", ")}</div>`)
						.join("")
					: `<div class="ve-small ve-muted ve-italic">No spells chosen.</div>`;

				return `<div class="ve-flex-col ve-mb-2">
					<div><b>${sc.cls.name}</b> <span class="ve-small">(${Parser.attAbvToFull(sc.ability)}; Save DC ${sc.dc}; Attack ${Renderer.get().render(`{@hit ${sc.attack}}`)})</span></div>
					${htmlSpells}
				</div>`;
			})
			.join("");

		return veT`<div class="ve-flex-col ve-charbuilder-sheet__box ve-mb-2">
			<div class="ve-charbuilder-sheet__box-title">Spellcasting</div>
			${slotParts.length ? `<div class="ve-mb-1"><b>Spell Slots:</b> ${slotParts.join(" \u2022 ")}</div>` : ""}
			${htmlCasters}
		</div>`;
	}

	_render_getEquipment (s) {
		return veT`<div class="ve-flex-col ve-charbuilder-sheet__box ve-mb-2">
			<div class="ve-charbuilder-sheet__box-title">Equipment</div>
			${s.inventory.entries.length ? `<div class="ve-charbuilder-sheet__equipment">${s.inventory.entries.map(it => `<div>${it.html}</div>`).join("")}</div>` : `<div class="ve-muted ve-italic ve-small">No equipment.</div>`}
			<div class="ve-mt-1"><b>Coins:</b> ${CharBuilderSummary.getCurrencyDisplay(s.inventory.coinsCp)}</div>
		</div>`;
	}

	_render_getFeatures (s) {
		const wrp = veT`<div class="ve-flex-col ve-charbuilder-sheet__box ve-mb-2">
			<div class="ve-charbuilder-sheet__box-title">Features &amp; Traits</div>
		</div>`;

		if (!s.features.length) {
			veT`<div class="ve-muted ve-italic ve-small">No features.</div>`.vee.appendTo(wrp);
			return wrp;
		}

		const byOrigin = {};
		s.features.forEach(f => (byOrigin[f.origin] ||= []).push(f));
		Object.entries(byOrigin).forEach(([origin, features]) => {
			veT`<div class="ve-bold ve-mt-1 ve-small ve-muted">${origin}</div>`.vee.appendTo(wrp);
			features.forEach(f => {
				CharBuilderStepBase.getCollapsible({
					title: f.name,
					htmlMeta: f.level ? `Level ${f.level}` : "",
					fnGetEntries: () => f.entity.entries || [],
				}).vee.appendTo(wrp);
			});
		});

		return wrp;
	}

	_render_getPersonality (s) {
		const d = s.details;
		const fields = [
			["Personality Traits", d.personality],
			["Ideals", d.ideals],
			["Bonds", d.bonds],
			["Flaws", d.flaws],
			["Appearance", d.appearance],
			["Backstory", d.backstory],
			["Allies & Organizations", d.allies],
		].filter(([, v]) => v?.trim());

		const physical = [
			["Age", d.age],
			["Height", d.height],
			["Weight", d.weight],
			["Eyes", d.eyes],
			["Hair", d.hair],
			["Skin", d.skin],
			["Faith", d.faith],
		].filter(([, v]) => v?.trim());

		if (!fields.length && !physical.length && !d.notes?.trim()) return null;

		return veT`<div class="ve-flex-col ve-charbuilder-sheet__box ve-mb-2">
			<div class="ve-charbuilder-sheet__box-title">Character Details</div>
			${physical.length ? `<div class="ve-flex ve-flex-wrap ve-mb-1 ve-small">${physical.map(([k, v]) => `<div class="ve-mr-3"><span class="ve-muted">${k}:</span> ${v.qq()}</div>`).join("")}</div>` : ""}
			${fields.map(([k, v]) => `<div class="ve-mb-1"><b>${k}</b><div class="ve-charbuilder-sheet__prewrap">${v.qq()}</div></div>`).join("")}
			${d.notes?.trim() ? `<div class="ve-mb-1"><b>Notes</b><div class="ve-charbuilder-sheet__prewrap">${Renderer.get().render(d.notes)}</div></div>` : ""}
		</div>`;
	}

	/* -------------------------------------------- */

	static getMarkdown (s) {
		const sign = CharBuilderUtil.getSignedNumber;
		const lines = [];
		lines.push(`# ${s.name || "Unnamed Character"}${s.isDeceased ? " (Deceased)" : ""}`);
		lines.push("");
		lines.push(`*Level ${s.totalLevel} ${s.race?.name || ""} ${s.classes.map(({cls, sc, level}) => `${cls.name}${sc ? ` (${sc.shortName || sc.name})` : ""} ${level}`).join(" / ")}*`.replace(/\s+/g, " "));
		if (s.background) lines.push(`**Background:** ${s.background.name}`);
		if (s.alignment) lines.push(`**Alignment:** ${CharBuilderUtil.getAlignmentDisplay(s.alignment)}`);
		lines.push("");
		lines.push(`**AC** ${s.ac.ac} | **HP** ${s.hp.max} (${s.hp.hitDice}) | **Initiative** ${sign(s.initiative)} | **Speed** ${s.speedWalk} ft. | **Proficiency** ${sign(s.pb)}`);
		lines.push("");
		lines.push(`| ${Parser.ABIL_ABVS.map(ab => ab.toUpperCase()).join(" | ")} |`);
		lines.push(`| ${Parser.ABIL_ABVS.map(() => ":-:").join(" | ")} |`);
		lines.push(`| ${Parser.ABIL_ABVS.map(ab => `${s.abilities[ab].score} (${sign(s.abilities[ab].mod)})`).join(" | ")} |`);
		lines.push("");
		lines.push(`**Saving Throws** ${Parser.ABIL_ABVS.filter(ab => s.saves[ab].isProficient).map(ab => `${ab.toUpperCase()} ${sign(s.saves[ab].bonus)}`).join(", ") || "\u2014"}`);
		lines.push(`**Skills** ${Object.entries(s.skills).filter(([, m]) => m.isProficient).map(([sk, m]) => `${sk.toTitleCase()} ${sign(m.bonus)}`).join(", ") || "\u2014"}`);
		lines.push(`**Senses** ${[s.darkvision ? `darkvision ${s.darkvision} ft.` : null, `passive Perception ${s.passivePerception}`].filter(Boolean).join(", ")}`);
		lines.push(`**Languages** ${[...s.proficiencies.languages].map(it => it.toTitleCase()).join(", ") || "\u2014"}`);
		lines.push("");

		if (s.attacks.length) {
			lines.push(`## Attacks`);
			s.attacks.forEach(atk => lines.push(`- **${atk.item.name}.** ${sign(atk.toHit)} to hit${atk.damage ? `, ${atk.damage} ${atk.damageType ? Parser.dmgTypeToFull(atk.damageType) : ""}`.trimEnd() : ""}`));
			lines.push("");
		}

		if (s.spellcasting.length) {
			lines.push(`## Spellcasting`);
			s.spellcasting.forEach(sc => {
				lines.push(`**${sc.cls.name}** (${Parser.attAbvToFull(sc.ability)}, save DC ${sc.dc}, ${sign(sc.attack)} to hit)`);
				const byLevel = {};
				sc.spells.forEach(sp => (byLevel[sp.level] ||= []).push(sp.name));
				Object.entries(byLevel).forEach(([lvl, names]) => lines.push(`- ${Number(lvl) === 0 ? "Cantrips" : Parser.getOrdinalForm(Number(lvl))}: ${names.join(", ")}`));
			});
			lines.push("");
		}

		if (s.features.length) {
			lines.push(`## Features & Traits`);
			s.features.forEach(f => lines.push(`- **${f.name}** (${f.origin}${f.level ? `, level ${f.level}` : ""})`));
			lines.push("");
		}

		lines.push(`## Equipment`);
		s.inventory.entries.forEach(it => lines.push(`- ${it.quantity > 1 ? `${it.quantity}\u00D7 ` : ""}${it.name}`));
		lines.push(`- ${CharBuilderSummary.getCurrencyDisplay(s.inventory.coinsCp)}`);

		return lines.join("\n");
	}
}
