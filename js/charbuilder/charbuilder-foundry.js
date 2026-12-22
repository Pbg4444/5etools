import {UtilsFoundryItem} from "../foundry/foundry-utils.js";
import {CharBuilderItemEffects} from "./charbuilder-item-effects.js";
import {CharBuilderResources} from "./charbuilder-resources.js";
import {CharBuilderUtil} from "./charbuilder-util.js";
import {CHARBUILDER_SAVE_VERSION} from "./charbuilder-consts.js";

/**
 * Lookup tables between 5etools and the Foundry VTT "dnd5e" game system.
 */
export class CharBuilderFoundryMaps {
	static FLAG_SCOPE = "5etools-charbuilder";

	/** The dnd5e data format produced. Later system versions migrate this format when the data is loaded. */
	static SYSTEM_VERSION = "3.3.1";
	static CORE_VERSION = "12.331";

	static SKILL_TO_KEY = {
		"acrobatics": "acr",
		"animal handling": "ani",
		"arcana": "arc",
		"athletics": "ath",
		"deception": "dec",
		"history": "his",
		"insight": "ins",
		"intimidation": "itm",
		"investigation": "inv",
		"medicine": "med",
		"nature": "nat",
		"perception": "prc",
		"performance": "prf",
		"persuasion": "per",
		"religion": "rel",
		"sleight of hand": "slt",
		"stealth": "ste",
		"survival": "sur",
	};

	static LANGUAGE_TO_KEY = {
		"common": "common",
		"common sign language": "sign",
		"dwarvish": "dwarvish",
		"elvish": "elvish",
		"giant": "giant",
		"gnomish": "gnomish",
		"goblin": "goblin",
		"halfling": "halfling",
		"orc": "orc",
		"aarakocra": "aarakocra",
		"abyssal": "abyssal",
		"celestial": "celestial",
		"deep speech": "deep",
		"draconic": "draconic",
		"gith": "gith",
		"gnoll": "gnoll",
		"infernal": "infernal",
		"primordial": "primordial",
		"aquan": "aquan",
		"auran": "auran",
		"ignan": "ignan",
		"terran": "terran",
		"sylvan": "sylvan",
		"undercommon": "undercommon",
		"druidic": "druidic",
		"thieves' cant": "cant",
	};

	/** Tool name to `[key, ability]`. */
	static TOOL_TO_KEY = {
		"alchemist's supplies": ["alchemist", "int"],
		"brewer's supplies": ["brewer", "int"],
		"calligrapher's supplies": ["calligrapher", "dex"],
		"carpenter's tools": ["carpenter", "str"],
		"cartographer's tools": ["cartographer", "wis"],
		"cobbler's tools": ["cobbler", "dex"],
		"cook's utensils": ["cook", "wis"],
		"glassblower's tools": ["glassblower", "int"],
		"jeweler's tools": ["jeweler", "int"],
		"leatherworker's tools": ["leatherworker", "dex"],
		"mason's tools": ["mason", "str"],
		"painter's supplies": ["painter", "wis"],
		"potter's tools": ["potter", "int"],
		"smith's tools": ["smith", "str"],
		"tinker's tools": ["tinker", "dex"],
		"weaver's tools": ["weaver", "dex"],
		"woodcarver's tools": ["woodcarver", "dex"],
		"disguise kit": ["disg", "cha"],
		"forgery kit": ["forg", "dex"],
		"herbalism kit": ["herb", "int"],
		"navigator's tools": ["navg", "wis"],
		"poisoner's kit": ["pois", "int"],
		"thieves' tools": ["thief", "dex"],
		"bagpipes": ["bagpipes", "cha"],
		"drum": ["drum", "cha"],
		"dulcimer": ["dulcimer", "cha"],
		"flute": ["flute", "cha"],
		"horn": ["horn", "cha"],
		"lute": ["lute", "cha"],
		"lyre": ["lyre", "cha"],
		"pan flute": ["panflute", "cha"],
		"shawm": ["shawm", "cha"],
		"viol": ["viol", "cha"],
		"dice set": ["dice", "wis"],
		"dragonchess set": ["chess", "wis"],
		"playing card set": ["card", "wis"],
	};

	static BASE_WEAPONS = new Set([
		"battleaxe", "blowgun", "club", "dagger", "dart", "flail", "glaive", "greataxe", "greatclub", "greatsword",
		"halberd", "handcrossbow", "handaxe", "heavycrossbow", "javelin", "lance", "lightcrossbow", "lighthammer",
		"longbow", "longsword", "mace", "maul", "morningstar", "net", "pike", "quarterstaff", "rapier", "scimitar",
		"shortsword", "sickle", "shortbow", "sling", "spear", "trident", "warpick", "warhammer", "whip",
	]);

	static ARMOR_PROF_TO_KEY = {
		"light": "lgt",
		"medium": "med",
		"heavy": "hvy",
		"shield": "shl",
		"shields": "shl",
	};

	static WEAPON_PROF_TO_KEY = {
		"simple": "sim",
		"martial": "mar",
	};

	static SIZE_TO_KEY = {
		T: "tiny",
		S: "sm",
		M: "med",
		L: "lg",
		H: "huge",
		G: "grg",
	};

	static SCHOOL_TO_KEY = {
		A: "abj",
		C: "con",
		D: "div",
		E: "enc",
		V: "evo",
		I: "ill",
		N: "nec",
		T: "trs",
	};

	static CASTER_PROGRESSION_TO_KEY = {
		"full": "full",
		"1/2": "half",
		"1/3": "third",
		"pact": "pact",
		"artificer": "artificer",
	};

	static ITEM_PROPERTY_TO_KEY = {
		"A": "amm",
		"F": "fin",
		"H": "hvy",
		"L": "lgt",
		"LD": "lod",
		"R": "rch",
		"S": "spc",
		"T": "thr",
		"2H": "two",
		"V": "ver",
		"RLD": "rel",
	};

	static ALIGNMENT_TO_ABV = {
		"lawful good": "LG",
		"neutral good": "NG",
		"chaotic good": "CG",
		"lawful neutral": "LN",
		"neutral": "N",
		"true neutral": "N",
		"chaotic neutral": "CN",
		"lawful evil": "LE",
		"neutral evil": "NE",
		"chaotic evil": "CE",
		"unaligned": "U",
	};

	static getInverted (obj) { return Object.fromEntries(Object.entries(obj).map(([k, v]) => [Array.isArray(v) ? v[0] : v, k])); }
}

/**
 * Convert characters to and from Foundry VTT "dnd5e" actor JSON, as produced by an actor's "Export Data" and
 * accepted by its "Import Data" context menu options.
 */
export class CharBuilderFoundry {
	static _ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

	/** A random ID in the same format as Foundry's `foundry.utils.randomID()`. */
	static getRandomId () {
		let out = "";
		for (let i = 0; i < 16; ++i) out += this._ID_CHARS[Math.floor(Math.random() * this._ID_CHARS.length)];
		return out;
	}

