import {CharBuilderUtil} from "./charbuilder-util.js";
import {CharBuilderAttacks} from "./charbuilder-attacks.js";
import {CharBuilderEffects} from "./charbuilder-effects.js";
import {CharBuilderFeatAbility} from "./charbuilder-feat-ability.js";
import {CharBuilderFeaturePassives} from "./charbuilder-feature-passives.js";
import {CharBuilderFeatureProfs} from "./charbuilder-feature-profs.js";
import {CharBuilderGrantedSpells} from "./charbuilder-granted-spells.js";
import {CharBuilderItemEffects} from "./charbuilder-item-effects.js";
import {CharBuilderResources} from "./charbuilder-resources.js";
import {CharBuilderRollMods} from "./charbuilder-roll-mods.js";

/** Derives the character (proficiencies, inventory, sheet values, etc.) from the builder's state. */
export class CharBuilderSummary {
	constructor ({parent}) {
		this._parent = parent;
		this._optionPools = null;
		this.grantedSpells = new CharBuilderGrantedSpells({ui: parent, summary: this});
	}

	static _UID_SEP = "__";

	/* -------------------------------------------- */

	// region Option pools

	getOptionPools () {
		if (this._optionPools) return this._optionPools;

		const toolsByType = {AT: new Set(), INS: new Set(), GS: new Set(), T: new Set()};
		this._parent.items.forEach(it => {
			if (it.rarity && it.rarity !== "none") return;
			if (it._isItemGroup) return;
			const abv = CharBuilderUtil.getItemTypeAbv(it);
			if (!toolsByType[abv]) return;
			toolsByType[abv].add(it.name.toLowerCase());
		});

		const languagesAll = new Set();
		const languagesStandard = new Set();
		const languagesExotic = new Set();
		// Restrict "standard"/"exotic" pools to core rulebooks and homebrew/prerelease, to avoid setting-specific languages
		const isCoreLanguage = lang => [Parser.SRC_PHB, Parser.SRC_XPHB].includes(lang.source)
			|| PrereleaseUtil.hasSourceJson(lang.source)
			|| BrewUtil2.hasSourceJson(lang.source);
		this._parent.languages.forEach(lang => {
			const name = lang.name.toLowerCase();
			languagesAll.add(name);
			if (!isCoreLanguage(lang)) return;
			if (lang.type === "standard") languagesStandard.add(name);
			else if (lang.type === "exotic" || lang.type === "rare") languagesExotic.add(name);
		});

		const sorted = set => [...set].sort(SortUtil.ascSortLower);

		this._optionPools = {
			skill: Object.keys(Parser.SKILL_TO_ATB_ABV).sort(SortUtil.ascSortLower),
			toolArtisan: sorted(toolsByType.AT),
			toolInstrument: sorted(toolsByType.INS),
			toolGaming: sorted(toolsByType.GS),
			tool: sorted(new Set([...toolsByType.AT, ...toolsByType.INS, ...toolsByType.GS, ...toolsByType.T])),
			language: sorted(languagesAll),
			languageStandard: sorted(languagesStandard),
			languageExotic: sorted(languagesExotic),
		};
		return this._optionPools;
	}

	getChoiceOptions (choice) {
		const pools = this.getOptionPools();
		const out = new Set();
		(choice.from || []).forEach(it => out.add(`${it}`.toLowerCase()));
		(choice.pools || []).forEach(pool => (pools[pool] || []).forEach(it => out.add(it)));
		return [...out];
	}

	_getPickCategory (val, type) {
		switch (type) {
			case CharBuilderUtil.PROF_TYPE_SKILL: return "skill";
			case CharBuilderUtil.PROF_TYPE_TOOL: return "tool";
			case CharBuilderUtil.PROF_TYPE_LANGUAGE: return "language";
		}
		if (Parser.SKILL_TO_ATB_ABV[val]) return "skill";
		if (this.getOptionPools().language.includes(val)) return "language";
		return "tool";
	}

	// endregion

	/* -------------------------------------------- */

	// region Proficiency sources

	/** The builder step in which the proficiencies of a source are chosen. */
	static PROF_GROUP_CLASS = "class";
	static PROF_GROUP_SPECIES = "species";
	static PROF_GROUP_BACKGROUND = "background";
	static PROF_GROUP_ABILITIES = "abilities";

	static _getFeatProfGroup (origin) {
		switch (origin) {
			case "race": return this.PROF_GROUP_SPECIES;
			case "background": return this.PROF_GROUP_BACKGROUND;
			case "class": return this.PROF_GROUP_CLASS;
			default: return this.PROF_GROUP_ABILITIES;
		}
	}

	/** @return {Array<{key: string, label: string, type: string, blocks: Array<object>, group: string, classIx?: number}>} */
	getProfSources () {
		const out = [];

		const pushEntityProfs = ({keyBase, label, ent, group, classIx = null}) => {
			if (!ent) return;
			const base = {label, group, classIx};
			if (ent.skillProficiencies?.length) out.push({...base, key: `${keyBase}__skill`, type: CharBuilderUtil.PROF_TYPE_SKILL, blocks: ent.skillProficiencies});
			if (ent.toolProficiencies?.length) out.push({...base, key: `${keyBase}__tool`, type: CharBuilderUtil.PROF_TYPE_TOOL, blocks: ent.toolProficiencies});
			if (ent.languageProficiencies?.length) out.push({...base, key: `${keyBase}__language`, type: CharBuilderUtil.PROF_TYPE_LANGUAGE, blocks: this.constructor._getLanguageBlocks(ent)});
			if (ent.skillToolLanguageProficiencies?.length) out.push({...base, key: `${keyBase}__stl`, type: CharBuilderUtil.PROF_TYPE_SKILL_TOOL_LANGUAGE, blocks: ent.skillToolLanguageProficiencies});
		};

		this._parent.getClassMetas().forEach(meta => {
			const {ix} = meta;
			const profs = ix === 0 ? meta.cls.startingProficiencies : meta.cls.multiclassing?.proficienciesGained;
			const keyBase = `class_${ix}_${this._parent.constructor.getClassHash(meta.cls)}`;
			const base = {label: `${meta.cls.name}${ix ? " (Multiclass)" : ""}`, group: this.constructor.PROF_GROUP_CLASS, classIx: ix};
			if (profs?.skills?.length) out.push({...base, key: `${keyBase}__skill`, type: CharBuilderUtil.PROF_TYPE_SKILL, blocks: profs.skills});
			if (profs?.toolProficiencies?.length) out.push({...base, key: `${keyBase}__tool`, type: CharBuilderUtil.PROF_TYPE_TOOL, blocks: profs.toolProficiencies});

			// E.g. a College of Lore Bard's three skills
			this._getClassFeatureProfs(meta).forEach(({entity, level, isSubclass, profs}) => {
				const toBlocks = block => block ? [block] : null;
				pushEntityProfs({
					keyBase: `${keyBase}__${isSubclass ? "sc__" : ""}${entity.name}__${level}`.toLowerCase(),
					label: `${meta.cls.name}: ${entity.name}`,
					ent: {skillProficiencies: toBlocks(profs.skill), toolProficiencies: toBlocks(profs.tool), languageProficiencies: toBlocks(profs.language)},
					group: this.constructor.PROF_GROUP_CLASS,
					classIx: ix,
				});
			});
		});

		pushEntityProfs({keyBase: `race_${this._getEntityKey(this._parent.race)}`, label: `Species: ${CharBuilderUtil.getEntityDisplayName(this._parent.race)}`, ent: this._parent.race, group: this.constructor.PROF_GROUP_SPECIES});

		// 2024 characters gain languages during character creation, rather than from their species
		if (this._isModernLanguageRules()) {
			out.push({key: "rules__language", label: "Character Creation", type: CharBuilderUtil.PROF_TYPE_LANGUAGE, blocks: [{common: true, anyStandard: 2}], group: this.constructor.PROF_GROUP_SPECIES, classIx: null});
		}
		pushEntityProfs({keyBase: `background_${this._getEntityKey(this._parent.background)}`, label: `Background: ${CharBuilderUtil.getEntityDisplayName(this._parent.background)}`, ent: this._parent.background, group: this.constructor.PROF_GROUP_BACKGROUND});

		this.getFeats().forEach(({feat, ix, origin, classIx}) => {
			pushEntityProfs({keyBase: `feat_${ix}_${this._getEntityKey(feat)}`, label: `Feat: ${feat.name}`, ent: feat, group: this.constructor._getFeatProfGroup(origin), classIx});
		});

		return out;
	}

