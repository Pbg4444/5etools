import {PageFilterClassesRaw} from "../filter-classes-raw.js";
import {VetoolsConfig} from "../utils-config/utils-config-config.js";
import {CharBuilderDataRepair} from "./charbuilder-data-repair.js";
import {UtilsEntityBackground} from "../utils/utils-entity-background.js";
import {UtilsEntityRace} from "../utils/utils-entity-race.js";

export class CharBuilderData {
	/** Homebrew which could not be loaded, for display. */
	static _problems = [];

	/** @return {Promise<{races, backgrounds, feats, classes, spells, items, languages, optionalfeatures, problems: string[]}>} */
	static async pLoadAll () {
		// Start loading site data early, as it does not depend on prerelease/homebrew
		this._pPreloadSite();

		await Promise.all([
			PrereleaseUtil.pInit(),
			BrewUtil2.pInit(),
		]);
		await ExcludeUtil.pInitialise();

		const [races, backgrounds, feats, classes, spells, items, languages, optionalfeatures] = await Promise.all([
			this._pLoadRaces(),
			this._pLoadBackgrounds(),
			this._pLoadSimple(UrlUtil.PG_FEATS, "feat", {fnCheck: ent => PageFilterFeats.mutateForFilters(ent)}),
			this._pLoadClasses(),
			this._pLoadSpells(),
			this._pLoadItems(),
			this._pLoadSimple(UrlUtil.PG_LANGUAGES, "language"),
			this._pLoadSimple(UrlUtil.PG_OPT_FEATURES, "optionalfeature", {name: "class option", fnCheck: ent => PageFilterOptionalFeatures.mutateForFilters(ent)}),
		]);

		return {races, backgrounds, feats, classes, spells, items, languages, optionalfeatures, problems: this._problems};
	}

	static _pPreloadSite () {
		return Promise.all([
			...[UrlUtil.PG_RACES, UrlUtil.PG_BACKGROUNDS, UrlUtil.PG_FEATS, UrlUtil.PG_SPELLS, UrlUtil.PG_ITEMS, UrlUtil.PG_LANGUAGES, UrlUtil.PG_OPT_FEATURES]
				.map(page => DataLoader.pCacheAndGetAllSite(page)),
			DataUtil.class.loadJSON(),
		])
			// Errors are handled by the main load
			.catch(() => {});
	}

	static _getFilteredNonExcluded (arr, prop, page) {
		return arr.filter(it => {
			const hash = UrlUtil.URL_TO_HASH_BUILDER[page](it);
			return !ExcludeUtil.isExcluded(hash, prop, it.source);
		});
	}

	/** Load homebrew (or prerelease) data, continuing without it on failure, as a single broken file should not prevent the site's own content from loading. */
	static async _pLoadOptional ({pFnLoad, name}) {
		try {
			return await pFnLoad();
		} catch (e) {
			setTimeout(() => { throw e; });
			this._problems.push(`all ${name}`);
			return null;
		}
	}

	/** Repair homebrew, and skip any which is too broken to use. */
	static _getUsable (arr, {prop, name = prop, fnCheck = null}) {
		return (arr || []).filter(ent => {
			if (!ent) return false;
			if (SourceUtil.isSiteSource(ent.source)) return true;
			try {
				CharBuilderDataRepair.mutRepair(ent, prop);
				if (!ent.name || !ent.source) throw new Error(`Homebrew ${name} has no name or source!`);
				fnCheck?.(ent);
				return true;
			} catch (e) {
				setTimeout(() => { throw e; });
				this._problems.push(`${ent.name || "(unnamed)"} (${name})`);
				return false;
			}
		});
	}

	/**
	 * @param page
	 * @param prop
	 * @param [opts]
	 * @param [opts.name] For display.
	 * @param [opts.fnCheck] Throws if the entity cannot be used.
	 */
	static async _pLoadAllForPage (page, prop, {name = prop, fnCheck = null} = {}) {
		return [
			...((await DataLoader.pCacheAndGetAllSite(page)) || []),
			...this._getUsable(await this._pLoadOptional({pFnLoad: () => DataLoader.pCacheAndGetAllPrerelease(page), name: `prerelease ${name} data`}), {prop, name, fnCheck}),
			...this._getUsable(await this._pLoadOptional({pFnLoad: () => DataLoader.pCacheAndGetAllBrew(page), name: `homebrew ${name} data`}), {prop, name, fnCheck}),
		];
	}