	static getIdentifier (name) {
		return `${name || ""}`.toLowerCase().replace(/['\u2019]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
	}

	static isFoundryActor (json) {
		return !!json && typeof json === "object" && !!json.system && (json.type === "character" || json.type === "npc") && Array.isArray(json.items || []);
	}

	/* -------------------------------------------- */

	// region Export

	/**
	 * Render 5etools entries as plain HTML, without links back to the site (which would be broken inside Foundry).
	 */
	static getHtml (entries) {
		if (entries == null) return "";
		const arr = [entries].flat().filter(it => it != null);
		if (!arr.length) return "";
		const cpy = MiscUtil.copyFast(arr);
		const walker = MiscUtil.getWalker({keyBlocklist: MiscUtil.GENERIC_WALKER_ENTRIES_KEY_BLOCKLIST});
		const stripped = walker.walk(cpy, {string: str => Renderer.stripTags(str)});
		return Renderer.get().setFirstSection(true).render({type: "entries", entries: stripped});
	}

	static _getTextHtml (str) {
		if (!str?.trim()) return "";
		return str.trim().split(/\n{2,}/).map(para => `<p>${para.qq().replace(/\n/g, "<br>")}</p>`).join("");
	}

	static _getPrice (valueCp) {
		if (!valueCp) return {value: 0, denomination: "gp"};
		if (valueCp % 100 === 0) return {value: valueCp / 100, denomination: "gp"};
		if (valueCp % 10 === 0) return {value: valueCp / 10, denomination: "sp"};
		return {value: valueCp, denomination: "cp"};
	}

	/** A Foundry item's weight (a number, or `{value}` in newer versions), in pounds. */
	static _getImportedWeight (weight) {
		const val = Number(typeof weight === "object" && weight ? weight.value : weight);
		return isFinite(val) && val > 0 ? val : 0;
	}

	/** A Foundry item's price (a number of gp, or `{value, denomination}`), in copper pieces. */
	static _getImportedValueCp (price) {
		if (price == null) return 0;
		const isObj = typeof price === "object";
		const val = Number(isObj ? price.value : price);
		if (!isFinite(val) || val <= 0) return 0;
		const mult = {cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000}[isObj ? (price.denomination || "gp") : "gp"] || 100;
		return Math.round(val * mult);
	}

	static _getRange (rangeStr) {
		if (!rangeStr) return {value: null, long: null, units: "ft"};
		const [short, long] = `${rangeStr}`.split("/").map(it => Number(it) || null);
		return {value: short, long: long ?? null, units: "ft"};
	}

	static _getSourceMeta (ent) {
		return {
			book: ent?.source ? Parser.sourceJsonToAbv(ent.source) : "",
			page: ent?.page ? `${ent.page}` : "",
			custom: "",
			rules: ent?.edition === "one" || ent?.source === Parser.SRC_XPHB ? "2024" : "2014",
			license: "",
		};
	}

	/** @param ent @param [more] What else to keep, to find this again on import: `{usesKey?, itemKey?}`. */
	static _getFlags (ent, more = {}) {
		const out = {
			...(ent?.name && ent?.source ? {name: ent.name, source: ent.source} : {}),
			...Object.fromEntries(Object.entries(more).filter(([, v]) => v)),
		};
		return Object.keys(out).length ? {[CharBuilderFoundryMaps.FLAG_SCOPE]: out} : {};
	}

	/** Limited uses, e.g. of Rage, or a wand's charges. */
	static _getUses ({max, spent, recharge, rechargeAmount = null}) {
		const per = {
			[CharBuilderResources.RECHARGE_SHORT]: "sr",
			// (Foundry has nothing for "one use on a Short Rest, all on a Long Rest")
			[CharBuilderResources.RECHARGE_SHORT_ONE]: "lr",
			[CharBuilderResources.RECHARGE_LONG]: "lr",
			[CharBuilderResources.RECHARGE_DAWN]: "dawn",
		}[recharge] || "charges";
		return {value: max - spent, max: `${max}`, per, recovery: per === "dawn" ? rechargeAmount || `${max}` : ""};
	}

	/** A bonus which Foundry doesn't work out by itself, e.g. a Cloak of Protection's to saving throws. */
	static _getBonusText (bonus) { return bonus ? UiUtil.intToBonus(bonus) : ""; }

	static _getWeaponType (item) {
		const isRanged = CharBuilderUtil.getItemTypeAbv(item) === Parser.ITM_TYP_ABV__RANGED_WEAPON;
		const cat = item.weaponCategory === "martial" ? "martial" : "simple";
		return `${cat}${isRanged ? "R" : "M"}`;
	}

	static _getBaseItemKey (item) {
		const key = (item._baseName || item.name || "").toLowerCase().replace(/[^a-z]/g, "");
		return CharBuilderFoundryMaps.BASE_WEAPONS.has(key) ? key : "";
	}

	/**
	 * @param opts
	 * @param opts.item The item, or `null` for one which isn't among the site's items.
	 * @param opts.name
	 * @param opts.quantity
	 * @param opts.isEquipped
	 * @param opts.sourceLabel
	 * @param [opts.weight]
	 * @param [opts.valueCp]
	 * @param [opts.isAttuned]
	 * @param [opts.itemKey] The inventory entry's key.
	 * @param [opts.charges] The resource with its charges, if any.
	 */
	static _getItemDoc ({item, name, quantity, isEquipped, sourceLabel, weight = null, valueCp = null, isAttuned = false, itemKey = null, charges = null}) {
		const id = this.getRandomId();

		if (!item) {
			return {
				_id: id,
				name,
				type: "loot",
				system: {
					description: {value: sourceLabel ? `<p><i>${sourceLabel.qq()}</i></p>` : "", chat: ""},
					quantity,
					weight: {value: Number(weight) || 0, units: "lb"},
					price: this._getPrice(Math.round(Number(valueCp) || 0)),
				},
				flags: {},
			};
		}

		const type = UtilsFoundryItem.getFoundryItemType(item);
		const system = {
			description: {value: this.getHtml(item.entries), chat: ""},
			source: this._getSourceMeta(item),
			quantity,
			weight: {value: Number(item.weight) || 0, units: "lb"},
			price: this._getPrice(item.value),
			rarity: item.rarity && !["none", "unknown", "unknown (magic)"].includes(item.rarity) ? item.rarity.replace(/\s+/g, "") : "",
			identified: true,
			...(CharBuilderItemEffects.isAttunable(item)
				? {attunement: CharBuilderItemEffects.isAttunementNeeded(item) ? "required" : "optional", attuned: !!isAttuned}
				: {}),
			...(charges ? {uses: this._getUses(charges)} : {}),
		};
		const propertiesMagic = item.rarity && item.rarity !== "none" ? ["mgc"] : [];

		switch (type) {
			case "weapon": {
				const props = CharBuilderUtil.getItemProperties(item);
				const dmgType = item.dmgType ? Parser.dmgTypeToFull(item.dmgType).toLowerCase() : "";
				const isRanged = CharBuilderUtil.getItemTypeAbv(item) === Parser.ITM_TYP_ABV__RANGED_WEAPON;
				Object.assign(system, {
					type: {value: this._getWeaponType(item), baseItem: this._getBaseItemKey(item)},
					properties: [...props.map(p => CharBuilderFoundryMaps.ITEM_PROPERTY_TO_KEY[p]).filter(Boolean), ...propertiesMagic],
					magicalBonus: Number(item.bonusWeapon) || null,
					equipped: isEquipped,
					actionType: isRanged ? "rwak" : "mwak",
					range: isRanged ? this._getRange(item.range) : {value: props.includes("R") ? 10 : 5, long: null, units: "ft"},
					damage: {
						parts: item.dmg1 ? [[`${item.dmg1} + @mod`, dmgType]] : [],
						versatile: item.dmg2 ? `${item.dmg2} + @mod` : "",
					},
					activation: {type: "action", cost: 1, condition: ""},
				});
				if (props.includes("T") && !isRanged) system.range = {...this._getRange(item.range), value: this._getRange(item.range).value || 5};
				break;
			}
			case "equipment": {
				const abv = CharBuilderUtil.getItemTypeAbv(item);
				const armorType = {
					[Parser.ITM_TYP_ABV__LIGHT_ARMOR]: "light",
					[Parser.ITM_TYP_ABV__MEDIUM_ARMOR]: "medium",
					[Parser.ITM_TYP_ABV__HEAVY_ARMOR]: "heavy",
					[Parser.ITM_TYP_ABV__SHIELD]: "shield",
				}[abv];
				if (armorType) {
					Object.assign(system, {
						type: {value: armorType, baseItem: ""},
						armor: {
							value: item.ac || 0,
							magicalBonus: Number(item.bonusAc) || null,
							dex: armorType === "medium" ? (item.dexterityMax ?? 2) : armorType === "heavy" ? 0 : null,
						},
						strength: Number(item.strength) || null,
						properties: [...(item.stealth ? ["stealthDisadvantage"] : []), ...propertiesMagic],
						equipped: isEquipped,
					});
				} else {
					Object.assign(system, {type: {value: "trinket", baseItem: ""}, properties: propertiesMagic, equipped: isEquipped});
				}
				break;
			}
			case "tool": {
				const [baseItem, ability] = CharBuilderFoundryMaps.TOOL_TO_KEY[item.name.toLowerCase()] || ["", "int"];
				const abv = CharBuilderUtil.getItemTypeAbv(item);
				const toolType = {
					[Parser.ITM_TYP_ABV__ARTISAN_TOOL]: "art",
					[Parser.ITM_TYP_ABV__INSTRUMENT]: "music",
					[Parser.ITM_TYP_ABV__GAMING_SET]: "game",
				}[abv] || "";
				Object.assign(system, {type: {value: toolType, baseItem}, ability});
				break;
			}
			case "consumable": {
				const abv = CharBuilderUtil.getItemTypeAbv(item);
				const consumableType = {
					[Parser.ITM_TYP_ABV__POTION]: "potion",
					[Parser.ITM_TYP_ABV__SCROLL]: "scroll",
					[Parser.ITM_TYP_ABV__AMMUNITION]: "ammo",
					[Parser.ITM_TYP_ABV__FOOD_AND_DRINK]: "food",
				}[abv] || (item.poison ? "poison" : "trinket");
				Object.assign(system, {type: {value: consumableType, subtype: ""}});
				break;
			}
			case "container": {
				Object.assign(system, {capacity: {type: "weight", value: Number(item.containerCapacity?.weight?.[0]) || 0}});
				break;
			}
		}

		return {
			_id: id,
			name: item.name,
			type,
			system,
			flags: this._getFlags(item, {itemKey, usesKey: charges?.key}),
		};
	}

	/**
	 * @param sp
	 * @param cls
	 * @param sc
	 * @param isPact
	 * @param [isPrepared] False for a spell in a Wizard's spellbook which isn't prepared.
	 * @param [preparation] For a spell a species, background, or feat grants: `{mode, uses?, ability?}`.
	 */
	static _getSpellDoc ({sp, cls, sc, isPact, isPrepared = true, preparation = null}) {
		const time = sp.time?.[0];
		const activationType = time?.unit === "bonus" ? "bonus" : time?.unit || "action";

		let range = {value: null, units: ""};
		switch (sp.range?.type) {
			case "point": {
				const dist = sp.range.distance || {};
				if (dist.type === "self") range = {value: null, units: "self"};
				else if (dist.type === "touch") range = {value: null, units: "touch"};
				else if (dist.type === "sight") range = {value: null, units: "spec"};
				else if (dist.type === "unlimited") range = {value: null, units: "any"};
				else if (dist.type === "miles") range = {value: dist.amount, units: "mi"};
				else range = {value: dist.amount ?? null, units: "ft"};
				break;
			}
			default: range = {value: null, units: "self"};
		}

		const dur = sp.duration?.[0];
		let duration = {value: "", units: "inst"};
		if (dur?.type === "timed" && dur.duration) {
			const units = {round: "round", minute: "minute", hour: "hour", day: "day", week: "week", year: "year"}[dur.duration.type] || "spec";
			duration = {value: `${dur.duration.amount ?? ""}`, units};
		} else if (dur?.type === "permanent") duration = {value: "", units: "perm"};
		else if (dur?.type === "special") duration = {value: "", units: "spec"};

		const properties = [];
		if (sp.components?.v) properties.push("vocal");
		if (sp.components?.s) properties.push("somatic");
		if (sp.components?.m) properties.push("material");
		if (sp.meta?.ritual) properties.push("ritual");
		if (sp.duration?.some(it => it.concentration)) properties.push("concentration");

		const materialText = typeof sp.components?.m === "string" ? sp.components.m : sp.components?.m?.text || "";

		let actionType = "util";
		if (sp.spellAttack?.includes("R")) actionType = "rsak";
		else if (sp.spellAttack?.includes("M")) actionType = "msak";
		else if (sp.savingThrow?.length) actionType = "save";
		else if (sp.miscTags?.includes("HL")) actionType = "heal";

		const mDamage = /\{@damage ([^}|]+)/.exec(JSON.stringify(sp.entries || []));
		const damageParts = mDamage && sp.damageInflict?.length ? [[mDamage[1].trim(), sp.damageInflict[0]]] : [];
		if (actionType === "util" && damageParts.length) actionType = "other";

		return {
			_id: this.getRandomId(),
			name: sp.name,
			type: "spell",
			system: {
				description: {value: this.getHtml([...(sp.entries || []), ...(sp.entriesHigherLevel || [])]), chat: ""},
				source: this._getSourceMeta(sp),
				level: sp.level,
				school: CharBuilderFoundryMaps.SCHOOL_TO_KEY[sp.school] || "",
				properties,
				materials: {value: materialText, consumed: !!sp.components?.m?.consume, cost: Number(sp.components?.m?.cost || 0) / 100 || 0, supply: 0},
				activation: {type: activationType, cost: time?.number ?? 1, condition: time?.condition || ""},
				range,
				duration,
				actionType,
				damage: {parts: damageParts, versatile: ""},
				save: sp.savingThrow?.length ? {ability: sp.savingThrow[0].slice(0, 3).toLowerCase(), dc: null, scaling: "spell"} : {ability: "", dc: null, scaling: "spell"},
				scaling: sp.level === 0 && damageParts.length ? {mode: "cantrip", formula: ""} : {mode: "none", formula: ""},
				preparation: preparation
					? {mode: preparation.mode, prepared: true}
					: {mode: isPact ? "pact" : "prepared", prepared: isPrepared || sp.level === 0},
				...(preparation?.uses ? {uses: preparation.uses} : {}),
				...(preparation?.ability ? {ability: preparation.ability} : {}),
				sourceClass: this.getIdentifier(cls?.name),
			},
			flags: this._getFlags(sp, {usesKey: preparation?.usesKey}),
		};
	}

	/** How a spell a species, background, or feat grants is cast, as a dnd5e spell's preparation (and uses). */
	static _getGrantedPreparation ({type, recharge, uses, useKey, usesMax, usesRecharge, usesSpent, pb, ability}) {
		const out = {mode: type === "innate" ? "innate" : "always", ability: ability || null};
		if (recharge === "will") out.mode = "atwill";
		else if (recharge === "ritual") out.mode = "ritual";
		else if (["daily", "rest", "resource", "limited"].includes(recharge)) {
			out.mode = "innate";
			const max = usesMax || (uses === "pb" ? pb : Number(`${uses || 1}`.replace(/e$/, "")) || 1);
			const spent = useKey ? Math.max(0, Math.min(max, Number(usesSpent?.[useKey]) || 0)) : 0;
			out.uses = this._getUses({max, spent, recharge: usesRecharge || (recharge === "rest" ? CharBuilderResources.RECHARGE_SHORT : CharBuilderResources.RECHARGE_LONG)});
			out.usesKey = useKey;
		}
		return out;
	}

	/** @param [opts.res] The resource with its uses, if any. */
	static _getFeatureDoc ({name, entity, typeValue, requirements = "", res = null}) {
		return {
			_id: this.getRandomId(),
			name,
			type: "feat",
			system: {
				description: {value: this.getHtml(entity?.entries || []), chat: ""},
				source: this._getSourceMeta(entity),
				type: {value: typeValue, subtype: ""},
				requirements,
				...(res ? {uses: this._getUses(res)} : {}),
			},
			flags: this._getFlags(entity, {usesKey: res?.key}),
		};
	}

	/**
	 * @param ui The `CharBuilderUi`.
	 * @return {object} A Foundry dnd5e actor, ready for "Import Data".
	 */
	static getActor (ui) {
		const s = ui.summary.getSummary({isIgnoreEffects: true});
		const st = ui.state;
		const maps = CharBuilderFoundryMaps;

		const items = [];

		// region Classes
		const hitDiceSpent = Object.fromEntries(s.hp.hitDicePools.map(({faces, spent}) => [faces, spent]));
		const classDocs = s.classes.map(({cls, sc, level}) => {
			const faces = CharBuilderUtil.getHitDieFaces(cls);
			const spent = Math.min(level, hitDiceSpent[faces] || 0);
			hitDiceSpent[faces] -= spent;
			const prog = CharBuilderUtil.getCasterProgression({cls, sc: null});
			const doc = {
				_id: this.getRandomId(),
				name: cls.name,
				type: "class",
				system: {
					description: {value: this.getHtml(cls.fluff?.entries || []), chat: ""},
					source: this._getSourceMeta(cls),
					identifier: this.getIdentifier(cls.name),
					levels: level,
					hitDice: `d${faces}`,
					hitDiceUsed: spent,
					hd: {denomination: `d${faces}`, spent, additional: ""},
					spellcasting: {
						progression: prog ? (maps.CASTER_PROGRESSION_TO_KEY[prog] || "none") : "none",
						ability: cls.spellcastingAbility || "",
					},
				},
				flags: this._getFlags(cls),
			};
			items.push(doc);

			if (sc) {
				const scProg = sc.casterProgression;
				items.push({
					_id: this.getRandomId(),
					name: sc.name,
					type: "subclass",
					system: {
						description: {value: "", chat: ""},
						source: this._getSourceMeta(sc),
						identifier: this.getIdentifier(sc.shortName || sc.name),
						classIdentifier: this.getIdentifier(cls.name),
						spellcasting: {
							progression: scProg ? (maps.CASTER_PROGRESSION_TO_KEY[scProg] || "none") : "none",
							ability: sc.spellcastingAbility || "",
						},
					},
					flags: this._getFlags(sc),
				});
			}
			return doc;
		});
		// endregion

		// region Species/background
		let raceId = "";
		if (s.race) {
			raceId = this.getRandomId();
			items.push({
				_id: raceId,
				name: s.race.name,
				type: "race",
				system: {
					description: {value: this.getHtml(s.race.entries || []), chat: ""},
					source: this._getSourceMeta(s.race),
					identifier: this.getIdentifier(s.race.name),
					movement: {walk: s.speedWalk, ...Object.fromEntries(s.speedsOther.map(({type, value}) => [type, value])), units: "ft"},
					senses: {darkvision: s.darkvision || 0, units: "ft"},
					type: {value: "humanoid", subtype: ""},
				},
				flags: this._getFlags(s.race),
			});
		}

		let backgroundId = "";
		if (s.background) {
			backgroundId = this.getRandomId();
			items.push({
				_id: backgroundId,
				name: s.background.name,
				type: "background",
				system: {
					description: {value: this.getHtml(s.background.entries || []), chat: ""},
					source: this._getSourceMeta(s.background),
					identifier: this.getIdentifier(s.background.name),
				},
				flags: this._getFlags(s.background),
			});
		}
		// endregion

		// region Features and feats
		// (Items' charges are on the items)
		const resourcesRemaining = s.resources.filter(res => !res.itemKey);
		const getTypeValue = origin => ({"Species": "race", "Background": "background", "Feat": "feat"}[origin] || "class");
		s.features.forEach(f => {
			const typeValue = getTypeValue(f.origin);
			const requirements = typeValue === "class" ? `${f.origin}${f.level ? ` ${f.level}` : ""}` : "";
			const keyPrefix = CharBuilderResources.getFeatureResourceKey(f);
			const res = resourcesRemaining.find(it => it.featureKey ? it.featureKey.startsWith(keyPrefix) : it.rxFeature?.test(f.name));
			if (res) resourcesRemaining.splice(resourcesRemaining.indexOf(res), 1);
			items.push(this._getFeatureDoc({name: f.name, entity: f.entity, typeValue, requirements, res}));
		});
		// A feature's second kind of uses, and the user's own counters
		resourcesRemaining.forEach(res => items.push(this._getFeatureDoc({name: res.name, entity: {entries: (res.entry || CharBuilderResources.getEntryOfResource(s.features, res))?.entries || []}, typeValue: "class", requirements: res.counterId ? "" : res.origin, res})));
		// endregion

		// region Spells
		s.spellcasting.forEach(caster => {
			const isPact = CharBuilderUtil.getCasterProgression({cls: caster.cls, sc: caster.sc}) === "pact";
			caster.spells.forEach(sp => {
				const isPrepared = !caster.uidsPrepared || caster.uidsPrepared.has(ui.constructor.getUid(sp));
				items.push(this._getSpellDoc({sp, cls: caster.cls, sc: caster.sc, isPact, isPrepared}));
			});
		});
		// Spells from the species, background, and feats
		s.grantedSpells.forEach(gs => {
			gs.spells.forEach(({sp, ...grant}) => {
				items.push(this._getSpellDoc({sp, preparation: this._getGrantedPreparation({...grant, usesSpent: st.usesSpent, pb: s.pb, ability: gs.ability})}));
			});
		});
		// endregion

		// region Inventory
		const armorEquipped = s.ac.armor;
		const shieldEquipped = s.ac.shield;
		let isArmorEquipped = false;
		let isShieldEquipped = false;
		s.inventory.entries.forEach(entry => {
			// Only one suit of armor and one shield may be equipped in Foundry; use those which give the character's AC
			let isEquipped = false;
			if (entry.item && entry.itemEffective === armorEquipped && !isArmorEquipped) isEquipped = isArmorEquipped = true;
			else if (entry.item && entry.itemEffective === shieldEquipped && !isShieldEquipped) isEquipped = isShieldEquipped = true;
			else if (entry.item && !CharBuilderUtil.isArmor(entry.item) && !CharBuilderUtil.isShield(entry.item)) isEquipped = !!entry.isEquipped;
			items.push(this._getItemDoc({
				item: entry.item,
				name: entry.name || "Item",
				quantity: entry.quantity ?? 1,
				isEquipped,
				sourceLabel: entry.isHomebrew ? null : entry.source,
				weight: entry.weight,
				valueCp: entry.valueCp,
				isAttuned: entry.isAttuned,
				itemKey: entry.key,
				charges: s.resources.find(res => res.itemKey === entry.key),
			}));
		});
		// endregion

		// region Proficiencies
		const profs = s.proficiencies;

		const languages = {value: [], custom: []};
		[...profs.languages].forEach(lang => {
			const key = maps.LANGUAGE_TO_KEY[lang.toLowerCase()];
			if (key) languages.value.push(key);
			else languages.custom.push(lang.toTitleCase());
		});

		const armorProf = {value: [], custom: []};
		[...profs.armorNorm].forEach(prof => {
			const key = maps.ARMOR_PROF_TO_KEY[prof.replace(/\s+armor$/, "")];
			if (key) armorProf.value.push(key);
			else armorProf.custom.push(prof.toTitleCase());
		});

		const weaponProf = {value: [], custom: []};
		profs.weapons.forEach(prof => {
			const norm = CharBuilderUtil.getCleanProfName(prof);
			const key = maps.WEAPON_PROF_TO_KEY[norm.replace(/\s+weapons?$/, "")];
			if (key) return weaponProf.value.push(key);
			const baseKey = norm.replace(/s$/, "").replace(/[^a-z]/g, "");
			if (maps.BASE_WEAPONS.has(baseKey)) return weaponProf.value.push(baseKey);
			weaponProf.custom.push(Renderer.stripTags(`${prof}`).toTitleCase());
		});

		const tools = {};
		const toolsOther = [];
		[...profs.tools].forEach(tool => {
			const meta = maps.TOOL_TO_KEY[tool.toLowerCase()];
			if (meta) tools[meta[0]] = {value: 1, ability: meta[1], bonuses: {check: ""}};
			else toolsOther.push(tool.toTitleCase());
		});
		toolsOther.push(...profs.toolsText.map(it => Renderer.stripTags(it)));

		if (toolsOther.length) {
			items.push(this._getFeatureDoc({
				name: "Other Tool Proficiencies",
				entity: {entries: [toolsOther.join(", ")]},
				typeValue: "class",
			}));
		}
		// endregion

		// region Abilities and skills
		// Foundry adds up modifiers and proficiency; what else gives a bonus (e.g. a magic item) is added as such
		const pbFoundry = CharBuilderUtil.getProficiencyBonus(s.totalLevel);
		const bonusNonProf = s.isJackOfAllTrades ? Math.floor(pbFoundry / 2) : 0;
		const bonusCheck = Object.fromEntries(Parser.ABIL_ABVS.map(ab => [ab, s.abilities[ab].check - s.abilities[ab].mod]));
		const abilities = Parser.ABIL_ABVS.mergeMap(ab => {
			const {isProficient, bonus} = s.saves[ab];
			return {
				[ab]: {
					value: s.abilities[ab].score || 10,
					proficient: isProficient ? 1 : 0,
					bonuses: {check: this._getBonusText(bonusCheck[ab]), save: this._getBonusText(bonus - s.abilities[ab].mod - (isProficient ? pbFoundry : 0))},
				},
			};
		});
		const skills = Object.entries(s.skills).mergeMap(([skill, meta]) => {
			const key = maps.SKILL_TO_KEY[skill];
			if (!key) return {};
			const value = meta.isExpertise ? 2 : meta.isProficient ? 1 : 0;
			const bonusFoundry = s.abilities[meta.ability].check + (value ? pbFoundry * value : bonusNonProf);
			return {[key]: {value, ability: meta.ability, bonuses: {check: this._getBonusText(meta.bonus - bonusFoundry), passive: ""}}};
		});
		// endregion

		// region Spell slots
		const spells = {};
		s.slots.slots.forEach((cnt, ix) => spells[`spell${ix + 1}`] = {value: Math.max(0, cnt - (s.slotsSpent[ix] || 0)), override: null});
		spells.pact = {value: Math.max(0, (s.slots.pact?.count || 0) - s.pactSpent), override: null};
		// endregion

		const unarmoredDefense = s.ac.unarmoredDefenseName === "Unarmored Defense"
			? {con: "unarmoredBarb", wis: "unarmoredMonk"}[s.ac.unarmoredDefenseAbilities?.[0]] || null
			: null;
		// Anything Foundry can't work out from the items, e.g. natural armor or the Defense fighting style
		const isFlatAc = !!(s.ac.bonus || s.ac.bonusArmored || (s.ac.unarmoredDefenseName && !unarmoredDefense));
		const ac = isFlatAc
			? {calc: "flat", flat: s.ac.ac, formula: ""}
			: {calc: unarmoredDefense || "default", flat: null, formula: ""};

		const currency = s.inventory.currency;

		const [firstCaster] = s.spellcasting;
		const bonusSpells = firstCaster
			? {
				attack: this._getBonusText(firstCaster.attack - s.abilities[firstCaster.ability].mod - pbFoundry),
				dc: this._getBonusText(firstCaster.dc - 8 - s.abilities[firstCaster.ability].mod - pbFoundry),
			}
			: {attack: "", dc: ""};

		const biography = [
			this._getTextHtml(st.backstory),
			st.allies?.trim() ? `<h3>Allies &amp; Organizations</h3>${this._getTextHtml(st.allies)}` : "",
			st.notes?.trim() ? `<h3>Notes</h3>${this._getTextHtml(st.notes)}` : "",
		].join("");

		return {
			name: s.name || "Unnamed Character",
			type: "character",
			img: st.icon || "icons/svg/mystery-man.svg",
			system: {
				abilities,
				attributes: {
					ac,
					hp: {value: s.hp.current, max: s.hp.max, temp: s.hp.temp, tempmax: 0},
					init: {ability: "dex", bonus: `${s.initiative - s.abilities.dex.check - bonusNonProf}`},
					movement: {walk: s.speedWalk, burrow: 0, climb: 0, fly: 0, swim: 0, ...Object.fromEntries(s.speedsOther.map(({type, value}) => [type, value])), units: "ft", hover: false},
					senses: {darkvision: s.darkvision || 0, blindsight: 0, tremorsense: 0, truesight: 0, units: "ft", special: ""},
					spellcasting: firstCaster?.ability || "",
					death: {success: s.play.deathSaveSuccesses, failure: s.isDeceased ? 3 : s.play.deathSaveFailures},
					exhaustion: Math.min(6, s.play.exhaustion),
					inspiration: s.play.isInspired,
				},
				details: {
					biography: {value: biography, public: ""},
					alignment: s.alignment ? CharBuilderUtil.getAlignmentDisplay(s.alignment) : "",
					race: raceId,
					background: backgroundId,
					originalClass: classDocs[0]?._id || "",
					xp: {value: s.xp || 0},
					appearance: st.appearance || "",
					trait: st.personality || "",
					ideal: st.ideals || "",
					bond: st.bonds || "",
					flaw: st.flaws || "",
					age: st.age || "",
					height: st.height || "",
					weight: st.weight || "",
					eyes: st.eyes || "",
					hair: st.hair || "",
					skin: st.skin || "",
					faith: st.faith || "",
				},
				traits: {
					size: maps.SIZE_TO_KEY[s.size] || "med",
					languages: {value: languages.value, custom: languages.custom.join("; ")},
					weaponProf: {value: weaponProf.value, custom: weaponProf.custom.join("; ")},
					armorProf: {value: armorProf.value, custom: armorProf.custom.join("; ")},
					dr: {value: this._getDamageTypes(s.resist), custom: ""},
					di: {value: this._getDamageTypes(s.immune), custom: ""},
					ci: {value: this._getDamageTypes(s.conditionImmune), custom: ""},
				},
				skills,
				tools,
				spells,
				bonuses: {
					msak: {attack: bonusSpells.attack, damage: ""},
					rsak: {attack: bonusSpells.attack, damage: ""},
					spell: {dc: bonusSpells.dc},
				},
				currency: {pp: currency.pp || 0, gp: currency.gp || 0, ep: currency.ep || 0, sp: currency.sp || 0, cp: currency.cp || 0},
			},
			items,
			effects: [],
			prototypeToken: {
				name: s.name || "Unnamed Character",
				actorLink: true,
				disposition: 1,
				sight: {enabled: true, range: s.darkvision || 0},
			},
			flags: {
				dnd5e: s.isJackOfAllTrades ? {jackOfAllTrades: true} : {},
				[maps.FLAG_SCOPE]: {version: CHARBUILDER_SAVE_VERSION, data: ui.getSaveableState()},
			},
			_stats: {
				systemId: "dnd5e",
				systemVersion: maps.SYSTEM_VERSION,
				coreVersion: maps.CORE_VERSION,
			},
		};
	}

	static _getDamageTypes (arr) {
		return (arr || [])
			.filter(it => typeof it === "string")
			.map(it => it.toLowerCase());
	}

	// endregion

	/* -------------------------------------------- */

	// region Import

	static _getNormName (name) {
		return `${name || ""}`
			.toLowerCase()
			.replace(/\u2019/g, "'")
			.replace(/\s*\(\d+\)\s*$/, "")
			.replace(/\s+/g, " ")
			.trim();
	}

	static _isModernDoc (doc) {
		const src = doc.system?.source || {};
		if (src.rules === "2024" || /^(XPHB|XDMG|XMM|SRD 5\.2)\b/i.test(src.book || "")) return true;
		if (src.rules === "2014" || src.book) return false;
		return null;
	}

	/**
	 * Decide which rules edition an actor uses, from (in order of preference) its class, species and background
	 * items, and then all its items, by majority.
	 */
	static _isModernActor (json) {
		const items = json.items || [];
		const getVotes = docs => docs.map(doc => this._isModernDoc(doc)).filter(it => it != null);

		const votesCore = getVotes(items.filter(it => ["class", "subclass", "race", "background"].includes(it.type)));
		const votes = votesCore.length ? votesCore : getVotes(items);
		if (!votes.length) return false;
		return votes.filter(Boolean).length > votes.length / 2;
	}

	/** Choose the best entity from several with the same name, preferring the actor's rules edition and core books. */
	static _pickBest (cands, {isModern, sourceHint = null}) {
		if (!cands.length) return null;
		if (sourceHint) {
			const bySource = cands.find(it => it.source === sourceHint);
			if (bySource) return bySource;
		}
		const score = ent => {
			let out = 0;
			// Note that "edition" can be set on 2014 content too, but only that has been reprinted
			const isEntModern = [Parser.SRC_XPHB, Parser.SRC_XDMG, Parser.SRC_XMM].includes(ent.source) || (ent.edition === "one" && !ent.reprintedAs);
			if (isEntModern === isModern) out += 4;
			if ([Parser.SRC_PHB, Parser.SRC_XPHB, Parser.SRC_DMG, Parser.SRC_XDMG].includes(ent.source)) out += 2;
			if (SourceUtil.isSiteSource(ent.source)) out += 1;
			if (!ent.rarity || ent.rarity === "none") out += 1;
			return out;
		};
		return [...cands].sort((a, b) => score(b) - score(a))[0];
	}

	static _getFlagRef (doc) {
		const flags = doc?.flags || {};
		const ours = flags[CharBuilderFoundryMaps.FLAG_SCOPE];
		if (ours?.source) return {name: ours.name, source: ours.source};
		const plut = flags.plutonium;
		if (plut?.source) return {name: plut.name || doc.name, source: plut.source};
		return null;
	}

	static _findByName (arr, doc, {isModern, fnGetNames = null}) {
		const ref = this._getFlagRef(doc);
		const name = this._getNormName(ref?.name || doc.name);
		const cands = arr.filter(ent => {
			// (On PDFs, versions are named e.g. "Elf (High Elf Lineage)")
			const names = [...(fnGetNames ? fnGetNames(ent) : [ent.name]), CharBuilderUtil.getEntityDisplayName(ent)];
			return names.some(n => this._getNormName(n) === name);
		});
		return this._pickBest(cands, {isModern, sourceHint: ref?.source});
	}

	static _getRaceNames (race) {
		const out = [race.name];
		if (race._subraceName && race._baseName) {
			out.push(`${race._subraceName} ${race._baseName}`);
			out.push(`${race._baseName} (${race._subraceName})`);
		}
		return out;
	}

	static _getSubclassNames (sc) { return [sc.name, sc.shortName].filter(Boolean); }

	/**
	 * Apply a Foundry dnd5e actor to the builder, which should have been reset beforehand. A character exported from
	 * this page is restored (with its hit points and so on as they are now); others are mapped onto the builder as
	 * closely as possible.
	 * @param ui The `CharBuilderUi`.
	 * @param json Foundry actor JSON.
	 * @return {string[]} Warnings for anything which could not be imported.
	 */
	static doImport (ui, json) {
		const saved = json.flags?.[CharBuilderFoundryMaps.FLAG_SCOPE]?.data;
		if (!saved?.builder) return this.doImportActor(ui, json);

		ui.setStateFrom(saved, true);
		const warnings = this._getWarningsChangedSinceExport(ui, json);
		this._doImportPlayState(ui, json);
		ui.proxyAssignSimple("state", this._getImportedUses(ui, json));

		const {currency} = ui.summary.getSummary().inventory;
		const currencyNow = Object.fromEntries(Parser.COIN_ABVS.map(abv => [abv, this._getImportedNum(json.system?.currency?.[abv])]));
		if (json.system?.currency && Parser.COIN_ABVS.some(abv => currencyNow[abv] !== (currency[abv] || 0))) ui.state.coinsOverride = currencyNow;
		const xp = this._getImportedNum(json.system?.details?.xp?.value);
		if (xp && xp !== ui.state.xp) ui.state.xp = xp;

		return warnings;
	}

	static _TYPES_INVENTORY = ["weapon", "equipment", "consumable", "tool", "loot", "container", "backpack"];

	/** What was changed in Foundry (e.g. levels or items gained), which the restored character lacks. */
	static _getWarningsChangedSinceExport (ui, json) {
		const getNames = (items, types) => items
			.filter(it => types.includes(it.type) || (types.includes("feat") && it.type === "feat" && it.system?.type?.value === "feat"))
			.map(it => {
				if (it.type === "class") return `${it.name} (level ${it.system?.levels || 1})`;
				const quantity = this._TYPES_INVENTORY.includes(it.type) ? it.system?.quantity ?? 1 : 1;
				return quantity === 1 ? it.name : `${it.name} (${quantity})`;
			});
		const getMissing = (from, others) => {
			const rest = [...others];
			return from.filter(name => {
				const ix = rest.indexOf(name);
				if (~ix) rest.splice(ix, 1);
				return !~ix;
			});
		};

		const itemsExport = this.getActor(ui).items;
		const itemsNow = json.items || [];
		const types = ["class", "subclass", "feat", "spell", ...this._TYPES_INVENTORY];
		const added = getMissing(getNames(itemsNow, types), getNames(itemsExport, types));
		const removed = getMissing(getNames(itemsExport, this._TYPES_INVENTORY), getNames(itemsNow, this._TYPES_INVENTORY));
		if (!added.length && !removed.length) return [];

		return [`This character was changed in Foundry since it was exported from here. Its hit points, spell slots, uses, and coins were updated, but make these changes yourself: ${[
			added.length ? `added ${added.join(", ")}` : null,
			removed.length ? `removed ${removed.join(", ")}` : null,
		].filter(Boolean).join("; ")}.`];
	}

	static _getImportedNum (val, {max = Infinity} = {}) { return Math.max(0, Math.min(max, Math.round(Number(val)) || 0)); }

	/** Uses spent of features, spells, and items, and which items are attuned; for a character exported from here. */
	static _getImportedUses (ui, json) {
		const usesSpent = {...(ui.state.usesSpent || {})};
		const itemState = {...(ui.state.itemState || {})};
		(json.items || []).forEach(doc => {
			const {usesKey, itemKey} = doc.flags?.[CharBuilderFoundryMaps.FLAG_SCOPE] || {};
			const {uses, attuned} = doc.system || {};

			const max = Number(uses?.max);
			// (Later versions of the system keep the uses spent, rather than those which are left)
			if (usesKey && max && (uses.value != null || uses.spent != null)) {
				const spent = this._getImportedNum(uses.spent ?? max - uses.value, {max});
				if (spent) usesSpent[usesKey] = spent;
				else delete usesSpent[usesKey];
			}

			if (itemKey && typeof attuned === "boolean" && attuned !== !!itemState[itemKey]?.isAttuned) {
				itemState[itemKey] = {...itemState[itemKey], isAttuned: attuned || undefined};
			}
		});
		return {usesSpent, itemState};
	}

	/** Hit points, spell slots, and so on. */
	static _doImportPlayState (ui, json) {
		const {attributes: attrs = {}, spells = {}} = json.system || {};
		const {hp, slots} = ui.summary.getSummary({isIgnoreEffects: true});

		const toAssign = {
			hpTemp: this._getImportedNum(attrs.hp?.temp),
			isInspired: !!attrs.inspiration,
			exhaustion: this._getImportedNum(attrs.exhaustion, {max: 6}),
			// (A deceased character is exported with three failures)
			...(ui.state.isDeceased
				? {}
				: {
					deathSaveSuccesses: this._getImportedNum(attrs.death?.success, {max: 3}),
					deathSaveFailures: this._getImportedNum(attrs.death?.failure, {max: 3}),
				}),
		};

		if (attrs.hp?.value != null) {
			const current = this._getImportedNum(attrs.hp.value, {max: hp.max});
			toAssign.hpCurrent = current === hp.max ? null : current;
		}

		// (Foundry keeps the slots which are left)
		const getSpent = (total, meta) => {
			if (!total) return 0;
			// (Official sheets, which are imported by way of this, have those spent)
			if (meta?.spent != null) return this._getImportedNum(meta.spent, {max: total});
			return meta?.value != null ? total - this._getImportedNum(meta.value, {max: total}) : 0;
		};
		const slotsSpent = slots.slots.map((total, ix) => getSpent(total, spells[`spell${ix + 1}`]));
		toAssign.slotsSpent = slotsSpent.some(Boolean) ? slotsSpent : [];
		// (Official sheets have Pact Magic slots among those of their level)
		const spentPactLevel = slots.pact ? spells[`spell${slots.pact.level}`]?.spent : null;
		toAssign.pactSlotsSpent = getSpent(slots.pact?.count, spentPactLevel != null ? {spent: spentPactLevel - slots.slots[slots.pact.level - 1]} : spells.pact);

		const hitDiceSpent = {};
		(json.items || []).filter(it => it.type === "class").forEach(({system}) => {
			const faces = Number(`${system?.hd?.denomination || system?.hitDice || ""}`.replace(/^d/, ""));
			const spent = this._getImportedNum(system?.hd?.spent ?? system?.hitDiceUsed);
			if (faces && spent) hitDiceSpent[faces] = (hitDiceSpent[faces] || 0) + spent;
		});
		toAssign.hitDiceSpent = hitDiceSpent;

		ui.proxyAssignSimple("state", toAssign);
	}

	/**
	 * Apply a (non-builder) Foundry actor to the builder, which should have been reset beforehand.
	 * @param ui The `CharBuilderUi`.
	 * @param json
	 * @param [opts]
	 * @param [opts.isScoresWithItems] If the ability scores include what magic items give, as on an official sheet.
	 * @return {string[]} Warnings for anything which could not be imported.
	 */
	static doImportActor (ui, json, {isScoresWithItems = false} = {}) {
		const warnings = [];
		const maps = CharBuilderFoundryMaps;
		const sys = json.system || {};
		const items = json.items || [];
		const isModern = this._isModernActor(json);

		const itemsByType = type => items.filter(it => it.type === type);

		// region Species and background
		const raceDoc = itemsByType("race")[0] || (typeof sys.details?.race === "string" && sys.details.race && !items.some(it => it._id === sys.details.race) ? {name: sys.details.race} : null);
		if (raceDoc) {
			const race = this._findByName(ui.races, raceDoc, {isModern, fnGetNames: this._getRaceNames.bind(this)});
			if (race) ui.statGenUi.ixRace = ui.races.indexOf(race);
			else warnings.push(`Species "${raceDoc.name}" was not found.`);
		}

		const bgDoc = itemsByType("background")[0] || (typeof sys.details?.background === "string" && sys.details.background && !items.some(it => it._id === sys.details.background) ? {name: sys.details.background} : null);
		if (bgDoc) {
			const bg = this._findByName(ui.backgrounds, bgDoc, {isModern});
			if (bg) ui.statGenUi.ixBackground = ui.backgrounds.indexOf(bg);
			else warnings.push(`Background "${bgDoc.name}" was not found.`);
		}
		// endregion

		// region Classes
		const classDocs = itemsByType("class");
		const originalClassId = sys.details?.originalClass;
		classDocs.sort((a, b) => (b._id === originalClassId) - (a._id === originalClassId));

		const subclassDocs = itemsByType("subclass");
		const classMetas = [];
		const classIdentifierToCls = {};
		let levelsRemaining = CharBuilderUtil.MAX_LEVEL;

		classDocs.forEach(doc => {
			if (levelsRemaining <= 0) return warnings.push(`Class "${doc.name}" was left out, as the character is already level ${CharBuilderUtil.MAX_LEVEL}.`);

			const cls = this._findByName(ui.classes.filter(it => !it.isSidekick), doc, {isModern});
			if (!cls) return warnings.push(`Class "${doc.name}" was not found.`);

			const level = Math.max(1, Math.min(levelsRemaining, Number(doc.system?.levels) || 1));
			levelsRemaining -= level;

			const identifier = doc.system?.identifier || this.getIdentifier(doc.name);
			classIdentifierToCls[identifier] = cls;

			const scDoc = subclassDocs.find(it => it.system?.classIdentifier === identifier)
				|| (doc.system?.subclass ? {name: doc.system.subclass} : null);
			let sc = null;
			if (scDoc) {
				sc = this._findByName(cls.subclasses || [], scDoc, {isModern, fnGetNames: this._getSubclassNames.bind(this)})
					|| (cls.subclasses || []).find(it => this._getNormName(scDoc.name).includes(this._getNormName(it.shortName || it.name)))
					|| null;
				if (!sc) warnings.push(`Subclass "${scDoc.name}" was not found for ${cls.name}.`);
			}

			classMetas.push({
				id: CryptUtil.uid(),
				classHash: ui.constructor.getClassHash(cls),
				scKey: sc ? ui.constructor.getSubclassKey(sc) : null,
				level,
			});
		});
		// endregion

		// region Details
		const details = sys.details || {};
		const getStr = val => typeof val === "string" ? val : (val?.value || "");
		const htmlToText = html => {
			if (!html) return "";
			const ele = document.createElement("div");
			ele.innerHTML = html.replace(/<\/(p|div|h\d|li)>/gi, "$&\n\n").replace(/<br\s*\/?>/gi, "\n");
			return ele.textContent.replace(/\n{3,}/g, "\n\n").trim();
		};

		const alignment = maps.ALIGNMENT_TO_ABV[`${getStr(details.alignment)}`.toLowerCase().trim()] || null;
		if (details.alignment && !alignment) warnings.push(`Alignment "${getStr(details.alignment)}" could not be matched.`);

		const sizeAbv = maps.getInverted(maps.SIZE_TO_KEY)[sys.traits?.size] || null;
		// endregion

		// region Inventory
		const customItems = [];
		const itemState = {};
		items
			.filter(it => this._TYPES_INVENTORY.includes(it.type))
			.forEach(doc => {
				const item = this._findByName(ui.items, doc, {isModern});
				const quantity = doc.system?.quantity == null ? 1 : Math.max(0, Number(doc.system.quantity) || 0);
				const id = CryptUtil.uid();
				if (item) {
					const state = {
						...(doc.system?.equipped === false ? {isEquipped: false} : {}),
						// (Older versions of the system have a number)
						...(doc.system?.attuned === true || doc.system?.attunement === 2 ? {isAttuned: true} : {}),
					};
					if (Object.keys(state).length) itemState[`custom__${id}`] = state;
					return customItems.push({id, uid: ui.constructor.getUid(item), quantity});
				}
				// Items not found (e.g. homebrew) are kept as custom items, with their weight and value
				customItems.push({
					id,
					isHomebrew: true,
					name: doc.name || "",
					quantity,
					weight: this._getImportedWeight(doc.system?.weight),
					value: this._getImportedValueCp(doc.system?.price),
				});
			});
		// endregion

		const cur = sys.currency || {};

		ui.proxyAssignSimple("state", {
			classes: classMetas,
			name: json.name || "",
			icon: /^(?:https?:\/\/|data:image\/)/i.test(json.img || "") ? json.img : null,
			alignment,
			xp: Number(details.xp?.value) || 0,
			isXpLeveling: (Number(details.xp?.value) || 0) > 0,
			size: sizeAbv,
			appearance: getStr(details.appearance),
			personality: getStr(details.trait),
			ideals: getStr(details.ideal),
			bonds: getStr(details.bond),
			flaws: getStr(details.flaw),
			age: getStr(details.age),
			height: getStr(details.height),
			weight: getStr(details.weight),
			eyes: getStr(details.eyes),
			hair: getStr(details.hair),
			skin: getStr(details.skin),
			faith: getStr(details.faith),
			backstory: htmlToText(details.biography?.value || ""),
			notes: htmlToText(details.notes?.value || ""),
			isDeceased: (Number(sys.attributes?.death?.failure) || 0) >= 3,
			isSkipStartingEquipment: true,
			customItems,
			itemState,
			coinCp: Number(cur.cp) || 0,
			coinSp: Number(cur.sp) || 0,
			coinEp: Number(cur.ep) || 0,
			coinGp: Number(cur.gp) || 0,
			coinPp: Number(cur.pp) || 0,
		});

		// region Ability scores
		// Foundry's scores are final values; the builder accounts for any species/background bonuses
		const scores = Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: Number(sys.abilities?.[ab]?.value) || 10}));
		ui.setAbilityScoreTotals(scores);
		if (isScoresWithItems) {
			const {abilities} = ui.summary.getSummary({isIgnoreEffects: true});
			if (Parser.ABIL_ABVS.some(ab => abilities[ab].score !== scores[ab])) {
				ui.setAbilityScoreTotals(Parser.ABIL_ABVS.mergeMap(ab => ({[ab]: scores[ab] - (abilities[ab].score - scores[ab])})));
			}
		}
		// endregion

