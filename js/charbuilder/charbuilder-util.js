/**
 * Pure(-ish) helpers used by the Character Builder. These operate on plain 5etools data entities (classes, subclasses,
 * races, backgrounds, items, ...) and avoid touching the DOM, so they can be unit tested.
 */
export class CharBuilderUtil {
	static MAX_LEVEL = 20;

	/* -------------------------------------------- */

	// region Levels/proficiency

	static getTotalLevel (classMetas) {
		return (classMetas || []).map(it => it.level || 0).sum();
	}

	static getProficiencyBonus (totalLevel) {
		// Imported characters may be above the maximum level, which the builder doesn't allow
		return Parser.levelToPb(Math.max(1, Math.min(this.MAX_LEVEL, totalLevel || 0)));
	}

	static getAbilityMod (score) {
		return Parser.getAbilityModNumber(score || 0);
	}

	/** (Without the extension.) */
	static getSafeFilename (name) { return (name || "").replace(/[^-\w ]+/g, "").trim() || "character"; }

	/**
	 * Paragraphs of the user's own text, which may contain tags (e.g. `{@spell fireball}`), but no HTML, or links which run
	 * code (a character may come from someone else).
	 */
	static getEntriesFromText (text) {
		return `${text || ""}`
			.trim()
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			// (Browsers ignore control characters, e.g. tabs, within a link's "javascript:")
			.replace(/(?!\n)\p{Cc}/gu, " ")
			.replace(/((?:java|vb)script)\s*:/gi, "$1 ")
			.split(/\n+/)
			.filter(it => it.trim());
	}

	static getSignedNumber (num) {
		return num >= 0 ? `+${num}` : `${num}`;
	}

	/** The XP needed to reach a given level. */
	static getXpForLevel (level) {
		const lvl = Math.max(1, Math.min(this.MAX_LEVEL, level || 1));
		return Parser.LEVEL_XP_REQUIRED[lvl - 1];
	}

	/** The highest level an amount of XP is enough for. */
	static getLevelForXp (xp) {
		const ixNext = Parser.LEVEL_XP_REQUIRED.findIndex(it => it > (xp || 0));
		return ~ixNext ? Math.max(1, ixNext) : this.MAX_LEVEL;
	}

	/**
	 * @return {{xp: number, xpLevel: number, xpCur: number, xpNext: ?number, progress: number, isLevelUpAvailable: boolean, isBelowLevel: boolean}}
	 */
	static getXpMeta (xp, totalLevel) {
		xp = Math.max(0, xp || 0);
		const xpLevel = this.getLevelForXp(xp);
		const xpCur = this.getXpForLevel(xpLevel);
		const xpNext = xpLevel >= this.MAX_LEVEL ? null : this.getXpForLevel(xpLevel + 1);
		return {
			xp,
			xpLevel,
			xpCur,
			xpNext,
			progress: xpNext == null ? 1 : (xp - xpCur) / (xpNext - xpCur),
			isLevelUpAvailable: !!totalLevel && xpLevel > totalLevel,
			isBelowLevel: !!totalLevel && xpLevel < totalLevel,
		};
	}

	// endregion

	/* -------------------------------------------- */

	// region Class features

	/** The level at which a class grants its subclass, or `null` if it has no subclasses. */
	static getSubclassLevel (cls) {
		if (!cls?.classFeatures) return null;
		for (let i = 0; i < cls.classFeatures.length; ++i) {
			const lvlFeatures = cls.classFeatures[i] || [];
			if (lvlFeatures.some(it => it?.gainSubclassFeature)) return i + 1;
		}
		return null;
	}

	/**
	 * Get class (and subclass) features gained up to and including the given level.
	 * @return {Array<{level: number, entity: object, isSubclass: boolean, isOptional: boolean}>}
	 */
	/** The element which scrolls the page: the site's `.viewport-wrapper`, or else the document. */
	static getScrollParent (ele) {
		return ele?.closest(".viewport-wrapper") || document.scrollingElement || document.documentElement;
	}

	/** Whether characters are kept after the page is closed; not so if the browser blocks IndexedDB (e.g. some private windows). */
	static async pIsStoragePersistent () {
		await StorageUtil._initAsyncStorage();
		return !StorageUtil._fakeStorageAsync;
	}

	/**
	 * Ask the browser to keep this site's storage, so that characters are not cleared to free space or (in Safari)
	 * after a week without a visit. Firefox asks the user; other browsers decide for themselves.
	 */
	static async pRequestPersistentStorage () {
		try {
			if (!navigator.storage?.persist) return;
			if (await navigator.storage.persisted?.()) return;
			await navigator.storage.persist();
		} catch {
			// Not supported, or refused; characters are still saved, but the browser may clear them
		}
	}

