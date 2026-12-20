import {CharBuilderUi} from "./charbuilder/charbuilder-ui.js";
import {CharBuilderFoundry} from "./charbuilder/charbuilder-foundry.js";
import {CHARBUILDER_FILE_TYPE, CHARBUILDER_STEPS, CHARBUILDER_STEP_ABILITIES} from "./charbuilder/charbuilder-consts.js";
import {VetoolsConfig} from "./utils-config/utils-config-config.js";
import {UtilsEntityBackground} from "./utils/utils-entity-background.js";
import {UtilsEntityRace} from "./utils/utils-entity-race.js";

class CharBuilderPage {
	static _STORAGE_KEY_CHARACTERS = "characters";
	static _STORAGE_KEY_LEGACY_STATGEN = "state";
	static _PAGE_LEGACY_STATGEN = "statgen.html";

	/** Hash modes from the legacy Stat Generator page, which map onto the ability scores step. */
	static _LEGACY_STATGEN_MODES = ["rolled", "array", "pointbuy", "manual"];

	constructor () {
		this._ui = null;
		this._isIgnoreHashChanges = false;

		/** @type {{activeId: ?string, characters: Object<string, {id: string, name: string, lastModified: number, data: object}>}} */
		this._store = {activeId: null, characters: {}};

		this._selCharacter = null;
		this._isLoadingCharacter = false;
	}

	async pInit () {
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

		this._ui = new CharBuilderUi({
			races,
			backgrounds,
			feats,
			classes,
			spells,
			items,
			languages,
			optionalfeatures,
		});
		await this._ui.pInit();

		await this._pLoadStore();

		const wrpMain = veEs(`#charbuilder-main`);
		const wrpToolbar = veT`<div class="ve-flex-v-center ve-flex-wrap ve-charbuilder__toolbar ve-print__hidden ve-mb-1"></div>`;
		this._render_toolbar(wrpToolbar);

		const wrpUi = veT`<div class="ve-flex-col ve-w-100 ve-h-100 ve-min-h-0 ve-min-w-0"></div>`;
		wrpMain.vee.empty();
		veT(wrpMain)`${wrpToolbar}${wrpUi}`;

		const isSetFromHash = this._handleHashChange();
		if (!isSetFromHash) {
			const active = this._store.characters[this._store.activeId];
			if (active?.data) this._ui.setStateFrom(active.data, true);
		}
		if (!this._store.activeId || !this._store.characters[this._store.activeId]) this._doCreateCharacterSlot();

		this._ui.render(wrpUi);

		const pSaveThrottled = MiscUtil.throttle(this._pDoSaveActive.bind(this), 250);
		this._ui.addHookAllCharacter(() => {
			if (this._isLoadingCharacter) return;
			pSaveThrottled();
		});
		this._ui.addHookStep(() => this._setHashFromStep());
		this._setHashFromStep();
		await this._pDoSaveActive();

		window.addEventListener("hashchange", () => this._handleHashChange());

		this._doRefreshCharacterSelect();

		window.dispatchEvent(new Event("toolsLoaded"));
	}

	/* -------------------------------------------- */

	// region Data loading

	static _getFilteredNonExcluded (arr, prop, page) {
		return arr.filter(it => {
			const hash = UrlUtil.URL_TO_HASH_BUILDER[page](it);
			return !ExcludeUtil.isExcluded(hash, prop, it.source);
		});
	}

	async _pLoadAllForPage (page) {
		return [
			...((await DataLoader.pCacheAndGetAllSite(page)) || []),
			...((await DataLoader.pCacheAndGetAllPrerelease(page)) || []),
			...((await DataLoader.pCacheAndGetAllBrew(page)) || []),
		];
	}

	async _pLoadSimple (page, prop) {
		return this.constructor._getFilteredNonExcluded(await this._pLoadAllForPage(page), prop, page);
	}