		// region Optional features (e.g. fighting styles, invocations)
		const featDocs = itemsByType("feat");
		const featNames = new Set(featDocs.map(it => this._getNormName(it.name)));
		const optFeatures = {};
		ui.getClassMetas().forEach(meta => {
			CharBuilderUtil.getOptionalFeatureProgressions(meta).forEach(prog => {
				const key = `${ui.constructor.getClassHash(meta.cls)}__${prog._isSubclass ? "sc__" : ""}${prog.name}`.toLowerCase();
				const featureTypes = new Set(prog.featureType || []);
				const matches = ui.optionalfeatures
					.filter(of => (of.featureType || []).some(ft => featureTypes.has(ft)))
					.filter(of => featNames.has(this._getNormName(of.name)) || featNames.has(this._getNormName(`${prog.name}: ${of.name}`)));
				const uids = [];
				matches.forEach(of => {
					const uid = ui.constructor.getUid(of);
					if (uids.length >= prog.count || uids.some(it => ui.getOptionalfeatureByUid(it)?.name === of.name)) return;
					uids.push(uid);
				});
				if (uids.length) optFeatures[key] = uids;
			});
		});
		if (Object.keys(optFeatures).length) ui.state.optFeatures = optFeatures;

		const featsGeneral = featDocs
			.filter(it => it.system?.type?.value === "feat")
			.map(it => it.name);
		if (featsGeneral.length) warnings.push(`Feats are chosen on the Ability Scores step; please re-select: ${featsGeneral.join(", ")}.`);
		// endregion