	/** Replace the generic "other" language (e.g. for a Kalashtar) with those named in the text. */
	static _getLanguageBlocks (ent) {
		return ent.languageProficiencies.map(block => {
			if (!block.other) return block;
			const entry = (ent.entries || []).find(it => /^languages?\b/i.test(it?.name || ""));
			const [, list = ""] = /speak, read, and write (.+?)(?:\.|$)/i.exec(CharBuilderUtil.getEntriesText(entry?.entries).replace(/\s*\([^)]*\)/g, "")) || [];
			const names = list
				.split(/,\s*(?:and\s+)?|\s+and\s+/)
				.map(it => it.trim())
				.filter(it => /^\p{Lu}[\p{L}' -]*$/u.test(it) && !/\blanguage/i.test(it) && !block[it.toLowerCase()]);
			if (!names.length) return block;
			const {other, ...rest} = block;
			return {...rest, ...names.mergeMap(name => ({[name.toLowerCase()]: true}))};
		});
	}

	_getClassFeatureProfs (meta) {
		return [
			...CharBuilderUtil.getFeatures(meta),
			...this.getFeatureOptionMetas(meta).flatMap(({chosen, level, isSubclass}) => chosen.map(entity => ({entity, level, isSubclass}))),
		]
			.map(({entity, level, isSubclass}) => ({entity, level, isSubclass, profs: CharBuilderFeatureProfs.get(entity, {cls: meta.cls, pools: this.getOptionPools()})}));
	}

	isProfSourceIncomplete (src) {
		const {picks} = this.getResolvedProfSource(src);
		return picks.flat().some(it => it == null);
	}

	_isModernLanguageRules () {
		const race = this._parent.race;
		if (!race || race.languageProficiencies?.length) return false;
		return [race, this._parent.background, this._parent.getStartingClass()].some(ent => ent?.edition === "one");
	}

	_getEntityKey (ent) {
		if (!ent) return "none";
		return this._parent.constructor.getUid(ent).replace(/[^a-z0-9|]/g, "_");
	}

	getProfSourceIxSet (src) {
		const ix = this._parent.state.profSetIxs[src.key] || 0;
		return ix < src.blocks.length ? ix : 0;
	}

	getProfChoiceKey (src, ixSet, ixChoice) { return `${src.key}${CharBuilderSummary._UID_SEP}${ixSet}${CharBuilderSummary._UID_SEP}${ixChoice}`; }

	/** @return {{ixSet: number, meta: {fixed: string[], choices: Array}, picks: Array<Array<?string>>}} */
	getResolvedProfSource (src) {
		const ixSet = this.getProfSourceIxSet(src);
		const meta = CharBuilderUtil.getProfSetMeta(src.blocks[ixSet], src.type);
		const picks = meta.choices.map((choice, ixChoice) => {
			const arr = this._parent.state.profChoices[this.getProfChoiceKey(src, ixSet, ixChoice)] || [];
			return [...new Array(choice.count)].map((_, i) => arr[i] || null);
		});
		return {ixSet, meta, picks};
	}

	getProfSetSummaryText (profSet, type) {
		const meta = CharBuilderUtil.getProfSetMeta(profSet, type);
		const parts = [...meta.fixed.map(it => it.toTitleCase())];
		meta.choices.forEach(choice => {
			const fromParts = [
				...(choice.from || []).map(it => it.toTitleCase()),
				...(choice.pools || []).map(pool => this.constructor._POOL_TO_NAME[pool] || pool),
			];
			parts.push(`choose ${choice.count} from ${fromParts.joinConjunct(", ", " or ")}`);
		});
		return parts.join("; ") || "(None)";
	}

	static _POOL_TO_NAME = {
		skill: "any skill",
		tool: "any tool",
		toolArtisan: "any artisan's tools",
		toolInstrument: "any musical instrument",
		toolGaming: "any gaming set",
		language: "any language",
		languageStandard: "any standard language",
		languageExotic: "any exotic language",
	};

	getProficiencies () {
		const skills = new Set();
		const tools = new Set();
		const languages = new Set();
		const toolsText = [];
		const armor = [];
		const weapons = [];
		const weaponsNorm = new Set();
		const armorNorm = new Set();

		const metas = this._parent.getClassMetas();
		const saves = new Set(this._parent.getStartingClass()?.proficiency || []);

		this.getProfSources().forEach(src => {
			const {meta, picks} = this.getResolvedProfSource(src);
			[...meta.fixed, ...picks.flat().filter(Boolean)].forEach(val => {
				const cat = this._getPickCategory(val, src.type);
				if (cat === "skill") skills.add(val);
				else if (cat === "language") languages.add(val);
				else tools.add(val);
			});
		});

		const addArmor = arr => (arr || []).forEach(it => {
			const norm = CharBuilderUtil.getCleanProfName(it);
			if (!norm || armorNorm.has(norm)) return;
			armorNorm.add(norm);
			armor.push(typeof it === "object" ? it.full || it.proficiency : it);
		});
		const addWeapons = arr => (arr || []).forEach(it => {
			const norm = CharBuilderUtil.getCleanProfName(it);
			if (!norm || weaponsNorm.has(norm)) return;
			weaponsNorm.add(norm);
			// Include the singular form of e.g. "longswords"
			if (norm.endsWith("s")) weaponsNorm.add(norm.slice(0, -1));
			weapons.push(typeof it === "object" ? it.full || it.proficiency : it);
		});

		metas.forEach(meta => {
			const profs = meta.ix === 0 ? meta.cls.startingProficiencies : meta.cls.multiclassing?.proficienciesGained;
			[profs, ...this._getClassFeatureProfs(meta).map(it => it.profs)]
				.filter(Boolean)
				.forEach(it => {
					addArmor(it.armor);
					addWeapons(it.weapons);
				});
			if (!profs?.toolProficiencies?.length && profs?.tools?.length) toolsText.push(...profs.tools);
		});

		[this._parent.race, this._parent.background, ...this.getFeats().map(({feat}) => feat)]
			.filter(Boolean)
			.forEach(ent => {
				(ent.armorProficiencies || []).forEach(set => addArmor(Object.keys(set).filter(k => set[k] === true)));
				(ent.weaponProficiencies || []).forEach(set => addWeapons(
					Object.keys(set)
						.filter(k => set[k] === true)
						.map(k => k.includes("|") ? `{@item ${k}}` : k),
				));
			});

		// Saving throws from feats (e.g. Resilient) and class features
		this.getFeats().forEach(({feat, abilityChosen}) => {
			(feat.savingThrowProficiencies || []).forEach(set => {
				Parser.ABIL_ABVS.filter(ab => set[ab] === true).forEach(ab => saves.add(ab));
				if (set.choose?.from) {
					Object.keys(abilityChosen || {})
						.filter(ab => set.choose.from.includes(ab))
						.forEach(ab => saves.add(ab));
				}
			});
		});
		const features = [
			...metas.flatMap(meta => [
				...CharBuilderUtil.getFeatures(meta).map(({entity}) => entity),
				...this.getOptFeatureMetas(meta).flatMap(({picks}) => picks).map(uid => this._parent.getOptionalfeatureByUid(uid)).filter(Boolean),
				...this.getFeatureOptionMetas(meta).flatMap(({chosen}) => chosen),
			]),
			...this.getFeats().map(({feat}) => feat),
		]
			.map(entity => ({name: entity.name, entity}));
		this._getPassives({features, metas}).saves.forEach(ab => saves.add(ab));

		const expertiseMeta = this.getExpertiseMeta();
		const expertiseFixedProficient = expertiseMeta.fixed.filter(sk => skills.has(sk));
		const {chosen: expertiseChosen, bySource: expertiseBySource} = this.getChosenExpertise({skills, expertiseMeta, fixed: expertiseFixedProficient});
		const expertise = new Set([...expertiseFixedProficient, ...expertiseChosen]);

		// Apply overrides set on the character sheet
		const st = this._parent.state;
		Object.entries(st.skillOverrides).forEach(([skill, val]) => {
			if (val == null) return;
			if (val >= 1) skills.add(skill);
			else skills.delete(skill);
			if (val >= 2) expertise.add(skill);
			else expertise.delete(skill);
		});
		Object.entries(st.saveOverrides).forEach(([ab, val]) => {
			if (val == null) return;
			if (val) saves.add(ab);
			else saves.delete(ab);
		});

		return {saves, skills, expertise, expertiseChosen, expertiseBySource, expertiseFixed: expertiseFixedProficient, tools, toolsText, languages, armor, weapons, weaponsNorm, armorNorm};
	}

	/**
	 * Get chosen expertise, limited to proficient skills and each source's count.
	 * @return {{chosen: string[], bySource: Object<string, string[]>}}
	 */
	getChosenExpertise ({skills, expertiseMeta, fixed}) {
		const {expertiseChoices} = this._parent.state;
		const used = new Set(fixed);
		const bySource = {};

		expertiseMeta.sources
			.filter(src => src.count)
			.forEach(src => {
				const picks = [];
				(expertiseChoices[src.key] || []).forEach(sk => {
					if (picks.length >= src.count || !sk || !skills.has(sk) || used.has(sk)) return;
					used.add(sk);
					picks.push(sk);
				});
				bySource[src.key] = picks;
			});

		return {chosen: Object.values(bySource).flat(), bySource};
	}

	// endregion

	/* -------------------------------------------- */

	// region Expertise

	/** `count` is the number of skills to choose; `fixed` skills always gain expertise. */
	static _EXPERTISE_FEATURES = {
		"expertise": {count: 2},
		"deft explorer": {count: 1},
		"scholar": {count: 1},
		"blessings of knowledge": {count: 2},
		"survivalist": {count: 0, fixed: ["nature", "survival"]},
	};

	/** @return {{sources: Array<{key: string, label: string, count: number, fixed: string[], group: string, classIx: ?number}>, fixed: string[]}} */
	getExpertiseMeta () {
		const sources = [];

		this._parent.getClassMetas().forEach(meta => {
			const classIx = meta.ix;
			const classHash = this._parent.constructor.getClassHash(meta.cls);
			CharBuilderUtil.getFeatures(meta).forEach(({level, entity, isSubclass}) => {
				const name = (entity.name || "").toLowerCase().trim();
				const grant = this.constructor._EXPERTISE_FEATURES[name];
				if (!grant) return;
				sources.push({
					key: `class_${classIx}_${classHash}__${isSubclass ? "sc__" : ""}${name}__${level}`,
					label: `${isSubclass && meta.sc ? meta.sc.shortName || meta.sc.name : meta.cls.name} ${level}: ${entity.name}`,
					count: grant.count,
					fixed: grant.fixed || [],
					group: this.constructor.PROF_GROUP_CLASS,
					classIx,
				});
			});
		});

		[
			{ent: this._parent.race, keyBase: "race", group: this.constructor.PROF_GROUP_SPECIES, classIx: null},
			{ent: this._parent.background, keyBase: "background", group: this.constructor.PROF_GROUP_BACKGROUND, classIx: null},
			...this.getFeats().map(({feat, ix, origin, classIx}) => ({ent: feat, keyBase: `feat_${ix}`, group: this.constructor._getFeatProfGroup(origin), classIx})),
		]
			.filter(({ent}) => ent?.expertise?.length)
			.forEach(({ent, keyBase, group, classIx}) => {
				// Use the first set, as per other proficiencies
				const [set] = ent.expertise;
				const fixed = Object.keys(set).filter(k => set[k] === true && Parser.SKILL_TO_ATB_ABV[k]);
				const count = Number(set.anyProficientSkill || 0) + Number(set.anySkill || 0);
				if (!count && !fixed.length) return;
				sources.push({key: `${keyBase}_${this._getEntityKey(ent)}`, label: ent.name, count, fixed, group, classIx});
			});

		return {
			sources,
			fixed: [...new Set(sources.flatMap(it => it.fixed))],
		};
	}

	// endregion

	/* -------------------------------------------- */

	// region Feats

	/**
	 * Feats from the stat generator, then from classes, then from the character sheet.
	 * @return {Array<{feat: object, ix: number|string, origin: string, classIx?: number, category?: string, customId?: string}>}
	 */
	getFeats () {
		const formData = this._parent.statGenUi.getFormDataAsi();

		const out = [];
		let ix = 0;
		Object.entries(formData?.feats || {})
			.forEach(([namespace, metas]) => {
				(metas || []).forEach(meta => {
					if (!meta?.uid) return;
					const feat = this._parent.getFeatByUid(meta.uid);
					if (!feat) return;
					out.push({feat, ix: ix++, origin: namespace, abilityChosen: meta.abilityChosen || null});
				});
			});

		this._parent.getClassMetas().forEach(meta => {
			const classIx = meta.ix;
			this.getFeatProgressionMetas(meta).forEach(({prog, picks}) => {
				picks
					.map(uid => this._parent.getFeatByUid(uid))
					.filter(Boolean)
					.forEach(feat => out.push({feat, ix: ix++, origin: "class", classIx, category: `${meta.cls.name}: ${prog.name}`}));
			});
		});

		out.push(...this._getFeatsCustom().map(({id, feat, abilityChoice}) => ({
			feat,
			ix: `custom_${id}`,
			origin: "sheet",
			customId: id,
			abilityChosen: CharBuilderFeatAbility.getIncreases(feat, abilityChoice).increases,
		})));

		return out;
	}

	_getFeatsCustom () {
		return this._parent.state.featuresCustom
			.map(({id, featUid, abilityChoice}) => {
				const feat = featUid ? this._parent.getFeatByUid(featUid) : null;
				return feat ? {id, feat, abilityChoice} : null;
			})
			.filter(Boolean);
	}

	/** Apply the increases of feats added on the character sheet. */
	getAbilityScoresWithFeats (scores) { return CharBuilderFeatAbility.getAbilityScores({scores, feats: this._getFeatsCustom()}); }

	// endregion

	/* -------------------------------------------- */

	// region Class choices

	_getClassChoiceKey (meta, prog) {
		return `${this._parent.constructor.getClassHash(meta.cls)}__${prog._isSubclass ? "sc__" : ""}${prog.name}`.toLowerCase();
	}

	/** E.g. 2014 Fighting Styles, Eldritch Invocations */
	getOptFeatureMetas (meta) {
		return CharBuilderUtil.getOptionalFeatureProgressions(meta)
			.map(prog => {
				const key = this._getClassChoiceKey(meta, prog);
				return {prog, key, count: prog.count, picks: (this._parent.state.optFeatures[key] || []).filter(Boolean).slice(0, prog.count)};
			});
	}

	/** E.g. 2024 Fighting Styles, Epic Boons */
	getFeatProgressionMetas (meta) {
		return CharBuilderUtil.getFeatProgressions(meta)
			.map(prog => {
				const key = this._getClassChoiceKey(meta, prog);
				return {prog, key, count: prog.count, picks: (this._parent.state.featChoices[key] || []).filter(Boolean).slice(0, prog.count)};
			});
	}

	static getFeatureOptionUid (ent) { return `${ent.name}|${ent.source}`.toLowerCase(); }

	/** E.g. a 2024 Cleric's Divine Order */
	getFeatureOptionMetas (meta) {
		const classHash = this._parent.constructor.getClassHash(meta.cls);
		return CharBuilderUtil.getFeatureOptionGroups(meta)
			.map(group => {
				const key = `${classHash}__${group.isSubclass ? "sc__" : ""}${group.feature.name}__${group.level}__${group.ixGroup}`.toLowerCase();
				const uids = new Set(group.options.map(it => this.constructor.getFeatureOptionUid(it)));
				const picks = (this._parent.state.featureOptions[key] || []).filter(uid => uids.has(uid)).slice(0, group.count);
				return {...group, key, picks, chosen: group.options.filter(it => picks.includes(this.constructor.getFeatureOptionUid(it)))};
			});
	}

	getClassChoicesMissingMessage (meta) {
		const isMissing = [
			...this.getOptFeatureMetas(meta),
			...this.getFeatProgressionMetas(meta),
			...this.getFeatureOptionMetas(meta),
		]
			.some(({picks, count}) => picks.length < count);
		return isMissing ? `Choose class options for your ${meta.cls.name}.` : null;
	}

	// endregion

	/* -------------------------------------------- */

	// region Equipment

	/** @return {Array<{key: string, label: string, groups: Array<object>, isClass: boolean}>} */
	getEquipmentSources () {
		const out = [];
		const cls = this._parent.getStartingClass();
		const seClass = cls?.startingEquipment;
		// Homebrew may only describe its equipment as text
		const entriesClass = seClass?.entries?.length
			? seClass.entries
			: seClass?.default?.length ? [`You start with: ${seClass.default.join("; ")}`] : null;
		if (seClass?.defaultData?.length || entriesClass || seClass?.goldAlternative) {
			out.push({
				key: `class_${this._parent.constructor.getClassHash(cls)}`,
				label: cls.name,
				groups: seClass.defaultData || [],
				goldAlternative: seClass.goldAlternative,
				entries: entriesClass,
				isClass: true,
				ent: cls,
			});
		}
		const bg = this._parent.background;
		const entriesBackground = bg?.startingEquipment?.length ? null : this.constructor._getBackgroundEquipmentEntries(bg);
		if (bg?.startingEquipment?.length || entriesBackground) {
			out.push({
				key: `background_${this._getEntityKey(bg)}`,
				label: `Background: ${bg.name}`,
				groups: bg.startingEquipment || [],
				entries: entriesBackground,
				isClass: false,
				ent: bg,
			});
		}
		return out;
	}

	/** Get the "Equipment: ..." text of a (homebrew) background. */
	static _getBackgroundEquipmentEntries (bg) {
		const item = (bg?.entries || [])
			.flatMap(ent => ent?.type === "list" ? ent.items || [] : [])
			.find(it => /^equipment\b/i.test(it?.name || ""));
		return item ? [item.entry, ...(item.entries || [])].filter(Boolean) : null;
	}

	static getGroupOptionKeys (group) {
		return Object.keys(group).filter(k => k !== "_").sort(SortUtil.ascSortLower);
	}

	getEquipChoiceKey (src, ixGroup) { return `${src.key}__${ixGroup}`; }

	getEquipChoice (src, ixGroup) {
		const group = src.groups[ixGroup];
		const keys = this.constructor.getGroupOptionKeys(group);
		if (!keys.length) return null;
		const cur = this._parent.state.equipChoices[this.getEquipChoiceKey(src, ixGroup)];
		return keys.includes(cur) ? cur : keys[0];
	}

	getEquipTypeChoiceKey (src, ixGroup, optKey, ixItem) { return `${src.key}__${ixGroup}__${optKey}__${ixItem}`; }

	getEquipmentTypeOptions (equipmentType) {
		// Exclude firearms/futuristic items, which have an `age`
		const isMundane = it => (!it.rarity || it.rarity === "none") && !it._isItemGroup && !it.reqAttune && !it.age;
		const items = this._parent.items.filter(isMundane);
		const typeIs = (it, abv) => CharBuilderUtil.getItemTypeAbv(it) === abv;

		let out;
		switch (equipmentType) {
			case "weaponSimple": out = items.filter(it => it.weaponCategory === "simple" && CharBuilderUtil.isWeapon(it)); break;
			case "weaponSimpleMelee": out = items.filter(it => it.weaponCategory === "simple" && typeIs(it, Parser.ITM_TYP_ABV__MELEE_WEAPON)); break;
			case "weaponSimpleRanged": out = items.filter(it => it.weaponCategory === "simple" && typeIs(it, Parser.ITM_TYP_ABV__RANGED_WEAPON)); break;
			case "weaponMartial": out = items.filter(it => it.weaponCategory === "martial" && CharBuilderUtil.isWeapon(it)); break;
			case "weaponMartialMelee": out = items.filter(it => it.weaponCategory === "martial" && typeIs(it, Parser.ITM_TYP_ABV__MELEE_WEAPON)); break;
			case "weaponMartialRanged": out = items.filter(it => it.weaponCategory === "martial" && typeIs(it, Parser.ITM_TYP_ABV__RANGED_WEAPON)); break;
			case "instrumentMusical": out = items.filter(it => typeIs(it, Parser.ITM_TYP_ABV__INSTRUMENT)); break;
			case "armorLight": out = items.filter(it => typeIs(it, Parser.ITM_TYP_ABV__LIGHT_ARMOR)); break;
			case "armorMedium": out = items.filter(it => typeIs(it, Parser.ITM_TYP_ABV__MEDIUM_ARMOR)); break;
			case "armorHeavy": out = items.filter(it => typeIs(it, Parser.ITM_TYP_ABV__HEAVY_ARMOR)); break;
			case "weaponMartialOrSimple":
			case "weapon": out = items.filter(it => CharBuilderUtil.isWeapon(it)); break;
			case "toolArtisan": out = items.filter(it => typeIs(it, Parser.ITM_TYP_ABV__ARTISAN_TOOL)); break;
			case "setGaming": out = items.filter(it => typeIs(it, Parser.ITM_TYP_ABV__GAMING_SET)); break;
			case "focusSpellcastingArcane": out = items.filter(it => it.scfType === "arcane"); break;
			case "focusSpellcastingDruidic": out = items.filter(it => it.scfType === "druid"); break;
			case "focusSpellcastingHoly": out = items.filter(it => it.scfType === "holy"); break;
			default: out = [];
		}

		// Prefer a single edition's version of each item, matching the site's style
		return out.sort((a, b) => SortUtil.ascSortLower(a.name, b.name) || SortUtil.ascSortLower(a.source, b.source));
	}

	static EQUIPMENT_TYPE_TO_NAME = {
		weaponSimple: "simple weapon",
		weaponSimpleMelee: "simple melee weapon",
		weaponSimpleRanged: "simple ranged weapon",
		weaponMartial: "martial weapon",
		weaponMartialMelee: "martial melee weapon",
		weaponMartialRanged: "martial ranged weapon",
		instrumentMusical: "musical instrument",
		armorLight: "light armor",
		armorMedium: "medium armor",
		armorHeavy: "heavy armor",
		weapon: "weapon",
		weaponMartialOrSimple: "weapon",
		toolArtisan: "artisan's tools",
		setGaming: "gaming set",
		focusSpellcastingArcane: "arcane focus",
		focusSpellcastingDruidic: "druidic focus",
		focusSpellcastingHoly: "holy symbol",
	};

	static _getHtmlWithQuantity ({html, quantity}) { return `${quantity !== 1 ? `${quantity}\u00D7 ` : ""}${html}`; }

	/** @return {{kind: string, uid?: string, item?: object, name: string, quantity: number, coinsCp: number, html: string, equipmentType?: string}} */
	resolveEquipmentRef (ref, {typeChoiceUid = null} = {}) {
		const out = this._getResolvedEquipmentRef(ref, {typeChoiceUid});
		return {...out, htmlOne: out.html, html: this.constructor._getHtmlWithQuantity(out)};
	}

	/** `html` is for a single item, regardless of quantity. */
	_getResolvedEquipmentRef (ref, {typeChoiceUid}) {
		if (typeof ref === "string") ref = {item: ref};

		const quantity = Number(ref?.quantity) || 1;
		const coinsCp = (Number(ref?.value) || 0) + (Number(ref?.containsValue) || 0);

		if (ref?.item) {
			const item = this._parent.getItemByUid(ref.item);
			const [name, source] = ref.item.split("|");
			const displayName = ref.displayName || null;
			const tagDisplayName = displayName || item?.name;
			const tag = `{@item ${name}|${source || Parser.SRC_PHB}${tagDisplayName ? `|${tagDisplayName}` : ""}}`;
			return {
				kind: "item",
				uid: ref.item.toLowerCase(),
				item,
				name: displayName || item?.name || name.toTitleCase(),
				quantity,
				coinsCp,
				html: `${Renderer.get().render(tag)}${ref.containsValue ? ` (containing ${this.constructor.getCurrencyDisplay(ref.containsValue)})` : ""}`,
			};
		}

		if (ref?.equipmentType) {
			const item = typeChoiceUid ? this._parent.getItemByUid(typeChoiceUid) : null;
			const typeName = this.constructor.EQUIPMENT_TYPE_TO_NAME[ref.equipmentType] || ref.equipmentType;
			return {
				kind: "equipmentType",
				equipmentType: ref.equipmentType,
				uid: item ? this._parent.constructor.getUid(item) : null,
				item,
				name: item?.name || `Any ${typeName}`,
				quantity,
				coinsCp,
				html: item ? Renderer.get().render(`{@item ${item.name}|${item.source}}`) : `<i>any ${typeName}</i>`,
			};
		}

		if (ref?.special) {
			return {
				kind: "special",
				name: ref.special,
				quantity,
				coinsCp,
				html: `${Renderer.get().render(ref.special)}${ref.containsValue ? ` (containing ${this.constructor.getCurrencyDisplay(ref.containsValue)})` : ""}`,
			};
		}

		if (coinsCp) {
			return {
				kind: "coins",
				name: this.constructor.getCurrencyDisplay(coinsCp),
				quantity: 1,
				coinsCp,
				html: this.constructor.getCurrencyDisplay(coinsCp),
			};
		}

		return {kind: "unknown", name: "(Unknown)", quantity, coinsCp, html: `<i>(Unknown item)</i>`};
	}

	static getCurrencyDisplay (cp) {
		if (!cp) return "0 gp";
		const simplified = CurrencyUtil.doSimplifyCoins({cp});
		return Parser.getDisplayCurrency(simplified);
	}

	/** @return {{entries: Array<object>, coinsCp: number, currency: object}} */
	getInventory () {
		const entries = [];
		let coinsCp = 0;

		const equipmentSources = this._parent.state.isSkipStartingEquipment ? [] : this.getEquipmentSources();
		equipmentSources.forEach(src => {
			if (src.isClass && src.goldAlternative && this._parent.state.isClassStartingGold) {
				coinsCp += Math.round((this._parent.state.classStartingGold || 0) * 100);
				return;
			}

			src.groups.forEach((group, ixGroup) => {
				const refsAlways = (group._ || []).map((ref, ixItem) => ({ref, optKey: "_", ixItem}));
				const optKey = this.getEquipChoice(src, ixGroup);
				const refsChosen = optKey ? (group[optKey] || []).map((ref, ixItem) => ({ref, optKey, ixItem})) : [];

				[...refsAlways, ...refsChosen].forEach(({ref, optKey, ixItem}) => {
					const key = this.getEquipTypeChoiceKey(src, ixGroup, optKey, ixItem);
					const typeChoiceUid = this._parent.state.equipTypeChoices[key];
					const resolved = this.resolveEquipmentRef(ref, {typeChoiceUid});
					coinsCp += resolved.coinsCp;
					if (resolved.kind === "coins") return;
					entries.push({...resolved, source: src.label, key});
				});
			});
		});

		this._parent.state.customItems.forEach(({uid, quantity, id, isHomebrew, name, weight, value}) => {
			// Custom item, added on the character sheet
			if (isHomebrew) {
				const nameCustom = `${name || ""}`;
				entries.push({
					kind: "custom",
					uid: null,
					item: null,
					name: nameCustom,
					quantity: Number(quantity ?? 1) || 0,
					coinsCp: 0,
					weight: Number(weight) || 0,
					valueCp: Number(value) || 0,
					htmlOne: (nameCustom || "(Unnamed item)").qq(),
					source: "Added",
					customId: id,
					isHomebrew: true,
					key: `custom__${id}`,
				});
				return;
			}

			const item = this._parent.getItemByUid(uid);
			const nameItem = item?.name ?? CharBuilderUtil.getNameFromUid(uid);
			entries.push({
				kind: "item",
				uid,
				item,
				name: nameItem,
				quantity: Number(quantity ?? 1) || 0,
				coinsCp: 0,
				htmlOne: item
					? Renderer.get().render(`{@item ${item.name}|${item.source}}`)
					: `<span class="ve-muted" title="${CharBuilderUtil.TITLE_NOT_LOADED}">${nameItem.qq()}</span>`,
				source: "Added",
				customId: id,
				key: `custom__${id}`,
			});
		});

		const st = this._parent.state;
		coinsCp += (st.coinCp || 0) + (st.coinSp || 0) * 10 + (st.coinEp || 0) * 50 + (st.coinGp || 0) * 100 + (st.coinPp || 0) * 1000;
		coinsCp = Math.max(0, coinsCp);

		// Apply changes made on the character sheet
		const itemState = st.itemState;
		const entriesOut = entries
			.filter(it => !itemState[it.key]?.isRemoved)
			.map(it => {
				const state = itemState[it.key] || {};
				const quantity = state.quantity != null ? state.quantity : it.quantity;
				return {
					...it,
					quantity,
					html: this.constructor._getHtmlWithQuantity({html: it.htmlOne, quantity}),
					isEquipped: this.constructor.isEquippable(it.item) ? state.isEquipped !== false : false,
					isAttuned: CharBuilderItemEffects.isAttunable(it.item) && !!state.isAttuned,
					marks: state.marks || [],
					// `null` if unknown, e.g. "a holy symbol" from starting equipment
					weight: it.item ? (Number(it.item.weight) || null) : (it.weight ?? null),
					valueCp: it.item ? (it.item.value ?? null) : (it.valueCp ?? null),
				};
			});

		// Coins set on the character sheet override the total
		const currency = st.coinsOverride
			? Object.fromEntries(Parser.COIN_ABVS.map(abv => [abv, Math.max(0, Number(st.coinsOverride[abv]) || 0)]))
			: {...Object.fromEntries(Parser.COIN_ABVS.map(abv => [abv, 0])), ...CurrencyUtil.doSimplifyCoins({cp: coinsCp})};
		if (st.coinsOverride) coinsCp = CurrencyUtil.getAsCopper(currency);

		return {entries: entriesOut, coinsCp, currency};
	}

	static isEquippable (item) { return CharBuilderItemEffects.isEquippable(item); }

	_getItemsActive ({entries}) { return entries.filter(it => CharBuilderItemEffects.isActive(it)).map(it => it.item); }

	getAbilityModsWithItems () {
		const scores = CharBuilderItemEffects.getAbilityScores({scores: this._parent.getAbilityScores(), items: this._getItemsActive(this.getInventory())});
		return Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: CharBuilderUtil.getAbilityMod(scores[ab])}));
	}

	// endregion

	/* -------------------------------------------- */

	// region Spells

	getSpellClassKey (cls) { return this._parent.constructor.getClassHash(cls); }

	static _isSpellOnClassList (sp, {name, source}) {
		const isMatch = it => it.name === name && (source == null || it.source === source);
		return Renderer.spell.getCombinedClasses(sp, "fromClassList").some(isMatch)
			|| Renderer.spell.getCombinedClasses(sp, "fromClassListVariant").some(isMatch);
	}

	/** Get spell filters (e.g. `"level=1|class=Wizard"`) and spells from `additionalSpells.expanded`, e.g. for Warlock patrons. */
	static _getExpandedSpellMetas (ent, {level = null} = {}) {
		const filters = [];
		const uids = [];
		(ent?.additionalSpells || []).forEach(additionalSpells => {
			Object.entries(additionalSpells.expanded || {})
				// Keys are class levels, or spell levels (e.g. "s1"); the latter are limited by available slots
				.filter(([levelKey]) => level == null || !/^\d+$/.test(levelKey) || Number(levelKey) <= level)
				.flatMap(([, items]) => items)
				.forEach(it => {
					if (typeof it === "string") return uids.push(it);
					if (it?.all) return filters.push(it.all);
				});
		});
		return {filters, uids};
	}

	/** @param filter E.g. `"level=0|class=Wizard"`, `"level=1|components & miscellaneous=ritual"` */
	getSpellsMatchingFilter ({filter, edition}) {
		const parts = Object.fromEntries(
			filter.split("|")
				.map(it => it.split("=").map(s => s.trim().toLowerCase()))
				.filter(([k, v]) => k && v),
		);
		const levels = parts.level ? new Set(parts.level.split(";").map(Number)) : null;
		const schools = parts.school ? new Set(parts.school.split(";")) : null;
		const classNames = parts.class ? parts.class.split(";").map(it => it.trim().toTitleCase()).filter(Boolean) : null;
		const isRitual = parts["components & miscellaneous"]?.split(";").includes("ritual");
		const spellAttacks = parts["spell attack"] ? new Set(parts["spell attack"].split(";")) : null;
		const classSource = edition === "one" ? Parser.SRC_XPHB : Parser.SRC_PHB;

		const getMatches = ({isStrictSource}) => this._parent.spells.filter(sp => {
			if (levels && !levels.has(sp.level)) return false;
			if (schools && !schools.has((sp.school || "").toLowerCase())) return false;
			if (isRitual && !sp.meta?.ritual) return false;
			if (spellAttacks && !(sp.spellAttack || []).some(it => spellAttacks.has(it.toLowerCase()))) return false;
			if (classNames?.length) {
				if (!classNames.some(name => this.constructor._isSpellOnClassList(sp, {name, source: isStrictSource ? classSource : null}))) return false;
			}
			return true;
		});

		const out = getMatches({isStrictSource: true});
		return out.length ? out : getMatches({isStrictSource: false});
	}

	/** Get class spells, including those added by the subclass, optionally limited to those available at a level. */
	getClassSpellList (cls, sc = null, {level = null} = {}) {
		const out = new Set(this._parent.spells.filter(sp => this.constructor._isSpellOnClassList(sp, cls)));

		const doAddExpanded = ent => {
			const {filters, uids} = this.constructor._getExpandedSpellMetas(ent, {level});
			filters.forEach(filter => this.getSpellsMatchingFilter({filter, edition: ent.edition || cls.edition}).forEach(sp => out.add(sp)));
			uids.map(uid => this._parent.getSpellByUid(uid)).filter(Boolean).forEach(sp => out.add(sp));
		};

		doAddExpanded(cls);
		const isClassCaster = !!CharBuilderUtil.getCasterProgression({cls});
		if (isClassCaster && !out.size) this._getFallbackClassSpells(cls).forEach(sp => out.add(sp));

		if (sc) doAddExpanded(sc);
		if (!isClassCaster && !out.size) return [...this._parent.spells];

		return [...out];
	}

	/** Homebrew may have no spell list; use that of the official class it is based on, or otherwise allow any spell. */
	_getFallbackClassSpells (cls) {
		const sourceEdition = cls.edition === "one" ? Parser.SRC_XPHB : Parser.SRC_PHB;
		for (const name of [cls.name, CharBuilderUtil.getBaseClassName(cls)].unique()) {
			for (const source of [sourceEdition, null]) {
				const spells = this._parent.spells.filter(sp => this.constructor._isSpellOnClassList(sp, {name, source}));
				if (spells.length) return spells;
			}
		}
		return this._parent.spells;
	}

	/** `keyName` is used if the display name differs, e.g. for "Magic Initiate; Wizard". */
	static getFeatureKey ({name, keyName, origin}) { return `${origin}__${keyName ?? name}`.toLowerCase(); }

	static CATEGORY_FEAT = "Feat";
	static CATEGORY_OTHER = "Other";

	/** Get a feature added on the character sheet: a feat, class option (e.g. an invocation), or custom text. */
	_getCustomFeature (custom, {optProgMetas}) {
		if (!custom) return null;
		const base = {key: `custom__${custom.id}`, customId: custom.id, level: null, isCustom: true};
		if (custom.featUid) {
			const feat = this._parent.getFeatByUid(custom.featUid);
			return feat
				? {...base, name: feat.name, origin: this.constructor.CATEGORY_FEAT, entity: feat, isFeat: true}
				: {...base, ...this._getMissingFeature(custom.featUid), origin: this.constructor.CATEGORY_FEAT};
		}
		if (custom.optFeatureUid) {
			const of = this._parent.getOptionalfeatureByUid(custom.optFeatureUid);
			return of
				? {...base, name: of.name, origin: this._getOptionalFeatureCategory({of, optProgMetas}), entity: of}
				: {...base, ...this._getMissingFeature(custom.optFeatureUid), origin: this.constructor.CATEGORY_OTHER};
		}
		const name = custom.name?.trim() || "Custom Feature";
		return {...base, name, origin: custom.category?.trim() || this.constructor.CATEGORY_OTHER, entity: {name, entries: CharBuilderUtil.getEntriesFromText(custom.text)}};
	}

	_getMissingFeature (uid) {
		const name = CharBuilderUtil.getNameFromUid(uid);
		return {name, entity: {name, entries: [`{@i ${CharBuilderUtil.TITLE_NOT_LOADED}}`]}};
	}

	/** Use the class progression which grants the option (e.g. "Warlock: Eldritch Invocations"), if available. */
	_getOptionalFeatureCategory ({of, optProgMetas}) {
		const types = of.featureType || [];
		const match = optProgMetas.find(({prog}) => (prog.featureType || []).some(ft => types.includes(ft)));
		if (match) return `${match.meta.cls.name}: ${match.prog.name}`;
		return types.length ? Parser.optFeatureTypeToFull(types[0]) : "Class Option";
	}

	getChosenSpells (cls) {
		const uids = this._parent.state.spells[this.getSpellClassKey(cls)] || [];
		return uids.map(uid => this._parent.getSpellByUid(uid)).filter(Boolean);
	}

	/** @return {?Set<string>} Excludes cantrips; `null` if the class does not prepare spells after a Long Rest. */
	getPreparedSpellUids (cls, prepareMode) {
		if (!prepareMode) return null;
		const uidsChosen = this.getChosenSpells(cls).filter(sp => sp.level > 0).map(sp => this._parent.constructor.getUid(sp));
		if (prepareMode !== CharBuilderUtil.PREPARE_MODE_SPELLBOOK) return new Set(uidsChosen);
		const uidsBook = new Set(uidsChosen);
		return new Set((this._parent.state.spellsPrepared[this.getSpellClassKey(cls)] || []).filter(uid => uidsBook.has(uid)));
	}

	/** Set prepared spells (or, for e.g. Clerics, chosen spells), maintaining cantrips. */
	doSetPreparedSpellUids (cls, prepareMode, uids) {
		const key = this.getSpellClassKey(cls);
		if (prepareMode === CharBuilderUtil.PREPARE_MODE_SPELLBOOK) return this._parent.setStateObjKey("spellsPrepared", key, [...uids]);
		// Maintain spells which are not loaded, e.g. homebrew
		const uidsKept = (this._parent.state.spells[key] || []).filter(uid => (this._parent.getSpellByUid(uid)?.level ?? 0) === 0);
		this._parent.setStateObjKey("spells", key, [...uidsKept, ...uids]);
	}

	// endregion

	/* -------------------------------------------- */

	// region Full summary

	/** Get the names of the character's content which is not loaded, e.g. homebrew which has been removed. */
	_getNamesNotLoaded () {
		const st = this._parent.state;
		const getMissing = (uids, fnGet) => uids.filter(uid => uid && !fnGet(uid)).map(uid => CharBuilderUtil.getNameFromUid(uid));

		return [
			...st.classes
				.filter(it => it.classHash)
				.flatMap(({classHash, scKey}) => {
					const cls = this._parent.getClassByHash(classHash);
					if (!cls) return [CharBuilderUtil.getNameFromHash(classHash)];
					return getMissing([scKey], uid => this._parent.getSubclassByKey(cls, uid));
				}),
			...this._parent.statGenUi.getNamesNotLoaded(),
			...getMissing(
				[...Object.values(st.optFeatures).flat(), ...st.featuresCustom.map(it => it?.optFeatureUid)],
				uid => this._parent.getOptionalfeatureByUid(uid),
			),
			...getMissing([...Object.values(st.featChoices).flat(), ...st.featuresCustom.map(it => it?.featUid)], uid => this._parent.getFeatByUid(uid)),
			...getMissing(Object.values(st.spells).flat(), uid => this._parent.getSpellByUid(uid)),
			...getMissing(st.customItems.map(it => it.isHomebrew ? null : it.uid), uid => this._parent.getItemByUid(uid)),
		].unique();
	}

	/** Features added as text by the user are ignored, as any bonuses can be entered on the sheet. */
	_getPassives ({features, metas}) {
		return CharBuilderFeaturePassives.getPassives({
			features: features.filter(({origin, entity}) => origin !== "Species" && origin !== "Background" && entity.source),
			metas,
		});
	}

	_getUnarmoredDefenses ({passives, race, itemsActive, effectsActive}) {
		const out = [
			...effectsActive.filter(eff => eff.acBase).map(eff => ({name: eff.name, base: eff.acBase})),
			...passives.unarmoredDefenses,
		];

		// E.g. Robe of the Archmagi
		itemsActive.forEach(item => {
			const {acBaseText} = CharBuilderItemEffects.getMeta(item);
			const meta = acBaseText ? this.constructor._getNaturalArmorFromText({name: item.name, text: acBaseText}) : null;
			if (meta) out.push(meta);
		});

		this._getRaceTraits(race).forEach(({name, entity}) => {
			const meta = this.constructor._getNaturalArmorFromText({name, text: CharBuilderUtil.getEntriesText(entity.entries)});
			if (meta) out.push(meta);
		});

		return out;
	}

	/**
	 * Parse e.g. "your base AC is 13 + your Dexterity modifier", "a base AC of 17 (your Dexterity modifier doesn't affect
	 * this number)".
	 */
	static _getNaturalArmorFromText ({name, text}) {
		const mFlat = /base (?:AC|Armor Class) of (\d+) \(your Dexterity modifier doesn't affect/i.exec(text);
		if (mFlat) return {name, base: Number(mFlat[1]), isDex: false};

		return CharBuilderFeaturePassives.getUnarmoredDefense({name, text});
	}

	/** E.g. a Warforged's Integrated Protection */
	_getRaceAcBonus (race) {
		return this._getRaceTraits(race)
			.filter(({name}) => /^(?:natural armor|integrated protection)$/i.test(name.trim()))
			.map(({entity}) => {
				const m = /\+(\d+) bonus to (?:your )?(?:AC|Armor Class)/i.exec(CharBuilderUtil.getEntriesText(entity.entries));
				return m ? Number(m[1]) : 0;
			})
			.sum();
	}

	/** E.g. a Tortle */
	_isRaceNoArmor (race) {
		return this._getRaceTraits(race)
			.some(({entity}) => /can't wear light, medium, or heavy armor|gain no benefit from wearing armor/i.test(CharBuilderUtil.getEntriesText(entity.entries)));
	}

	/** E.g. Dwarven Toughness */
	_getRaceHpPerLevel (race) {
		return this._getRaceTraits(race)
			.map(({entity}) => {
				const m = /hit point maximum increases by (\d+),? and it increases by (\d+) (?:again )?(?:every time|whenever) you gain a level\b/i.exec(CharBuilderUtil.getEntriesText(entity.entries));
				return m && m[1] === m[2] ? Number(m[1]) : 0;
			})
			.sum();
	}

	/** Sort by level within each category, maintaining category order. */
	static _getFeaturesSorted (features) {
		const ixByOrigin = {};
		features.forEach((f, ix) => { if (ixByOrigin[f.origin] == null) ixByOrigin[f.origin] = ix; });
		return features
			.map((f, ix) => ({f, ix}))
			.sort((a, b) => SortUtil.ascSort(ixByOrigin[a.f.origin], ixByOrigin[b.f.origin])
				|| SortUtil.ascSort(a.f.level ?? Number.MAX_SAFE_INTEGER, b.f.level ?? Number.MAX_SAFE_INTEGER)
				|| SortUtil.ascSort(a.ix, b.ix))
			.map(({f}) => f);
	}

	/** Get bonuses from features, e.g. a Monk's Unarmored Movement, excluding those which do not apply to the armor worn. */
	static _getApplicablePassives (passives, {acMeta}) {
		const armorType = {
			[Parser.ITM_TYP_ABV__LIGHT_ARMOR]: "light",
			[Parser.ITM_TYP_ABV__MEDIUM_ARMOR]: "medium",
			[Parser.ITM_TYP_ABV__HEAVY_ARMOR]: "heavy",
		}[acMeta.armor ? CharBuilderUtil.getItemTypeAbv(acMeta.armor) : null];
		return passives.filter(it => !it.armorBlocked.includes(armorType) && !(it.isNoShield && acMeta.shield));
	}

	/** Heavy armor without the required Strength, except for e.g. dwarves. */
	static _getArmorSpeedPenalty ({race, acMeta, scores}) {
		if (!acMeta.armor || CharBuilderUtil.getItemTypeAbv(acMeta.armor) !== Parser.ITM_TYP_ABV__HEAVY_ARMOR) return 0;
		const strReq = Number(acMeta.armor.strength) || 0;
		if (!strReq || (scores.str || 0) >= strReq) return 0;
		return /speed is not reduced by wearing heavy armor/i.test(CharBuilderUtil.getEntriesText(race?.entries)) ? 0 : 10;
	}

	/** This feature is nested within the subclass's first feature. */
	static _getDraconicResilience (features) {
		return features
			.filter(({isSubclass}) => isSubclass)
			.map(({entity}) => CharBuilderUtil.findEntryByName(entity, "draconic resilience"))
			.find(Boolean) || null;
	}

	/** E.g. a Draconic Sorcerer's +1 per level */
	static _getClassHpBonus (metas) {
		return metas
			.map(meta => this._getDraconicResilience(CharBuilderUtil.getFeatures(meta)) ? meta.level : 0)
			.sum();
	}

	/** Species entries which are displayed elsewhere on the sheet. */
	static _RACE_ENTRY_NAMES_IGNORED = new Set([
		"age",
		"alignment",
		"size",
		"speed",
		"languages",
		"ability score increase",
		"creature type",
	]);

	_getRaceTraits (race) {
		if (!race?.entries) return [];
		return race.entries
			.filter(it => it && typeof it === "object" && it.name && it.type === "entries")
			.filter(it => !this.constructor._RACE_ENTRY_NAMES_IGNORED.has(`${it.name}`.toLowerCase().trim()))
			.map(it => ({name: it.name, entity: it}));
	}

	_getBackgroundFeatures (bg) {
		if (!bg?.entries) return [];
		return bg.entries
			.filter(it => it && typeof it === "object" && it.name && (it.data?.isFeature || /^feature:/i.test(it.name)))
			.map(it => ({name: it.name.replace(/^feature:\s*/i, ""), entity: it}));
	}

	_getHpMeta ({hpMax, metas}) {
		const st = this._parent.state;
		const currentRaw = st.hpCurrent == null || st.hpCurrent === "" ? NaN : Number(st.hpCurrent);
		const current = isNaN(currentRaw) ? hpMax : Math.max(0, Math.min(hpMax, currentRaw));
		const hitDicePools = CharBuilderUtil.getHitDicePools(metas)
			.map(({faces, total}) => {
				const spent = Math.max(0, Math.min(total, Number(st.hitDiceSpent[faces]) || 0));
				return {faces, total, spent, remaining: total - spent};
			});
		return {
			max: hpMax,
			current,
			temp: Math.max(0, Number(st.hpTemp) || 0),
			hitDice: CharBuilderUtil.getHitDiceSummary(metas),
			hitDicePools,
		};
	}

	/**
	 * Get granted spells available at the character's level. Limited-use spells have `useKey`, `usesMax`, and `usesRecharge`.
	 * @return {Array<{key: string, label: string, name: string, prefix: string, cls: ?object, ability: ?string, dc: ?number, attack: ?number, spells: Array<{sp: object, usage: string, type: string, recharge: ?string, uses: ?string, useKey: ?string, usesMax: ?number, usesRecharge: ?string}>}>}
	 */
	_getGrantedSpellsSummary ({level, pb, mods, itemsActive}) {
		return this.grantedSpells.getSources()
			.map(src => {
				const {ability, grants, block} = this.grantedSpells.getResolved(src, {level});
				// E.g. "You can also cast the spell using any spell slots you have"
				const isSlotsUsable = /\bspell slots?\b/i.test(CharBuilderUtil.getEntriesText(src.ent.entries));
				// "You can cast the spells from this feature while you're in a Wild Shape form"
				const isCastableInForm = src.ent.shortName === "Moon" && src.ent.source === Parser.SRC_XPHB;
				const spells = grants
					.filter(grant => grant.isAvailable)
					.flatMap(grant => {
						const usage = CharBuilderGrantedSpells.getUsageText({...grant, pb});
						const usesMeta = this.constructor._getGrantUsesMeta({grant, pb});
						return grant.spells.map(sp => ({
							sp,
							usage,
							type: grant.type,
							recharge: grant.recharge,
							uses: grant.uses,
							useKey: usesMeta ? `spell__${src.key}__${grant.key}${usesMeta.isEach ? `__${this._parent.constructor.getUid(sp)}` : ""}` : null,
							usesMax: usesMeta?.max ?? null,
							usesRecharge: usesMeta?.recharge ?? null,
							isCastableInForm,
							isSlots: grant.type !== "innate" || (!!usesMeta && isSlotsUsable),
							// E.g. a Monk's 2 ki
							cost: grant.recharge === "resource" ? Number(grant.uses) || 1 : null,
							resourceName: grant.recharge === "resource" ? block?.resourceName || null : null,
						}));
					})
					.sort((a, b) => SortUtil.ascSort(a.sp.level, b.sp.level) || SortUtil.ascSortLower(a.sp.name, b.sp.name));
				if (!spells.length) return null;
				const abilityMod = ability ? mods[ability] || 0 : null;
				const bonuses = CharBuilderItemEffects.getSpellBonuses(itemsActive, {className: src.cls?.name});
				return {
					key: src.key,
					label: src.label,
					name: src.name,
					prefix: src.prefix,
					cls: src.cls || null,
					ability,
					dc: ability ? CharBuilderUtil.getSpellSaveDc({pb, abilityMod}) + bonuses.dc : null,
					attack: ability ? CharBuilderUtil.getSpellAttackBonus({pb, abilityMod}) + bonuses.attack : null,
					spells,
				};
			})
			.filter(Boolean);
	}

	static _getGrantUsesMeta ({grant, pb}) {
		const recharge = grant.recharge === "daily"
			? CharBuilderResources.RECHARGE_LONG
			: grant.recharge === "rest" ? CharBuilderResources.RECHARGE_SHORT : null;
		if (!recharge) return null;
		const uses = grant.uses || "1";
		const isEach = uses.endsWith("e");
		const max = uses.startsWith("pb") ? pb : Number(uses.replace(/e$/, ""));
		if (!max || isNaN(max)) return null;
		return {max, isEach, recharge};
	}

	/** Convert choices (e.g. a Tiefling's `{choose: {from: [...]}}`) to text, for display by `Parser`. */
	static _getImmResDisplayable (values) {
		if (!values?.length) return null;
		return values.map(it => {
			if (!it?.choose?.from?.length) return it;
			const cnt = it.choose.count || 1;
			return {special: `${cnt === 1 ? "one" : cnt} of ${it.choose.from.joinConjunct(", ", " or ")} (your choice)`};
		});
	}

	static _SIZE_TO_CARRY_MULT = {T: 0.5, S: 1, M: 1, L: 2, H: 4, G: 8};
	static _COINS_PER_LB = 50;

	/** @return {{weight: number, weightCoins: number, capacity: number, mode: string, status: ?string, speedPenalty: number, speedMax: ?number, isRollsPenalized: boolean}} */
	_getEncumbrance ({inventory, scoreStr, size, race, features, effectsActive}) {
		const mode = this._parent.state.encumbranceMode || "standard";

		const weightCoins = Object.values(inventory.currency).sum() / this.constructor._COINS_PER_LB;
		const weight = inventory.entries.map(it => (it.weight || 0) * (it.quantity || 0)).sum() + weightCoins;

		// E.g. a Goliath's Powerful Build
		const isLarger = this._getRaceTraits(race).some(({entity}) => /\bcount as one size larger when determining your carrying capacity\b/i.test(CharBuilderUtil.getEntriesText(entity.entries)));
		const sizes = Object.keys(this.constructor._SIZE_TO_CARRY_MULT);
		const sizeEffective = effectsActive.find(eff => eff.size)?.size || size;
		const ixSize = Math.min(sizes.length - 1, Math.max(0, sizes.includes(sizeEffective) ? sizes.indexOf(sizeEffective) : sizes.indexOf("M")) + (isLarger ? 1 : 0));
		// Totem Warrior's Aspect of the Bear
		const isDoubled = features.some(f => f.name === "Bear" && /\bcarrying capacity\b[^.]*\bis doubled\b/i.test(CharBuilderUtil.getEntriesText(f.entity.entries)));
		const mult = this.constructor._SIZE_TO_CARRY_MULT[sizes[ixSize]] * (isDoubled ? 2 : 1);
		const capacity = scoreStr * 15 * mult;

		const out = {weight, weightCoins, capacity, mode, status: null, speedPenalty: 0, speedMax: null, isRollsPenalized: false};
		if (mode === "off" || !scoreStr) return out;
		if (weight > capacity) return {...out, status: "Over carrying capacity", speedMax: 5, isRollsPenalized: mode === "variant"};
		if (mode !== "variant") return out;
		if (weight > scoreStr * 10 * mult) return {...out, status: "Heavily encumbered", speedPenalty: 20, isRollsPenalized: true};
		if (weight > scoreStr * 5 * mult) return {...out, status: "Encumbered", speedPenalty: 10};
		return out;
	}

	/** @return {{speedWalk: number, speedsOther: Array, reasons: string[]}} `reasons` for any reduced speed. */
	_getSpeeds ({passives, race, acMeta, scores, form, itemsActive, effectsActive, conditionsMeta, encumbrance}) {
		const speedsItems = CharBuilderItemEffects.getSpeedMetas(itemsActive).filter(it => !it.isActivated).map(it => it.speed);

		let speed = form
			? form.speed?.walk || 0
			: CharBuilderUtil.getSpeedWalk(race)
				+ this.constructor._getApplicablePassives(passives.speedBonuses, {acMeta}).map(it => it.bonus).sum()
				- this.constructor._getArmorSpeedPenalty({race, acMeta, scores})
				+ speedsItems.map(it => it.bonus?.["*"] || 0).sum();
		speed += effectsActive.map(eff => eff.speedBonus || 0).sum() + (this._parent.state.speedBonus || 0);
		if (!form) speed = Math.max(speed, ...speedsItems.map(it => it.static?.walk || 0));

		const mult = effectsActive.reduce((out, eff) => out * (eff.speedMult || 1), 1) * (conditionsMeta?.isSpeedHalved ? 0.5 : 1);
		const penalty = (conditionsMeta?.speedPenalty || 0) + (encumbrance?.speedPenalty || 0);
		const zeroReasons = [...(conditionsMeta?.speedZeroReasons || []), ...effectsActive.filter(eff => eff.isSpeedZero).map(eff => eff.name)];
		const fnGetFinal = num => {
			if (zeroReasons.length) return 0;
			return Math.max(0, Math.min(Math.floor(num * mult) - penalty, encumbrance?.speedMax ?? Infinity));
		};

		const speedWalk = fnGetFinal(speed);
		const speedsExtra = [
			...(form ? [] : speedsItems.flatMap(it => [it.static, it.equal])),
			...(form ? [] : this.constructor._getApplicablePassives(passives.speeds, {acMeta}).map(it => it.speed)),
			...effectsActive.map(eff => eff.speeds),
		];
		return {
			speedWalk,
			speedsOther: zeroReasons.length ? [] : CharBuilderUtil.getSpeedsOther(form ? {speed: form.speed} : race, {speedWalk, speedsExtra, fnGetFinal}),
			reasons: [
				...zeroReasons,
				conditionsMeta?.isSpeedHalved || conditionsMeta?.speedPenalty ? "Exhaustion" : null,
				encumbrance?.speedPenalty || encumbrance?.speedMax != null ? encumbrance.status : null,
				...effectsActive.filter(eff => eff.speedMult && eff.speedMult < 1).map(eff => eff.name),
			].filter(Boolean),
		};
	}

	/** Features which always modify some rolls. `isOne` features only do so in 2024. */
	static _FEATURE_ROLL_MODS = [
		{name: "danger sense", rolls: ["save:dex"]},
		{name: "war caster", rolls: ["save:concentration"]},
		{name: "eldritch mind", rolls: ["save:concentration"]},
		{name: "feral instinct", rolls: ["initiative"]},
		{name: "remarkable athlete", isOne: true, rolls: ["initiative", "skill:athletics"]},
		{name: "assassinate", isOne: true, rolls: ["initiative"]},
		{name: "gnomish cunning", isOne: true, rolls: ["save:int", "save:wis", "save:cha"]},
	];

	_getRollMods ({features, itemsEquipped, untrained, encumbrance, effectsActive, conditions, exhaustion, isRules2024, mods, form}) {
		const rollMods = new CharBuilderRollMods();

		// Include nested features, e.g. a 2024 Champion's Remarkable Athlete
		const featuresByEdition = [features, features.filter(f => CharBuilderGrantedSpells.getEdition(f.entity) === "one")].map(it => CharBuilderAttacks.getFeatureNames(it));
		this.constructor._FEATURE_ROLL_MODS.forEach(({name, isOne, rolls}) => {
			if (featuresByEdition[isOne ? 1 : 0].has(name)) rollMods.add({type: "adv", rolls, reason: name.toTitleCase()});
		});

		const armorNoisy = itemsEquipped.find(it => CharBuilderUtil.isArmor(it) && it.stealth);
		if (armorNoisy && !form) rollMods.add({type: "dis", rolls: ["skill:stealth"], reason: armorNoisy.name});

		if (untrained.length && !form) rollMods.add({type: "dis", rolls: ["check:str", "check:dex", "save:str", "save:dex", "attack:str", "attack:dex"], reason: `Not trained with ${untrained.join(" or ")}`});
		if (encumbrance?.isRollsPenalized) rollMods.add({type: "dis", rolls: ["check:str", "check:dex", "check:con", "attack:str", "attack:dex", "attack:con", "save:str", "save:dex", "save:con"], reason: encumbrance.status});

		effectsActive.forEach(eff => (eff.rolls || []).forEach(({type, rolls, value}) => rollMods.add({type, rolls, value, reason: eff.name})));
		// 2024 Circle of the Moon
		if (form && features.some(f => f.name === "Improved Circle Forms") && mods.wis) rollMods.add({type: "bonus", rolls: ["save:con"], value: mods.wis, reason: "Increased Toughness"});

		const conditionsMeta = rollMods.addConditions({conditions, exhaustion, isRules2024});
		return {rollMods, conditionsMeta};
	}

	/** @return {string[]} E.g. `["heavy armor"]` */
	static _getUntrained ({itemsEquipped, armorNorm}) {
		const has = kind => armorNorm.has(kind) || armorNorm.has(`${kind}s`) || armorNorm.has(`${kind} armor`) || armorNorm.has("all armor");
		return itemsEquipped
			.map(it => {
				switch (CharBuilderUtil.getItemTypeAbv(it)) {
					case Parser.ITM_TYP_ABV__LIGHT_ARMOR: return has("light") ? null : "light armor";
					case Parser.ITM_TYP_ABV__MEDIUM_ARMOR: return has("medium") ? null : "medium armor";
					case Parser.ITM_TYP_ABV__HEAVY_ARMOR: return has("heavy") ? null : "heavy armor";
					case Parser.ITM_TYP_ABV__SHIELD: return has("shield") ? null : "shields";
					default: return null;
				}
			})
			.filter(Boolean)
			.unique();
	}

	/** @param [isIgnoreEffects] If temporary effects (e.g. Rage, conditions, Wild Shape) should be ignored, e.g. for export. */
	getSummary ({isIgnoreEffects = false} = {}) {
		const st = this._parent.state;
		const metas = this._parent.getClassMetas();
		const race = this._parent.race;
		const background = this._parent.background;

		const totalLevel = CharBuilderUtil.getTotalLevel(metas);
		const isRules2024 = !!metas.length && metas.every(({cls}) => cls.edition === "one");

		// region Items
		const inventory = this.getInventory();
		inventory.entries.forEach(it => {
			const isMagicLost = CharBuilderItemEffects.isAttunementNeeded(it.item) && !it.isAttuned;
			it.itemEffective = isMagicLost ? CharBuilderItemEffects.getWithoutMagic(it.item) : it.item;
		});
		const entriesEquipped = inventory.entries.filter(it => it.item && it.isEquipped && it.quantity > 0);
		const itemsEquipped = entriesEquipped.map(it => it.itemEffective);
		const itemsActive = this._getItemsActive(inventory);
		// endregion

		const pb = CharBuilderUtil.getProficiencyBonus(totalLevel) + CharBuilderItemEffects.getProficiencyBonus(itemsActive);
		const scoresBase = this._parent.getAbilityScores();
		const scoresOwn = CharBuilderItemEffects.getAbilityScores({scores: scoresBase, items: itemsActive});
		// Forms replace physical ability scores
		const form = isIgnoreEffects || !st.wildShape?.uid ? null : st.wildShape;
		const scores = form ? {...scoresOwn, str: form.str, dex: form.dex, con: form.con} : scoresOwn;
		const mods = Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: CharBuilderUtil.getAbilityMod(scores[ab])}));

		const profs = this.getProficiencies();
		CharBuilderItemEffects.getWeaponProficiencies(itemsActive).forEach(it => profs.weaponsNorm.add(it));

		const allFeatures = metas.flatMap(meta => CharBuilderUtil.getFeatures(meta).map(f => ({...f, cls: meta.cls, sc: meta.sc})));
		const hasFeature = name => allFeatures.some(({entity}) => (entity.name || "").toLowerCase() === name);
		const isJackOfAllTrades = hasFeature("jack of all trades");
		// 2014 Champion; the 2024 version grants advantage instead
		const isRemarkableAthlete = allFeatures.some(({entity, cls}) => cls.edition !== "one" && (entity.name || "").toLowerCase() === "remarkable athlete");
		// The 2024 version only applies to skill checks
		const isJackOfAllTradesAnyCheck = allFeatures.some(({entity, cls}) => cls.edition !== "one" && (entity.name || "").toLowerCase() === "jack of all trades");
		/** E.g. from Jack of All Trades */
		const getNonProfCheckBonus = (ab, {isSkill = true} = {}) => Math.max(
			(isSkill ? isJackOfAllTrades : isJackOfAllTradesAnyCheck) ? Math.floor(pb / 2) : 0,
			isRemarkableAthlete && ["str", "dex", "con"].includes(ab) ? Math.ceil(pb / 2) : 0,
		);

		// region Features
		const featuresBase = [
			...allFeatures
				.filter(({entity, sc}) => !entity.gainSubclassFeature || !sc)
				.map(({level, entity, isSubclass, cls, sc}) => ({
					name: entity._displayName || entity.name,
					origin: isSubclass ? `${cls.name} (${sc.shortName || sc.name})` : cls.name,
					level,
					entity,
				})),
			...metas.flatMap(meta => {
				return this.getOptFeatureMetas(meta)
					.flatMap(({prog, picks}) => {
						return picks
							.map(uid => this._parent.getOptionalfeatureByUid(uid))
							.filter(Boolean)
							.map(of => ({name: of.name, origin: `${meta.cls.name}: ${prog.name}`, level: null, entity: of}));
					});
			}),
			// Options chosen within features, e.g. "Protector" for a 2024 Cleric's Divine Order
			...metas.flatMap(meta => {
				return this.getFeatureOptionMetas(meta)
					.flatMap(({chosen, isSubclass, level}) => chosen.map(ent => ({
						name: ent.name,
						origin: isSubclass && meta.sc ? `${meta.cls.name} (${meta.sc.shortName || meta.sc.name})` : meta.cls.name,
						level,
						entity: ent,
					})));
			}),
			...this._getRaceTraits(race).map(({name, entity}) => ({name, origin: "Species", level: null, entity})),
			...this._getBackgroundFeatures(background).map(({name, entity}) => ({name, origin: "Background", level: null, entity})),
			...this.getFeats()
				.filter(({customId}) => !customId)
				.map(({feat, category}) => ({name: CharBuilderUtil.getEntityDisplayName(feat), keyName: feat.name, origin: category || this.constructor.CATEGORY_FEAT, level: null, entity: feat, isFeat: true})),
		];
		const optProgMetas = metas.flatMap(meta => CharBuilderUtil.getOptionalFeatureProgressions(meta).map(prog => ({meta, prog})));
		const featuresRemoved = st.featuresRemoved;
		const features = this.constructor._getFeaturesSorted([
			...featuresBase
				.map(f => ({...f, key: this.constructor.getFeatureKey(f)}))
				.filter(f => !featuresRemoved[f.key]),
			...st.featuresCustom
				.map(custom => this._getCustomFeature(custom, {optProgMetas}))
				.filter(Boolean),
		]);
		const featureNames = CharBuilderAttacks.getFeatureNames(features);
		const passives = this._getPassives({features, metas});
		// Use features, to account for feats added/removed on the character sheet
		const feats = features.filter(f => f.isFeat).map(f => f.entity);
		const featNamesLower = new Set(feats.map(feat => feat.name.toLowerCase()));
		// Fighting styles may be optional features (2014) or feats (2024)
		const hasFightingStyle = nameStyle => features.some(({name, entity}) => name === nameStyle && (entity?.featureType || entity?.category?.startsWith("FS")));
		// endregion

		// region Limited uses and effects
		const size = (Parser.SIZE_ABV_TO_FULL[st.size] ? st.size : null) || race?.size?.[0] || null;
		const conditions = st.conditions.filter(it => Parser.CONDITIONS.includes(it));
		const exhaustion = Math.max(0, Math.min(6, Number(st.exhaustion) || 0));
		const concentration = st.concentration?.name ? st.concentration : null;

		const resources = CharBuilderResources.getResources({
			metas,
			features,
			mods,
			pb,
			usesSpent: st.usesSpent,
			usesRestsLeft: st.usesRestsLeft,
			itemEntries: inventory.entries,
			counters: st.counters,
		});
		const spellMetas = metas.map(meta => ({meta, spellMeta: CharBuilderUtil.getClassSpellcastingMeta({...meta, abilityMods: mods})}));
		const effects = CharBuilderEffects.getEffects({
			metas,
			features,
			race,
			mods,
			pb,
			resources,
			itemsEquipped,
			itemsActive,
			effectsActive: isIgnoreEffects ? null : st.effectsActive,
			isRules2024,
			spellAbility: spellMetas.find(({spellMeta}) => spellMeta?.ability)?.spellMeta.ability || "wis",
		});
		const effectsActive = effects.filter(eff => eff.isActive && !eff.blockedBy);
		// War Magic Wizard
		if (concentration && !isIgnoreEffects && featureNames.has("durable magic")) effectsActive.push({name: "Durable Magic", acBonus: 2, rolls: [{type: "bonus", rolls: ["save"], value: 2}]});

		const untrained = this.constructor._getUntrained({itemsEquipped, armorNorm: profs.armorNorm});
		const encumbrance = this._getEncumbrance({inventory, scoreStr: scoresOwn.str || 0, size, race, features, effectsActive});
		const {rollMods, conditionsMeta} = this._getRollMods({
			features,
			itemsEquipped,
			untrained,
			encumbrance: form ? null : encumbrance,
			effectsActive,
			conditions: isIgnoreEffects ? [] : conditions,
			exhaustion: isIgnoreEffects ? 0 : exhaustion,
			isRules2024,
			mods,
			form,
		});
		// endregion

		// region Abilities/saves/skills
		const bonusChecks = CharBuilderItemEffects.getCheckBonus(itemsActive);
		const abilities = Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: {score: scores[ab] || 0, scoreBase: scoresBase[ab] || 0, mod: mods[ab], check: mods[ab] + bonusChecks}}));
		// Aura of Protection includes the Paladin while conscious
		const bonusSaveAura = hasFeature("aura of protection") && !conditionsMeta.isIncapacitated ? Math.max(1, mods.cha) : 0;
		const saves = Parser.ABIL_ABVS.mergeMap(ab => {
			const isProficient = profs.saves.has(ab);
			// Use the form's own save, if better
			const bonus = Math.max(mods[ab] + (isProficient ? pb : 0), form?.saves?.[ab] ?? -Infinity);
			return {[ab]: {isProficient, bonus: bonus + bonusSaveAura + CharBuilderItemEffects.getSaveBonus(itemsActive, ["save", `save:${ab}`])}};
		});
		const deathSave = {bonus: CharBuilderItemEffects.getSaveBonus(itemsActive, ["save", "save:death"])};
		const concentrationSave = {bonus: saves.con.bonus + CharBuilderItemEffects.getSaveBonus(itemsActive, ["save:concentration"])};
		const skills = Object.entries(Parser.SKILL_TO_ATB_ABV)
			.sort(([a], [b]) => SortUtil.ascSortLower(a, b))
			.mergeMap(([skill, ab]) => {
				const isProficient = profs.skills.has(skill);
				const isExpertise = isProficient && profs.expertise.has(skill);
				const profMult = isExpertise ? 2 : isProficient ? 1 : 0;
				const profBonus = profMult ? pb * profMult : getNonProfCheckBonus(ab);
				const bonus = Math.max(mods[ab] + profBonus, form?.skills?.[skill] ?? -Infinity);
				return {[skill]: {ability: ab, isProficient, isExpertise, bonus: bonus + bonusChecks}};
			});
		// 2024 Alert adds proficiency to initiative, in place of e.g. Jack of All Trades
		const alert = feats.find(feat => feat.name.toLowerCase() === "alert");
		const isAlertPb = alert && alert.source !== Parser.SRC_PHB;
		let initiativeBonus = mods.dex + bonusChecks + (isAlertPb ? pb : getNonProfCheckBonus("dex", {isSkill: false})) + (st.initiativeBonus || 0);
		if (alert && !isAlertPb) initiativeBonus += 5;

		// Advantage/disadvantage modifies passive checks by 5, as does 2014 Observant
		const bonusPassive = feats.some(feat => feat.name.toLowerCase() === "observant" && feat.source === Parser.SRC_PHB) ? 5 : 0;
		const getPassive = skill => 10 + skills[skill].bonus + 5 * rollMods.get(["d20", "check", `check:${skills[skill].ability}`, `skill:${skill}`]).mode;
		// endregion

		// region Spellcasting
		const slots = CharBuilderUtil.getSpellSlots(metas);
		const spellcasting = spellMetas
			.map(({meta, spellMeta}) => {
				// The ability may not have been chosen, e.g. for a Spellcaster Sidekick
				if (!spellMeta?.ability) return null;
				const abilityMod = mods[spellMeta.ability] || 0;
				const bonuses = CharBuilderItemEffects.getSpellBonuses(itemsActive, {className: meta.cls.name});
				const bonusDcEffects = effectsActive.map(eff => eff.spellDcBonus?.className === meta.cls.name ? eff.spellDcBonus.bonus : 0).sum();
				return {
					cls: meta.cls,
					sc: meta.sc,
					level: meta.level,
					...spellMeta,
					dc: CharBuilderUtil.getSpellSaveDc({pb, abilityMod}) + bonuses.dc + bonusDcEffects,
					attack: CharBuilderUtil.getSpellAttackBonus({pb, abilityMod}) + bonuses.attack,
					spells: this.getChosenSpells(meta.cls).sort((a, b) => SortUtil.ascSort(a.level, b.level) || SortUtil.ascSortLower(a.name, b.name)),
					uidsPrepared: this.getPreparedSpellUids(meta.cls, spellMeta.prepareMode),
				};
			})
			.filter(Boolean);
		const grantedSpells = this._getGrantedSpellsSummary({level: totalLevel, pb, mods, itemsActive});
		const grantedUses = Object.values(
			grantedSpells
				.flatMap(gs => gs.spells)
				.filter(it => it.useKey)
				.mergeMap(it => ({[it.useKey]: {key: it.useKey, max: it.usesMax, recharge: it.usesRecharge, spent: Math.max(0, Math.min(it.usesMax, Number(st.usesSpent[it.useKey]) || 0))}})),
		);
		const castingBlockedBy = [
			untrained.length && !form ? `wearing ${untrained.join(" and ")} you aren't trained with` : null,
			effectsActive.find(eff => eff.isNoCasting)?.name,
			conditionsMeta.isIncapacitated ? "being incapacitated" : null,
			form && !featureNames.has("beast spells") ? "Wild Shape" : null,
		].filter(Boolean)[0] || null;
		// endregion

		// region Combat
		const hpPerLevelBonus = (st.hpPerLevelBonus || 0)
			+ (featNamesLower.has("tough") ? 2 : 0)
			+ this._getRaceHpPerLevel(race);
		const hpMaxFull = CharBuilderUtil.getMaxHp({classMetas: metas, conMod: CharBuilderUtil.getAbilityMod(scoresOwn.con), hpPerLevelBonus: 0, hpBonus: 0})
			+ hpPerLevelBonus * totalLevel
			+ this.constructor._getClassHpBonus(metas)
			+ (featNamesLower.has("boon of fortitude") ? 40 : 0)
			+ (st.hpBonus || 0)
			+ effectsActive.map(eff => eff.hpMaxBonus || 0).sum();
		const hpMax = Math.max(totalLevel ? 1 : 0, conditionsMeta.isHpMaxHalved ? Math.floor(hpMaxFull / 2) : hpMaxFull);

		const metaMonk = metas.find(meta => CharBuilderUtil.hasFeature(meta, "martial arts"));
		const monk = metaMonk
			? {
				level: metaMonk.level,
				edition: metaMonk.cls.edition === "one" ? "one" : "classic",
				dieFaces: CharBuilderResources.getClassTableValue(metaMonk.cls, /^martial arts$/i, metaMonk.level),
			}
			: null;
		const {attacks, unarmedStrike, naturalWeapons} = CharBuilderAttacks.getAll({
			features,
			names: featureNames,
			race,
			mods,
			pb,
			weaponProfs: profs.weaponsNorm,
			monk,
			weapons: entriesEquipped.filter(it => CharBuilderUtil.isWeapon(it.item)).map(it => ({item: it.itemEffective, marks: it.marks})),
			itemsEquipped,
			itemsActive,
			effectsActive,
			hasFightingStyle,
			form,
		});

		const itemsAc = isRules2024 && untrained.includes("shields") ? itemsEquipped.filter(it => !CharBuilderUtil.isShield(it)) : itemsEquipped;
		const acBonusSources = [
			{name: "Bonus", bonus: st.acBonus || 0},
			{name: "Species", bonus: this._getRaceAcBonus(race)},
			...CharBuilderItemEffects.getAcBonuses(itemsActive, {isArmor: itemsAc.some(it => CharBuilderUtil.isArmor(it)), isShield: itemsAc.some(it => CharBuilderUtil.isShield(it))}),
			...effectsActive.map(eff => ({name: eff.name, bonus: eff.acBonus || 0})),
		].filter(it => it.bonus);
		const acMinEffect = effectsActive.find(eff => eff.acMin);
		const acMin = acMinEffect ? {name: acMinEffect.name, ac: acMinEffect.acMin} : null;
		const acMeta = form
			// Equipment merges into the form
			? CharBuilderUtil.getArmorClass({
				items: [],
				abilityMods: mods,
				unarmoredDefenses: [{name: form.name, base: form.ac, isDex: false}],
				bonus: acBonusSources.filter(({name}) => name === "Bonus" || effectsActive.some(eff => eff.name === name)).map(it => it.bonus).sum(),
				bonusSources: acBonusSources.filter(({name}) => name === "Bonus" || effectsActive.some(eff => eff.name === name)),
				acMin,
			})
			: CharBuilderUtil.getArmorClass({
				items: itemsAc,
				abilityMods: mods,
				unarmoredDefenses: this._getUnarmoredDefenses({passives, race, itemsActive, effectsActive}),
				bonus: acBonusSources.map(it => it.bonus).sum(),
				bonusSources: acBonusSources,
				bonusArmored: hasFightingStyle("Defense") ? 1 : 0,
				dexMaxMedium: featNamesLower.has("medium armor master") ? 3 : null,
				isNoArmor: this._isRaceNoArmor(race),
				acMin,
			});

		const {speedWalk, speedsOther, reasons: speedReasons} = this._getSpeeds({
			passives,
			race,
			acMeta,
			scores: scoresOwn,
			form,
			itemsActive,
			effectsActive,
			conditionsMeta,
			encumbrance: isIgnoreEffects || form ? null : encumbrance,
		});
		// endregion

		const getImmRes = prop => this.constructor._getImmResDisplayable([
			...(race?.[prop] || []),
			...itemsActive.flatMap(it => it[prop] || []),
			...effectsActive.flatMap(eff => eff[prop] || []),
			...(prop === "resist" && !isIgnoreEffects && conditions.includes("petrified") ? Parser.DMG_TYPES : []),
		].unique());

		return {
			name: st.name || "",
			playerName: st.playerName || "",
			namesNotLoaded: this._getNamesNotLoaded(),
			alignment: st.alignment,
			xp: st.xp || 0,
			isDeceased: !!st.isDeceased,
			details: {
				age: st.age,
				height: st.height,
				weight: st.weight,
				eyes: st.eyes,
				hair: st.hair,
				skin: st.skin,
				faith: st.faith,
				personality: st.personality,
				ideals: st.ideals,
				bonds: st.bonds,
				flaws: st.flaws,
				appearance: st.appearance,
				backstory: st.backstory,
				allies: st.allies,
				notes: st.notes,
			},

			classes: metas.map(({cls, sc, level}) => ({cls, sc, level})),
			totalLevel,
			isRules2024,
			pb,
			race,
			background,
			size,

			abilities,
			saves,
			deathSave,
			concentrationSave,
			skills,
			passivePerception: getPassive("perception") + bonusPassive,
			passiveInvestigation: getPassive("investigation") + bonusPassive,
			passiveInsight: getPassive("insight"),
			isJackOfAllTrades,
			rollMods,

			hp: this._getHpMeta({hpMax, metas}),
			ac: acMeta,
			initiative: initiativeBonus,
			speedWalk,
			speedsOther,
			speedReasons,
			speedText: CharBuilderUtil.getSpeedText({speedWalk, speedsOther}),
			encumbrance,
			darkvision: race?.darkvision || null,
			resist: getImmRes("resist"),
			immune: getImmRes("immune"),
			vulnerable: getImmRes("vulnerable"),
			conditionImmune: getImmRes("conditionImmune"),

			proficiencies: profs,
			features,
			spellcasting,
			grantedSpells,
			castingBlockedBy,
			slots,
			slotsSpent: Array.from({length: 9}, (_, i) => Math.max(0, Math.min(slots.slots[i] || 0, Number(st.slotsSpent[i]) || 0))),
			pactSpent: Math.max(0, Math.min(slots.pact?.count || 0, Number(st.pactSlotsSpent) || 0)),
			attacks,
			unarmedStrike,
			naturalWeapons,
			weaponMarks: CharBuilderAttacks.getWeaponMarks(featureNames),
			inventory,
			attunement: {count: inventory.entries.filter(it => it.isAttuned && it.quantity > 0).length, max: CharBuilderItemEffects.getAttunementMax(features)},
			resources,
			effects,
			grantedUses,

			play: {
				isInspired: !!st.isInspired,
				exhaustion,
				conditions,
				concentration,
				concentrationDcs: concentration ? st.concentrationDcs : [],
				form,
				isIncapacitated: conditionsMeta.isIncapacitated,
				deathSaveSuccesses: Math.max(0, Math.min(3, Number(st.deathSaveSuccesses) || 0)),
				deathSaveFailures: Math.max(0, Math.min(3, Number(st.deathSaveFailures) || 0)),
			},
		};
	}

	// endregion
}
