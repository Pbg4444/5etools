import {CharBuilderUtil} from "./charbuilder-util.js";
import {CharBuilderFoundry, CharBuilderFoundryMaps} from "./charbuilder-foundry.js";

/**
 * Field names of the official fillable character sheets.
 * Note that some of the names in the 2014 sheet have trailing spaces.
 */
class CharBuilderPdfMaps {
	static SKILLS = [
		"acrobatics",
		"animal handling",
		"arcana",
		"athletics",
		"deception",
		"history",
		"insight",
		"intimidation",
		"investigation",
		"medicine",
		"nature",
		"perception",
		"performance",
		"persuasion",
		"religion",
		"sleight of hand",
		"stealth",
		"survival",
	];

	/* -------------------------------------------- */

	// region 2014
	static S14_ABILITIES = {
		str: {score: "STR", mod: "STRmod", save: "ST Strength", cbSave: "Check Box 11"},
		dex: {score: "DEX", mod: "DEXmod ", save: "ST Dexterity", cbSave: "Check Box 18"},
		con: {score: "CON", mod: "CONmod", save: "ST Constitution", cbSave: "Check Box 19"},
		int: {score: "INT", mod: "INTmod", save: "ST Intelligence", cbSave: "Check Box 20"},
		wis: {score: "WIS", mod: "WISmod", save: "ST Wisdom", cbSave: "Check Box 21"},
		cha: {score: "CHA", mod: "CHamod", save: "ST Charisma", cbSave: "Check Box 22"},
	};

	static S14_SKILLS = {
		"acrobatics": {val: "Acrobatics", cb: "Check Box 23"},
		"animal handling": {val: "Animal", cb: "Check Box 24"},
		"arcana": {val: "Arcana", cb: "Check Box 25"},
		"athletics": {val: "Athletics", cb: "Check Box 26"},
		"deception": {val: "Deception ", cb: "Check Box 27"},
		"history": {val: "History ", cb: "Check Box 28"},
		"insight": {val: "Insight", cb: "Check Box 29"},
		"intimidation": {val: "Intimidation", cb: "Check Box 30"},
		"investigation": {val: "Investigation ", cb: "Check Box 31"},
		"medicine": {val: "Medicine", cb: "Check Box 32"},
		"nature": {val: "Nature", cb: "Check Box 33"},
		"perception": {val: "Perception ", cb: "Check Box 34"},
		"performance": {val: "Performance", cb: "Check Box 35"},
		"persuasion": {val: "Persuasion", cb: "Check Box 36"},
		"religion": {val: "Religion", cb: "Check Box 37"},
		"sleight of hand": {val: "SleightofHand", cb: "Check Box 38"},
		"stealth": {val: "Stealth ", cb: "Check Box 39"},
		"survival": {val: "Survival", cb: "Check Box 40"},
	};

	static S14_DEATH_SUCCESSES = ["Check Box 12", "Check Box 13", "Check Box 14"];
	static S14_DEATH_FAILURES = ["Check Box 15", "Check Box 16", "Check Box 17"];

	static S14_WEAPONS = [
		{name: "Wpn Name", atk: "Wpn1 AtkBonus", dmg: "Wpn1 Damage"},
		{name: "Wpn Name 2", atk: "Wpn2 AtkBonus ", dmg: "Wpn2 Damage "},
		{name: "Wpn Name 3", atk: "Wpn3 AtkBonus  ", dmg: "Wpn3 Damage "},
	];

	static _getS14SpellLines () {
		const range = (from, to) => [...new Array(to - from + 1)].map((_, i) => from + i);
		const lines = (pairs, rest, cbStart) => [
			...pairs.map(([field, cb]) => ({field: `Spells ${field}`, cb: `Check Box ${cb}`})),
			...rest.map((field, i) => ({field: `Spells ${field}`, cb: `Check Box ${cbStart + i}`})),
		];
		return [
			[1014, 1016, 1017, 1018, 1019, 1020, 1021, 1022].map(field => ({field: `Spells ${field}`, cb: null})),
			lines([[1015, 251], [1023, 309]], range(1024, 1033), 3010),
			lines([[1046, 313], [1034, 310]], range(1035, 1045), 3020),
			lines([[1048, 315], [1047, 314]], range(1049, 1059), 3031),
			lines([[1061, 317], [1060, 316]], range(1062, 1072), 3042),
			lines([[1074, 319], [1073, 318]], range(1075, 1081), 3053),
			lines([[1083, 321], [1082, 320]], range(1084, 1090), 3060),
			lines([[1092, 323], [1091, 322]], range(1093, 1099), 3067),
			lines([[10101, 325], [10100, 324]], range(10102, 10106), 3074),
			lines([[10108, 327], [10107, 326]], [10109, 101010, 101011, 101012, 101013], 3079),
		];
	}

	static S14_SPELL_LINES = this._getS14SpellLines();
	// endregion

	/* -------------------------------------------- */

	// region 2024
	static S24_ABILITIES = {
		str: {mod: "Text21", score: "Text64", save: "Text91", cbSave: "Check Box37"},
		dex: {mod: "Text22", score: "Text66", save: "Text87", cbSave: "Check Box33"},
		con: {mod: "Text24", score: "Text67", save: "Text86", cbSave: "Check Box32"},
		int: {mod: "Text20", score: "Text63", save: "Text69", cbSave: "Check Box4"},
		wis: {mod: "Text23", score: "Text65", save: "Text75", cbSave: "Check Box21"},
		cha: {mod: "Text25", score: "Text68", save: "Text81", cbSave: "Check Box26"},
	};

	static S24_SKILLS = {
		"athletics": {val: "Text92", cb: "Check Box38"},
		"acrobatics": {val: "Text88", cb: "Check Box34"},
		"sleight of hand": {val: "Text89", cb: "Check Box35"},
		"stealth": {val: "Text90", cb: "Check Box36"},
		"arcana": {val: "Text70", cb: "Check Box16"},
		"history": {val: "Text71", cb: "Check Box17"},
		"investigation": {val: "Text72", cb: "Check Box19"},
		"nature": {val: "Text73", cb: "Check Box20"},
		"religion": {val: "Text74", cb: "Check Box18"},
		"animal handling": {val: "Text76", cb: "Check Box22"},
		"insight": {val: "Text77", cb: "Check Box23"},
		"medicine": {val: "Text78", cb: "Check Box25"},
		"perception": {val: "Text79", cb: "Check Box31"},
		"survival": {val: "Text80", cb: "Check Box24"},
		"deception": {val: "Text82", cb: "Check Box27"},
		"intimidation": {val: "Text83", cb: "Check Box28"},
		"performance": {val: "Text84", cb: "Check Box30"},
		"persuasion": {val: "Text85", cb: "Check Box29"},
	};

