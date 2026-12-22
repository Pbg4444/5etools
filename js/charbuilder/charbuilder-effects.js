import {CharBuilderItemEffects} from "./charbuilder-item-effects.js";
import {CharBuilderResources} from "./charbuilder-resources.js";
import {CharBuilderUtil} from "./charbuilder-util.js";

/**
 * Toggleable effects from features (e.g. Rage), spells (e.g. Bless), situations (e.g. half cover), and items.
 * Active effects are stored in the `effectsActive` state, as `{[id]: true}` or `{[id]: {level: 3}}`.
 */
export class CharBuilderEffects {
	static KIND_FEATURE = "feature";
	static KIND_SPELL = "spell";
	static KIND_SITUATION = "situation";
	static KIND_ITEM = "item";

	static _DAMAGE_PHYSICAL = ["bludgeoning", "piercing", "slashing"];

	static _getResistAllExcept (...except) { return Parser.DMG_TYPES.filter(it => !except.includes(it)); }

	static _adv (...rolls) { return {type: "adv", rolls}; }
	static _dis (...rolls) { return {type: "dis", rolls}; }
	static _dice (value, ...rolls) { return {type: "dice", rolls, value}; }
	static _bonus (value, ...rolls) { return {type: "bonus", rolls, value}; }

	/* -------------------------------------------- */

	// region Features