	static async _pLoadSimple (page, prop, opts) {
		return this._getFilteredNonExcluded(await this._pLoadAllForPage(page, prop, opts), prop, page);
	}

	static async _pLoadRaces () {
		const styleHint = VetoolsConfig.get("styleSwitcher", "style");
		const fnMigrate = ent => UtilsEntityRace.mutMigrateForVersion(ent, {styleHint});
		const races = await this._pLoadAllForPage(UrlUtil.PG_RACES, "race", {
			name: "species",
			fnCheck: ent => {
				fnMigrate(MiscUtil.copyFast(ent));
				PageFilterRaces.mutateForFilters(ent);
			},
		});
		const cpyRaces = MiscUtil.copyFast(this._getFilteredNonExcluded(races, "race", UrlUtil.PG_RACES));
		cpyRaces.forEach(fnMigrate);
		return cpyRaces;
	}

	static async _pLoadBackgrounds () {
		const styleHint = VetoolsConfig.get("styleSwitcher", "style");
		const fnMigrate = ent => UtilsEntityBackground.mutMigrateForVersion(ent, {styleHint});
		const backgrounds = await this._pLoadAllForPage(UrlUtil.PG_BACKGROUNDS, "background", {
			fnCheck: ent => {
				fnMigrate(MiscUtil.copyFast(ent));
				PageFilterBackgrounds.mutateForFilters(ent);
			},
		});
		const cpyBackgrounds = MiscUtil.copyFast(this._getFilteredNonExcluded(backgrounds, "background", UrlUtil.PG_BACKGROUNDS));
		cpyBackgrounds.forEach(fnMigrate);
		return cpyBackgrounds;
	}

	static async _pLoadClasses () {
		const [site, prerelease, brew] = await Promise.all([
			DataUtil.class.loadJSON(),
			this._pLoadOptional({pFnLoad: () => DataUtil.class.loadPrerelease(), name: "prerelease class data"}),
			this._pLoadOptional({pFnLoad: () => DataUtil.class.loadBrew(), name: "homebrew class data"}),
		]);

		const getAll = (prop, opts) => [...(site[prop] || []), ...this._getUsable([...(prerelease?.[prop] || []), ...(brew?.[prop] || [])], {prop, ...opts})];

		const classes = getAll("class", {fnCheck: cls => PageFilterClassesRaw.mutateForFilters({...cls, subclasses: []})})
			.filter(cls => !ExcludeUtil.isExcluded(UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_CLASSES](cls), "class", cls.source))
			.map(cls => ({...cls, subclasses: []}));

		const getKey = (name, source) => `${name}|${source || Parser.SRC_PHB}`.toLowerCase();
		const classLookup = new Map(classes.toReversed().map(cls => [getKey(cls.name, cls.source), cls]));

		getAll("subclass")
			.forEach(sc => {
				const cls = classLookup.get(getKey(sc.className, sc.classSource));
				if (!cls) return;
				const hash = UrlUtil.URL_TO_HASH_BUILDER["subclass"]({...sc, className: cls.name, classSource: cls.source});
				if (ExcludeUtil.isExcluded(hash, "subclass", sc.source)) return;
				if (cls.subclasses.some(it => it.name === sc.name && it.source === sc.source)) return;
				cls.subclasses.push(sc);
			});

		return classes;
	}

	static async _pLoadSpells () {
		Renderer.spell.populatePrereleaseLookup(await PrereleaseUtil.pGetBrewProcessed());
		Renderer.spell.populateBrewLookup(await BrewUtil2.pGetBrewProcessed());

		const spells = await this._pLoadSimple(UrlUtil.PG_SPELLS, "spell", {
			fnCheck: sp => {
				if (!Number.isInteger(sp.level) || !sp.school) throw new Error(`Homebrew spell "${sp.name}" has no level or school!`);
			},
		});
		spells.forEach(sp => Renderer.spell.initBrewSources(sp));
		return spells;
	}

	static async _pLoadItems () {
		const items = [
			...(await Renderer.item.pBuildList()),
			...this._getUsable(await this._pLoadOptional({pFnLoad: () => Renderer.item.pGetItemsFromPrerelease(), name: "prerelease item data"}), {prop: "item"}),
			...this._getUsable(await this._pLoadOptional({pFnLoad: () => Renderer.item.pGetItemsFromBrew(), name: "homebrew item data"}), {prop: "item"}),
		];
		return this._getFilteredNonExcluded(items, "item", UrlUtil.PG_ITEMS);
	}
}