	static S24_DEATH_SUCCESSES = ["Check Box5", "Check Box6", "Check Box7"];
	static S24_DEATH_FAILURES = ["Check Box8", "Check Box9", "Check Box10"];

	static S24_ARMOR = {light: "Check Box13", medium: "Check Box14", heavy: "Check Box15", shield: "Check Box12"};

	static S24_WEAPONS = [30, 34, 38, 42, 46, 50]
		.map(n => ({name: `Text${n}`, atk: `Text${n + 1}`, dmg: `Text${n + 2}`, notes: `Text${n + 3}`}));

	/** Slot totals, by spell level (1-9). */
	static S24_SLOT_TOTALS = ["Text112", "Text113", "Text114", "Text117", "Text116", "Text115", "Text118", "Text119", "Text120"];

	/** "Expended" checkboxes, by spell level (1-9). */
	static S24_SLOT_EXPENDED = [
		[227, 228, 229, 230],
		[231, 232, 233],
		[234, 235, 236],
		[237, 238, 239],
		[240, 241, 242],
		[243, 244],
		[245, 246],
		[247],
		[248],
	].map(arr => arr.map(n => `Check Box${n}`));

	static S24_COINS = {cp: "Text226", sp: "Text267", ep: "Text268", gp: "Text269", pp: "Text270"};

	static _getS24SpellRows () {
		const range = (from, to) => [...new Array(to - from + 1)].map((_, i) => from + i);
		const t = n => `Text${n}`;

		const level = ["Text105", ...range(121, 149).map(t)];
		const name = ["Text106", ...range(150, 178).map(t)];
		const time = ["Text107", "Text188", ...range(179, 187).map(t), ...range(189, 207).map(t)];
		const rangeFields = ["Text109", ...range(237, 243).map(t), ...range(245, 256).map(t), "Text266", ...range(257, 265).map(t)];
		const notes = ["Text108", ...range(208, 225).map(t), "Text227", "Text228", "Text229", "Text230", "Text244", ...range(231, 236).map(t)];

		const cbs = (a, b, c) => [
			...range(0, 6).map(i => `Check Box${a}.${i}`),
			...range(0, 12).map(i => `Check Box${b}.${i}`),
			...range(0, 9).map(i => `Check Box${c}.${i}`),
		];
		const conc = cbs(252, 255, 258);
		const ritual = cbs(253, 256, 259);
		const material = [...range(0, 6).map(i => `Check Box254.0.${i}`), ...range(0, 12).map(i => `Check Box257.${i}`), ...range(0, 9).map(i => `Check Box260.${i}`)];

		return level.map((_, i) => ({
			level: level[i],
			name: name[i],
			time: time[i],
			range: rangeFields[i],
			notes: notes[i],
			cbConcentration: conc[i],
			cbRitual: ritual[i],
			cbMaterial: material[i],
		}));
	}

	static S24_SPELL_ROWS = this._getS24SpellRows();
	// endregion
}

/**
 * Import from, and export to, the official fillable D&D 5e character sheet PDFs (2014 and 2024 editions).
 */
export class CharBuilderPdf {
	static SHEET_2014 = "2014";
	static SHEET_2024 = "2024";

	static _SHEET_TO_META = {
		[this.SHEET_2014]: {
			name: "D&D 5e Character Sheet (2014)",
			url: "lib/charsheet-pdf/dnd5e-character-sheet-2014.pdf",
		},
		[this.SHEET_2024]: {
			name: "D&D 5e Character Sheet (2024)",
			url: "lib/charsheet-pdf/dnd5e-character-sheet-2024.pdf",
		},
	};

	static getSheetName (sheetType) { return this._SHEET_TO_META[sheetType].name; }

	/** The sheet matching the character's rules edition. */
	static getDefaultSheetType (ui) {
		const ents = [...ui.getClassMetas().map(it => it.cls), ui.race, ui.background].filter(Boolean);
		if (!ents.length) return this.SHEET_2024;
		const cntModern = ents.filter(ent => this._isModernSource(ent.source)).length;
		return cntModern >= ents.length / 2 ? this.SHEET_2024 : this.SHEET_2014;
	}

	static _isModernSource (source) {
		return [Parser.SRC_XPHB, Parser.SRC_XDMG, Parser.SRC_XMM].includes(source);
	}

	/* -------------------------------------------- */

	// region Library loading

	static _pLoadingPdfLib = null;

	static async _pGetPdfLib () {
		if (globalThis.PDFLib) return globalThis.PDFLib;
		this._pLoadingPdfLib ||= new Promise((resolve, reject) => {
			const script = document.createElement("script");
			script.src = "lib/pdf-lib.min.js";
			script.onload = () => resolve(globalThis.PDFLib);
			script.onerror = () => {
				this._pLoadingPdfLib = null;
				reject(new Error(`Failed to load the PDF library!`));
			};
			document.head.appendChild(script);
		});
		return this._pLoadingPdfLib;
	}

	static async _pGetBlankSheetBytes (sheetType) {
		const response = await fetch(this._SHEET_TO_META[sheetType].url);
		if (!response.ok) throw new Error(`Failed to load the blank character sheet (HTTP ${response.status})!`);
		return response.arrayBuffer();
	}

	// endregion

	/* -------------------------------------------- */

	// region Text helpers

	/** Characters which the PDF's standard (WinAnsi-encoded) fonts can display, beyond Latin-1. */
	static _WIN_ANSI_EXTRA = new Set([..."\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178"]);

	static _getSafeText (str) {
		if (str == null) return "";
		return [...`${str}`
			.replace(/\u2212/g, "-")
			.replace(/\u2192/g, "->")
			.replace(/\u00A0/g, " ")
			.replace(/\r\n?/g, "\n")
			.normalize("NFC")]
			.map(ch => {
				const code = ch.codePointAt(0);
				if (ch === "\n" || (code >= 0x20 && code <= 0x7E) || (code >= 0xA0 && code <= 0xFF) || this._WIN_ANSI_EXTRA.has(ch)) return ch;
				// Strip accents where possible, otherwise drop the character
				const decomposed = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
				return [...decomposed].every(c => c.codePointAt(0) <= 0xFF) ? decomposed : "";
			})
			.join("");
	}

