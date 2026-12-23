/** Helpers which operate on 5etools entities, and avoid touching the DOM (where possible) to allow unit testing. */
export class CharBuilderUtil {
	static MAX_LEVEL = 20;

	/* -------------------------------------------- */

	// region Levels/proficiency

	static getTotalLevel (classMetas) {
		return (classMetas || []).map(it => it.level || 0).sum();
	}

	static getProficiencyBonus (totalLevel) {
		// Imported characters may exceed the maximum level
		return Parser.levelToPb(Math.max(1, Math.min(this.MAX_LEVEL, totalLevel || 0)));
	}

	static getAbilityMod (score) {
		return Parser.getAbilityModNumber(score || 0);
	}

	/** Excludes the file extension. */
	static getSafeFilename (name) { return (name || "").replace(/[^-\w ]+/g, "").trim() || "character"; }

	/** Convert user text to entries, allowing tags, but not HTML or links which run code, as characters may be shared. */
	static getEntriesFromText (text) {
		return `${text || ""}`
			.trim()
			.replace(/&/g, "&amp;")
			.replace(/</g, "&lt;")
			// Browsers ignore control characters in "javascript:" links
			.replace(/(?!\n)\p{Cc}/gu, " ")
			.replace(/((?:java|vb)script)\s*:/gi, "$1 ")
			.split(/\n+/)
			.filter(it => it.trim());
	}

	static getSignedNumber (num) {
		return num >= 0 ? `+${num}` : `${num}`;
	}

	static getXpForLevel (level) {
		const lvl = Math.max(1, Math.min(this.MAX_LEVEL, level || 1));
		return Parser.LEVEL_XP_REQUIRED[lvl - 1];
	}

	static getLevelForXp (xp) {
		const ixNext = Parser.LEVEL_XP_REQUIRED.findIndex(it => it > (xp || 0));
		return ~ixNext ? Math.max(1, ixNext) : this.MAX_LEVEL;
	}

	/** @return {{xp: number, xpLevel: number, xpNext: ?number, progress: number, isLevelUpAvailable: boolean, isBelowLevel: boolean}} */
	static getXpMeta (xp, totalLevel) {
		xp = Math.max(0, xp || 0);
		const xpLevel = this.getLevelForXp(xp);
		const xpCur = this.getXpForLevel(xpLevel);
		const xpNext = xpLevel >= this.MAX_LEVEL ? null : this.getXpForLevel(xpLevel + 1);
		return {
			xp,
			xpLevel,
			xpNext,
			progress: xpNext == null ? 1 : (xp - xpCur) / (xpNext - xpCur),
			isLevelUpAvailable: !!totalLevel && xpLevel > totalLevel,
			isBelowLevel: !!totalLevel && xpLevel < totalLevel,
		};
	}

	// endregion

	/* -------------------------------------------- */

	// region Class features

	static getSubclassLevel (cls) {
		if (!cls) return null;
		const ixLevel = (cls.classFeatures || []).findIndex(lvlFeatures => (lvlFeatures || []).some(it => it?.gainSubclassFeature));
		if (~ixLevel) return ixLevel + 1;

		// Homebrew classes may not mark the level
		if (!cls.subclasses?.length) return null;
		const levels = cls.subclasses.flatMap(sc => (sc.subclassFeatures || []).flat().map(it => it?.level)).filter(Boolean);
		return levels.length ? Math.min(...levels) : 3;
	}

	static _BASE_CLASS_NAMES = ["Artificer", "Barbarian", "Bard", "Cleric", "Druid", "Fighter", "Monk", "Paladin", "Ranger", "Rogue", "Sorcerer", "Warlock", "Wizard"];

	/** Get the official class which a homebrew class is a version of, e.g. "Monk" for "Alternate Monk"; otherwise, the class's name. */
	static getBaseClassName (cls) {
		if (!cls?.name) return null;
		if (SourceUtil.isSiteSource(cls.source)) return cls.name;
		const names = this._BASE_CLASS_NAMES.filter(name => new RegExp(`\\b${name}\\b`, "i").test(cls.name));
		return names.length === 1 ? names[0] : cls.name;
	}