	/** `fnGet` returns the changes made by the effect, or `null` if the character does not have it. */
	static _FEATURES = [
		{
			id: "rage",
			name: "Rage",
			rx: /^rage$/i,
			fnGet: ctx => {
				const meta = ctx.getClass("Barbarian");
				if (!meta) return null;
				const damage = CharBuilderResources.getClassTableValue(meta.cls, /^Rage Damage$/i, meta.level) || 2;
				const isOne = meta.cls.edition === "one";
				// Totem Warrior options
				const isBear = ctx.features.some(f => f.name === "Bear" && /\bresistance to all damage except psychic\b/i.test(CharBuilderUtil.getEntriesText(f.entity.entries)));
				const isElk = ctx.features.some(f => f.name === "Elk" && /\bwalking speed increases by 15 feet\b/i.test(CharBuilderUtil.getEntriesText(f.entity.entries)));
				return {
					blockedBy: ctx.isHeavyArmor ? "heavy armor" : null,
					damageBonusStr: damage,
					resist: isBear ? this._getResistAllExcept("psychic") : this._DAMAGE_PHYSICAL,
					rolls: [this._adv("check:str", "save:str")],
					speedBonus: isElk ? 15 : 0,
					isNoCasting: true,
					notes: [
						`+${damage} damage with Strength-based weapon attacks${isOne ? " and unarmed strikes" : ""}`,
						isBear ? "Resistance to all damage except psychic" : "Resistance to bludgeoning, piercing, and slashing damage",
						"Advantage on Strength checks and saving throws",
						...(isElk ? ["+15 ft. walking speed (Elk)"] : []),
						"Can't cast or concentrate on spells",
					],
				};
			},
		},
		{
			id: "bladesong",
			name: "Bladesong",
			rx: /^bladesong$/i,
			fnGet: ctx => {
				const meta = ctx.metas.find(({cls, sc}) => cls.name === "Wizard" && /^bladesing/i.test(sc?.name || ""));
				if (!meta) return null;
				const acBonus = Math.max(1, ctx.mods.int || 0);
				// 2014 allows light armor
				const isOne = meta.sc.edition === "one";
				const isArmorBlocking = ctx.armorTypes.some(it => isOne || it !== Parser.ITM_TYP_ABV__LIGHT_ARMOR);
				return {
					blockedBy: ctx.isShield ? "a shield" : isArmorBlocking ? (isOne ? "armor" : "medium or heavy armor") : null,
					acBonus,
					weaponAbility: isOne ? "int" : null,
					speedBonus: 10,
					rolls: [this._adv("skill:acrobatics"), this._bonus(acBonus, "save:concentration")],
					notes: [
						`+${acBonus} to AC (Intelligence modifier)`,
						"+10 ft. walking speed",
						"Advantage on Dexterity (Acrobatics) checks",
						"Add your Intelligence modifier to Constitution saves to keep concentration",
						...(isOne ? ["Use Intelligence for the attack and damage rolls of weapons you are proficient with"] : []),
					],
				};
			},
		},
		{
			id: "shellDefense",
			name: "Shell Defense",
			rx: /^shell defense$/i,
			fnGet: () => ({
				acBonus: 4,
				isSpeedZero: true,
				rolls: [this._adv("save:str", "save:con"), this._dis("save:dex")],
				notes: [
					"+4 to AC",
					"Advantage on Strength and Constitution saving throws; disadvantage on Dexterity saving throws",
					"Prone, speed 0, no reactions; the only action you can take is a Bonus Action to emerge",
				],
			}),
		},
		{
			id: "recklessAttack",
			name: "Reckless Attack",
			rx: /^reckless attack$/i,
			fnGet: ctx => {
				const isOne = ctx.getClass("Barbarian")?.cls.edition === "one";
				return {
					rolls: [this._adv(isOne ? "attack:str" : "attack:str&attack:melee")],
					notes: [`Advantage on ${isOne ? "" : "melee "}attack rolls using Strength this turn`, "Attack rolls against you have advantage until your next turn"],
				};
			},
		},
		{
			id: "rageOfTheGods",
			name: "Rage of the Gods",
			rx: /^rage of the gods$/i,
			fnGet: () => ({
				speeds: {fly: "walk"},
				resist: ["necrotic", "psychic", "radiant"],
				notes: [
					"Flying speed equal to your speed, and you can hover",
					"Resistance to necrotic, psychic, and radiant damage",
					"Reaction: expend a use of Rage to keep a creature within 30 feet from dropping to 0 hit points",
				],
			}),
		},
		{
			id: "innateSorcery",
			name: "Innate Sorcery",
			rx: /^innate sorcery$/i,
			fnGet: () => ({
				spellDcBonus: {className: "Sorcerer", bonus: 1},
				rolls: [this._adv("attack:spell:sorcerer")],
				notes: ["+1 to the save DC of your Sorcerer spells", "Advantage on the attack rolls of your Sorcerer spells", "Lasts 1 minute"],
			}),
		},
		{
			id: "sacredWeapon",
			name: "Sacred Weapon",
			rx: /\bsacred weapon$/i,
			resourceName: "Channel Divinity",
			fnGet: ctx => {
				const bonus = Math.max(1, ctx.mods.cha || 0);
				return {weaponToHit: bonus, notes: [`+${bonus} to attack rolls with the weapon (Charisma modifier)`, "The weapon sheds bright light in a 20-foot radius"]};
			},
		},
		{
			id: "vowOfEnmity",
			name: "Vow of Enmity",
			rx: /\bvow of enmity$/i,
			resourceName: "Channel Divinity",
			fnGet: () => ({rolls: [this._adv("attack")], notes: ["Advantage on attack rolls against the creature you chose", "Lasts 1 minute"]}),
		},
		{
			id: "giantsMight",
			name: "Giant's Might",
			rx: /^giant's might$/i,
			fnGet: ctx => {
				const level = ctx.getClass("Fighter")?.level || 0;
				const dice = `1d${level >= 18 ? 10 : level >= 10 ? 8 : 6}`;
				return {
					rolls: [this._adv("check:str", "save:str")],
					weaponDice: [{dice, note: "once per turn"}],
					size: "L",
					notes: ["You become Large, if there is room", "Advantage on Strength checks and saving throws", `+${dice} damage with one attack on each of your turns`],
				};
			},
		},
		{
			id: "symbioticEntity",
			name: "Symbiotic Entity",
			rx: /^symbiotic entity$/i,
			resourceName: "Wild Shape",
			fnGet: ctx => {
				const tempHp = 4 * (ctx.getClass("Druid")?.level || 0);
				return {
					tempHp: {bonus: tempHp},
					weaponDice: [{dice: "1d6", type: "necrotic", isMelee: true}],
					notes: [
						`${tempHp} temporary hit points; ends once you lose them all`,
						"+1d6 necrotic damage with melee weapon attacks",
						"Roll the damage of your Halo of Spores twice, and add them",
					],
				};
			},
		},
		{
			id: "starryForm",
			name: "Starry Form",
			rx: /^starry form$/i,
			resourceName: "Wild Shape",
			fnGet: ctx => {
				const level = ctx.getClass("Druid")?.level || 0;
				const dice = `${level >= 10 ? 2 : 1}d8 ${UiUtil.intToBonus(ctx.mods.wis || 0, {isPretty: true})}`;
				return {
					notes: [
						`Archer: bonus action ranged spell attack (60 ft.), {@damage ${level >= 10 ? 2 : 1}d8${UiUtil.intToBonus(ctx.mods.wis || 0)}|${dice}} radiant damage`,
						`Chalice: when you heal with a spell slot, you or a creature within 30 feet regains {@dice ${level >= 10 ? 2 : 1}d8${UiUtil.intToBonus(ctx.mods.wis || 0)}|${dice}} hit points`,
						`Dragon: treat a d20 roll of 9 or lower as a 10 for Intelligence and Wisdom checks, and Constitution saves to keep concentration${level >= 10 ? "; fly 20 ft." : ""}`,
						"Lasts 10 minutes",
					],
				};
			},
		},
		{
			id: "wrathOfTheSea",
			name: "Wrath of the Sea",
			rx: /^wrath of the sea$/i,
			resourceName: "Wild Shape",
			fnGet: ctx => {
				const cnt = Math.max(1, ctx.mods.wis || 0);
				return {notes: [`Bonus action: a creature in the emanation makes a Constitution save or takes {@damage ${cnt}d6} cold damage, and is pushed 15 feet if Large or smaller`, "Lasts 10 minutes"]};
			},
		},
		{
			id: "formOfDread",
			name: "Form of Dread",
			rx: /^form of dread$/i,
			fnGet: ctx => {
				const bonus = ctx.getClass("Warlock")?.level || 0;
				return {
					tempHp: {dice: "1d10", bonus},
					conditionImmune: ["frightened"],
					notes: [`1d10 + ${bonus} temporary hit points`, "Immune to being frightened", "Once per turn, a creature you hit makes a Wisdom save or is frightened of you"],
				};
			},
		},
		{
			id: "superiorDefense",
			name: "Superior Defense",
			rx: /^superior defense$/i,
			resourceName: /^(?:focus|ki) points$/i,
			cost: 3,
			fnGet: () => ({resist: this._getResistAllExcept("force"), notes: ["Resistance to all damage except force", "Costs 3 Focus Points; lasts 1 minute"]}),
		},
		{
			id: "emptyBody",
			name: "Empty Body",
			rx: /^empty body$/i,
			resourceName: /^ki points$/i,
			cost: 4,
			fnGet: () => ({
				rolls: [this._adv("attack")],
				resist: this._getResistAllExcept("force"),
				notes: [
					"Invisible: advantage on attack rolls; attack rolls against you have disadvantage",
					"Resistance to all damage except force",
					"Costs 4 ki points; lasts 1 minute",
				],
			}),
		},
		{
			id: "astralArms",
			name: "Arms of the Astral Self",
			rx: /^arms of the astral self$/i,
			resourceName: /^(?:focus|ki) points$/i,
			cost: 1,
			fnGet: () => ({
				unarmedAbility: "wis",
				unarmedDamageType: "force",
				unarmedReach: 10,
				notes: [
					"Use Wisdom for the attack and damage rolls of unarmed strikes, and for Strength checks and saving throws",
					"Unarmed strikes reach 5 feet farther, and deal force damage",
					"Costs 1 ki point; lasts 10 minutes",
				],
			}),
		},
		{
			id: "steadyAim",
			name: "Steady Aim",
			rx: /^steady aim$/i,
			fnGet: () => ({rolls: [this._adv("attack")], isSpeedZero: true, notes: ["Advantage on your next attack roll this turn", "Speed 0 until the end of the turn"]}),
		},
		{
			id: "dragonWings",
			name: "Dragon Wings",
			rx: /^dragon wings$/i,
			fnGet: ctx => {
				const isOne = ctx.getClass("Sorcerer")?.cls.edition === "one";
				return {speeds: {fly: isOne ? 60 : "walk"}, notes: [isOne ? "Flying speed of 60 feet, for 1 hour" : "Flying speed equal to your walking speed"]};
			},
		},
		{
			id: "draconicFlight",
			name: "Draconic Flight",
			rx: /^draconic flight$/i,
			fnGet: () => ({speeds: {fly: "walk"}, notes: ["Flying speed equal to your speed, for 10 minutes"]}),
		},
		{
			id: "celestialRevelation",
			name: "Celestial Revelation",
			rx: /^celestial revelation$/i,
			fnGet: ctx => ({
				notes: [
					`Once per turn, +${ctx.pb} radiant or necrotic damage with an attack or spell`,
					"And what the form you choose gives, e.g. a flying speed (Heavenly Wings)",
					"Lasts 1 minute",
				],
			}),
		},
		{
			id: "largeForm",
			name: "Large Form",
			rx: /^large form$/i,
			fnGet: () => ({
				rolls: [this._adv("check:str")],
				speedBonus: 10,
				size: "L",
				notes: [
					"You become Large, if there is room",
					"Advantage on Strength checks",
					"+10 ft. speed",
					"Lasts 10 minutes",
				],
			}),
		},
		{
			id: "shifting",
			name: "Shifting",
			rx: /^shifting$/i,
			fnGet: ctx => {
				const text = CharBuilderUtil.getEntriesText(ctx.features.find(f => /^shifting$/i.test(f.name))?.entity.entries);
				const isByPb = /\btemporary hit points equal to (?:2|two|twice)\b/i.test(text);
				const bonus = Math.max(1, isByPb ? 2 * ctx.pb : ctx.level + (ctx.mods.con || 0));
				const raceName = `${ctx.race?.name || ""} ${ctx.race?._subraceName || ""}`;
				const isBeasthide = /beasthide/i.test(raceName);
				const isSwiftstride = /swiftstride/i.test(raceName);
				const isWildhunt = /wildhunt/i.test(raceName);
				return {
					tempHp: {bonus},
					acBonus: isBeasthide ? 1 : 0,
					speedBonus: isSwiftstride ? 10 : 0,
					rolls: isWildhunt ? [this._adv("check:wis")] : [],
					notes: [
						`${bonus} temporary hit points`,
						isBeasthide ? "+1 to AC, and 1d6 more temporary hit points" : isSwiftstride ? "+10 ft. walking speed" : isWildhunt ? "Advantage on Wisdom checks" : "And the benefit of your shifting option",
						"Lasts 1 minute",
					],
				};
			},
		},
	];