	static _getSigned (num) { return CharBuilderUtil.getSignedNumber(num); }

	static _getStripped (str) { return Renderer.stripTags(`${str ?? ""}`); }

	static _getClassLevelText (s) {
		return s.classes
			.map(({cls, sc, level}) => `${cls.name}${sc ? ` (${sc.shortName || sc.name})` : ""} ${level}`)
			.join(" / ");
	}

	static _getProficienciesText (s) {
		const profs = s.proficiencies;
		const fmt = arr => arr.map(it => this._getStripped(it).toTitleCase()).join(", ");
		return [
			profs.armor.length ? `Armor: ${fmt(profs.armor)}` : null,
			profs.weapons.length ? `Weapons: ${fmt(profs.weapons)}` : null,
			(profs.tools.size || profs.toolsText.length) ? `Tools: ${fmt([...profs.tools, ...profs.toolsText])}` : null,
			profs.languages.size ? `Languages: ${fmt([...profs.languages])}` : null,
		].filter(Boolean).join("\n");
	}

	static _getEquipmentText (s) {
		return s.inventory.entries
			.map(it => `${it.quantity > 1 ? `${it.quantity}x ` : ""}${it.name}${it.isEquipped ? " (equipped)" : ""}`)
			.join(", ");
	}

	static _getFeatureList (features) {
		return features
			.map(f => `${f.name}${f.level ? ` (${f.origin} ${f.level})` : ""}`)
			.join("\n");
	}

	static _getSpellTime (sp) {
		try {
			return (sp.time || []).map(it => `${it.number || 1} ${Parser.spTimeUnitToShort(it.unit)}`).join("/");
		} catch (e) {
			return "";
		}
	}

	static _getSpellRange (sp) {
		try {
			return sp.range ? this._getStripped(Parser.spRangeToFull(sp.range)) : "";
		} catch (e) {
			return "";
		}
	}

	/**
	 * Class spells, then those the species, background, and feats grant.
	 * @return {Array<Array<{sp: object, note: string, isGranted: boolean, isPrepared: boolean}>>} By spell level.
	 */
	static _getSpellsByLevel (s) {
		const out = [...new Array(10)].map(() => []);
		const seen = new Set();
		const getKey = sp => `${sp.name}|${sp.source}`.toLowerCase();
		s.spellcasting.forEach(sc => {
			sc.spells.forEach(sp => {
				const key = getKey(sp);
				if (seen.has(key)) return;
				seen.add(key);
				// (A spell in a Wizard's spellbook may not be prepared)
				const isPrepared = sp.level === 0 || !sc.uidsPrepared || sc.uidsPrepared.has(key);
				out[sp.level]?.push({sp, note: sc.cls.name, isGranted: false, isPrepared});
			});
		});
		s.grantedSpells.forEach(gs => {
			gs.spells.forEach(({sp, usage}) => {
				const key = getKey(sp);
				if (seen.has(key)) return;
				seen.add(key);
				out[sp.level]?.push({sp, note: `${gs.name}, ${usage}`, isGranted: true, isPrepared: true});
			});
		});
		return out;
	}

	static _getSlotTotals (s) {
		const totals = [...s.slots.slots];
		const spent = [...s.slotsSpent];
		if (s.slots.pact) {
			totals[s.slots.pact.level - 1] += s.slots.pact.count;
			spent[s.slots.pact.level - 1] += s.pactSpent;
		}
		return {totals, spent};
	}

	// endregion

	/* -------------------------------------------- */

	// region Export

	/**
	 * @return {{text: Object<string, string>, checks: Object<string, boolean>, warnings: string[]}}
	 */
	static getFieldValues (ui, sheetType) {
		const s = ui.summary.getSummary();
		// Milestone characters have no XP to show
		if (!ui.state.isXpLeveling) s.xp = 0;
		return sheetType === this.SHEET_2014 ? this._getFieldValues2014(s) : this._getFieldValues2024(s);
	}