	/** The site scrolls `.viewport-wrapper`, where available. */
	static getScrollParent (ele) {
		return ele?.closest(".viewport-wrapper") || document.scrollingElement || document.documentElement;
	}

	/** Some browsers block IndexedDB, e.g. in private windows. */
	static async pIsStoragePersistent () {
		await StorageUtil._initAsyncStorage();
		return !StorageUtil._fakeStorageAsync;
	}

	/** Ask the browser not to clear this site's storage, e.g. to free space, or after a week without a visit (Safari). */
	static async pRequestPersistentStorage () {
		try {
			if (!navigator.storage?.persist) return;
			if (await navigator.storage.persisted?.()) return;
			await navigator.storage.persist();
		} catch {
			// Not supported, or refused; storage may be cleared by the browser
		}
	}

	/** Warn before leaving with unsaved changes; save on hide, as mobile browsers may close the page without warning. */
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
	 * Get class/subclass features gained up to and including the given level. Optional class features are only included if
	 * listed in `featuresOptional`, or if `isAllOptional` is set.
	 * @return {Array<{level: number, entity: object, isSubclass: boolean, isOptional: boolean}>}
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

	static hasFeature (meta, nameLower) {
		return this.getFeatures(meta).some(({entity}) => (entity.name || "").toLowerCase() === nameLower);
	}

	static getOptionalFeatureKey ({cls, sc, entity, isSubclass, level}) {
		const prefix = isSubclass && sc ? `${cls.name}|${cls.source}__sc__${sc.shortName || sc.name}|${sc.source}` : `${cls.name}|${cls.source}`;
		return `${prefix}__${entity.name}|${entity.source || ""}__${level}`.toLowerCase();
	}

	/** Some features are loaded as `{type: "entries", entries: [<features>]}`, e.g. a 2024 Life Domain's "Blessed Healer". */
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

	static getAsiCount ({cls, sc, level, featuresOptional}) {
		return this.getFeatures({cls, sc, level, featuresOptional})
			.filter(it => this._isAsiFeature(it.entity))
			.length;
	}

	/** Progressions are either an array indexed by level, or an object of `{"<level>": <total>}`. */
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

