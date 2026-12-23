import {CharBuilderUtil} from "./charbuilder-util.js";

/**
 * Spells granted by the `additionalSpells` of classes, subclasses, species, backgrounds, and feats.
 * Choices are stored in the `grantedSpells` state, as `{[sourceKey]: {ixBlock, ability, picks: {[choiceKey]: [uid]}}}`.
 */
export class CharBuilderGrantedSpells {
	static _TYPES = ["innate", "known", "prepared"];

	constructor ({ui, summary}) {
		this._ui = ui;
		this._summary = summary;
	}

	/* -------------------------------------------- */

	/** Classes/subclasses provide their own `level` (used in place of character level) and `abilityDefault`. */
	getSources () {
		const out = [];
		const getUid = ent => this._ui.constructor.getUid(ent);

		const add = ({key, prefix, label = null, tag = null, ent, cls = null, level = null, abilityDefault = null, abilityChosen = null, fnFilterBlock = null}) => {
			// `expanded` spells only affect class spell lists; see `CharBuilderSummary.getClassSpellList`
			const blocks = (ent?.additionalSpells || [])
				.filter(blk => this.constructor._TYPES.some(type => blk[type]))
				.filter(blk => !fnFilterBlock || fnFilterBlock(blk));
			if (!blocks.length) return;
			const name = this.constructor._getDisplayName(ent);
			out.push({key, name, label: label || `${prefix}: ${name}`, prefix, tag, ent, blocks, cls, level, abilityDefault, abilityChosen, isClass: !!cls});
		};

		const mods = this._ui.getAbilityMods();
		this._ui.getClassMetas().forEach(meta => {
			const {cls, sc, level} = meta;
			const classHash = this._ui.constructor.getClassHash(cls);
			const abilityDefault = CharBuilderUtil.getClassSpellcastingMeta({...meta, abilityMods: mods})?.ability || null;
			add({
				key: `class__${classHash}`,
				prefix: cls.name,
				label: `${cls.name}: Class Features`,
				ent: cls,
				cls,
				level,
				abilityDefault,
				// 2014 Magical Secrets count against spells known
				fnFilterBlock: blk => blk.name !== "Magical Secrets",
			});
			if (sc) {
				add({
					key: `subclass__${classHash}__${this._ui.constructor.getSubclassKey(sc)}`,
					prefix: cls.name,
					label: `${cls.name}: ${sc.name}`,
					ent: sc,
					cls,
					level,
					abilityDefault,
				});
			}
		});

		// Species with versions (e.g. Elf lineages) require a version to be selected
		const race = this._ui.race;
		if (race && !(race._versions?.length > 1)) add({key: `race__${getUid(race)}`, prefix: "Species", ent: race});

		const background = this._ui.background;
		if (background) add({key: `background__${getUid(background)}`, prefix: "Background", tag: "background", ent: background});

		// Feats may be taken multiple times, e.g. Magic Initiate
		const cntByUid = {};
		this._summary.getFeats().forEach(({feat, customId, abilityChosen}) => {
			// Added on the character sheet
			if (customId) return add({key: `feat__custom_${customId}`, prefix: "Feat", tag: "feat", ent: feat, abilityChosen});
			const uid = getUid(feat);
			const n = cntByUid[uid] = (cntByUid[uid] || 0) + 1;
			add({key: `feat__${uid}${n > 1 ? `__${n}` : ""}`, prefix: "Feat", tag: "feat", ent: feat, abilityChosen});
		});

		return out;
	}

	static _getDisplayName (ent) { return CharBuilderUtil.getEntityDisplayName(ent); }

	_getSaved (key) { return this._ui.state.grantedSpells[key] || {}; }

	doUpdateSaved (key, toAssign) {
		this._ui.setStateObjKey("grantedSpells", key, {...this._getSaved(key), ...toAssign});
	}

	doSetPicks (key, choiceKey, uids) {
		const saved = this._getSaved(key);
		this.doUpdateSaved(key, {picks: {...(saved.picks || {}), [choiceKey]: uids}});
	}

	/* -------------------------------------------- */

	/** @return {{src, isBlockChoice: boolean, ixBlock: ?number, block: ?object, abilityOptions: ?string[], ability: ?string, grants: Array}} */
	getResolved (src, {level}) {
		const saved = this._getSaved(src.key);
		// Class spells are gained by class level
		level = src.level ?? level;

		const isBlockChoice = src.blocks.length > 1;
		const ixBlock = isBlockChoice
			? (saved.ixBlock != null && src.blocks[saved.ixBlock] ? saved.ixBlock : null)
			: 0;
		const block = ixBlock != null ? src.blocks[ixBlock] : null;

		// "inherit" uses the ability increased by the feat
		const isAbilityInherited = block?.ability === "inherit";
		const abilityMeta = isAbilityInherited ? this.constructor._getInheritedAbility(src) : block?.ability;
		const abilityOptions = abilityMeta?.choose?.length ? abilityMeta.choose : null;
		const ability = Parser.ABIL_ABVS.includes(abilityMeta)
			? abilityMeta
			: abilityOptions
				? (abilityOptions.length === 1 ? abilityOptions[0] : abilityOptions.includes(saved.ability) ? saved.ability : null)
				: (src.abilityDefault || null);

		const grants = block ? this._getGrants({src, block, saved, level}) : [];

		return {src, isBlockChoice, ixBlock, block, abilityOptions: abilityOptions?.length > 1 ? abilityOptions : null, ability, isAbilityInherited, grants};
	}

