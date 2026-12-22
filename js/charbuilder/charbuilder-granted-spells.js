import {CharBuilderUtil} from "./charbuilder-util.js";

/**
 * Spells granted by classes and subclasses (e.g. Domain Spells), the species, the background, and feats (their
 * `additionalSpells`): spells which are always had, spells to choose (e.g. a cantrip from the Wizard spell list), and
 * the ability they are cast with.
 *
 * Choices are stored in the builder's `grantedSpells` state: source key → `{ixBlock, ability, picks}`, where `picks`
 * is choice key → spell UIDs. Keys include the granting entity's UID, so that changing it leaves no stray picks.
 */
export class CharBuilderGrantedSpells {
	static _TYPES = ["innate", "known", "prepared"];

	/**
	 * @param ui The builder.
	 * @param summary The builder's summary (for feats, and spell list filters).
	 */
	constructor ({ui, summary}) {
		this._ui = ui;
		this._summary = summary;
	}

	/* -------------------------------------------- */

	/**
	 * The classes, subclasses, species, background, and feats which grant spells.
	 * A class or subclass source has the class's `level` (which its spells are gained by, in place of the character's)
	 * and `abilityDefault` (the class's spellcasting ability, for spells which don't name one).
	 */
	getSources () {
		const out = [];
		const getUid = ent => this._ui.constructor.getUid(ent);

		const add = ({key, prefix, label = null, tag = null, ent, cls = null, level = null, abilityDefault = null, abilityChosen = null, fnFilterBlock = null}) => {
			// (`expanded` spells only add to a class' spell list; see `CharBuilderSummary.getClassSpellList`)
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
				// (A 2014 Bard's Magical Secrets are chosen as spells known, and count against them)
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

		// (A species with several versions, e.g. Elf lineages, needs one chosen in the Species step; its blocks are theirs)
		const race = this._ui.race;
		if (race && !(race._versions?.length > 1)) add({key: `race__${getUid(race)}`, prefix: "Species", ent: race});

		const background = this._ui.background;
		if (background) add({key: `background__${getUid(background)}`, prefix: "Background", tag: "background", ent: background});

		// A feat may be taken more than once (e.g. Magic Initiate, for different classes)
		const cntByUid = {};
		this._summary.getFeats().forEach(({feat, customId, abilityChosen}) => {
			// (Added on the character sheet)
			if (customId) return add({key: `feat__custom_${customId}`, prefix: "Feat", tag: "feat", ent: feat, abilityChosen});
			const uid = getUid(feat);
			const n = cntByUid[uid] = (cntByUid[uid] || 0) + 1;
			add({key: `feat__${uid}${n > 1 ? `__${n}` : ""}`, prefix: "Feat", tag: "feat", ent: feat, abilityChosen});
		});

		return out;
	}

	/** E.g. "Magic Initiate (Wizard)" for the "Magic Initiate; Wizard" version. */
	static _getDisplayName (ent) { return CharBuilderUtil.getEntityDisplayName(ent); }

	_getSaved (key) { return this._ui.state.grantedSpells?.[key] || {}; }

	/** Change a source's saved choices, e.g. `{ability: "wis"}`. */
	doUpdateSaved (key, toAssign) {
		this._ui.setStateObjKey("grantedSpells", key, {...this._getSaved(key), ...toAssign});
	}

	doSetPicks (key, choiceKey, uids) {
		const saved = this._getSaved(key);
		this.doUpdateSaved(key, {picks: {...(saved.picks || {}), [choiceKey]: uids}});
	}

	/* -------------------------------------------- */

	/**
	 * A source, with its choices applied.
	 * @return {{src, isBlockChoice: boolean, ixBlock: ?number, block: ?object, abilityOptions: ?string[], ability: ?string, grants: Array}}
	 */
	getResolved (src, {level}) {
		const saved = this._getSaved(src.key);
		// (A class's spells are gained by its level)
		level = src.level ?? level;

		const isBlockChoice = src.blocks.length > 1;
		const ixBlock = isBlockChoice
			? (saved.ixBlock != null && src.blocks[saved.ixBlock] ? saved.ixBlock : null)
			: 0;
		const block = ixBlock != null ? src.blocks[ixBlock] : null;

		// "inherit": the ability the feat increases
		const isAbilityInherited = block?.ability === "inherit";
		const abilityMeta = isAbilityInherited ? this.constructor._getInheritedAbility(src) : block?.ability;
		const abilityOptions = abilityMeta?.choose?.length ? abilityMeta.choose : null;
		const ability = typeof abilityMeta === "string"
			? abilityMeta
			: abilityOptions
				? (abilityOptions.length === 1 ? abilityOptions[0] : abilityOptions.includes(saved.ability) ? saved.ability : null)
				: (src.abilityDefault || null);

		const grants = block ? this._getGrants({src, block, saved, level}) : [];

		return {src, isBlockChoice, ixBlock, block, abilityOptions: abilityOptions?.length > 1 ? abilityOptions : null, ability, isAbilityInherited, grants};
	}

	/** The ability (or abilities to choose from) an entity increases, e.g. Intelligence, Wisdom, or Charisma for Fey Touched. */
	static _getInheritedAbility ({ent, abilityChosen}) {
		const abs = new Set();
		(ent.ability || []).forEach(abilMeta => {
			Parser.ABIL_ABVS.forEach(ab => { if (abilMeta[ab] > 0) abs.add(ab); });
			(abilMeta.choose?.from || []).forEach(ab => abs.add(ab));
		});
		if (abs.size === 1) return [...abs][0];
		// (The one chosen, for the feat's increase)
		const chosen = [...abs].filter(ab => abilityChosen?.[ab] > 0);
		if (chosen.length === 1) return chosen[0];
		return {choose: abs.size ? [...abs] : ["int", "wis", "cha"]};
	}

	static getBlockName (block, ix) { return block.name || `Option ${ix + 1}`; }

	/** E.g. "character level 3", or "Cleric level 3" for a class's spells. */
	static getLevelReqText (src, levelReq) { return `${src.isClass ? `${src.prefix} level` : "character level"} ${levelReq}`; }

	/**
	 * Every group of spells in a block, by when it is gained and how it is cast.
	 * @return {Array<{key, type, levelReq: number, isAvailable: boolean, recharge: ?string, uses: ?string, spells: Array, choice: ?{count, options: Array, picks: string[]}}>}
	 */
	_getGrants ({src, block, saved, level}) {
		const out = [];

		this.constructor._TYPES.forEach(type => {
			Object.entries(block[type] || {}).forEach(([levelKey, levelMeta]) => {
				// A character level, or "_" (always); "s1" etc. are by spell level, and are treated as always had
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

		// Cantrips and spells known before the limited-use spells
		return out.sort((a, b) => SortUtil.ascSort(a.levelReq, b.levelReq) || SortUtil.ascSort(this.constructor._TYPES_ORDER.indexOf(a.type), this.constructor._TYPES_ORDER.indexOf(b.type)));
	}

	static _TYPES_ORDER = ["known", "prepared", "innate"];

	/** Whether an entity is from the 2024 rules, which (e.g. for a 2024 feat) means the 2024 class spell lists. */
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

	/** How a group of spells is cast, e.g. "1/day" or "At will". */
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

	/** Why the spell choices aren't complete, or `null`. */
	getMissingMessage ({level}) {
		for (const src of this.getSources()) {
			const msg = this.getSourceMissingMessage(src, {level});
			if (msg) return msg;
		}
		return null;
	}

	/** Why one source's spell choices aren't complete, or `null`. */
	getSourceMissingMessage (src, {level, resolved = null}) {
		resolved ||= this.getResolved(src, {level});
		if (resolved.isBlockChoice && resolved.ixBlock == null) return `Choose which spells ${src.label} grants.`;
		if (resolved.abilityOptions && !resolved.ability) return `Choose the spellcasting ability for ${src.label}.`;
		const isMissing = resolved.grants.some(grant => grant.isAvailable && grant.choice && grant.choice.picks.length < Math.min(grant.choice.count, grant.choice.options.length));
		if (isMissing) return `Choose the spells ${src.label} grants.`;
		return null;
	}
}