		// region Proficiency choices
		const skillVals = Object.entries(sys.skills || {})
			.mergeMap(([key, meta]) => ({[key]: Number(meta?.value ?? meta?.proficient) || 0}));
		const keyToSkill = maps.getInverted(maps.SKILL_TO_KEY);
		const wantedSkills = new Set(Object.entries(skillVals).filter(([, v]) => v >= 1).map(([k]) => keyToSkill[k]).filter(Boolean));
		const expertise = Object.entries(skillVals).filter(([, v]) => v >= 2).map(([k]) => keyToSkill[k]).filter(Boolean);

		const keyToLanguage = maps.getInverted(maps.LANGUAGE_TO_KEY);
		const wantedLanguages = new Set([
			...(sys.traits?.languages?.value || []).map(k => keyToLanguage[k] || k),
			...`${sys.traits?.languages?.custom || ""}`.split(/[;,]/).map(it => it.trim().toLowerCase()).filter(Boolean),
		]);

		const keyToTool = maps.getInverted(maps.TOOL_TO_KEY);
		const wantedTools = new Set([
			...Object.entries(sys.tools || {}).filter(([, meta]) => Number(meta?.value) >= 1).map(([k]) => keyToTool[k]).filter(Boolean),
			...itemsByType("tool").filter(it => it.system?.proficient).map(it => this._getNormName(it.name)),
		]);