	async _pLoadRaces () {
		const cpyRaces = MiscUtil.copyFast(this.constructor._getFilteredNonExcluded(await this._pLoadAllForPage(UrlUtil.PG_RACES), "race", UrlUtil.PG_RACES));
		const styleHint = VetoolsConfig.get("styleSwitcher", "style");
		cpyRaces.forEach(ent => UtilsEntityRace.mutMigrateForVersion(ent, {styleHint}));
		return cpyRaces;
	}

	async _pLoadBackgrounds () {
		const cpyBackgrounds = MiscUtil.copyFast(this.constructor._getFilteredNonExcluded(await this._pLoadAllForPage(UrlUtil.PG_BACKGROUNDS), "background", UrlUtil.PG_BACKGROUNDS));
		const styleHint = VetoolsConfig.get("styleSwitcher", "style");
		cpyBackgrounds.forEach(ent => UtilsEntityBackground.mutMigrateForVersion(ent, {styleHint}));
		return cpyBackgrounds;
	}

	async _pLoadClasses () {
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

	async _pLoadSpells () {
		Renderer.spell.populatePrereleaseLookup(await PrereleaseUtil.pGetBrewProcessed());
		Renderer.spell.populateBrewLookup(await BrewUtil2.pGetBrewProcessed());

		const spells = this.constructor._getFilteredNonExcluded(await this._pLoadAllForPage(UrlUtil.PG_SPELLS), "spell", UrlUtil.PG_SPELLS);
		spells.forEach(sp => Renderer.spell.initBrewSources(sp));
		return spells;
	}

	async _pLoadItems () {
		const items = [
			...(await Renderer.item.pBuildList()),
			...(await Renderer.item.pGetItemsFromPrerelease()),
			...(await Renderer.item.pGetItemsFromBrew()),
		];
		return this.constructor._getFilteredNonExcluded(items, "item", UrlUtil.PG_ITEMS);
	}

	// endregion

	/* -------------------------------------------- */

	// region Character storage

	async _pLoadStore () {
		const stored = await StorageUtil.pGetForPage(this.constructor._STORAGE_KEY_CHARACTERS);
		if (stored?.characters) {
			this._store = stored;
			return;
		}

		// Migrate any state from the legacy Stat Generator page
		const legacy = await StorageUtil.pGetForPage(this.constructor._STORAGE_KEY_LEGACY_STATGEN, {page: this.constructor._PAGE_LEGACY_STATGEN});
		if (legacy?.state) {
			const id = CryptUtil.uid();
			this._store = {
				activeId: id,
				characters: {
					[id]: {id, name: "Imported from Stat Generator", lastModified: Date.now(), data: {statgen: legacy}},
				},
			};
			await this._pSaveStore();
		}
	}

	async _pSaveStore () {
		await StorageUtil.pSetForPage(this.constructor._STORAGE_KEY_CHARACTERS, this._store);
	}

	_doCreateCharacterSlot ({name = null, data = null} = {}) {
		const id = CryptUtil.uid();
		this._store.characters[id] = {id, name: name || this._ui.getCharacterName() || "New Character", lastModified: Date.now(), data: data || this._ui.getSaveableState()};
		this._store.activeId = id;
		return id;
	}

	async _pDoSaveActive () {
		if (!this._store.activeId || !this._store.characters[this._store.activeId]) this._doCreateCharacterSlot();
		const slot = this._store.characters[this._store.activeId];
		slot.data = this._ui.getSaveableState();
		slot.name = this._ui.getCharacterName() || slot.name || "New Character";
		slot.lastModified = Date.now();
		await this._pSaveStore();
		this._doRefreshCharacterSelect();
	}

	_doLoadCharacter (id) {
		const slot = this._store.characters[id];
		if (!slot) return;
		this._isLoadingCharacter = true;
		try {
			this._store.activeId = id;
			this._ui.doResetAll();
			if (slot.data) this._ui.setStateFrom(slot.data, true);
			this._ui.state.ixStep = 0;
			this._ui.doRenderActiveStep();
		} finally {
			this._isLoadingCharacter = false;
		}
		this._pSaveStore().then(null);
		this._doRefreshCharacterSelect();
	}

	_getSortedCharacters () {
		return Object.values(this._store.characters)
			.sort((a, b) => SortUtil.ascSortLower(a.name || "", b.name || "") || SortUtil.ascSort(b.lastModified, a.lastModified));
	}

	_doRefreshCharacterSelect () {
		if (!this._selCharacter) return;
		const chars = this._getSortedCharacters();
		this._selCharacter.vee.empty();
		chars.forEach(c => {
			veE({tag: "option", value: c.id, txt: c.name || "Unnamed Character"}).vee.appendTo(this._selCharacter);
		});
		this._selCharacter.vee.val(this._store.activeId);
	}

	// endregion

	/* -------------------------------------------- */

	// region Toolbar

	_render_toolbar (wrp) {
		this._selCharacter = veT`<select class="ve-form-control ve-input-sm ve-charbuilder__sel-character" title="Saved Characters"></select>`
			.vee.onn("change", async () => {
				const id = this._selCharacter.vee.val();
				if (!id || id === this._store.activeId) return;
				await this._pDoSaveActive();
				this._doLoadCharacter(id);
			});

		const btnNew = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="New Character"><span class="glyphicon glyphicon-plus"></span><span class="ve-charbuilder__toolbar-lbl"> New</span></button>`
			.vee.onn("click", async () => {
				await this._pDoSaveActive();
				this._isLoadingCharacter = true;
				try {
					this._ui.doResetAll();
					this._doCreateCharacterSlot({name: "New Character"});
				} finally {
					this._isLoadingCharacter = false;
				}
				await this._pSaveStore();
				this._doRefreshCharacterSelect();
			});

		const btnDuplicate = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Duplicate Character"><span class="glyphicon glyphicon-duplicate"></span></button>`
			.vee.onn("click", async () => {
				await this._pDoSaveActive();
				const cur = this._store.characters[this._store.activeId];
				this._doCreateCharacterSlot({name: `${cur?.name || "Character"} (Copy)`, data: MiscUtil.copyFast(this._ui.getSaveableState())});
				await this._pSaveStore();
				this._doRefreshCharacterSelect();
				JqueryUtil.doToast("Duplicated!");
			});

		const btnDelete = veT`<button class="ve-btn ve-btn-danger ve-btn-sm" title="Delete Character"><span class="glyphicon glyphicon-trash"></span></button>`
			.vee.onn("click", async () => {
				const cur = this._store.characters[this._store.activeId];
				if (!await InputUiUtil.pGetUserBoolean({
					title: "Delete Character",
					htmlDescription: `<div>Are you sure you want to delete &quot;${(cur?.name || "this character").qq()}&quot;?</div>`,
					textYes: "Delete",
					textNo: "Cancel",
				})) return;

				delete this._store.characters[this._store.activeId];
				const [next] = this._getSortedCharacters();
				if (next) {
					this._doLoadCharacter(next.id);
				} else {
					this._isLoadingCharacter = true;
					try {
						this._ui.doResetAll();
						this._doCreateCharacterSlot();
					} finally {
						this._isLoadingCharacter = false;
					}
				}
				await this._pSaveStore();
				this._doRefreshCharacterSelect();
			});

		const btnSave = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Save to File"><span class="glyphicon glyphicon-download"></span><span class="ve-charbuilder__toolbar-lbl"> Save</span></button>`
			.vee.onn("click", () => {
				DataUtil.userDownload(this._getDownloadName(), this._ui.getSaveableState(), {fileType: CHARBUILDER_FILE_TYPE});
			});

		const btnLoad = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Load from File (accepts Character Builder, Stat Generator, and Foundry VTT actor files)"><span class="glyphicon glyphicon-upload"></span><span class="ve-charbuilder__toolbar-lbl"> Load</span></button>`
			.vee.onn("click", () => this._pDoLoadFromFile({expectedFileTypes: [CHARBUILDER_FILE_TYPE, "statgen"]}));

		const btnFoundryExport = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Export to Foundry VTT (dnd5e system). In Foundry, create a character actor, right-click it in the Actors sidebar, and choose &quot;Import Data&quot;."><span class="fas fa-file-export"></span><span class="ve-charbuilder__toolbar-lbl"> Foundry</span></button>`
			.vee.onn("click", () => this._doExportFoundry());

		const btnFoundryImport = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Import from Foundry VTT (dnd5e system). In Foundry, right-click an actor in the Actors sidebar and choose &quot;Export Data&quot; to get the file."><span class="fas fa-file-import"></span><span class="ve-charbuilder__toolbar-lbl"> Foundry</span></button>`
			.vee.onn("click", () => this._pDoLoadFromFile({expectedFileTypes: null}));

		const btnLink = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Copy Link"><span class="glyphicon glyphicon-magnet"></span></button>`
			.vee.onn("click", async () => {
				const encoded = `${window.location.href.split("#")[0]}#${this._ui.getStepId()}${HASH_PART_SEP}${encodeURIComponent(JSON.stringify(this._ui.getSaveableState()))}`;
				await MiscUtil.pCopyTextToClipboard(encoded);
				JqueryUtil.showCopiedEffect(btnLink);
			});

		const btnReset = veT`<button class="ve-btn ve-btn-danger ve-btn-sm" title="Reset Character"><span class="glyphicon glyphicon-refresh"></span></button>`
			.vee.onn("click", async () => {
				if (!await InputUiUtil.pGetUserBoolean({
					title: "Reset Character",
					htmlDescription: `<div>This will reset all choices for the current character.<br>Are you sure?</div>`,
					textYes: "Reset",
					textNo: "Cancel",
				})) return;
				this._ui.doResetAll();
			});

		veT(wrp)`
			<div class="ve-flex-v-center ve-mr-2 ve-mb-1 ve-charbuilder__wrp-sel-character">
				<span class="fal fa-users ve-mr-2" title="Saved Characters"></span>
				${this._selCharacter}
			</div>
			<div class="ve-btn-group ve-mr-2 ve-mb-1">${btnNew}${btnDuplicate}${btnDelete}</div>
			<div class="ve-btn-group ve-mr-2 ve-mb-1">${btnSave}${btnLoad}${btnLink}</div>
			<div class="ve-btn-group ve-mr-2 ve-mb-1" title="Foundry VTT">
				<span class="ve-btn ve-btn-sm ve-btn-default ve-charbuilder__toolbar-tag" title="Foundry VTT (dnd5e system)"><span class="fas fa-dice-d20"></span></span>${btnFoundryExport}${btnFoundryImport}
			</div>
			<div class="ve-btn-group ve-mb-1">${btnReset}</div>
		`;
	}

	_getDownloadName () {
		return (this._ui.getCharacterName() || "character").replace(/[^a-z0-9-_ ]/gi, "").trim() || "character";
	}

	_doExportFoundry () {
		try {
			const actor = CharBuilderFoundry.getActor(this._ui);
			DataUtil.userDownload(`fvtt-Actor-${this._getDownloadName()}`, actor, {isSkipAdditionalMetadata: true});
			JqueryUtil.doToast(`Exported! In Foundry, right-click an actor in the Actors sidebar and choose "Import Data".`);
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to export character! ${VeCt.STR_SEE_CONSOLE}`});
			throw e;
		}
	}

	async _pDoLoadFromFile ({expectedFileTypes}) {
		const {jsons, errors} = await InputUiUtil.pGetUserUploadJson({expectedFileTypes});
		DataUtil.doHandleFileLoadErrorsGeneric(errors);
		if (!jsons?.length) return;
		await this._pDoLoadJson(jsons[0]);
	}

	/**
	 * Load a character from a Character Builder save, a Stat Generator save, or a Foundry VTT actor, into a new slot.
	 */
	async _pDoLoadJson (json) {
		const isFoundry = CharBuilderFoundry.isFoundryActor(json);
		if (!isFoundry && !json.builder && !json.state) {
			JqueryUtil.doToast({type: "danger", content: `Unrecognised file! Expected a Character Builder save, or a Foundry VTT (dnd5e) actor export.`});
			return;
		}

		await this._pDoSaveActive();

		let warnings = [];
		this._isLoadingCharacter = true;
		try {
			this._ui.doResetAll();
			if (isFoundry) {
				const {saved} = CharBuilderFoundry.getImportMeta(this._ui, json);
				if (saved) this._ui.setStateFrom(saved, true);
				else warnings = CharBuilderFoundry.doImportActor(this._ui, json);
			} else {
				this._ui.setStateFrom(json, true);
			}
			this._ui.state.ixStep = 0;
			this._doCreateCharacterSlot();
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to load character! ${VeCt.STR_SEE_CONSOLE}`});
			throw e;
		} finally {
			this._isLoadingCharacter = false;
		}
		this._ui.doRenderActiveStep();
		await this._pDoSaveActive();