	// endregion

	/* -------------------------------------------- */

	// region Spells and situations

	/** `isLong` spells persist through a Short Rest; `isCaster` spells benefit their caster, despite not being range "self". */
	static _SPELLS = [
		{
			name: "Aid",
			isLong: true,
			fnGet: ({level}) => ({
				hpMaxBonus: 5 * Math.max(1, (level || 2) - 1),
				notes: [`+${5 * Math.max(1, (level || 2) - 1)} to your hit point maximum and current hit points`],
			}),
		},
		{
			name: "Armor of Agathys",
			fnGet: ({level}) => ({
				tempHp: {bonus: 5 * (level || 1)},
				notes: [`${5 * (level || 1)} temporary hit points; while you have them, a creature which hits you in melee takes ${5 * (level || 1)} cold damage`],
			}),
		},
		{
			name: "Bane",
			fnGet: () => ({
				isPenalty: true,
				rolls: [this._dice("-1d4", "attack", "save")],
				notes: ["\u22121d4 to attack rolls and saving throws"],
			}),
		},
		{
			name: "Barkskin",
			fnGet: ({isRules2024}) => ({
				acMin: isRules2024 ? 17 : 16,
				notes: [`Your AC is at least ${isRules2024 ? 17 : 16}`],
			}),
		},
		{
			name: "Beacon of Hope",
			fnGet: () => ({
				rolls: [this._adv("save:wis", "save:death")],
				notes: [
					"Advantage on Wisdom saving throws and death saving throws",
					"Healing restores the most hit points possible",
				],
			}),
		},
		{
			name: "Bless",
			fnGet: () => ({
				rolls: [this._dice("+1d4", "attack", "save")],
				notes: ["+1d4 to attack rolls and saving throws"],
			}),
		},
		{
			name: "Blur",
			fnGet: () => ({
				notes: ["Attack rolls against you have disadvantage"],
			}),
		},
		{
			name: "Crusader's Mantle",
			fnGet: () => ({
				weaponDice: [{dice: "1d4", type: "radiant"}],
				notes: ["+1d4 radiant damage with weapon attacks"],
			}),
		},
		{
			name: "Divine Favor",
			fnGet: () => ({
				weaponDice: [{dice: "1d4", type: "radiant", isWeaponOnly: true}],
				notes: ["+1d4 radiant damage with weapon attacks"],
			}),
		},
		{
			name: "Enlarge",
			spellName: "Enlarge/Reduce",
			fnGet: () => ({
				rolls: [this._adv("check:str", "save:str")],
				weaponDice: [{dice: "1d4"}],
				notes: [
					"Advantage on Strength checks and saving throws",
					"+1d4 damage with weapon attacks",
					"Your size increases by one",
				],
			}),
		},
		{
			name: "Reduce",
			spellName: "Enlarge/Reduce",
			fnGet: () => ({
				isPenalty: true,
				rolls: [this._dis("check:str", "save:str")],
				notes: [
					"Disadvantage on Strength checks and saving throws",
					"\u22121d4 damage with weapon attacks",
					"Your size decreases by one",
				],
			}),
		},
		{
			name: "Fly",
			fnGet: () => ({
				speeds: {fly: 60},
				notes: ["Flying speed of 60 feet"],
			}),
		},
		{
			name: "Foresight",
			isLong: true,
			fnGet: () => ({
				rolls: [this._adv("d20")],
				notes: [
					"Advantage on attack rolls, ability checks, and saving throws",
					"Attack rolls against you have disadvantage",
				],
			}),
		},
		{
			name: "Freedom of Movement",
			fnGet: ({isRules2024}) => ({
				speeds: isRules2024 ? {swim: "walk"} : null,
				notes: [
					"Difficult terrain doesn't slow you",
					"Magic can't reduce your speed, or make you paralyzed or restrained",
				],
			}),
		},
		{
			name: "Greater Invisibility",
			fnGet: ({isRules2024}) => ({
				rolls: [this._adv("attack"), ...(isRules2024 ? [this._adv("initiative")] : [])],
				notes: ["Invisible: advantage on attack rolls; attack rolls against you have disadvantage"],
			}),
		},
		{
			name: "Guidance",
			fnGet: ({isRules2024}) => ({
				rolls: [this._dice("+1d4", "check")],
				notes: [isRules2024 ? "+1d4 to ability checks with the skill you chose" : "+1d4 to one ability check, which ends the spell"],
			}),
		},
		{
			name: "Haste",
			fnGet: () => ({
				acBonus: 2,
				speedMult: 2,
				rolls: [this._adv("save:dex")],
				notes: [
					"+2 to AC",
					"Doubled speed",
					"Advantage on Dexterity saving throws",
					"One more action, for one attack, Dash, Disengage, Hide, or to use an object",
				],
			}),
		},
		{
			name: "Heroism",
			fnGet: () => ({
				conditionImmune: ["frightened"],
				notes: [
					"Immune to being frightened",
					"Temporary hit points at the start of each of your turns (the caster's spellcasting modifier)",
				],
			}),
		},
		{
			name: "Hex",
			isCaster: true,
			fnGet: () => ({
				weaponDice: [{dice: "1d6", type: "necrotic", note: "against the target"}],
				notes: ["+1d6 necrotic damage to the target when you hit it with an attack roll"],
			}),
		},
		{
			name: "Holy Weapon",
			fnGet: () => ({
				weaponDice: [{dice: "2d8", type: "radiant", isWeaponOnly: true}],
				notes: ["+2d8 radiant damage with the weapon"],
			}),
		},
		{
			name: "Hunter's Mark",
			isCaster: true,
			fnGet: ({isRules2024}) => ({
				weaponDice: [{dice: "1d6", type: isRules2024 ? "force" : null, note: "against the target"}],
				notes: [`+1d6 ${isRules2024 ? "force " : ""}damage to the target when you hit it`],
			}),
		},
		{
			name: "Longstrider",
			fnGet: () => ({
				speedBonus: 10,
				notes: ["+10 ft. speed"],
			}),
		},
		{
			name: "Mage Armor",
			isLong: true,
			isCaster: true,
			fnGet: ({armorTypes}) => ({
				acBase: 13,
				blockedBy: armorTypes.length ? "armor" : null,
				notes: ["Your base AC is 13 + your Dexterity modifier while you wear no armor"],
			}),
		},
		{
			name: "Magic Weapon",
			fnGet: ({level, isRules2024}) => {
				const bonus = (level || 2) >= 6 ? 3 : (level || 2) >= (isRules2024 ? 3 : 4) ? 2 : 1;
				return {
					weaponToHit: bonus,
					weaponDamage: bonus,
					notes: [`+${bonus} to attack and damage rolls with the weapon`],
				};
			},
		},
		{
			name: "Protection from Evil and Good",
			fnGet: () => ({
				notes: ["Aberrations, celestials, elementals, fey, fiends, and undead have disadvantage on attack rolls against you, and can't charm, frighten, or possess you"],
			}),
		},
		{
			name: "Shield",
			fnGet: () => ({
				acBonus: 5,
				notes: ["+5 to AC until the start of your next turn", "No damage from magic missile"],
			}),
		},
		{
			name: "Shield of Faith",
			fnGet: () => ({
				acBonus: 2,
				notes: ["+2 to AC"],
			}),
		},
		{
			name: "Shillelagh",
			isCaster: true,
			fnGet: ({level, isRules2024, totalLevel, spellAbility}) => {
				const faces = isRules2024 && totalLevel >= 17 ? null : isRules2024 && totalLevel >= 11 ? 12 : isRules2024 && totalLevel >= 5 ? 10 : 8;
				const dice = faces ? `1d${faces}` : "2d6";
				return {
					shillelagh: {dice, ability: spellAbility},
					notes: [`A club or quarterstaff you hold deals ${dice} damage, and uses your spellcasting ability`],
				};
			},
		},
		{
			name: "Slow",
			fnGet: () => ({
				isPenalty: true,
				acBonus: -2,
				speedMult: 0.5,
				rolls: [this._bonus(-2, "save:dex")],
				notes: [
					"\u22122 to AC and Dexterity saving throws",
					"Halved speed",
					"No reactions; an action or a bonus action, not both",
				],
			}),
		},
		{
			name: "Spider Climb",
			fnGet: () => ({
				speeds: {climb: "walk"},
				notes: ["Climbing speed equal to your walking speed, even along ceilings"],
			}),
		},
		{
			name: "Stoneskin",
			fnGet: () => ({
				resist: this._DAMAGE_PHYSICAL,
				notes: ["Resistance to bludgeoning, piercing, and slashing damage"],
			}),
		},
		{
			name: "Warding Bond",
			fnGet: () => ({
				acBonus: 1,
				resist: Parser.DMG_TYPES,
				rolls: [this._bonus(1, "save")],
				notes: [
					"+1 to AC and saving throws",
					"Resistance to all damage",
					"The caster takes the same damage as you",
				],
			}),
		},
	];