		this._doFillProfChoices({ui, wanted: [...wantedSkills, ...wantedLanguages, ...wantedTools]});
		ui.state.expertise = expertise;

		// Set those which no choice (or class, etc.) gives as on the character sheet
		const profsNow = ui.summary.getProficiencies();
		const skillsOther = [...wantedSkills].filter(sk => !profsNow.skills.has(sk) || (expertise.includes(sk) && !profsNow.expertise.has(sk)));
		ui.state.skillOverrides = Object.fromEntries(skillsOther.map(sk => [sk, expertise.includes(sk) ? 2 : 1]));
		ui.state.saveOverrides = Object.fromEntries(
			Parser.ABIL_ABVS
				.filter(ab => Number(sys.abilities?.[ab]?.proficient) >= 1 && !profsNow.saves.has(ab))
				.map(ab => [ab, true]),
		);
		if (skillsOther.length) warnings.push(`Some skill proficiencies have no matching choice in the builder, and were set on the character sheet instead: ${skillsOther.map(it => it.toTitleCase()).join(", ")}.`);
		// endregion

		// region Spells
		const spellDocs = itemsByType("spell")
			.filter(it => !["innate", "atwill", "always"].includes(it.system?.preparation?.mode));
		const casterMetas = ui.getClassMetas().filter(meta => CharBuilderUtil.getCasterProgression(meta));
		const spellsByKey = {};
		const unmatchedSpells = [];
		spellDocs.forEach(doc => {
			const sp = this._findByName(ui.spells, doc, {isModern});
			if (!sp) return unmatchedSpells.push(doc.name);

			const clsFromDoc = classIdentifierToCls[doc.system?.sourceClass];
			const meta = (clsFromDoc && casterMetas.find(it => it.cls === clsFromDoc))
				|| casterMetas.find(it => ui.summary.getClassSpellList(it.cls, it.sc).includes(sp))
				|| casterMetas[0];
			if (!meta) return unmatchedSpells.push(doc.name);

			const key = ui.summary.getSpellClassKey(meta.cls);
			const uid = ui.constructor.getUid(sp);
			(spellsByKey[key] ||= []);
			if (!spellsByKey[key].includes(uid)) spellsByKey[key].push(uid);
		});
		if (Object.keys(spellsByKey).length) ui.state.spells = spellsByKey;
		if (unmatchedSpells.length) warnings.push(`Some spells could not be imported: ${unmatchedSpells.join(", ")}.`);
		// endregion