		if (!warnings.length) {
			JqueryUtil.doToast("Character loaded!");
			return;
		}

		const {eleModalInner} = UiUtil.getShowModal({
			title: "Imported from Foundry VTT",
			isHeaderBorder: true,
			isMaxWidth640p: true,
			isMinHeight0: true,
		});
		veT(eleModalInner)`<div class="ve-flex-col ve-py-2">
			<p>The character was imported. Some things need your attention:</p>
			<ul>${warnings.map(it => `<li>${it.qq()}</li>`).join("")}</ul>
			<p class="ve-muted ve-small ve-mb-0">Check each step for remaining choices; incomplete steps are marked with <span class="fas fa-circle-exclamation ve-charbuilder__icn-incomplete"></span>.</p>
		</div>`;
	}

	// endregion

	/* -------------------------------------------- */

	// region Hash

	_setHashFromStep () {
		this._isIgnoreHashChanges = true;
		window.history.replaceState({}, document.title, `${location.origin}${location.pathname}#${this._ui.getStepId()}`);
		this._isIgnoreHashChanges = false;
	}

	_handleHashChange () {
		if (this._isIgnoreHashChanges) return false;

		const hash = (window.location.hash.slice(1) || "").trim();
		if (!hash) return false;

		const [modeRaw, ...rest] = hash.split(HASH_PART_SEP);
		const mode = modeRaw.toLowerCase();
		const state = rest.join(HASH_PART_SEP);

		const ixLegacyMode = this.constructor._LEGACY_STATGEN_MODES.indexOf(mode);
		const isLegacy = !!~ixLegacyMode;

		if (isLegacy) {
			this._ui.setStepById(CHARBUILDER_STEP_ABILITIES);
			this._ui.statGenUi.ixActiveTab = ixLegacyMode;
		} else if (CHARBUILDER_STEPS.some(it => it.id === mode)) {
			this._ui.setStepById(mode);
		}

		if (!state?.trim()) return false;

		try {
			const saved = JSON.parse(decodeURIComponent(state));
			this._isLoadingCharacter = true;
			try {
				if (this._store.characters[this._store.activeId]) {
					// Store the linked character as a new slot, rather than overwriting the current one
					this._doCreateCharacterSlot();
				}
				this._ui.doResetAll();
				this._ui.setStateFrom(saved, true);
				if (isLegacy) {
					this._ui.setStepById(CHARBUILDER_STEP_ABILITIES);
					this._ui.statGenUi.ixActiveTab = ixLegacyMode;
				}
			} finally {
				this._isLoadingCharacter = false;
			}
			return true;
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to load character from URL!`});
			setTimeout(() => { throw e; });
			return false;
		}
	}

	// endregion
}

const charBuilderPage = new CharBuilderPage();
window.addEventListener("load", () => charBuilderPage.pInit());
globalThis.dbg_charBuilderPage = charBuilderPage;