	static _SITUATIONS = [
		{
			name: "Dodging",
			fnGet: () => ({
				rolls: [this._adv("save:dex")],
				notes: [
					"Attack rolls against you have disadvantage",
					"Advantage on Dexterity saving throws",
				],
			}),
		},
		{
			name: "Half Cover",
			fnGet: () => ({
				acBonus: 2,
				rolls: [this._bonus(2, "save:dex")],
				notes: ["+2 to AC and Dexterity saving throws"],
			}),
		},
		{
			name: "Three-Quarters Cover",
			fnGet: () => ({
				acBonus: 5,
				rolls: [this._bonus(5, "save:dex")],
				notes: ["+5 to AC and Dexterity saving throws"],
			}),
		},
	];

	static _getGeneralId (kind, name) { return `${kind}__${name}`.toLowerCase(); }

	/**
	 * @param sp
	 * @param [isCasterOnly] Only get effects which always apply to the caster.
	 */
	static getIdsForSpell (sp, {isCasterOnly = false} = {}) {
		return this._SPELLS
			.filter(it => (it.spellName || it.name).toLowerCase() === sp.name.toLowerCase())
			.filter(it => !isCasterOnly || it.isCaster || sp.range?.distance?.type === "self" || (!!sp.range && sp.range.type !== "point" && sp.range.type !== "special"))
			.map(it => this._getGeneralId(this.KIND_SPELL, it.name));
	}

