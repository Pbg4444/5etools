import {CharBuilderUtil} from "./charbuilder-util.js";

/** Creatures' stat blocks, as Wild Shape forms and as companions (e.g. a familiar, or a Steel Defender). */
export class CharBuilderCreatures {
	/** UID → creature, or `null` if there is none. */
	static _CACHE = new Map();

	static getUid ({name, source}) { return `${name}|${source}`.toLowerCase(); }

	/** @return {?object|undefined} A creature which was loaded before; `undefined` if it wasn't. */
	static getLoaded (uid) { return this._CACHE.get(uid); }

	static async pLoad (uid) {
		if (this._CACHE.has(uid)) return this._CACHE.get(uid);
		const [name, source] = uid.split("|");
		let out = null;
		try {
			out = await DataLoader.pCacheAndGet(UrlUtil.PG_BESTIARY, source, UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_BESTIARY]({name, source}), {isSilent: true});
		} catch (e) {
			// (Homebrew which is no longer loaded)
			setTimeout(() => { throw e; });
		}
		// (To choose between it and its other kinds; see `getKinds`)
		if (out?._versionBase_isVersion) await this.pLoad(this.getUid({name: out._versionBase_name, source: out._versionBase_source}));
		this._CACHE.set(uid, out || null);
		return out || null;
	}

	/* -------------------------------------------- */

	// region Parts of a stat block

	static _RX_SUM = /^\s*-?\d+(?:\s*(?:\+|plus|-|\u2212)\s*-?\d+)*/i;

	/** @return {number} The number a text such as "13 plus 3 (natural armor)" starts with. */
	static _getNumberFromText (text) {
		const m = this._RX_SUM.exec(`${text}`);
		return m
			? m[0].replace(/\u2212/g, "-").replace(/plus|\s+/gi, it => it.trim() ? "+" : "").replace(/\+-/g, "-").match(/[-+]?\d+/g).map(Number).sum()
			: 0;
	}

	static getAc (mon) {
		const [ac] = mon.ac || [];
		if (typeof ac === "number") return ac;
		return Number(ac?.ac) || this._getNumberFromText(ac?.special || "");
	}

	static getHpMax (mon) { return Math.max(1, Number(mon.hp?.average) || this._getNumberFromText(mon.hp?.special || "")); }

	/** E.g. `{walk: 40, climb: 30}`. */
	static getSpeeds (mon) {
		if (typeof mon.speed === "number") return {walk: mon.speed};
		return Object.fromEntries(
			Parser.SPEED_MODES
				.map(mode => [mode, Number(mon.speed?.[mode]?.number ?? mon.speed?.[mode]) || 0])
				.filter(([mode, value]) => mode === "walk" || value),
		);
	}

	static getSpeedText (mon) {
		const {walk, ...others} = this.getSpeeds(mon);
		return CharBuilderUtil.getSpeedText({speedWalk: walk, speedsOther: Object.entries(others).map(([type, value]) => ({type, value}))});
	}

	static getCrNumber (mon) { return Parser.crToNumber(mon.cr); }

	static getCrText (mon) { return `${mon.cr?.cr ?? mon.cr ?? "\u2014"}`; }

	static _getBonuses (obj) {
		return Object.fromEntries(
			Object.entries(obj || {})
				.map(([k, v]) => [k, Number(v)])
				.filter(([, v]) => !isNaN(v)),
		);
	}

	/** The attacks in a stat block, with bonuses to hit and damage. */
	static _getAttacks (mon) {
		return (mon.action || [])
			.map(({name, entries}) => {
				const text = (entries || []).filter(it => typeof it === "string").join(" ");
				const mHit = /\{@hit ([-+]?\d+)/.exec(text);
				if (!name || !mHit) return null;

				const mDamage = /\{@damage ([^}|]+)[^}]*\}\)?\s*([a-z]+)?/i.exec(text) || /\{@h\}(\d+) ([a-z]+)/i.exec(text);
				const isDice = !!mDamage && /d/.test(mDamage[1]);
				const type = mDamage?.[2]?.toLowerCase();
				const reach = /\breach (\d+)/i.exec(text)?.[1];
				const range = /\brange (\d+(?:\/\d+)?)/i.exec(text)?.[1];
				// What else it does, e.g. knocking its target prone
				const notes = mDamage ? Renderer.stripTags(text.slice(mDamage.index + mDamage[0].length)).replace(/^ damage\b[.,]?\s*/i, "").trim() : "";

				return {
					name: Renderer.stripTags(name),
					toHit: Number(mHit[1]),
					damage: mDamage ? mDamage[1].replace(/\s+/g, "") : null,
					damageRoll: isDice ? mDamage[1].replace(/\s+/g, "") : null,
					damageType: Parser.DMG_TYPES.includes(type) ? type : null,
					isRanged: !reach && !!range,
					range: [reach ? `${reach} ft.` : null, range ? `${range} ft.` : null].filter(Boolean).join(" or ") || "5 ft.",
					notes: notes ? [notes.uppercaseFirst()] : [],
				};
			})
			.filter(Boolean);
	}

	// endregion

	/* -------------------------------------------- */

	// region Wild Shape

	/**
	 * What a Druid can turn into.
	 * @param metas The character's class metas.
	 * @return {?{level: number, isOne: boolean, isMoon: boolean, crMax: number, crMaxText: string, isSwim: boolean, isFly: boolean, isElemental: boolean, cntForms: ?number, tempHp: number}}
	 *   `cntForms` is how many forms are known (2024), or `null` for any beast seen before (2014).
	 */
	static getWildShapeMeta (metas) {
		const meta = metas.find(({cls}) => cls.name === "Druid");
		if (!meta || meta.level < 2) return null;
		const {cls, sc, level} = meta;
		const isOne = cls.edition === "one";
		const isMoon = sc?.shortName === "Moon" && level >= (isOne ? 3 : 2);

		const crMoon = isOne || level >= 6 ? Math.max(1, Math.floor(level / 3)) : 1;
		const crMax = isMoon ? crMoon : level >= 8 ? 1 : level >= 4 ? 0.5 : 0.25;
		return {
			level,
			isOne,
			isMoon,
			crMax,
			crMaxText: Parser.numberToCr(crMax),
			isSwim: isOne || level >= 4,
			isFly: level >= 8,
			isElemental: !isOne && isMoon && level >= 10,
			cntForms: isOne ? (level >= 8 ? 8 : level >= 4 ? 6 : 4) : null,
			tempHp: isOne ? level * (isMoon ? 3 : 1) : 0,
		};
	}

	/** For the site's creature filters. */
	static getWildShapeFilterExpression ({crMaxText, isSwim, isFly, isOne}) {
		const speeds = [isFly ? null : "!fly", isSwim ? null : "!swim"].filter(Boolean);
		return [`challenge rating=[&0;&${crMaxText}]`, "type=beast", speeds.length ? `speed type=${speeds.join(";")}` : null, `miscellaneous=!swarm${isOne ? ";!reprinted" : ""}`].filter(Boolean).join("|");
	}

	static _isType (mon, type) { return (mon.type?.type ?? mon.type) === type; }

	/** Why a creature can't be a form, or `null`. */
	static getWildShapeBlockedBy (mon, wsMeta) {
		if (this._isType(mon, "elemental") && wsMeta.isElemental && this.getCrNumber(mon) <= 5) return null;
		if (!this._isType(mon, "beast")) return "it isn't a beast";
		if (this.getCrNumber(mon) > wsMeta.crMax) return `its challenge rating is above ${wsMeta.crMaxText}`;
		const speeds = this.getSpeeds(mon);
		if (speeds.fly && !wsMeta.isFly) return "it has a flying speed";
		if (speeds.swim && !wsMeta.isSwim) return "it has a swimming speed";
		return null;
	}

	/** (A 2014 Circle of the Moon Druid's elemental forms take two uses.) */
	static getWildShapeCost (mon) { return this._isType(mon, "elemental") ? 2 : 1; }

	/**
	 * A form taken, with those parts of its stat block which replace the character's; as kept in the builder's `wildShape`
	 * state.
	 */
	static getForm (mon, {wsMeta, modWis}) {
		const ac = this.getAc(mon);
		return {
			uid: this.getUid(mon),
			name: mon.name,
			str: mon.str,
			dex: mon.dex,
			con: mon.con,
			ac: wsMeta.isOne && wsMeta.isMoon ? Math.max(ac, 13 + modWis) : ac,
			speed: this.getSpeeds(mon),
			saves: this._getBonuses(mon.save),
			skills: this._getBonuses(mon.skill),
			attacks: this._getAttacks(mon),
			// (The 2024 version keeps the character's own hit points)
			hpMax: wsMeta.isOne ? null : this.getHpMax(mon),
			hpCurrent: wsMeta.isOne ? null : this.getHpMax(mon),
		};
	}

	// endregion

	/* -------------------------------------------- */

	// region Companions

	/** Creatures which some text (of a spell, or a feature) names, e.g. those a familiar can be. */
	static getNamed (entries) {
		const out = new Map();
		const add = (name, source) => {
			if (!name) return;
			const uid = this.getUid({name, source: source || Parser.SRC_MM});
			if (!out.has(uid)) out.set(uid, {uid, name: name.toTitleCase()});
		};
		const str = JSON.stringify(entries || []);
		for (const m of str.matchAll(/\{@creature ([^}|]+)(?:\|([^}|]*))?/g)) add(m[1], m[2]);
		const walk = ent => {
			if (!ent || typeof ent !== "object") return;
			if (ent instanceof Array) return ent.forEach(walk);
			if (ent.type === "statblock" && (ent.tag === "creature" || ent.prop === "monster")) add(ent.name, ent.source);
			Object.values(ent).forEach(walk);
		};
		walk(entries);
		return [...out.values()];
	}

	/** The lowest level of the spell which summons a creature, if the creature is as strong as the spell's level. */
	static getSummonSpellLevel (mon) { return Number(mon.summonedBySpellLevel) || null; }

	/** The kinds a creature comes in, e.g. an Elemental Spirit's "Air" and "Earth", as `{uid, name}`; the first is the creature itself. */
	static getKinds (mon) {
		const base = mon._versionBase_isVersion
			? this.getLoaded(this.getUid({name: mon._versionBase_name, source: mon._versionBase_source}))
			: mon;
		const versions = base ? DataUtil.proxy.getVersions("monster", base, {isExternalApplicationIdentityOnly: true}) : [];
		if (!versions.length) return [];
		return [
			{uid: this.getUid(base), name: "Any"},
			...versions.map(it => ({uid: this.getUid(it), name: /\(([^)]+)\)$/.exec(it.name)?.[1] || it.name})),
		];
	}

	/**
	 * A companion's stat block, with the numbers which depend on the character worked out.
	 * @param mon
	 * @param s The character's summary.
	 * @param [spellLevel] The level a summoning spell was cast at.
	 */
	static async pGetScaled (mon, {s, spellLevel = null}) {
		let out = this._getWithCharacterNumbers(mon, s);

		const [className] = (mon.summonedByClass || "").split("|");
		if (className) {
			const level = s.classes.find(({cls}) => cls.name.toLowerCase() === className.toLowerCase())?.level || s.totalLevel || 1;
			out = await ScaleClassSummonedCreature.scale(out, level);
		} else {
			const levelMin = this.getSummonSpellLevel(mon);
			if (levelMin) {
				const level = Math.max(levelMin, spellLevel || 0);
				// E.g. an Otherworldly Steed's "5 + 10 per spell level", which the site leaves as it is
				[out.hp, ...(out.ac || [])]
					.filter(it => it?.special)
					.forEach(it => it.special = it.special.replace(/(\d+) per spell level\b/i, (_, num) => `${Number(num) * level}`));
				out = await ScaleSpellSummonedCreature.scale(out, level);
			}
		}
		// (By the character's level, not that of the class alone)
		if (className) out = this._getMapped(out, str => str.replace(/\b(proficiency bonus) \(\+\d+\)/gi, (_, name) => `${name} (+${s.pb})`));

		// E.g. "13 plus 2" → "15"
		[out.hp, ...(out.ac || [])]
			.filter(it => it?.special)
			.forEach(it => it.special = it.special.replace(this._RX_SUM, sum => `${this._getNumberFromText(sum)}`));
		return out;
	}

	/** Fills in e.g. "your Wisdom modifier", and "your spell attack modifier". */
	static _getWithCharacterNumbers (mon, s) {
		const out = MiscUtil.copyFast(mon);
		const getMod = name => s.abilities[name.slice(0, 3).toLowerCase()].mod;
		const getFilled = text => text
			.replace(/\byour (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) modifier\b/gi, (_, name) => `${getMod(name)}`)
			.replace(/\bPB\b/g, `${s.pb}`);
		if (out.hp?.special) out.hp.special = getFilled(out.hp.special);
		(out.ac || []).forEach(it => { if (it?.special) it.special = getFilled(it.special); });

		const caster = s.spellcasting.find(({cls}) => (mon.summonedByClass || "").toLowerCase().startsWith(cls.name.toLowerCase())) || s.spellcasting[0];
		return this._getMapped(out, str => {
			const strMod = str.replace(/\bPB(?=\b|d\d)/g, `${s.pb}`).replace(/\{@(damage|dice) ([^}|]+)\} (?:\+|plus) your (Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) modifier\b/gi, (_, tag, dice, name) => `{@${tag} ${dice}${UiUtil.intToBonus(getMod(name))}}`);
			if (!caster) return strMod;
			return strMod
				.replace(/\{@hitYourSpellAttack[^}]*\}/g, `{@hit ${caster.attack}}`)
				.replace(/\{@dcYourSpellSave[^}]*\}/g, `{@dc ${caster.dc}}`);
		});
	}

	/** Changes the text of a creature's traits and actions. */
	static _getMapped (mon, fnMap) {
		const walker = MiscUtil.getWalker({keyBlocklist: MiscUtil.GENERIC_WALKER_ENTRIES_KEY_BLOCKLIST});
		const out = {...mon};
		["trait", "action", "bonus", "reaction"]
			.filter(prop => out[prop])
			.forEach(prop => out[prop] = walker.walk(out[prop], {string: fnMap}));
		return out;
	}

	// endregion
}