	static _getFieldValues2014 (s) {
		const maps = CharBuilderPdfMaps;
		const text = {};
		const checks = {};
		const warnings = [];
		const sign = this._getSigned.bind(this);

		Object.assign(text, {
			"CharacterName": s.name,
			"CharacterName 2": s.name,
			"ClassLevel": this._getClassLevelText(s),
			"Background": CharBuilderUtil.getEntityDisplayName(s.background),
			"PlayerName": s.playerName,
			"Race ": CharBuilderUtil.getEntityDisplayName(s.race),
			"Alignment": s.alignment ? CharBuilderUtil.getAlignmentDisplay(s.alignment) : "",
			"XP": s.xp ? `${s.xp}` : "",
			"Inspiration": s.play.isInspired ? "Yes" : "",
			"ProfBonus": sign(s.pb),
			"AC": `${s.ac.ac}`,
			"Initiative": sign(s.initiative),
			"Speed": `${s.speedWalk} ft.`,
			"HPMax": `${s.hp.max}`,
			"HPCurrent": `${s.hp.current}`,
			"HPTemp": s.hp.temp ? `${s.hp.temp}` : "",
			"HDTotal": `${s.totalLevel}`,
			"HD": s.hp.hitDice || "",
			"Passive": `${s.passivePerception}`,
			"PersonalityTraits ": s.details.personality || "",
			"Ideals": s.details.ideals || "",
			"Bonds": s.details.bonds || "",
			"Flaws": s.details.flaws || "",
			"ProficienciesLang": this._getProficienciesText(s),
			"Equipment": this._getEquipmentText(s),
			"Age": s.details.age || "",
			"Height": s.details.height || "",
			"Weight": s.details.weight || "",
			"Eyes": s.details.eyes || "",
			"Skin": s.details.skin || "",
			"Hair": s.details.hair || "",
			"Allies": s.details.allies || "",
			"Backstory": [s.details.appearance, s.details.backstory].filter(Boolean).join("\n\n"),
			"Treasure": "",
		});

		Parser.COIN_ABVS.forEach(abv => text[abv.toUpperCase()] = `${s.inventory.currency[abv] || 0}`);

		Object.entries(maps.S14_ABILITIES).forEach(([ab, meta]) => {
			text[meta.score] = `${s.abilities[ab].score}`;
			text[meta.mod] = sign(s.abilities[ab].mod);
			text[meta.save] = sign(s.saves[ab].bonus);
			checks[meta.cbSave] = s.saves[ab].isProficient;
		});

		Object.entries(maps.S14_SKILLS).forEach(([skill, meta]) => {
			text[meta.val] = sign(s.skills[skill].bonus);
			checks[meta.cb] = s.skills[skill].isProficient;
		});

		maps.S14_DEATH_SUCCESSES.forEach((cb, i) => checks[cb] = i < s.play.deathSaveSuccesses);
		maps.S14_DEATH_FAILURES.forEach((cb, i) => checks[cb] = i < s.play.deathSaveFailures);

		// region Attacks
		maps.S14_WEAPONS.forEach((meta, i) => {
			const atk = s.attacks[i];
			text[meta.name] = atk ? atk.item.name : "";
			text[meta.atk] = atk ? sign(atk.toHit) : "";
			text[meta.dmg] = atk ? `${atk.damage || ""} ${atk.damageType ? Parser.dmgTypeToFull(atk.damageType) : ""}`.trim() : "";
		});
		text["AttacksSpellcasting"] = [
			...s.attacks.slice(maps.S14_WEAPONS.length).map(atk => `${atk.item.name}: ${sign(atk.toHit)}, ${atk.damage || ""} ${atk.damageType ? Parser.dmgTypeToFull(atk.damageType) : ""}`.trim()),
			...s.spellcasting.map(sc => `${sc.cls.name} spells: save DC ${sc.dc}, ${sign(sc.attack)} to hit`),
		].join("\n");
		// endregion

		// region Features
		const featuresClass = s.features.filter(f => f.origin !== "Species" && f.origin !== "Background" && f.origin !== "Feat");
		const featuresOther = s.features.filter(f => f.origin === "Species" || f.origin === "Background" || f.origin === "Feat");
		text["Features and Traits"] = this._getFeatureList(featuresClass);
		text["Feat+Traits"] = ["Species", "Background", "Feat"]
			.map(origin => {
				const names = featuresOther.filter(f => f.origin === origin).map(f => f.name);
				if (!names.length) return null;
				return `${origin === "Feat" ? "Feats" : origin}: ${names.join(", ")}`;
			})
			.filter(Boolean)
			.join("\n");
		// endregion

		// region Spellcasting
		if (s.spellcasting.length) {
			text["Spellcasting Class 2"] = s.spellcasting.map(sc => sc.cls.name).join(" / ");
			text["SpellcastingAbility 2"] = [...new Set(s.spellcasting.map(sc => sc.ability.toUpperCase()))].join(" / ");
			text["SpellSaveDC  2"] = [...new Set(s.spellcasting.map(sc => sc.dc))].join(" / ");
			text["SpellAtkBonus 2"] = [...new Set(s.spellcasting.map(sc => sign(sc.attack)))].join(" / ");
		}

		const {totals, spent} = this._getSlotTotals(s);
		totals.forEach((total, i) => {
			text[`SlotsTotal ${19 + i}`] = total ? `${total}` : "";
			// Despite its name, this is the sheet's "slots expended" box
			text[`SlotsRemaining ${19 + i}`] = total && spent[i] ? `${spent[i]}` : "";
		});

		const spellsByLevel = this._getSpellsByLevel(s);
		const overflow = [];
		maps.S14_SPELL_LINES.forEach((lines, lvl) => {
			const spells = spellsByLevel[lvl];
			lines.forEach((line, i) => {
				const meta = spells[i];
				text[line.field] = meta ? `${meta.sp.name}${meta.isGranted ? ` (${meta.note})` : ""}` : "";
				if (line.cb) checks[line.cb] = !!meta?.isPrepared;
			});
			if (spells.length > lines.length) overflow.push(...spells.slice(lines.length).map(it => it.sp.name));
		});
		if (overflow.length) warnings.push(`Some spells did not fit on the sheet: ${overflow.join(", ")}.`);
		// endregion

		return {text, checks, warnings};
	}