	static getGeneralOptions () {
		return [
			...this._SPELLS.map(it => ({id: this._getGeneralId(this.KIND_SPELL, it.name), name: it.name, spellName: it.spellName || it.name, kind: this.KIND_SPELL})),
			...this._SITUATIONS.map(it => ({id: this._getGeneralId(this.KIND_SITUATION, it.name), name: it.name, kind: this.KIND_SITUATION})),
		];
	}

	static getActiveAfterShortRest (effectsActive) {
		const idsLong = new Set(this._SPELLS.filter(it => it.isLong).map(it => this._getGeneralId(this.KIND_SPELL, it.name)));
		return Object.fromEntries(Object.entries(effectsActive || {}).filter(([id]) => idsLong.has(id)));
	}

	// endregion

	/* -------------------------------------------- */

	static _getContext ({metas, features, race, mods, pb, itemsEquipped, isRules2024, spellAbility}) {
		return {
			metas,
			features,
			race,
			mods,
			pb,
			isRules2024,
			spellAbility,
			level: metas.map(it => it.level).sum(),
			totalLevel: metas.map(it => it.level).sum(),
			getClass: name => metas.find(({cls}) => cls.name === name),
			armorTypes: itemsEquipped.filter(it => CharBuilderUtil.isArmor(it)).map(it => CharBuilderUtil.getItemTypeAbv(it)),
			isShield: itemsEquipped.some(it => CharBuilderUtil.isShield(it)),
			get isHeavyArmor () { return this.armorTypes.includes(Parser.ITM_TYP_ABV__HEAVY_ARMOR); },
		};
	}