	static _getInheritedAbility ({ent, abilityChosen}) {
		const abs = new Set();
		(ent.ability || []).forEach(abilMeta => {
			Parser.ABIL_ABVS.forEach(ab => { if (abilMeta[ab] > 0) abs.add(ab); });
			(abilMeta.choose?.from || []).forEach(ab => abs.add(ab));
		});
		if (abs.size === 1) return [...abs][0];
		// Use the ability chosen for the feat's increase
		const chosen = [...abs].filter(ab => abilityChosen?.[ab] > 0);
		if (chosen.length === 1) return chosen[0];
		return {choose: abs.size ? [...abs] : ["int", "wis", "cha"]};
	}

	static getBlockName (block, ix) { return block.name || `Option ${ix + 1}`; }

	static getLevelReqText (src, levelReq) { return `${src.isClass ? `${src.prefix} level` : "character level"} ${levelReq}`; }

	/** @return {Array<{key, type, levelReq: number, isAvailable: boolean, recharge: ?string, uses: ?string, spells: Array, choice: ?{count, options: Array, picks: string[]}}>} */
	_getGrants ({src, block, saved, level}) {
		const out = [];

		this.constructor._TYPES.forEach(type => {
			Object.entries(block[type] || {}).forEach(([levelKey, levelMeta]) => {
				// Character level, or "_" (always); treat spell levels (e.g. "s1") as always available
				const levelReq = /^\d+$/.test(levelKey) ? Number(levelKey) : 0;
				const add = ({recharge = null, uses = null, items}) => {
					(items || []).forEach((item, ixItem) => {
						const grant = {
							key: [type, levelKey, recharge || "_", uses || "_", ixItem].join("|"),
							type,
							levelReq,
							isAvailable: levelReq <= Math.max(1, level),
							recharge,
							uses,
							spells: [],
							choice: null,
						};
						this._mutGrantFromItem({grant, item, src, saved});
						if (grant.spells.length || grant.choice) out.push(grant);
					});
				};

				if (levelMeta instanceof Array) return add({items: levelMeta});
				Object.entries(levelMeta).forEach(([recharge, inner]) => {
					if (inner instanceof Array) return add({recharge: recharge === "_" ? null : recharge, items: inner});
					Object.entries(inner || {}).forEach(([uses, items]) => add({recharge, uses, items}));
				});
			});
		});

		// Cantrips/known spells before limited-use spells
		return out.sort((a, b) => SortUtil.ascSort(a.levelReq, b.levelReq) || SortUtil.ascSort(this.constructor._TYPES_ORDER.indexOf(a.type), this.constructor._TYPES_ORDER.indexOf(b.type)));
	}

	static _TYPES_ORDER = ["known", "prepared", "innate"];

	/** 2024 entities use 2024 class spell lists. */
	static getEdition (ent) {
		if (ent.edition) return ent.edition;
		return [Parser.SRC_XPHB, Parser.SRC_XDMG, Parser.SRC_XMM].includes(ent.source) ? "one" : null;
	}

	_mutGrantFromItem ({grant, item, src, saved}) {
		if (typeof item === "string") {
			const sp = this._ui.getSpellByUid(item);
			if (sp) grant.spells.push(sp);
			return;
		}

		if (item?.all) {
			grant.spells.push(...this._summary.getSpellsMatchingFilter({filter: item.all, edition: this.constructor.getEdition(src.ent)}));
			return;
		}

		if (item?.choose == null) return;

		const options = typeof item.choose === "string"
			? this._summary.getSpellsMatchingFilter({filter: item.choose, edition: this.constructor.getEdition(src.ent)})
			: (item.choose.from || []).map(uid => this._ui.getSpellByUid(uid)).filter(Boolean);
		const count = item.count || item.choose.count || 1;
		const uidsOptions = new Set(options.map(sp => this._ui.constructor.getUid(sp)));
		const picks = (saved.picks?.[grant.key] || []).filter(uid => uidsOptions.has(uid));

		grant.choice = {
			count,
			options: options.sort((a, b) => SortUtil.ascSort(a.level, b.level) || SortUtil.ascSortLower(a.name, b.name)),
			picks,
		};
		grant.spells.push(...picks.map(uid => this._ui.getSpellByUid(uid)).filter(Boolean));
	}

	/* -------------------------------------------- */

	/** @return {string} E.g. "1/day", "At will" */
	static getUsageText ({type, recharge, uses, pb = null}) {
		const ptUses = uses == null
			? "1"
			: uses === "pb"
				? (pb != null ? `${pb}` : "PB")
				: uses.replace(/e$/, "");
		const ptEach = uses?.endsWith("e") ? " each" : "";

		switch (recharge) {
			case "will": return "At will";
			case "ritual": return "Ritual only";
			case "daily": return `${ptUses}/day${ptEach}${type === "innate" ? "" : " without a slot"}`;
			case "rest": return `${ptUses}/rest${ptEach}${type === "innate" ? "" : " without a slot"}`;
			case "resource":
			case "limited": return `${ptUses} use${ptUses === "1" ? "" : "s"}${ptEach}`;
		}

		switch (type) {
			case "known": return "Known";
			case "prepared": return "Always prepared";
			default: return "Innate (see trait)";
		}
	}

	getMissingMessage ({level}) {
		for (const src of this.getSources()) {
			const msg = this.getSourceMissingMessage(src, {level});
			if (msg) return msg;
		}
		return null;
	}

	getSourceMissingMessage (src, {level, resolved = null}) {
		resolved ||= this.getResolved(src, {level});
		if (resolved.isBlockChoice && resolved.ixBlock == null) return `Choose which spells ${src.label} grants.`;
		if (resolved.abilityOptions && !resolved.ability) return `Choose the spellcasting ability for ${src.label}.`;
		const isMissing = resolved.grants.some(grant => grant.isAvailable && grant.choice && grant.choice.picks.length < Math.min(grant.choice.count, grant.choice.options.length));
		if (isMissing) return `Choose the spells ${src.label} grants.`;
		return null;
	}
}
