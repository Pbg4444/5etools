import {VetoolsConfig} from "../utils-config/utils-config-config.js";
import {UtilsEntityBackground} from "../utils/utils-entity-background.js";
import {UtilsEntityRace} from "../utils/utils-entity-race.js";

/**
 * Loads the site, prerelease, and homebrew data used by the Character Builder and Character Sheet pages.
 */
export class CharBuilderData {
	/** @return {Promise<{races, backgrounds, feats, classes, spells, items, languages, optionalfeatures}>} */
	static async pLoadAll () {
		// The site's own data needs no prerelease or homebrew content, so start loading it straight away. The loads
		//  below then pick it up from the loader's cache.
		this._pPreloadSite();

		await Promise.all([
			PrereleaseUtil.pInit(),
			BrewUtil2.pInit(),
		]);
		await ExcludeUtil.pInitialise();

		const [races, backgrounds, feats, classes, spells, items, languages, optionalfeatures] = await Promise.all([
			this._pLoadRaces(),
			this._pLoadBackgrounds(),
			this._pLoadSimple(UrlUtil.PG_FEATS, "feat"),
			this._pLoadClasses(),
			this._pLoadSpells(),
			this._pLoadItems(),
			this._pLoadSimple(UrlUtil.PG_LANGUAGES, "language"),
			this._pLoadSimple(UrlUtil.PG_OPT_FEATURES, "optionalfeature"),
		]);

		return {races, backgrounds, feats, classes, spells, items, languages, optionalfeatures};
	}

	static _pPreloadSite () {
		return Promise.all([
			...[UrlUtil.PG_RACES, UrlUtil.PG_BACKGROUNDS, UrlUtil.PG_FEATS, UrlUtil.PG_SPELLS, UrlUtil.PG_ITEMS, UrlUtil.PG_LANGUAGES, UrlUtil.PG_OPT_FEATURES]
				.map(page => DataLoader.pCacheAndGetAllSite(page)),
			DataUtil.class.loadJSON(),
		])
			// Any error is met again, and reported, by the full load
			.catch(() => {});
	}

	static _getFilteredNonExcluded (arr, prop, page) {
		return arr.filter(it => {
			const hash = UrlUtil.URL_TO_HASH_BUILDER[page](it);
			return !ExcludeUtil.isExcluded(hash, prop, it.source);
		});
	}

	static async _pLoadAllForPage (page) {
		return [
			...((await DataLoader.pCacheAndGetAllSite(page)) || []),
			...((await DataLoader.pCacheAndGetAllPrerelease(page)) || []),
			...((await DataLoader.pCacheAndGetAllBrew(page)) || []),
		];
	}

	static async _pLoadSimple (page, prop) {
		return this._getFilteredNonExcluded(await this._pLoadAllForPage(page), prop, page);
	}

	static async _pLoadRaces () {
		const cpyRaces = MiscUtil.copyFast(this._getFilteredNonExcluded(await this._pLoadAllForPage(UrlUtil.PG_RACES), "race", UrlUtil.PG_RACES));
		const styleHint = VetoolsConfig.get("styleSwitcher", "style");
		cpyRaces.forEach(ent => UtilsEntityRace.mutMigrateForVersion(ent, {styleHint}));
		return cpyRaces;
	}

	static async _pLoadBackgrounds () {
		const cpyBackgrounds = MiscUtil.copyFast(this._getFilteredNonExcluded(await this._pLoadAllForPage(UrlUtil.PG_BACKGROUNDS), "background", UrlUtil.PG_BACKGROUNDS));
		const styleHint = VetoolsConfig.get("styleSwitcher", "style");
		cpyBackgrounds.forEach(ent => UtilsEntityBackground.mutMigrateForVersion(ent, {styleHint}));
		return cpyBackgrounds;
	}

	static async _pLoadClasses () {
		const [site, prerelease, brew] = await Promise.all([
			DataUtil.class.loadJSON(),
			DataUtil.class.loadPrerelease(),
			DataUtil.class.loadBrew(),
		]);

		const classes = [...(site.class || []), ...(prerelease.class || []), ...(brew.class || [])]
			.filter(cls => !ExcludeUtil.isExcluded(UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_CLASSES](cls), "class", cls.source))
			.map(cls => ({...cls, subclasses: []}));

		[...(site.subclass || []), ...(prerelease.subclass || []), ...(brew.subclass || [])]
			.forEach(sc => {
				const cls = classes.find(cls => cls.name === sc.className && cls.source === (sc.classSource || Parser.SRC_PHB));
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

		const spells = this._getFilteredNonExcluded(await this._pLoadAllForPage(UrlUtil.PG_SPELLS), "spell", UrlUtil.PG_SPELLS);
		spells.forEach(sp => Renderer.spell.initBrewSources(sp));
		return spells;
	}

	static async _pLoadItems () {
		const items = [
			...(await Renderer.item.pBuildList()),
			...(await Renderer.item.pGetItemsFromPrerelease()),
			...(await Renderer.item.pGetItemsFromBrew()),
		];
		return this._getFilteredNonExcluded(items, "item", UrlUtil.PG_ITEMS);
	}
}