	/**
	 * Ask before the page is left while a change is not yet saved. Save when the page is hidden, too, since mobile
	 * browsers may close it without asking.
	 */
	static bindLeaveGuard ({fnIsUnsaved, pFnSave}) {
		window.addEventListener("beforeunload", evt => {
			if (!fnIsUnsaved()) return;
			pFnSave();
			evt.preventDefault();
			evt.returnValue = "";
		});
		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "hidden" && fnIsUnsaved()) pFnSave();
		});
	}

	/**
	 * Optional class features (e.g. Tasha's options for 2014 classes) are only included when chosen, in
	 *  `featuresOptional` (keyed by `getOptionalFeatureKey`), or when `isAllOptional` is set.
	 */
	static getFeatures ({cls, sc, level, featuresOptional = null, isAllOptional = false}) {
		const out = [];
		if (!cls) return out;

		const push = ({level, entity, isSubclass}) => {
			const isOptional = !!entity.isClassFeatureVariant;
			const keyOptional = isOptional ? this.getOptionalFeatureKey({cls, sc, entity, isSubclass, level}) : null;
			if (isOptional && !isAllOptional && !featuresOptional?.[keyOptional]) return;
			out.push({level, entity, isSubclass, isOptional, keyOptional});
		};

		(cls.classFeatures || [])
			.slice(0, level)
			.forEach((lvlFeatures, ixLvl) => {
				(lvlFeatures || []).flatMap(ent => this._getFeaturesUnwrapped(ent)).forEach(ent => {
					push({level: ent.level || ixLvl + 1, entity: ent, isSubclass: false});
				});
			});

		if (sc) {
			(sc.subclassFeatures || [])
				.forEach(lvlFeatures => {
					(lvlFeatures || []).flatMap(ent => this._getFeaturesUnwrapped(ent)).forEach(ent => {
						if ((ent.level || 0) > level) return;
						push({level: ent.level, entity: ent, isSubclass: true});
					});
				});
		}

		return out.sort((a, b) => SortUtil.ascSort(a.level, b.level) || SortUtil.ascSort(Number(a.isSubclass), Number(b.isSubclass)));
	}

	static getOptionalFeatureKey ({cls, sc, entity, isSubclass, level}) {
		const prefix = isSubclass && sc ? `${cls.name}|${cls.source}__sc__${sc.shortName || sc.name}|${sc.source}` : `${cls.name}|${cls.source}`;
		return `${prefix}__${entity.name}|${entity.source || ""}__${level}`.toLowerCase();
	}

	/**
	 * A feature, or the features within a nameless wrapper: some subclass features load as `{type: "entries", entries:
	 *  [<the features>]}` (e.g. a 2024 Life Domain's "Blessed Healer"), which would otherwise show without a name.
	 */
	static _getFeaturesUnwrapped (ent) {
		if (!ent || typeof ent !== "object") return [];
		if (ent.name) return [ent];
		const children = (ent.entries || []).filter(it => it && typeof it === "object" && it.name);
		if (!children.length) return [];
		return children.flatMap(child => this._getFeaturesUnwrapped({...child, level: child.level ?? ent.level}));
	}

	static _isAsiFeature (ent) {
		const name = (ent?.name || "").toLowerCase();
		return name === "ability score improvement" || name.startsWith("ability score improvement ");
	}

	/** Count the number of "Ability Score Improvement" features granted by the class/subclass, up to the given level. */
	static getAsiCount ({cls, sc, level, featuresOptional}) {
		return this.getFeatures({cls, sc, level, featuresOptional})
			.filter(it => this._isAsiFeature(it.entity))
			.length;
	}

	/**
	 * Get the number of optional features (e.g. Fighting Styles, Invocations) available at a given level.
	 * Progressions are either an array indexed by level, or an object of `{"<level>": <total>}`.
	 */
	static getOptionalFeatureCount (progression, level) {
		if (progression == null) return 0;
		if (progression instanceof Array) return progression[Math.min(level, progression.length) - 1] || 0;

		let out = 0;
		Object.entries(progression)
			.map(([lvl, cnt]) => [Number(lvl), cnt])
			.sort(([a], [b]) => SortUtil.ascSort(a, b))
			.forEach(([lvl, cnt]) => { if (lvl <= level) out = cnt; });
		return out;
	}

	static getOptionalFeatureProgressions ({cls, sc, level}) {
		return [
			...(cls?.optionalfeatureProgression || []).map(it => ({...it, _isSubclass: false})),
			...(sc?.optionalfeatureProgression || []).map(it => ({...it, _isSubclass: true})),
		]
			.map(prog => ({...prog, count: this.getOptionalFeatureCount(prog.progression, level)}))
			.filter(prog => prog.count > 0);
	}

	/** Feats a class (or subclass) grants at set levels, e.g. a 2024 Fighting Style or Epic Boon feat. */
	static getFeatProgressions ({cls, sc, level}) {
		return [
			...(cls?.featProgression || []).map(it => ({...it, _isSubclass: false})),
			...(sc?.featProgression || []).map(it => ({...it, _isSubclass: true})),
		]
			.map(prog => ({...prog, count: this.getOptionalFeatureCount(prog.progression, level)}))
			.filter(prog => prog.count > 0);
	}

	/** The first level at which a progression (of optional features or feats) grants anything. */
	static getProgressionFirstLevel (progression) {
		if (progression == null) return null;
		if (progression instanceof Array) {
			const ix = progression.findIndex(it => it > 0);
			return ~ix ? ix + 1 : null;
		}
		const lvls = Object.entries(progression).filter(([, cnt]) => cnt > 0).map(([lvl]) => Number(lvl));
		return lvls.length ? Math.min(...lvls) : null;
	}

	static _FEATURE_PROPS_CHOOSABLE = new Set(["classFeature", "subclassFeature"]);

	/**
	 * Choices between class (or subclass) features, offered within a feature, e.g. a 2024 Cleric's Divine Order
	 * (Protector or Thaumaturge), or a Hunter's Prey. Choices between optional features (e.g. Fighting Styles) are
	 * handled by `getOptionalFeatureProgressions` instead.
	 * @return {Array<{feature: object, level: number, isSubclass: boolean, ixGroup: number, count: number, options: Array<object>}>}
	 */
	static getFeatureOptionGroups ({cls, sc, level, featuresOptional}) {
		const out = [];
		const seen = new Set();

		const walk = (ent, ctx) => {
			if (!ent || typeof ent !== "object") return;
			if (ent instanceof Array) return ent.forEach(it => walk(it, ctx));

			// A (resolved) feature nested within another, e.g. "Hunter's Prey" within "Hunter"
			if (ctx && ent !== ctx.feature && this._FEATURE_PROPS_CHOOSABLE.has(ent.__prop) && ent.name) {
				if ((ent.level || 0) > level) return;
				ctx = {...ctx, feature: ent, ixGroup: 0};
			}

			if (ent.type === "options") {
				const options = (ent.entries || []).filter(it => it && typeof it === "object" && this._FEATURE_PROPS_CHOOSABLE.has(it.__prop) && it.name);
				if (options.length >= 2) {
					const {feature, isSubclass} = ctx;
					const ixGroup = ctx.ixGroup++;
					const id = `${isSubclass}|${feature.name}|${feature.source}|${feature.level}|${ixGroup}`;
					if (!seen.has(id)) {
						seen.add(id);
						out.push({feature, level: feature.level || 1, isSubclass, ixGroup, count: Math.max(1, ent.count || 1), options});
					}
				}
				// Do not look for choices within the options themselves
				return;
			}

			if (ent.entries) walk(ent.entries, ctx);
			if (ent.items) walk(ent.items, ctx);
		};

		this.getFeatures({cls, sc, level, featuresOptional})
			.forEach(({entity, isSubclass}) => walk(entity.entries, {feature: entity, isSubclass, ixGroup: 0}));

		return out;
	}

	// endregion

	/* -------------------------------------------- */

	// region Hit points

	static getHitDieFaces (cls) {
		return cls?.hd?.faces || 0;
	}

	static getHitDieAverage (faces) { return Math.floor(faces / 2) + 1; }

	static HP_MODE_AVERAGE = "average";
	static HP_MODE_ROLL = "roll";
	static HP_MODE_MAX = "max";
	static HP_MODE_MIN = "min";

	static HP_MODES = [
		{mode: this.HP_MODE_AVERAGE, name: "Take Average"},
		{mode: this.HP_MODE_ROLL, name: "Roll"},
		{mode: this.HP_MODE_MAX, name: "Maximum Value"},
		{mode: this.HP_MODE_MIN, name: "Minimum Value"},
	];

	/** The hit points gained from a hit die for a new level, or `null` for the average (the default). */
	static getHitDieValue (faces, mode, {fnRandom = null} = {}) {
		switch (mode) {
			case this.HP_MODE_ROLL: return fnRandom ? fnRandom(faces) : RollerUtil.randomise(faces);
			case this.HP_MODE_MAX: return faces;
			case this.HP_MODE_MIN: return 1;
			default: return null;
		}
	}

	/**
	 * Compute max HP using the "fixed value" rules: max hit die at first level of the first class, average (rounded up)
	 * thereafter.
	 * @param classMetas Array of `{cls, level, hpByLevel?}`; the first entry is the starting class. `hpByLevel` maps a
	 *   class level to the hit points rolled (or otherwise chosen) for it, instead of the average.
	 * @param conMod Constitution modifier.
	 * @param [hpPerLevelBonus] Additional HP per level (e.g. from the Tough feat).
	 * @param [hpBonus] Flat additional HP.
	 */
	static getMaxHp ({classMetas, conMod, hpPerLevelBonus = 0, hpBonus = 0}) {
		let total = 0;
		let isFirst = true;

		(classMetas || []).forEach(({cls, level, hpByLevel}) => {
			const faces = this.getHitDieFaces(cls);
			if (!faces) return;
			for (let i = 0; i < level; ++i) {
				const fromChoice = Number(hpByLevel?.[i + 1]);
				const fromDie = isFirst
					? faces
					: (fromChoice >= 1 ? Math.min(faces, fromChoice) : this.getHitDieAverage(faces));
				isFirst = false;
				total += Math.max(1, fromDie + conMod) + hpPerLevelBonus;
			}
		});

		return total + hpBonus;
	}

	/** @return {Array<{faces: number, total: number}>} Hit dice by die size, largest first. */
	static getHitDicePools (classMetas) {
		const byFaces = {};
		(classMetas || []).forEach(({cls, level}) => {
			const faces = this.getHitDieFaces(cls);
			if (!faces) return;
			byFaces[faces] = (byFaces[faces] || 0) + level;
		});
		return Object.entries(byFaces)
			.map(([faces, total]) => ({faces: Number(faces), total}))
			.sort((a, b) => SortUtil.ascSort(b.faces, a.faces));
	}

	static getHitDiceSummary (classMetas) {
		return this.getHitDicePools(classMetas).map(({faces, total}) => `${total}d${faces}`).join(" + ");
	}

	// endregion

	/* -------------------------------------------- */

	// region Spellcasting

	static _MULTICLASS_SPELL_SLOTS = [
		[2, 0, 0, 0, 0, 0, 0, 0, 0],
		[3, 0, 0, 0, 0, 0, 0, 0, 0],
		[4, 2, 0, 0, 0, 0, 0, 0, 0],
		[4, 3, 0, 0, 0, 0, 0, 0, 0],
		[4, 3, 2, 0, 0, 0, 0, 0, 0],
		[4, 3, 3, 0, 0, 0, 0, 0, 0],
		[4, 3, 3, 1, 0, 0, 0, 0, 0],
		[4, 3, 3, 2, 0, 0, 0, 0, 0],
		[4, 3, 3, 3, 1, 0, 0, 0, 0],
		[4, 3, 3, 3, 2, 0, 0, 0, 0],
		[4, 3, 3, 3, 2, 1, 0, 0, 0],
		[4, 3, 3, 3, 2, 1, 0, 0, 0],
		[4, 3, 3, 3, 2, 1, 1, 0, 0],
		[4, 3, 3, 3, 2, 1, 1, 0, 0],
		[4, 3, 3, 3, 2, 1, 1, 1, 0],
		[4, 3, 3, 3, 2, 1, 1, 1, 0],
		[4, 3, 3, 3, 2, 1, 1, 1, 1],
		[4, 3, 3, 3, 3, 1, 1, 1, 1],
		[4, 3, 3, 3, 3, 2, 1, 1, 1],
		[4, 3, 3, 3, 3, 2, 2, 1, 1],
	];

	static getCasterProgression ({cls, sc}) {
		return cls?.casterProgression || sc?.casterProgression || null;
	}

	/** E.g. "Elf (High Elf Lineage)" for the "Elf; High Elf Lineage" version of a species, or "Magic Initiate (Wizard)". */
	static getEntityDisplayName (ent) {
		if (!ent?.name) return "";
		return ent.name.replace(/^(.+?); (.+)$/, "$1 ($2)");
	}

	/** @param [spellcastingAbility] The ability chosen, for a class without a fixed one (e.g. a Spellcaster Sidekick). */
	static getSpellcastingAbility ({cls, sc, spellcastingAbility = null}) {
		return cls?.spellcastingAbility || sc?.spellcastingAbility || spellcastingAbility || null;
	}

	/** Whether a class's spellcasting ability is chosen, rather than fixed (e.g. a Spellcaster Sidekick's, by its role). */
	static isSpellcastingAbilityChosen ({cls, sc}) {
		return !!this.getCasterProgression({cls, sc}) && !cls?.spellcastingAbility && !sc?.spellcastingAbility;
	}

	static _isModernEdition (ent) {
		return ent?.edition === "one";
	}

	/** Get the "caster level" contributed by a class to the multiclass spell slot table. */
	static getCasterLevel ({cls, sc, level}) {
		const prog = this.getCasterProgression({cls, sc});
		const isModern = this._isModernEdition(cls);
		switch (prog) {
			case "full": return level;
			case "artificer": return Math.ceil(level / 2);
			case "1/2": return isModern ? Math.ceil(level / 2) : Math.floor(level / 2);
			// Both the 2014 and 2024 rules round third-caster levels down
			case "1/3": return Math.floor(level / 3);
			default: return 0;
		}
	}

	static _getClassTableSpellSlots ({cls, level}) {
		const group = (cls?.classTableGroups || []).find(it => it.rowsSpellProgression);
		if (!group) return null;
		const row = group.rowsSpellProgression[level - 1];
		if (!row) return null;
		const out = [...new Array(9)].map((_, i) => Number(row[i]) || 0);
		return out;
	}

	static _getNumberFromCell (cell) {
		if (cell == null) return 0;
		if (typeof cell === "number") return cell;
		if (typeof cell === "object" && cell.value != null) return Number(cell.value) || 0;
		const str = typeof cell === "string" ? Renderer.stripTags(cell) : `${cell}`;
		const m = /\d+/.exec(str);
		return m ? Number(m[0]) : 0;
	}

	/** Find a column in a class' table groups by (stripped, lowercase) label. */
	static _getClassTableColumnValue ({cls, level, fnMatchLabel}) {
		for (const group of (cls?.classTableGroups || [])) {
			if (!group.rows) continue;
			const ixCol = (group.colLabels || []).findIndex(lbl => fnMatchLabel(Renderer.stripTags(`${lbl}`).toLowerCase().trim()));
			if (!~ixCol) continue;
			const row = group.rows[level - 1];
			if (!row) continue;
			return this._getNumberFromCell(row[ixCol]);
		}
		return null;
	}

	static getPactMagic ({cls, level}) {
		if (cls?.casterProgression !== "pact") return null;
		const count = this._getClassTableColumnValue({cls, level, fnMatchLabel: lbl => lbl === "spell slots"});
		const slotLevel = this._getClassTableColumnValue({cls, level, fnMatchLabel: lbl => lbl === "slot level"});
		if (!count) return null;
		return {count, level: slotLevel || 1};
	}

	/**
	 * @param classMetas Array of `{cls, sc, level}`.
	 * @return {{slots: number[], pact: ?{count: number, level: number}}}
	 */
	static getSpellSlots (classMetas) {
		const out = {slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: null};

		const casters = (classMetas || [])
			.filter(meta => {
				const prog = this.getCasterProgression(meta);
				return prog && prog !== "pact";
			});

		(classMetas || [])
			.forEach(meta => {
				const pact = this.getPactMagic(meta);
				if (!pact) return;
				if (!out.pact) out.pact = pact;
				else out.pact = {count: out.pact.count + pact.count, level: Math.max(out.pact.level, pact.level)};
			});

		if (casters.length === 1) {
			const [meta] = casters;
			const fromTable = this._getClassTableSpellSlots(meta)
				// Subclass casters (e.g. Eldritch Knight) store their slots on the subclass
				|| this._getClassTableSpellSlots({cls: meta.sc, level: meta.level});
			if (fromTable) {
				out.slots = fromTable;
				return out;
			}
		}

		const casterLevel = casters.map(meta => this.getCasterLevel(meta)).sum();
		if (casterLevel > 0) out.slots = [...this._MULTICLASS_SPELL_SLOTS[Math.min(casterLevel, 20) - 1]];

		return out;
	}

	/** The highest level of spell a given class can learn/prepare at the given class level. */
	static getMaxSpellLevel ({cls, sc, level}) {
		const prog = this.getCasterProgression({cls, sc});
		if (!prog) return 0;

		if (prog === "pact") return this.getPactMagic({cls, level})?.level || 0;

		const fromTable = this._getClassTableSpellSlots({cls, level}) || this._getClassTableSpellSlots({cls: sc, level});
		if (fromTable) {
			const ix = fromTable.findLastIndex(it => it > 0);
			return ix + 1;
		}

		const casterLevel = this.getCasterLevel({cls, sc, level});
		if (!casterLevel) return 0;
		const slots = this._MULTICLASS_SPELL_SLOTS[Math.min(casterLevel, 20) - 1];
		return slots.findLastIndex(it => it > 0) + 1;
	}

	/**
	 * Evaluate a formula such as `"<$level$> / 2 + <$int_mod$>"`.
	 */
	static evaluatePreparedFormula (formula, {level, abilityMods}) {
		if (!formula) return null;
		const expr = formula
			.replace(/<\$level\$>/g, `${level}`)
			.replace(/<\$([a-z]{3})_mod\$>/g, (...m) => `${abilityMods?.[m[1]] ?? 0}`);
		if (!/^[-+*/()\d\s.]+$/.test(expr)) return null;
		try {
			// eslint-disable-next-line no-new-func
			const val = Function(`"use strict"; return (${expr});`)();
			return Math.max(1, Math.floor(val));
		} catch (e) {
			return null;
		}
	}

	/**
	 * @return {?{ability: string, cntCantrips: number, cntKnown: ?number, cntPrepared: ?number, cntSpellbook: ?number, maxSpellLevel: number}}
	 */
	static getClassSpellcastingMeta ({cls, sc, level, abilityMods, spellcastingAbility = null}) {
		const prog = this.getCasterProgression({cls, sc});
		if (!prog) return null;

		const src = cls?.casterProgression ? cls : sc;
		const ix = level - 1;

		const cntCantrips = src.cantripProgression?.[ix] ?? 0;
		const cntKnown = src.spellsKnownProgression?.[ix] ?? null;
		const cntPrepared = src.preparedSpellsProgression?.[ix] ??
			this.evaluatePreparedFormula(src.preparedSpells, {level, abilityMods});
		const cntSpellbook = src.spellsKnownProgressionFixed
			? src.spellsKnownProgressionFixed.slice(0, level).sum()
			: null;

		return {
			ability: this.getSpellcastingAbility({cls, sc, spellcastingAbility}),
			cntCantrips,
			cntKnown,
			cntPrepared: cntPrepared ?? null,
			cntSpellbook,
			maxSpellLevel: this.getMaxSpellLevel({cls, sc, level}),
			prepareMode: this.getPrepareMode(src),
		};
	}

	static PREPARE_MODE_SPELLBOOK = "spellbook";
	static PREPARE_MODE_LIST = "list";

	/**
	 * How a class prepares spells anew after a Long Rest: from its spellbook (a Wizard), or from its whole spell list
	 * (e.g. a Cleric, whose chosen spells are its prepared spells); or `null` (e.g. a Sorcerer, which changes its
	 * spells only on levelling up).
	 */
	static getPrepareMode (src) {
		if (!src) return null;
		if (src.spellsKnownProgressionFixed) return this.PREPARE_MODE_SPELLBOOK;
		if (src.preparedSpellsChange === "restLong") return this.PREPARE_MODE_LIST;
		// (2014 classes don't say when prepared spells change; those which prepare from their list know no fixed number)
		if (src.preparedSpellsChange == null && src.preparedSpells && !src.spellsKnownProgression) return this.PREPARE_MODE_LIST;
		return null;
	}

	static getSpellSaveDc ({pb, abilityMod}) { return 8 + pb + abilityMod; }
	static getSpellAttackBonus ({pb, abilityMod}) { return pb + abilityMod; }

	// endregion

	/* -------------------------------------------- */

	// region Proficiency choices

	static PROF_TYPE_SKILL = "skill";
	static PROF_TYPE_TOOL = "tool";
	static PROF_TYPE_LANGUAGE = "language";
	static PROF_TYPE_SKILL_TOOL_LANGUAGE = "skillToolLanguage";

	static _PROF_KEYS_SPECIAL = new Set([
		"choose",
		"any",
		"anyStandard",
		"anyExotic",
		"anyRare",
		"anyArtisansTool",
		"anyMusicalInstrument",
		"anyGamingSet",
		"anySkill",
		"anyTool",
		"anyLanguage",
	]);

	/** Maps an "any..." key to the option pool it refers to. */
	static _ANY_KEY_TO_POOL = {
		"anyStandard": "languageStandard",
		"anyExotic": "languageExotic",
		"anyRare": "languageExotic",
		"anyLanguage": "language",
		"anyArtisansTool": "toolArtisan",
		"anyMusicalInstrument": "toolInstrument",
		"anyGamingSet": "toolGaming",
		"anySkill": "skill",
		"anyTool": "tool",
	};

	static _TYPE_TO_POOL_ANY = {
		[this.PROF_TYPE_SKILL]: "skill",
		[this.PROF_TYPE_TOOL]: "tool",
		[this.PROF_TYPE_LANGUAGE]: "language",
	};

	/**
	 * Parse a single proficiency set (e.g. one entry of `skillProficiencies`) into fixed profs and choice slots.
	 * @return {{fixed: string[], choices: Array<{count: number, from: ?string[], pools: string[]}>}}
	 *   `from` is an explicit list of options; `pools` refers to named option pools (e.g. `"skill"`, `"toolArtisan"`).
	 */
	static getProfSetMeta (profSet, type) {
		const out = {fixed: [], choices: []};
		if (!profSet) return out;

		Object.entries(profSet)
			.forEach(([k, v]) => {
				if (this._PROF_KEYS_SPECIAL.has(k)) return;
				if (v === true) out.fixed.push(k);
			});

		if (profSet.any) out.choices.push({count: profSet.any, from: null, pools: [this._TYPE_TO_POOL_ANY[type] || type]});

		Object.entries(this._ANY_KEY_TO_POOL)
			.forEach(([k, pool]) => {
				if (!profSet[k]) return;
				out.choices.push({count: profSet[k], from: null, pools: [pool]});
			});

		if (profSet.choose) {
			[profSet.choose].flat().forEach(choose => {
				const from = choose.from || [];
				const pools = from.filter(it => this._ANY_KEY_TO_POOL[it]).map(it => this._ANY_KEY_TO_POOL[it]);
				const fromClean = from.filter(it => !this._ANY_KEY_TO_POOL[it]);
				out.choices.push({count: choose.count || 1, from: fromClean.length ? fromClean : null, pools});
			});
		}

		return out;
	}

	/** Extract a normalized (lowercase) proficiency name from strings like `"{@item shield|phb|shields}"`. */
	static getCleanProfName (prof) {
		if (prof == null) return null;
		if (typeof prof === "object") return this.getCleanProfName(prof.proficiency || prof.full || null);
		const mTag = /^\{@item ([^|}]+)(\|[^}]*)?}$/i.exec(prof.trim());
		if (mTag) return mTag[1].toLowerCase().trim();
		if (prof.includes("|") && !prof.includes("{@")) return prof.split("|")[0].toLowerCase().trim();
		return Renderer.stripTags(prof).toLowerCase().trim();
	}

	// endregion

	/* -------------------------------------------- */

	// region Items

	static getItemTypeAbv (item) {
		if (!item?.type) return null;
		return DataUtil.itemType.unpackUid(item.type).abbreviation;
	}

	static isArmor (item) {
		return [Parser.ITM_TYP_ABV__LIGHT_ARMOR, Parser.ITM_TYP_ABV__MEDIUM_ARMOR, Parser.ITM_TYP_ABV__HEAVY_ARMOR].includes(this.getItemTypeAbv(item));
	}

	static isShield (item) {
		return this.getItemTypeAbv(item) === Parser.ITM_TYP_ABV__SHIELD;
	}

	static isWeapon (item) {
		return [Parser.ITM_TYP_ABV__MELEE_WEAPON, Parser.ITM_TYP_ABV__RANGED_WEAPON].includes(this.getItemTypeAbv(item)) || !!item?.weapon;
	}

	/** E.g. "longsword" for a +1 Longsword. */
	static getBaseItemName (item) {
		return `${item.baseItem ? item.baseItem.split("|")[0] : item._baseName || item.name || ""}`.toLowerCase();
	}

	static getItemProperties (item) {
		return (item?.property || []).map(it => (typeof it === "string" ? it : it.uid || "").split("|")[0]);
	}

	static _getArmorAc ({armor, dexMod, dexMaxMedium = null}) {
		const base = armor.ac || 0;
		const bonus = Number(armor.bonusAc) || 0;
		switch (this.getItemTypeAbv(armor)) {
			case Parser.ITM_TYP_ABV__LIGHT_ARMOR: return base + bonus + dexMod;
			case Parser.ITM_TYP_ABV__MEDIUM_ARMOR: return base + bonus + Math.min(dexMod, Math.max(armor.dexterityMax ?? 2, dexMaxMedium ?? 0));
			case Parser.ITM_TYP_ABV__HEAVY_ARMOR: return base + bonus;
			default: return base + bonus;
		}
	}

	/**
	 * Determine the best AC available from the given inventory.
	 * @param items Resolved item entities in the character's inventory.
	 * @param abilityMods Ability modifiers.
	 * @param [unarmoredDefenses] Array of `{name, base, abilities, isDex, isNoShield}`, which give `base` (default 10)
	 *   + DEX (unless `isDex` is false) + the `abilities` while unarmored (e.g. `["con"]` for a Barbarian, or a base of
	 *   17 without DEX for a Tortle). `isNoShield` marks options which a shield breaks (e.g. Monk).
	 * @param [bonus] Flat bonus.
	 * @param [bonusArmored] Bonus while wearing armor (e.g. the Defense fighting style).
	 * @param [dexMaxMedium] The most DEX which counts in medium armor (e.g. 3 with Medium Armor Master).
	 * @param [isNoArmor] If worn armor gives no benefit (e.g. a Tortle's shell).
	 * @param [bonusSources] What the bonus is made of (e.g. magic items), as `{name, bonus}`, for a tooltip.
	 * @param [acMin] The least the AC can be before the bonus, e.g. from Barkskin, as `{name, ac}`.
	 * @return {{ac: number, armor: ?object, shield: ?object, isUnarmored: boolean, unarmoredDefenseAbilities?: string[], unarmoredDefenseName?: string, bonusArmored?: number, bonus: number, bonusSources: Array, acMinName: ?string}}
	 */
	static getArmorClass ({items, abilityMods, unarmoredDefenses = [], bonus = 0, bonusArmored = 0, dexMaxMedium = null, isNoArmor = false, bonusSources = [], acMin = null}) {
		const dexMod = abilityMods.dex || 0;

		const armors = isNoArmor ? [] : (items || []).filter(it => this.isArmor(it));
		const shields = (items || []).filter(it => this.isShield(it));
		const shield = shields.length
			? shields.sort((a, b) => SortUtil.ascSort((b.ac || 0) + (Number(b.bonusAc) || 0), (a.ac || 0) + (Number(a.bonusAc) || 0)))[0]
			: null;
		const shieldAc = shield ? (shield.ac || 0) + (Number(shield.bonusAc) || 0) : 0;

		const candidates = [
			{ac: 10 + dexMod + shieldAc, armor: null, shield, isUnarmored: true},
			...armors.map(armor => ({ac: this._getArmorAc({armor, dexMod, dexMaxMedium}) + shieldAc + bonusArmored, armor, shield, isUnarmored: false, bonusArmored: bonusArmored || undefined})),
			...unarmoredDefenses
				// Equipping a shield turns off unarmored defenses which forbid one, rather than taking the shield off
				.filter(({isNoShield}) => !isNoShield || !shield)
				.map(({name, base = 10, abilities = [], isDex = true}) => {
					const fromAbils = abilities.map(ab => abilityMods[ab] || 0).sum();
					return {
						ac: base + (isDex ? dexMod : 0) + fromAbils + shieldAc,
						armor: null,
						shield,
						isUnarmored: true,
						unarmoredDefenseAbilities: abilities,
						unarmoredDefenseName: name,
					};
				}),
		];

		const best = candidates.sort((a, b) => SortUtil.ascSort(b.ac, a.ac))[0];
		const isMin = !!acMin && acMin.ac > best.ac + bonus;
		return {...best, ac: isMin ? acMin.ac : best.ac + bonus, bonus, bonusSources, acMinName: isMin ? acMin.name : null};
	}

	/** Find an entry by name (case-insensitive) within an entity, including the entries nested within it. */
	static findEntryByName (ent, nameLower) {
		if (ent == null || typeof ent !== "object") return null;
		if (ent instanceof Array) {
			for (const it of ent) {
				const found = this.findEntryByName(it, nameLower);
				if (found) return found;
			}
			return null;
		}
		if ((ent.name || "").toLowerCase().trim() === nameLower) return ent;
		return this.findEntryByName(ent.entries, nameLower);
	}

	/** All the text within some entries, without tags, e.g. for matching rules text. */
	static getEntriesText (entries) {
		const out = [];
		const walk = ent => {
			if (ent == null) return;
			if (typeof ent === "string") return out.push(Renderer.stripTags(ent));
			if (ent instanceof Array) return ent.forEach(walk);
			if (typeof ent !== "object") return;
			walk(ent.entries);
			walk(ent.items);
			if (typeof ent.entry === "string" || ent.entry instanceof Object) walk(ent.entry);
		};
		walk(entries);
		return out.join(" ");
	}

	/** A short description of where an AC comes from, e.g. for a tooltip. */
	static getArmorClassTitle (acMeta) {
		return [
			acMeta.armor ? `Armor: ${acMeta.armor.name}` : acMeta.unarmoredDefenseName ? `Unarmored: ${acMeta.unarmoredDefenseName}` : "Unarmored",
			acMeta.shield ? `Shield: ${acMeta.shield.name}` : null,
			acMeta.bonusArmored ? `${UiUtil.intToBonus(acMeta.bonusArmored)} while wearing armor` : null,
			...(acMeta.bonusSources || []).filter(it => it.bonus).map(({name, bonus}) => `${UiUtil.intToBonus(bonus)} ${name}`),
			acMeta.acMinName ? `At least ${acMeta.ac}: ${acMeta.acMinName}` : null,
		].filter(Boolean).join("; ");
	}

	/**
	 * Whether a weapon is a Monk weapon: in 2014, shortswords and simple melee weapons which aren't two-handed or heavy;
	 * in 2024, simple melee weapons and martial melee weapons with the Light property.
	 */
	static isMonkWeapon (item, {edition}) {
		if (this.getItemTypeAbv(item) !== Parser.ITM_TYP_ABV__MELEE_WEAPON) return false;
		const props = this.getItemProperties(item);
		const category = (item.weaponCategory || "").toLowerCase();
		if (edition === "one") return category === "simple" || (category === "martial" && props.includes("L"));
		return this.getBaseItemName(item) === "shortsword" || (category === "simple" && !props.includes("2H") && !props.includes("H"));
	}

	/** The die of a Monk's Martial Arts, by Monk level. */
	static getMartialArtsDie ({level, edition}) {
		const ix = level >= 17 ? 3 : level >= 11 ? 2 : level >= 5 ? 1 : 0;
		return edition === "one" ? [6, 8, 10, 12][ix] : [4, 6, 8, 10][ix];
	}

	static _PROPERTY_NAME_TO_ABV = {
		"finesse": "F",
		"light": "L",
		"heavy": "H",
		"two-handed": "2H",
		"thrown": "T",
		"versatile": "V",
		"reach": "R",
		"ammunition": "A",
		"loading": "LD",
	};

	static _RX_PROF_BY_PROPERTY = /^(?:(?<type1>melee|ranged) )?(?<category>simple|martial) (?:(?<type2>melee|ranged) )?weapons(?: that (?<verb>have|don't have) the (?<props>.+?) propert(?:y|ies))?$/;

	/**
	 * Proficiencies such as a 2024 Rogue's "Martial weapons that have the Finesse or Light property", or a 2024
	 *  Bladesinger's "Melee Martial weapons that don't have the Two-Handed or Heavy property".
	 */
	static _isProficientByProperty ({item, props, weaponProfs}) {
		const category = (item.weaponCategory || "").toLowerCase();
		if (!category) return false;
		const type = this.getItemTypeAbv(item) === Parser.ITM_TYP_ABV__RANGED_WEAPON ? "ranged" : "melee";

		return [...weaponProfs].some(prof => {
			if (prof.startsWith("one-handed melee weapon")) return type === "melee" && !props.includes("2H");

			const m = this._RX_PROF_BY_PROPERTY.exec(prof)?.groups;
			if (!m || m.category !== category || (m.type1 || m.type2 || type) !== type) return false;
			if (!m.props) return true;
			const isAny = m.props.split(/\s*(?:,|\bor\b)\s*/)
				.map(it => this._PROPERTY_NAME_TO_ABV[it.trim()])
				.some(abv => abv && props.includes(abv));
			return m.verb === "have" ? isAny : !isAny;
		});
	}

	static getDamageText (dice, bonus, {isRoll = false} = {}) {
		if (!bonus) return dice;
		return isRoll
			? `${dice}${bonus > 0 ? "+" : "-"}${Math.abs(bonus)}`
			: `${dice} ${bonus > 0 ? "+" : "\u2212"} ${Math.abs(bonus)}`;
	}

	static _getDiceAverage (dice) {
		const m = /^(\d*)d(\d+)$/.exec(`${dice || ""}`.trim());
		return m ? (Number(m[1]) || 1) * (Number(m[2]) + 1) / 2 : Number(dice) || 0;
	}

	/** The better of a weapon's own damage dice, and others which may be rolled instead (e.g. Martial Arts). */
	static _getDiceBest (...dice) {
		return dice.filter(Boolean).reduce((best, it) => best == null || this._getDiceAverage(it) > this._getDiceAverage(best) ? it : best, null);
	}

	/**
	 * @param item Weapon item entity.
	 * @param abilityMods Ability modifiers.
	 * @param pb Proficiency bonus.
	 * @param weaponProfs Set of normalized weapon proficiency names (e.g. `"simple"`, `"martial"`, `"longsword"`).
	 * @param [monk] `{level, edition}` of the character's Monk class, if any, whose Martial Arts allows DEX (and its die)
	 *   with Monk weapons.
	 * @param [isMonkWeapon] If the weapon is a Monk weapon whatever its kind, e.g. a kensei weapon.
	 * @param [isProficient] If the character is proficient whatever its kind, e.g. a kensei weapon.
	 * @param [abilitiesExtra] Abilities which may be used in place of STR or DEX, e.g. CHA for a pact weapon.
	 * @param [abilitiesExtraIfProficient] As above, only with weapons the character is proficient with (e.g. INT for a 2024
	 *   Bladesinger's Bladesong).
	 * @param [damageDice] Dice which may be rolled in place of the weapon's, e.g. from Shillelagh.
	 * @param [bonusToHit] E.g. from Sacred Weapon.
	 * @param [bonusToHitRanged] Bonus to hit with ranged weapons, e.g. from the Archery fighting style.
	 * @param [bonusDamage] E.g. from Bracers of Archery.
	 * @param [fnGetBonusDamage] Bonus damage which depends on how the weapon is used, e.g. from Rage.
	 */
	static getWeaponAttack (
		{
			item,
			abilityMods,
			pb,
			weaponProfs,
			monk = null,
			isMonkWeapon = false,
			isProficient = false,
			abilitiesExtra = [],
			abilitiesExtraIfProficient = [],
			damageDice = null,
			bonusToHit = 0,
			bonusToHitRanged = 0,
			bonusDamage = 0,
			fnGetBonusDamage = null,
		},
	) {
		const props = this.getItemProperties(item);
		const isRanged = this.getItemTypeAbv(item) === Parser.ITM_TYP_ABV__RANGED_WEAPON;
		isMonkWeapon = !!monk && (isMonkWeapon || this.isMonkWeapon(item, monk));
		const nameLower = this.getBaseItemName(item);
		isProficient = isProficient
			|| weaponProfs.has(nameLower)
			|| (!!item.weaponCategory && weaponProfs.has(item.weaponCategory.toLowerCase()))
			|| weaponProfs.has(`${nameLower}s`)
			|| this._isProficientByProperty({item, props, weaponProfs});

		const abilities = [
			...(isRanged ? [] : ["str"]),
			...(isRanged || props.includes("F") || isMonkWeapon ? ["dex"] : []),
			...abilitiesExtra,
			...(isProficient ? abilitiesExtraIfProficient : []),
		];
		// (The first of those which are as good)
		const ability = abilities.reduce((best, ab) => (abilityMods[ab] || 0) > (abilityMods[best] || 0) ? ab : best);
		const abilityMod = abilityMods[ability] || 0;

		const bonusWeapon = Number(item.bonusWeapon) || 0;
		const toHit = abilityMod + (isProficient ? pb : 0) + bonusWeapon + (Number(item.bonusWeaponAttack) || 0) + bonusToHit + (isRanged ? bonusToHitRanged : 0);
		const dmgBonusBase = abilityMod + bonusWeapon + (Number(item.bonusWeaponDamage) || 0) + bonusDamage;
		// E.g. Rage, or the Dueling fighting style (which only applies when wielded in one hand)
		const dmgBonus = dmgBonusBase + (fnGetBonusDamage?.({ability, isRanged, isVersatileLine: false}) || 0);
		const dmgBonusVersatile = dmgBonusBase + (fnGetBonusDamage?.({ability, isRanged, isVersatileLine: true}) || 0);

		const dieMonk = isMonkWeapon ? `1d${this.getMartialArtsDie(monk)}` : null;
		const dmg1 = item.dmg1 ? this._getDiceBest(item.dmg1, dieMonk, damageDice) : null;
		const dmg2Raw = item.dmg2 && props.includes("V") ? this._getDiceBest(item.dmg2, dieMonk, damageDice) : null;
		// (Not when two hands are no better, e.g. with Shillelagh)
		const dmg2 = dmg2Raw && (dmg2Raw !== dmg1 || dmgBonusVersatile !== dmgBonus) ? dmg2Raw : null;

		return {
			toHit,
			isProficient,
			isRanged,
			abilityMod,
			ability,
			damage: dmg1 ? this.getDamageText(dmg1, dmgBonus) : null,
			damageVersatile: dmg2 ? this.getDamageText(dmg2, dmgBonusVersatile) : null,
			damageType: item.dmgType || null,
			damageRoll: dmg1 ? this.getDamageText(dmg1, dmgBonus, {isRoll: true}) : null,
			damageVersatileRoll: dmg2 ? this.getDamageText(dmg2, dmgBonusVersatile, {isRoll: true}) : null,
		};
	}

	/**
	 * An unarmed strike: 1 + STR damage, or a Monk's Martial Arts die + STR or DEX.
	 * @param [monk] `{level, edition}` of the character's Monk class, if any.
	 * @param [damageDice] Dice in place of the 1, e.g. from the Unarmed Fighting style, or a species' claws.
	 * @param [abilityExtra] An ability which may be used in place of STR, e.g. WIS with the Arms of the Astral Self.
	 * @param [bonusToHit] E.g. from Wraps of Unarmed Power.
	 * @param [bonusDamage] As above.
	 * @param [bonusDamageStr] Bonus damage when using STR, e.g. from Rage.
	 */
	static getUnarmedStrike ({abilityMods, pb, monk = null, damageDice = null, abilityExtra = null, bonusToHit = 0, bonusDamage = 0, bonusDamageStr = 0}) {
		const ability = ["str", ...(monk ? ["dex"] : []), ...(abilityExtra ? [abilityExtra] : [])]
			.reduce((best, ab) => (abilityMods[ab] || 0) > (abilityMods[best] || 0) ? ab : best);
		const abilityMod = abilityMods[ability] || 0;
		const toHit = abilityMod + pb + bonusToHit;
		const dmgBonus = abilityMod + bonusDamage + (ability === "str" ? bonusDamageStr : 0);
		const dice = this._getDiceBest(monk ? `1d${this.getMartialArtsDie(monk)}` : null, damageDice);
		if (!dice) return {toHit, ability, abilityMod, damage: `${Math.max(0, 1 + dmgBonus)}`, damageRoll: null};
		return {
			toHit,
			ability,
			abilityMod,
			damage: this.getDamageText(dice, dmgBonus),
			damageRoll: this.getDamageText(dice, dmgBonus, {isRoll: true}),
		};
	}

	// endregion

	/* -------------------------------------------- */

	// region Misc.

	/** @param alignment Packed alignment string, e.g. `"LG"`, `"N"`. */
	static getAlignmentDisplay (alignment) {
		if (!alignment || alignment.length > 2) return "";
		return Parser.alignmentListToFull(alignment.split("")).toTitleCase();
	}

	static _SPEED_TYPES_OTHER = ["burrow", "climb", "fly", "swim"];

	/**
	 * Speeds other than walking, e.g. a flying speed.
	 * @param race The species.
	 * @param speedWalk The walking speed, which e.g. "a swimming speed equal to your walking speed" uses.
	 * @param [speedsExtra] Speeds from elsewhere (e.g. magic items), such as `{swim: 40}` or `{fly: "walk"}`.
	 * @param [fnGetFinal] Applies e.g. conditions to a speed (other than those equal to the walking speed).
	 * @return {Array<{type: string, value: number}>}
	 */
	static getSpeedsOther (race, {speedWalk, speedsExtra = [], fnGetFinal = null}) {
		const speeds = [race?.speed, ...speedsExtra].filter(it => it && typeof it === "object");
		return this._SPEED_TYPES_OTHER
			.map(type => {
				const value = Math.max(0, ...speeds.map(speed => {
					const raw = speed[type];
					if (raw === true || raw === "walk") return speedWalk;
					const num = Number(raw?.number ?? raw) || 0;
					return fnGetFinal && num ? fnGetFinal(num) : num;
				}));
				return value ? {type, value} : null;
			})
			.filter(Boolean);
	}

	/** E.g. "30 ft., fly 50 ft." */
	static getSpeedText ({speedWalk, speedsOther}) {
		return [`${speedWalk} ft.`, ...speedsOther.map(({type, value}) => `${type} ${value} ft.`)].join(", ");
	}

	static getSpeedWalk (race) {
		if (race?.speed == null) return 30;
		if (typeof race.speed === "number") return race.speed;
		if (typeof race.speed.walk === "number") return race.speed.walk;
		return 30;
	}

	// endregion
}