		// region Hit points
		const hpMax = Number(sys.attributes?.hp?.max);
		if (hpMax > 0) {
			const computed = ui.summary.getSummary().hp.max;
			if (computed !== hpMax) ui.state.hpBonus = hpMax - computed;
		}
		this._doImportPlayState(ui, json);
		// endregion

		return warnings;
	}

	/**
	 * Greedily fill the builder's proficiency choices with the given proficiencies, where the builder does not
	 * already grant them.
	 */
	static _doFillProfChoices ({ui, wanted}) {
		const wantedNorm = wanted.map(it => it.toLowerCase());
		const sources = ui.summary.getProfSources();

		const granted = new Set();
		sources.forEach(src => {
			const {meta} = ui.summary.getResolvedProfSource(src);
			meta.fixed.forEach(it => granted.add(it.toLowerCase()));
		});

		const used = new Set(granted);
		const profChoices = {};
		sources.forEach(src => {
			const {ixSet, meta} = ui.summary.getResolvedProfSource(src);
			meta.choices.forEach((choice, ixChoice) => {
				const options = new Set(ui.summary.getChoiceOptions(choice));
				const picks = [];
				wantedNorm.forEach(val => {
					if (picks.length >= choice.count) return;
					if (used.has(val) || !options.has(val)) return;
					picks.push(val);
					used.add(val);
				});
				if (picks.length) profChoices[ui.summary.getProfChoiceKey(src, ixSet, ixChoice)] = picks;
			});
		});

		ui.state.profChoices = profChoices;
	}

	// endregion
}