	static _getFieldValues2024 (s) {
		const maps = CharBuilderPdfMaps;
		const text = {};
		const checks = {};
		const warnings = [];
		const sign = this._getSigned.bind(this);

		const isMulti = s.classes.length > 1;
		const hdSpent = s.hp.hitDicePools.map(it => it.spent).sum();

		Object.assign(text, {
			"Text1": s.name,
			"Text6": CharBuilderUtil.getEntityDisplayName(s.background),
			"Text7": isMulti ? s.classes.map(({cls, level}) => `${cls.name} ${level}`).join(" / ") : (s.classes[0]?.cls.name || ""),
			"Text8": CharBuilderUtil.getEntityDisplayName(s.race),
			"Text9": s.classes.filter(it => it.sc).map(({sc}) => sc.shortName || sc.name).join(" / "),
			"Text11": `${s.totalLevel}`,
			"Text12": s.xp ? `${s.xp}` : "",
			"Text13": `${s.ac.ac}`,
			"Text14": `${s.hp.current}`,
			"Text15": s.hp.temp ? `${s.hp.temp}` : "",
			"Text16": `${s.hp.max}`,
			"Text17": s.hp.hitDice || "",
			"Text18": hdSpent ? `${hdSpent}` : "",
			"Text19": sign(s.pb),
			"Text26": sign(s.initiative),
			"Text27": `${s.speedWalk} ft.`,
			"Text28": s.size ? Parser.sizeAbvToFull(s.size) : "",
			"Text29": `${s.passivePerception}`,
			"Text59": s.proficiencies.weapons.map(it => this._getStripped(it).toTitleCase()).join(", "),
			"Text60": [...s.proficiencies.tools, ...s.proficiencies.toolsText].map(it => this._getStripped(it).toTitleCase()).join(", "),
			"Text96": [
				s.details.appearance,
				[s.details.age && `Age: ${s.details.age}`, s.details.height && `Height: ${s.details.height}`, s.details.weight && `Weight: ${s.details.weight}`, s.details.eyes && `Eyes: ${s.details.eyes}`, s.details.hair && `Hair: ${s.details.hair}`, s.details.skin && `Skin: ${s.details.skin}`].filter(Boolean).join(", "),
			].filter(Boolean).join("\n"),
			"Text97": [
				s.details.personality && `Personality: ${s.details.personality}`,
				s.details.ideals && `Ideals: ${s.details.ideals}`,
				s.details.bonds && `Bonds: ${s.details.bonds}`,
				s.details.flaws && `Flaws: ${s.details.flaws}`,
				s.details.backstory,
			].filter(Boolean).join("\n"),
			"Text100": s.alignment ? CharBuilderUtil.getAlignmentDisplay(s.alignment) : "",
			"Text98": [...s.proficiencies.languages].map(it => it.toTitleCase()).join(", "),
			"Text99": this._getEquipmentText(s),
		});

		Object.entries(maps.S24_COINS).forEach(([abv, field]) => text[field] = `${s.inventory.currency[abv] || 0}`);

		checks["Check Box11"] = s.play.isInspired;
		checks["Check Box3"] = !!s.ac.shield;

		Object.entries(maps.S24_ABILITIES).forEach(([ab, meta]) => {
			text[meta.score] = `${s.abilities[ab].score}`;
			text[meta.mod] = sign(s.abilities[ab].mod);
			text[meta.save] = sign(s.saves[ab].bonus);
			checks[meta.cbSave] = s.saves[ab].isProficient;
		});

		Object.entries(maps.S24_SKILLS).forEach(([skill, meta]) => {
			text[meta.val] = sign(s.skills[skill].bonus);
			checks[meta.cb] = s.skills[skill].isProficient;
		});

		maps.S24_DEATH_SUCCESSES.forEach((cb, i) => checks[cb] = i < s.play.deathSaveSuccesses);
		maps.S24_DEATH_FAILURES.forEach((cb, i) => checks[cb] = i < s.play.deathSaveFailures);

		const armorNorm = [...s.proficiencies.armorNorm].map(it => this._getStripped(it).toLowerCase());
		Object.entries(maps.S24_ARMOR).forEach(([key, cb]) => checks[cb] = armorNorm.some(it => it.startsWith(key)));

		// region Attacks
		maps.S24_WEAPONS.forEach((meta, i) => {
			const atk = s.attacks[i];
			text[meta.name] = atk ? atk.item.name : "";
			text[meta.atk] = atk ? sign(atk.toHit) : "";
			text[meta.dmg] = atk ? `${atk.damage || ""} ${atk.damageType ? Parser.dmgTypeToFull(atk.damageType) : ""}`.trim() : "";
			text[meta.notes] = atk?.item.mastery?.length ? `Mastery: ${atk.item.mastery.map(it => this._getStripped(`{@itemMastery ${it}}`)).join(", ")}` : "";
		});
		if (s.attacks.length > maps.S24_WEAPONS.length) warnings.push(`Some weapons did not fit on the sheet: ${s.attacks.slice(maps.S24_WEAPONS.length).map(it => it.item.name).join(", ")}.`);
		// endregion

		// region Features
		const featuresClass = s.features.filter(f => f.origin !== "Species" && f.origin !== "Background" && f.origin !== "Feat");
		const ixHalf = Math.ceil(featuresClass.length / 2);
		text["Text54"] = this._getFeatureList(featuresClass.slice(0, ixHalf));
		text["Text55"] = this._getFeatureList(featuresClass.slice(ixHalf));
		text["Text57"] = s.features.filter(f => f.origin === "Species").map(f => f.name).join("\n");
		text["Text58"] = s.features.filter(f => f.origin === "Feat" || f.origin === "Background").map(f => f.name).join("\n");
		// endregion

		// region Spellcasting
		if (s.spellcasting.length) {
			text["Text111"] = [...new Set(s.spellcasting.map(sc => Parser.attAbvToFull(sc.ability)))].join(" / ");
			text["Text93"] = [...new Set(s.spellcasting.map(sc => sign(s.abilities[sc.ability].mod)))].join(" / ");
			text["Text94"] = [...new Set(s.spellcasting.map(sc => sc.dc))].join(" / ");
			text["Text95"] = [...new Set(s.spellcasting.map(sc => sign(sc.attack)))].join(" / ");
		}

		const {totals, spent} = this._getSlotTotals(s);
		maps.S24_SLOT_TOTALS.forEach((field, i) => text[field] = totals[i] ? `${totals[i]}` : "");
		maps.S24_SLOT_EXPENDED.forEach((cbs, i) => cbs.forEach((cb, j) => checks[cb] = j < Math.min(spent[i], totals[i])));

		const spells = this._getSpellsByLevel(s).flat();
		maps.S24_SPELL_ROWS.forEach((row, i) => {
			const meta = spells[i];
			const sp = meta?.sp;
			text[row.level] = sp ? `${sp.level}` : "";
			text[row.name] = sp ? sp.name : "";
			text[row.time] = sp ? this._getSpellTime(sp) : "";
			text[row.range] = sp ? this._getSpellRange(sp) : "";
			text[row.notes] = sp && (s.spellcasting.length > 1 || meta.isGranted) ? meta.note : "";
			checks[row.cbConcentration] = !!sp?.duration?.some(it => it.concentration);
			checks[row.cbRitual] = !!sp?.meta?.ritual;
			checks[row.cbMaterial] = !!sp?.components?.m;
		});
		if (spells.length > maps.S24_SPELL_ROWS.length) warnings.push(`Some spells did not fit on the sheet: ${spells.slice(maps.S24_SPELL_ROWS.length).map(it => it.sp.name).join(", ")}.`);
		// endregion

		return {text, checks, warnings};
	}

	/**
	 * Fill in a blank official character sheet.
	 * @return {Promise<{bytes: Uint8Array, warnings: string[]}>}
	 */
	static async pGetFilledPdf (ui, sheetType) {
		const PDFLib = await this._pGetPdfLib();
		const bytesBlank = await this._pGetBlankSheetBytes(sheetType);

		const doc = await PDFLib.PDFDocument.load(bytesBlank);
		const form = doc.getForm();
		const {text, checks, warnings} = this.getFieldValues(ui, sheetType);

		const fieldsByName = Object.fromEntries(form.getFields().map(field => [field.getName(), field]));
		const missing = [];
		const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);

		Object.entries(text).forEach(([name, value]) => {
			const field = fieldsByName[name];
			if (!field) return missing.push(name);
			if (!(field instanceof PDFLib.PDFTextField)) return;

			let str = this._getSafeText(value);
			const maxLen = field.getMaxLength?.();
			if (maxLen) str = str.slice(0, maxLen);

			const rect = field.acroField.getWidgets()[0]?.getRectangle();
			const fontSize = rect ? this._getFittedFontSize({font, str, rect, isMultiline: field.isMultiline()}) : 9;

			// Point the field at the sheet's own Helvetica, so that PDF viewers can re-draw it when edited
			const da = PDFLib.PDFString.of(`/Helv ${fontSize} Tf 0 g`);
			field.acroField.dict.set(PDFLib.PDFName.of("DA"), da);
			field.setText(str);
			field.setFontSize(fontSize);
			field.updateAppearances(font);
			field.acroField.dict.set(PDFLib.PDFName.of("DA"), da);
		});