	/**
	 * @param opts
	 * @param opts.metas Class metas.
	 * @param opts.features
	 * @param opts.race
	 * @param opts.mods
	 * @param opts.pb
	 * @param opts.resources
	 * @param opts.itemsEquipped
	 * @param opts.itemsActive Magic items which are equipped, and attuned if required.
	 * @param opts.effectsActive
	 * @param opts.isRules2024
	 * @param opts.spellAbility
	 * @return {Array<{id, name, kind, isActive, blockedBy: ?string, resourceKey: ?string, cost: number, notes: string[]}>}
	 */
	static getEffects (opts) {
		const {features, resources, itemsActive, effectsActive} = opts;
		const ctx = this._getContext(opts);
		const out = [];
		const add = eff => out.push({isActive: !!effectsActive?.[eff.id], blockedBy: null, resourceKey: null, cost: 1, ...eff});

		// Include nested features, e.g. Bladesong in Bladesinging
		const names = features.flatMap(f => CharBuilderResources.getFeatureEntries(f.entity, {name: f.name}).map(({name}) => name));
		this._FEATURES.forEach(({id, name, rx, resourceName, cost, fnGet}) => {
			if (!names.some(it => rx.test(it))) return;
			const eff = fnGet(ctx);
			if (!eff) return;
			const res = resources.find(it => resourceName instanceof RegExp ? resourceName.test(it.name) : it.name === (resourceName || name));
			add({id, name, kind: this.KIND_FEATURE, resourceKey: res?.key || null, cost: cost || 1, ...eff});
		});

		CharBuilderItemEffects.getSpeedMetas(itemsActive || [])
			.filter(it => it.isActivated)
			.forEach(({name, speed}) => {
				const mult = speed.multiply?.walk || 1;
				const speeds = {...(speed.static || {}), ...(speed.equal || {})};
				const ptsNotes = [
					mult !== 1 ? `Walking speed multiplied by ${mult}` : null,
					...Object.entries(speeds).map(([type, value]) => `${type.toTitleCase()} speed ${value === "walk" ? "equal to your walking speed" : `of ${value} feet`}`),
				].filter(Boolean);
				add({id: this._getGeneralId(this.KIND_ITEM, name), name, kind: this.KIND_ITEM, speedMult: mult, speeds, notes: ptsNotes});
			});

		[
			...this._SPELLS.map(it => ({...it, kind: this.KIND_SPELL})),
			...this._SITUATIONS.map(it => ({...it, kind: this.KIND_SITUATION})),
		].forEach(({name, kind, fnGet}) => {
			const id = this._getGeneralId(kind, name);
			const active = effectsActive?.[id];
			if (!active) return;
			add({id, name, kind, ...fnGet({...ctx, level: active.level || null})});
		});

		return out;
	}
}