	/** Feats granted at set levels, e.g. a 2024 Fighting Style or Epic Boon. */
	static getFeatProgressions ({cls, sc, level}) {
		return [
			...(cls?.featProgression || []).map(it => ({...it, _isSubclass: false})),
			...(sc?.featProgression || []).map(it => ({...it, _isSubclass: true})),
		]
			.map(prog => ({...prog, count: this.getOptionalFeatureCount(prog.progression, level)}))
			.filter(prog => prog.count > 0);
	}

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
	 * Get choices between features within a feature, e.g. a 2024 Cleric's Divine Order. Choices between optional features
	 * (e.g. Fighting Styles) are handled by `getOptionalFeatureProgressions`.
	 * @return {Array<{feature: object, level: number, isSubclass: boolean, ixGroup: number, count: number, options: Array<object>}>}
	 */
	static getFeatureOptionGroups ({cls, sc, level, featuresOptional}) {
		const out = [];
		const seen = new Set();

		const walk = (ent, ctx) => {
			if (!ent || typeof ent !== "object") return;
			if (ent instanceof Array) return ent.forEach(it => walk(it, ctx));

			// Nested feature, e.g. "Hunter's Prey" in "Hunter"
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
				// Skip choices within options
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
		if (!cls) return 0;
		const {number, faces} = cls.hd || {};
		// Homebrew may swap these
		return Number(faces === 1 ? number : faces) || 8;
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

	/** @return {?number} `null` for the (default) average. */
	static getHitDieValue (faces, mode, {fnRandom = null} = {}) {
		switch (mode) {
			case this.HP_MODE_ROLL: return fnRandom ? fnRandom(faces) : RollerUtil.randomise(faces);
			case this.HP_MODE_MAX: return faces;
			case this.HP_MODE_MIN: return 1;
			default: return null;
		}
	}

	/**
	 * @param classMetas `[{cls, level, hpByLevel?}]`, starting class first. `hpByLevel` overrides the average for a level.
	 * @param conMod
	 * @param [hpPerLevelBonus] E.g. from the Tough feat.
	 * @param [hpBonus]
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

	/** @return {Array<{faces: number, total: number}>} Largest dice first. */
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

	/** Homebrew casters without spell slots, e.g. using a pool of points. */
	static CASTER_PROGRESSION_NONE = "none";

	/** Get the class or subclass which provides spellcasting. */
	static _getCasterMeta ({cls, sc}) {
		for (const ent of [cls, sc]) {
			if (ent?.casterProgression) return {ent, prog: ent.casterProgression};
		}
		for (const ent of [cls, sc]) {
			const prog = this._getCasterProgressionFromTable(ent);
			if (prog) return {ent, prog};
		}
		return null;
	}

	/** Homebrew may not specify a progression. */
	static _getCasterProgressionFromTable (ent) {
		if (!ent?.spellcastingAbility) return null;
		const slots = this._getClassTableSpellSlots(ent, this.MAX_LEVEL);
		if (slots) return slots.findLastIndex(it => it > 0) >= 5 ? "full" : "1/2";
		if (this.getClassTableCell(ent, this._RX_COL_SPELL_SLOTS, 1) != null) return "pact";
		const isCaster = ent.cantripProgression
			|| ent.spellsKnownProgression
			|| ent.preparedSpells
			|| [this._RX_COL_CANTRIPS, this._RX_COL_SPELLS_KNOWN, this._RX_COL_SPELLS_PREPARED].some(rx => this.getClassTableCell(ent, rx, 1) != null);
		return isCaster ? this.CASTER_PROGRESSION_NONE : null;
	}

	static getCasterProgression ({cls, sc}) {
		return this._getCasterMeta({cls, sc})?.prog || null;
	}

	/** E.g. "Elf; High Elf Lineage" to "Elf (High Elf Lineage)" */
	static getEntityDisplayName (ent) {
		if (!ent?.name) return "";
		return ent.name.replace(/^(.+?); (.+)$/, "$1 ($2)");
	}

	/** Get a message for a part of the page which failed to render, e.g. due to malformed homebrew. */
	static getEleError ({name, e}) {
		setTimeout(() => { throw e; });
		return veT`<div class="ve-p-2 text-danger">Failed to display ${name}! ${VeCt.STR_SEE_CONSOLE}</div>`;
	}

	static TITLE_NOT_LOADED = "This isn't loaded, e.g. as its homebrew was removed.";

	/** Get the name of an entity which is not loaded. */
	static getNameFromUid (uid) { return `${uid}`.split("|")[0].trim().toTitleCase(); }

	/** Get the name of an entity which is not loaded. Note that saved hashes may be malformed. */
	static getNameFromHash (hash) {
		const [name] = `${hash}`.split(HASH_LIST_SEP);
		try {
			return decodeURIComponent(name).toTitleCase();
		} catch {
			return name;
		}
	}

	/** `spellcastingAbility` is used by classes without a fixed ability, e.g. a Spellcaster Sidekick. */
	static getSpellcastingAbility ({cls, sc, spellcastingAbility = null}) {
		return cls?.spellcastingAbility || sc?.spellcastingAbility || spellcastingAbility || null;
	}

	static isSpellcastingAbilityChosen ({cls, sc}) {
		return !!this.getCasterProgression({cls, sc}) && !cls?.spellcastingAbility && !sc?.spellcastingAbility;
	}

	static _isModernEdition (ent) {
		return ent?.edition === "one";
	}

	/** Get the class's contribution to the multiclass spell slot table. */
	static getCasterLevel ({cls, sc, level}) {
		const prog = this.getCasterProgression({cls, sc});
		const isModern = this._isModernEdition(cls);
		switch (prog) {
			case "full": return level;
			case "artificer": return Math.ceil(level / 2);
			case "1/2": return isModern ? Math.ceil(level / 2) : Math.floor(level / 2);
			// Both 2014 and 2024 round third-caster levels down
			case "1/3": return Math.floor(level / 3);
			default: return 0;
		}
	}

	// region Class tables

	static _RX_COL_SPELL_SLOTS = /^spell slots?$/i;
	static _RX_COL_SLOT_LEVEL = /^(?:(?:spell )?slot|spell) level$/i;
	static _RX_COL_MAX_SPELL_LEVEL = /^(?:(?:max\.?|maximum|highest) (?:spell|card) levels?|spell level|(?:spell|mental) limit)$/i;
	static _RX_COL_CANTRIPS = /^cantrips(?: known)?$/i;
	static _RX_COL_SPELLS_KNOWN = /^(?:spells? known|known spells)$/i;
	static _RX_COL_SPELLS_PREPARED = /^(?:prepared spells|spells prepared)$/i;

	static getClassTableGroups (ent) {
		return [...(ent?.classTableGroups || []), ...(ent?.subclassTableGroups || [])];
	}

	static _getClassTableRow (rows, level) {
		// Homebrew subclass tables may skip levels before the first feature
		const cntSkipped = rows.length > 16 ? Math.max(0, this.MAX_LEVEL - rows.length) : 0;
		return rows[Math.min(Math.max(1, level) - 1 - cntSkipped, rows.length - 1)];
	}

	static getClassTableLabels (group) {
		return (group.colLabels || []).map(lbl => Renderer.stripTags(`${lbl}`).trim());
	}

	/** Get a cell from a class or subclass table, e.g. "Rages"; `null` if there is no such column. */
	static getClassTableCell (ent, rxLabel, level) {
		for (const group of this.getClassTableGroups(ent)) {
			const ixCol = this.getClassTableLabels(group).findIndex(lbl => rxLabel.test(lbl));
			if (!~ixCol || !group.rows) continue;
			return this._getClassTableRow(group.rows, level)?.[ixCol] ?? null;
		}
		return null;
	}

	/** @return {?number} `null` if there is no such column. */
	static _getClassTableNumber (ent, rxLabel, level) {
		const cell = this.getClassTableCell(ent, rxLabel, level);
		return cell == null ? null : this._getNumberFromCell(cell);
	}

	static _getNumberFromCell (cell) {
		if (cell == null) return 0;
		if (typeof cell === "number") return cell;
		if (typeof cell === "object" && cell.value != null) return Number(cell.value) || 0;
		const str = typeof cell === "string" ? Renderer.stripTags(cell) : `${cell}`;
		const m = /\d+/.exec(str);
		return m ? Number(m[0]) : 0;
	}

	/** @return {?number[]} The number of slots for each spell level; `null` if the table has no slots. */
	static _getClassTableSpellSlots (ent, level) {
		for (const group of this.getClassTableGroups(ent)) {
			const row = this._getClassTableRow(group.rowsSpellProgression || group.rows || [], level);
			if (!row) continue;
			// Homebrew may use regular columns, e.g. "Cantrips Known", "1st", "2nd"
			const labels = this.getClassTableLabels(group);
			const ixs = [...new Array(9)].map((_, i) => labels.findIndex(lbl => new RegExp(`^${i + 1}(?:st|nd|rd|th)?$`, "i").test(lbl)));
			if (~ixs[0] && ~ixs[1]) return ixs.map(ix => this._getNumberFromCell(row[ix]));
			if (group.rowsSpellProgression) return ixs.map((_, i) => this._getNumberFromCell(row[i]));
		}
		return null;
	}

	// endregion

	static getPactMagic ({cls, sc, level}) {
		const {ent, prog} = this._getCasterMeta({cls, sc}) || {};
		if (prog !== "pact") return null;

		const count = this._getClassTableNumber(ent, this._RX_COL_SPELL_SLOTS, level);
		if (count != null) return count ? {count, level: this._getClassTableNumber(ent, this._RX_COL_SLOT_LEVEL, level) || 1} : null;

		// Homebrew may list slots by level; otherwise, use those of a Warlock, unless the class does not use slots
		const slots = this._getClassTableSpellSlots(ent, level);
		if (slots) {
			const ix = slots.findLastIndex(it => it > 0);
			return ~ix ? {count: slots[ix], level: ix + 1} : null;
		}
		if (this._getClassTableNumber(ent, this._RX_COL_MAX_SPELL_LEVEL, level) != null) return null;
		return {count: level >= 17 ? 4 : level >= 11 ? 3 : level >= 2 ? 2 : 1, level: Math.min(5, Math.ceil(level / 2))};
	}

	/**
	 * @param classMetas `[{cls, sc, level}]`
	 * @return {{slots: number[], pact: ?{count: number, level: number}}}
	 */
	static getSpellSlots (classMetas) {
		const out = {slots: [0, 0, 0, 0, 0, 0, 0, 0, 0], pact: null};

		const casters = (classMetas || [])
			.map(meta => ({...meta, ...this._getCasterMeta(meta)}))
			.filter(({prog}) => prog && prog !== "pact" && prog !== this.CASTER_PROGRESSION_NONE);

		(classMetas || [])
			.forEach(meta => {
				const pact = this.getPactMagic(meta);
				if (!pact) return;
				if (!out.pact) out.pact = pact;
				else out.pact = {count: out.pact.count + pact.count, level: Math.max(out.pact.level, pact.level)};
			});

		if (casters.length === 1) {
			const [{ent, level}] = casters;
			const fromTable = this._getClassTableSpellSlots(ent, level);
			if (fromTable) return {...out, slots: fromTable};
			// Homebrew with e.g. "Sorcery Points" and "Spell Limit" instead of slots
			if (this._getClassTableNumber(ent, this._RX_COL_MAX_SPELL_LEVEL, level) != null) return out;
		}

		const casterLevel = casters.map(meta => this.getCasterLevel(meta)).sum();
		if (casterLevel > 0) out.slots = [...this._MULTICLASS_SPELL_SLOTS[Math.min(casterLevel, 20) - 1]];

		return out;
	}

	static getMaxSpellLevel ({cls, sc, level}) {
		const {ent, prog} = this._getCasterMeta({cls, sc}) || {};
		if (!prog) return 0;

		if (prog === "pact") {
			const pact = this.getPactMagic({cls, sc, level});
			if (pact) return pact.level;
		}

		const slots = prog === "pact" ? null : this._getClassTableSpellSlots(ent, level);
		if (slots) return slots.findLastIndex(it => it > 0) + 1;

		const fromTable = this._getClassTableNumber(ent, this._RX_COL_MAX_SPELL_LEVEL, level);
		if (fromTable != null) return Math.min(9, fromTable);
		if (prog === this.CASTER_PROGRESSION_NONE) return Math.min(9, Math.ceil(level / 2));

		const casterLevel = this.getCasterLevel({cls, sc, level});
		if (!casterLevel) return 0;
		return this._MULTICLASS_SPELL_SLOTS[Math.min(casterLevel, 20) - 1].findLastIndex(it => it > 0) + 1;
	}

	/** Evaluate e.g. `"<$level$> / 2 + <$int_mod$>"`. */
	static evaluatePreparedFormula (formula, {level, abilityMods}) {
		if (!formula) return null;
		const expr = formula
			.replace(/<\$level\$>/g, `${level}`)
			.replace(/<\$prof_bonus\$>/g, `${this.getProficiencyBonus(level)}`)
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

	/** @return {?{ability: string, cntCantrips: number, cntKnown: ?number, cntPrepared: ?number, cntSpellbook: ?number, maxSpellLevel: number, prepareMode: ?string, isPact: boolean}} */
	static getClassSpellcastingMeta ({cls, sc, level, abilityMods, spellcastingAbility = null}) {
		const src = this._getCasterMeta({cls, sc})?.ent;
		if (!src) return null;

		const ix = level - 1;

		// Homebrew may only list these in the class table
		const isFromTable = !src.spellsKnownProgression && !src.spellsKnownProgressionFixed && !src.preparedSpellsProgression && !src.preparedSpells;
		const getFromTable = rx => isFromTable ? this._getClassTableNumber(src, rx, level) : null;

		const cntCantrips = src.cantripProgression?.[ix] ?? this._getClassTableNumber(src, this._RX_COL_CANTRIPS, level) ?? 0;
		const cntKnown = src.spellsKnownProgression?.[ix] ?? getFromTable(this._RX_COL_SPELLS_KNOWN);
		const cntPrepared = src.preparedSpellsProgression?.[ix] ??
			this.evaluatePreparedFormula(src.preparedSpells, {level, abilityMods}) ??
			getFromTable(this._RX_COL_SPELLS_PREPARED);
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
			isPact: this.getCasterProgression({cls, sc}) === "pact",
		};
	}

	static PREPARE_MODE_SPELLBOOK = "spellbook";
	static PREPARE_MODE_LIST = "list";

	/** Get how a class prepares spells after a Long Rest; `null` if spells only change on level up, e.g. for a Sorcerer. */
	static getPrepareMode (src) {
		if (!src) return null;
		if (src.spellsKnownProgressionFixed) return this.PREPARE_MODE_SPELLBOOK;
		if (src.preparedSpellsChange === "restLong") return this.PREPARE_MODE_LIST;
		// 2014 classes do not specify when prepared spells change; those with no fixed number known prepare from their list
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
	 * @param profSet E.g. an entry of `skillProficiencies`.
	 * @param type
	 * @return {{fixed: string[], choices: Array<{count: number, from: ?string[], pools: string[]}>}} `pools` are option
	 *   pools, e.g. `"skill"`, `"toolArtisan"`.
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

	/** Normalize e.g. `"{@item shield|phb|shields}"`. */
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

	/** E.g. "longsword" for a +1 Longsword */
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
	 * Get the best AC available.
	 * @param items
	 * @param abilityMods
	 * @param [unarmoredDefenses] `[{name, base, abilities, isDex, isNoShield}]`, for `base` (default 10) + DEX (unless
	 *   `isDex` is false) + `abilities`.
	 * @param [bonus]
	 * @param [bonusArmored] Bonus while wearing armor, e.g. from the Defense fighting style.
	 * @param [dexMaxMedium] Maximum DEX modifier in medium armor.
	 * @param [isNoArmor] If armor gives no benefit, e.g. for a Tortle.
	 * @param [bonusSources] Breakdown of the bonus for display, as `[{name, bonus}]`.
	 * @param [acMin] Minimum AC before bonuses (e.g. from Barkskin), as `{name, ac}`.
	 * @return {{ac: number, armor: ?object, shield: ?object, unarmoredDefenseAbilities?: string[], unarmoredDefenseName?: string, bonusArmored?: number, bonus: number, bonusSources: Array, acMinName: ?string}}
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
			{ac: 10 + dexMod + shieldAc, armor: null, shield},
			...armors.map(armor => ({ac: this._getArmorAc({armor, dexMod, dexMaxMedium}) + shieldAc + bonusArmored, armor, shield, bonusArmored: bonusArmored || undefined})),
			...unarmoredDefenses
				// Shields disable unarmored defenses which forbid them
				.filter(({isNoShield}) => !isNoShield || !shield)
				.map(({name, base = 10, abilities = [], isDex = true}) => {
					const fromAbils = abilities.map(ab => abilityMods[ab] || 0).sum();
					return {
						ac: base + (isDex ? dexMod : 0) + fromAbils + shieldAc,
						armor: null,
						shield,
						unarmoredDefenseAbilities: abilities,
						unarmoredDefenseName: name,
					};
				}),
		];

		const best = candidates.sort((a, b) => SortUtil.ascSort(b.ac, a.ac))[0];
		const isMin = !!acMin && acMin.ac > best.ac + bonus;
		return {...best, ac: isMin ? acMin.ac : best.ac + bonus, bonus, bonusSources, acMinName: isMin ? acMin.name : null};
	}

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

	/** Get text with tags stripped, e.g. for matching rules text. */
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
	 * 2014: shortswords, and simple melee weapons which are not two-handed or heavy.
	 * 2024: simple melee weapons, and light martial melee weapons.
	 */
	static isMonkWeapon (item, {edition}) {
		if (this.getItemTypeAbv(item) !== Parser.ITM_TYP_ABV__MELEE_WEAPON) return false;
		const props = this.getItemProperties(item);
		const category = (item.weaponCategory || "").toLowerCase();
		if (edition === "one") return category === "simple" || (category === "martial" && props.includes("L"));
		return this.getBaseItemName(item) === "shortsword" || (category === "simple" && !props.includes("2H") && !props.includes("H"));
	}

	static getMartialArtsDie ({level, edition, dieFaces = null}) {
		if (dieFaces) return dieFaces;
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

	/** E.g. "Martial weapons that have the Finesse or Light property" (2024 Rogue) */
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

	static _getDiceBest (...dice) {
		return dice.filter(Boolean).reduce((best, it) => best == null || this._getDiceAverage(it) > this._getDiceAverage(best) ? it : best, null);
	}

	/**
	 * @param opts
	 * @param opts.item
	 * @param opts.abilityMods
	 * @param opts.pb
	 * @param opts.weaponProfs Normalized names, e.g. `"simple"`, `"martial"`, `"longsword"`.
	 * @param [opts.monk] `{level, edition, dieFaces?}`, for Martial Arts.
	 * @param [opts.isMonkWeapon] Override, e.g. for kensei weapons.
	 * @param [opts.isProficient] Override, e.g. for kensei weapons.
	 * @param [opts.abilitiesExtra] Alternatives to STR/DEX, e.g. CHA for a pact weapon.
	 * @param [opts.abilitiesExtraIfProficient] As above, but requires proficiency, e.g. INT for 2024 Bladesong.
	 * @param [opts.damageDice] Alternative damage dice, e.g. from Shillelagh.
	 * @param [opts.bonusToHit]
	 * @param [opts.bonusToHitRanged] E.g. from the Archery fighting style.
	 * @param [opts.bonusDamage]
	 * @param [opts.fnGetBonusDamage] Get bonus damage based on usage, e.g. for Rage.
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
		// Prefer the first ability, if tied
		const ability = abilities.reduce((best, ab) => (abilityMods[ab] || 0) > (abilityMods[best] || 0) ? ab : best);
		const abilityMod = abilityMods[ability] || 0;

		const bonusWeapon = Number(item.bonusWeapon) || 0;
		const toHit = abilityMod + (isProficient ? pb : 0) + bonusWeapon + (Number(item.bonusWeaponAttack) || 0) + bonusToHit + (isRanged ? bonusToHitRanged : 0);
		const dmgBonusBase = abilityMod + bonusWeapon + (Number(item.bonusWeaponDamage) || 0) + bonusDamage;
		// E.g. Rage, Dueling fighting style
		const dmgBonus = dmgBonusBase + (fnGetBonusDamage?.({ability, isRanged, isVersatileLine: false}) || 0);
		const dmgBonusVersatile = dmgBonusBase + (fnGetBonusDamage?.({ability, isRanged, isVersatileLine: true}) || 0);

		const dieMonk = isMonkWeapon ? `1d${this.getMartialArtsDie(monk)}` : null;
		const dmg1 = item.dmg1 ? this._getDiceBest(item.dmg1, dieMonk, damageDice) : null;
		const dmg2Raw = item.dmg2 && props.includes("V") ? this._getDiceBest(item.dmg2, dieMonk, damageDice) : null;
		// Skip if two-handed use is no better, e.g. with Shillelagh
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
	 * @param opts
	 * @param opts.abilityMods
	 * @param opts.pb
	 * @param [opts.monk] `{level, edition, dieFaces?}`, for Martial Arts.
	 * @param [opts.damageDice] E.g. from the Unarmed Fighting style.
	 * @param [opts.abilityExtra] Alternative to STR, e.g. WIS for Arms of the Astral Self.
	 * @param [opts.bonusToHit]
	 * @param [opts.bonusDamage]
	 * @param [opts.bonusDamageStr] Bonus damage when using STR, e.g. from Rage.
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

	/** @param alignment E.g. `"LG"`, `"N"` */
	static getAlignmentDisplay (alignment) {
		if (!alignment || alignment.length > 2) return "";
		return Parser.alignmentListToFull(alignment.split("")).toTitleCase();
	}

	static _SPEED_TYPES_OTHER = ["burrow", "climb", "fly", "swim"];

	/**
	 * Get speeds other than walking.
	 * @param race
	 * @param opts
	 * @param opts.speedWalk
	 * @param [opts.speedsExtra] Speeds from e.g. magic items, as `[{swim: 40}, {fly: "walk"}]`.
	 * @param [opts.fnGetFinal] Apply e.g. conditions to a speed.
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
		const walk = race?.speed?.walk ?? race?.speed;
		// Homebrew may use e.g. "30 ft."
		const num = parseInt(walk?.number ?? walk);
		return Number.isNaN(num) ? 30 : num;
	}

	// endregion
}