		Object.entries(checks).forEach(([name, isChecked]) => {
			const field = fieldsByName[name];
			if (!field) return missing.push(name);
			if (!(field instanceof PDFLib.PDFCheckBox)) return;
			if (isChecked) field.check();
			else field.uncheck();
		});

		if (missing.length) {
			// eslint-disable-next-line no-console
			console.warn(`Character sheet fields not found: ${missing.join(", ")}`);
		}

		const bytes = await doc.save({updateFieldAppearances: false});
		return {bytes, warnings};
	}

	/** The largest font size (within reason) at which the text fits in the field. */
	static _getFittedFontSize ({font, str, rect, isMultiline}) {
		const padding = 2;
		const width = rect.width - padding * 2;
		const height = rect.height - padding * 2;
		const sizeMax = isMultiline ? 10 : Math.min(12, Math.max(5, height * 0.75));
		const sizeMin = 4;
		if (!str) return Math.round(sizeMax * 2) / 2;

		for (let size = Math.floor(sizeMax * 2) / 2; size > sizeMin; size -= 0.5) {
			if (!isMultiline) {
				if (font.widthOfTextAtSize(str, size) <= width) return size;
				continue;
			}

			const lineHeight = font.heightAtSize(size) * 1.15;
			let cntLines = 0;
			str.split("\n").forEach(para => {
				let lineWidth = 0;
				cntLines++;
				para.split(/(\s+)/).filter(Boolean).forEach(word => {
					const wordWidth = font.widthOfTextAtSize(word, size);
					if (lineWidth && lineWidth + wordWidth > width && !/^\s+$/.test(word)) {
						cntLines++;
						lineWidth = wordWidth;
					} else lineWidth += wordWidth;
				});
			});
			if (cntLines * lineHeight <= height) return size;
		}
		return sizeMin;
	}

	static async pDoExport (ui, sheetType) {
		const {bytes, warnings} = await this.pGetFilledPdf(ui, sheetType);
		const name = (ui.getCharacterName() || "character").replace(/[^-\w ]+/g, "").trim() || "character";
		const blob = new Blob([bytes], {type: "application/pdf"});
		this._doDownloadBlob(`${name} (${sheetType}).pdf`, blob);
		return warnings;
	}

	/** Export with user feedback (a toast, or a list of anything which did not fit). */
	static async pDoExportWithUi (ui, sheetType) {
		try {
			const warnings = await this.pDoExport(ui, sheetType);
			if (!warnings.length) return JqueryUtil.doToast(`Exported to the ${this.getSheetName(sheetType)}!`);
			JqueryUtil.doToast({type: "warning", content: `Exported to the ${this.getSheetName(sheetType)}. ${warnings.join(" ")}`});
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to export to PDF! ${VeCt.STR_SEE_CONSOLE}`});
			throw e;
		}
	}

	static isPdfFile (file) { return file.type === "application/pdf" || /\.pdf$/i.test(file.name || ""); }

	/** Ask the user to pick a file. Resolves `null` if cancelled. */
	static pGetUserFile ({accept}) {
		return new Promise(resolve => {
			const ipt = document.createElement("input");
			ipt.type = "file";
			ipt.accept = accept;
			ipt.className = "ve-hidden";
			ipt.addEventListener("change", () => {
				resolve(ipt.files?.[0] || null);
				ipt.remove();
			});
			ipt.addEventListener("cancel", () => {
				resolve(null);
				ipt.remove();
			});
			document.body.appendChild(ipt);
			ipt.click();
		});
	}

	static _doDownloadBlob (filename, blob) {
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = filename;
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 30_000);
	}

	// endregion

	/* -------------------------------------------- */

	// region Import

	/** Read the form fields of a filled character sheet. */
	static async pGetFieldValuesFromPdf (bytes) {
		const PDFLib = await this._pGetPdfLib();
		const doc = await PDFLib.PDFDocument.load(bytes, {ignoreEncryption: true});
		const form = doc.getForm();

		const text = {};
		const checks = {};
		form.getFields().forEach(field => {
			const name = field.getName();
			if (field instanceof PDFLib.PDFTextField) text[name] = field.getText() || "";
			else if (field instanceof PDFLib.PDFCheckBox) checks[name] = field.isChecked();
		});
		return {text, checks};
	}

	static getSheetType ({text, checks}) {
		if ("ClassLevel" in text && "Race " in text) return this.SHEET_2014;
		if ("Text1" in text && "Text111" in text && "Text270" in text) return this.SHEET_2024;
		return null;
	}

	static _getNum (str) {
		const m = /-?\d+/.exec(`${str ?? ""}`.replace(/,/g, ""));
		return m ? Number(m[0]) : null;
	}

	/**
	 * Parse e.g. "Fighter 3 (Champion) / Wizard 2", "Rogue 5", "Cleric (Life Domain) 3".
	 * @return {Array<{name: string, subclass: ?string, level: ?number}>}
	 */
	static _getParsedClasses (str) {
		return `${str || ""}`
			.split(/\s*(?:\/|,|;|\n|\band\b)\s*/i)
			.map(it => it.trim())
			.filter(Boolean)
			.map(part => {
				let subclass = null;
				const mSub = /\(([^)]+)\)/.exec(part);
				if (mSub) {
					subclass = mSub[1].trim();
					part = part.replace(mSub[0], " ");
				}
				const mLevel = /\b(?:level|lvl\.?)?\s*(\d+)\b/i.exec(part);
				const level = mLevel ? Number(mLevel[1]) : null;
				const name = part.replace(/\b(?:level|lvl\.?)\b/ig, "").replace(/\d+(?:st|nd|rd|th)?/g, "").trim();
				return {name, subclass, level};
			})
			.filter(it => it.name);
	}

	static _getSplitList (str) {
		return `${str || ""}`
			.split(/\s*(?:\n|,|;)\s*/)
			.map(it => it.trim())
			.filter(Boolean);
	}

	/** Parse an equipment line, e.g. "2x Dagger", "Dagger (2)", "Torch x10". */
	/** e.g. "Daggers" -> "Dagger", where only the latter is an item. */
	static _getSingularItemName (name, {itemNamesKnown}) {
		if (!itemNamesKnown || itemNamesKnown.has(name.toLowerCase())) return name;
		const cand = [name.replace(/es$/i, ""), name.replace(/s$/i, "")].find(it => it !== name && itemNamesKnown.has(it.toLowerCase()));
		return cand || name;
	}

	static _getParsedItem (str, {itemNamesKnown = null} = {}) {
		const name = str.replace(/\s*\((?:equipped|worn|attuned)\)\s*/ig, " ").trim();

		const mPrefix = /^(\d+)\s*[x\u00D7]?\s+(.+)$/i.exec(name);
		if (mPrefix) return {name: this._getSingularItemName(mPrefix[2].trim(), {itemNamesKnown}), quantity: Math.max(1, Number(mPrefix[1]))};

		// e.g. "Crossbow Bolts (20)" is an item's name, rather than a quantity
		if (itemNamesKnown?.has(name.toLowerCase())) return {name, quantity: 1};

		const mSuffix = /^(.+?)\s*\((\d+)\)$/.exec(name) || /^(.+?)\s*[x\u00D7]\s*(\d+)$/i.exec(name);
		if (mSuffix) return {name: mSuffix[1].trim(), quantity: Math.max(1, Number(mSuffix[2]))};

		return {name, quantity: 1};
	}

	/** Convert the sheet's fields to a (minimal) Foundry dnd5e actor, so that the Foundry importer can be reused. */
	static _getPseudoActor ({ui, text, checks, sheetType}) {
		const maps = CharBuilderPdfMaps;
		const is2014 = sheetType === this.SHEET_2014;

		const items = [];
		const rules = is2014 ? "2014" : "2024";
		const getId = () => CryptUtil.uid().replace(/-/g, "").slice(0, 16);
		const addItem = (type, name, system = {}) => items.push({_id: getId(), type, name, system: {source: {rules}, ...system}});

		// region Classes
		const totalLevel = this._getNum(is2014 ? null : text["Text11"]);
		let classes = this._getParsedClasses(is2014 ? text["ClassLevel"] : text["Text7"]);
		if (!is2014) {
			const subclasses = this._getSplitList(`${text["Text9"] || ""}`.replace(/\//g, ","));
			classes = classes.map((it, i) => ({...it, subclass: it.subclass || subclasses[i] || null}));
			if (classes.length === 1 && classes[0].level == null) classes[0].level = totalLevel || 1;
		}
		classes.forEach(({name, subclass, level}) => {
			const identifier = CharBuilderFoundry.getIdentifier(name);
			addItem("class", name, {levels: level || 1, identifier});
			if (subclass) addItem("subclass", subclass, {classIdentifier: identifier});
		});
		// endregion

		const race = is2014 ? text["Race "] : text["Text8"];
		const background = is2014 ? text["Background"] : text["Text6"];
		if (race?.trim()) addItem("race", race.trim());
		if (background?.trim()) addItem("background", background.trim());

		// region Abilities, saves and skills
		const abilityMaps = is2014 ? maps.S14_ABILITIES : maps.S24_ABILITIES;
		const skillMaps = is2014 ? maps.S14_SKILLS : maps.S24_SKILLS;

		const abilities = {};
		const mods = {};
		Object.entries(abilityMaps).forEach(([ab, meta]) => {
			const score = this._getNum(text[meta.score]) ?? 10;
			mods[ab] = CharBuilderUtil.getAbilityMod(score);
			abilities[ab] = {value: score, proficient: checks[meta.cbSave] ? 1 : 0};
		});

		const pb = this._getNum(is2014 ? text["ProfBonus"] : text["Text19"]) || CharBuilderUtil.getProficiencyBonus(classes.map(it => it.level || 1).sum() || totalLevel || 1);
		const skills = {};
		Object.entries(skillMaps).forEach(([skill, meta]) => {
			const key = CharBuilderFoundryMaps.SKILL_TO_KEY[skill];
			if (!key) return;
			const bonus = this._getNum(text[meta.val]);
			const ab = Parser.SKILL_TO_ATB_ABV[skill];
			let value = checks[meta.cb] ? 1 : 0;
			// The sheets have no box for expertise; infer it from the bonus
			if (value && bonus != null && bonus === mods[ab] + pb * 2) value = 2;
			skills[key] = {value};
		});
		// endregion

		// region Inventory
		const weaponMaps = is2014 ? maps.S14_WEAPONS : maps.S24_WEAPONS;
		const itemNamesKnown = new Set(ui.items.map(it => it.name.toLowerCase()));
		const itemNames = new Set();
		this._getSplitList(is2014 ? text["Equipment"] : text["Text99"])
			.map(it => this._getParsedItem(it, {itemNamesKnown}))
			.forEach(({name, quantity}) => {
				itemNames.add(name.toLowerCase());
				addItem("loot", name, {quantity});
			});
		weaponMaps
			.map(meta => (text[meta.name] || "").trim())
			.filter(name => name && !itemNames.has(name.toLowerCase()))
			.forEach(name => {
				itemNames.add(name.toLowerCase());
				addItem("weapon", name, {quantity: 1});
			});

		const currency = Object.fromEntries(Parser.COIN_ABVS.map(abv => [abv, this._getNum(is2014 ? text[abv.toUpperCase()] : text[maps.S24_COINS[abv]]) || 0]));
		// endregion

		// region Spells
		const spellNames = is2014
			? maps.S14_SPELL_LINES.flatMap((lines, lvl) => lines.map(line => ({name: text[line.field], level: lvl})))
			: maps.S24_SPELL_ROWS.map(row => ({name: text[row.name], level: this._getNum(text[row.level])}));
		spellNames
			.filter(it => it.name?.trim())
			.forEach(({name, level}) => addItem("spell", name.trim(), {level: level ?? 0, preparation: {mode: "prepared"}}));
		// endregion

		const languages = is2014
			? this._getProfLineFromProfText(text["ProficienciesLang"], "languages?")
			: this._getSplitList(text["Text98"]);
		// Tool proficiencies; the importer matches these (like languages) against the builder's proficiency choices
		const tools = is2014 ? this._getProfLineFromProfText(text["ProficienciesLang"], "tools?") : this._getSplitList(text["Text60"]);

		const deathSuccess = (is2014 ? maps.S14_DEATH_SUCCESSES : maps.S24_DEATH_SUCCESSES).filter(cb => checks[cb]).length;
		const deathFailure = (is2014 ? maps.S14_DEATH_FAILURES : maps.S24_DEATH_FAILURES).filter(cb => checks[cb]).length;

		return {
			name: (is2014 ? text["CharacterName"] : text["Text1"])?.trim() || "",
			type: "character",
			system: {
				abilities,
				skills,
				currency,
				attributes: {
					hp: {
						value: this._getNum(is2014 ? text["HPCurrent"] : text["Text14"]),
						max: this._getNum(is2014 ? text["HPMax"] : text["Text16"]),
						temp: this._getNum(is2014 ? text["HPTemp"] : text["Text15"]),
					},
					death: {success: deathSuccess, failure: deathFailure},
				},
				details: {
					alignment: (is2014 ? text["Alignment"] : text["Text100"])?.trim() || "",
					xp: {value: this._getNum(is2014 ? text["XP"] : text["Text12"]) || 0},
					...(is2014
						? {
							trait: text["PersonalityTraits "] || "",
							ideal: text["Ideals"] || "",
							bond: text["Bonds"] || "",
							flaw: text["Flaws"] || "",
							age: text["Age"] || "",
							height: text["Height"] || "",
							weight: text["Weight"] || "",
							eyes: text["Eyes"] || "",
							skin: text["Skin"] || "",
							hair: text["Hair"] || "",
							biography: {value: this._getTextAsHtml(text["Backstory"])},
						}
						: this._getDetails2024(text)),
				},
				traits: {
					languages: {value: [], custom: [...languages, ...tools].join(";")},
				},
			},
			items,
		};
	}

	/** Split the 2024 sheet's combined text boxes back into their parts (as written on export). */
	static _getDetails2024 (text) {
		const out = {};

		const linesPersonality = `${text["Text97"] || ""}`.split("\n");
		const propToLabel = {trait: "personality", ideal: "ideals?", bond: "bonds?", flaw: "flaws?"};
		const linesBackstory = linesPersonality.filter(line => {
			const prop = Object.keys(propToLabel).find(prop => new RegExp(`^\\s*${propToLabel[prop]}(?: traits?)?\\s*:`, "i").test(line));
			if (!prop) return true;
			out[prop] = line.replace(/^[^:]*:\s*/, "").trim();
			return false;
		});
		out.biography = {value: this._getTextAsHtml(linesBackstory.join("\n").trim())};

		const linesAppearance = `${text["Text96"] || ""}`.split("\n");
		const propsBody = ["age", "height", "weight", "eyes", "hair", "skin"];
		const linesAppearanceOther = linesAppearance.filter(line => {
			const parts = line.split(/\s*,\s*/).map(part => /^\s*(\w+)\s*:\s*(.*)$/.exec(part));
			if (!parts.length || !parts.every(m => m && propsBody.includes(m[1].toLowerCase()))) return true;
			parts.forEach(m => out[m[1].toLowerCase()] = m[2].trim());
			return false;
		});
		out.appearance = linesAppearanceOther.join("\n").trim();

		return out;
	}

	static _getTextAsHtml (str) {
		const ele = document.createElement("p");
		return `${str || ""}`.split("\n").map(line => {
			ele.textContent = line;
			return `<p>${ele.innerHTML}</p>`;
		}).join("");
	}

	static _getProfLineFromProfText (str, reLabel) {
		const re = new RegExp(`^\\s*${reLabel}\\s*:`, "i");
		const line = `${str || ""}`.split(/\n/).find(it => re.test(it));
		return line ? this._getSplitList(line.replace(re, "")) : [];
	}

	/**
	 * Apply a filled official character sheet to the builder, which should have been reset beforehand.
	 * @return {Promise<string[]>} Warnings.
	 */
	static async pDoImport (ui, bytes) {
		const fieldValues = await this.pGetFieldValuesFromPdf(bytes);
		const sheetType = this.getSheetType(fieldValues);
		if (!sheetType) throw new Error(`This PDF is not an official D&D 5e character sheet (2014 or 2024) with fillable fields.`);

		const {text, checks} = fieldValues;
		const actor = this._getPseudoActor({ui, text, checks, sheetType});
		const warnings = CharBuilderFoundry.doImportActor(ui, actor);

		// region Sheet-specific extras
		const is2014 = sheetType === this.SHEET_2014;
		const toAssign = {
			isInspired: is2014 ? !!`${text["Inspiration"] || ""}`.trim() : !!checks["Check Box11"],
			deathSaveSuccesses: actor.system.attributes.death.success,
			deathSaveFailures: actor.system.attributes.death.failure,
		};
		if (is2014) {
			toAssign.playerName = text["PlayerName"] || "";
			toAssign.allies = text["Allies"] || "";
			// Kept at the end of the backstory, which also holds any other imported notes
			if (text["Treasure"]) toAssign.backstory = [ui.state.backstory?.trim(), `Treasure: ${text["Treasure"]}`].filter(Boolean).join("\n\n");
		}

		const hp = actor.system.attributes.hp;
		const hpMax = ui.summary.getSummary().hp.max;
		if (hp.value != null && hp.value !== hpMax) toAssign.hpCurrent = Math.max(0, Math.min(hpMax, hp.value));
		if (hp.temp) toAssign.hpTemp = hp.temp;
		ui.proxyAssignSimple("state", toAssign);

		// Saving throw proficiencies which the classes don't grant (e.g. from feats)
		const summary = ui.summary.getSummary();
		const saveOverrides = {};
		Object.entries(actor.system.abilities).forEach(([ab, meta]) => {
			if (!!meta.proficient !== summary.saves[ab].isProficient) saveOverrides[ab] = !!meta.proficient;
		});
		if (Object.keys(saveOverrides).length) ui.state.saveOverrides = saveOverrides;

		// Skill proficiencies which could not be matched to a choice in the builder
		const keyToSkill = CharBuilderFoundryMaps.getInverted(CharBuilderFoundryMaps.SKILL_TO_KEY);
		const skillOverrides = {};
		Object.entries(actor.system.skills).forEach(([key, {value}]) => {
			const skill = keyToSkill[key];
			if (!skill || !value || summary.skills[skill]?.isProficient) return;
			skillOverrides[skill] = value;
		});
		if (Object.keys(skillOverrides).length) ui.state.skillOverrides = skillOverrides;
		// endregion

		return {sheetType, warnings};
	}

	// endregion
}
