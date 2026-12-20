import {CharBuilderUi} from "./charbuilder/charbuilder-ui.js";
import {CharBuilderFoundry} from "./charbuilder/charbuilder-foundry.js";
import {CharBuilderPdf} from "./charbuilder/charbuilder-pdf.js";
import {CharBuilderData} from "./charbuilder/charbuilder-data.js";
import {CharBuilderStore} from "./charbuilder/charbuilder-store.js";
import {
	CHARBUILDER_FILE_TYPE,
	CHARBUILDER_STEPS,
	CHARBUILDER_STEP_ABILITIES,
	CHARBUILDER_STEP_ALIASES,
	CHARBUILDER_STEP_CLASS,
} from "./charbuilder/charbuilder-consts.js";

class CharBuilderPage {
	static _HASH_HOME = "home";

	/** Hash modes from the legacy Stat Generator page, which map onto the ability scores step. */
	static _LEGACY_STATGEN_MODES = ["rolled", "array", "pointbuy", "manual"];

	constructor () {
		this._ui = null;
		this._isIgnoreHashChanges = false;

		/** @type {{activeId: ?string, characters: Object<string, {id: string, name: string, lastModified: number, data: object}>}} */
		this._store = {activeId: null, characters: {}};

		this._isLoadingCharacter = false;
		this._isDirty = false;
		this._lastSavedAt = 0;

		this._wrpHome = null;
		this._wrpWizard = null;
		this._dispSaveStatus = null;
		this._dispWizardName = null;
	}

	async pInit () {
		const data = await CharBuilderData.pLoadAll();

		this._ui = new CharBuilderUi(data);
		this._ui.setPFnOnFinish(() => this._pDoOpenSheet());
		await this._ui.pInit();

		this._store = await CharBuilderStore.pGet();

		const wrpMain = veEs(`#charbuilder-main`);
		wrpMain.vee.empty();

		this._wrpHome = veT`<div class="ve-flex-col ve-w-100 ve-h-100 ve-min-h-0 ve-overflow-y-auto ve-charbuilder-home"></div>`;

		const wrpToolbar = veT`<div class="ve-flex-v-center ve-flex-wrap ve-charbuilder__toolbar ve-print__hidden ve-mb-1"></div>`;
		this._render_wizardToolbar(wrpToolbar);
		const wrpUi = veT`<div class="ve-flex-col ve-w-100 ve-h-100 ve-min-h-0 ve-min-w-0"></div>`;
		this._wrpWizard = veT`<div class="ve-flex-col ve-w-100 ve-h-100 ve-min-h-0 ve-min-w-0">${wrpToolbar}${wrpUi}</div>`;

		veT(wrpMain)`${this._wrpHome}${this._wrpWizard}`;

		// Load the active character, so that the wizard is ready
		const active = this._getActiveSlot();
		if (active?.data) {
			this._doSetUiState(active.data);
			this._lastSavedAt = active.lastModified || 0;
		}

		this._ui.render(wrpUi);

		const pSaveThrottled = MiscUtil.throttle(this._pDoSaveActive.bind(this), 250);
		this._ui.addHookAllCharacter(() => {
			if (this._isLoadingCharacter) return;
			if (!this._getActiveSlot()) return;
			this._isDirty = true;
			this._setSaveStatus("saving");
			pSaveThrottled();
		});
		this._ui.addHookStep(() => this._setHashFromView());
		this._ui.addHookBase("name", () => this._doUpdateWizardName());

		await this._pHandleHashChange();

		window.addEventListener("hashchange", () => this._pHandleHashChange());
		// Pick up changes made on another page (e.g. the character sheet), or in another tab
		window.addEventListener("focus", () => this._pDoSyncFromStore());

		window.dispatchEvent(new Event("toolsLoaded"));
	}

	/* -------------------------------------------- */

	// region Character state

	_doSetUiState (data) {
		this._isLoadingCharacter = true;
		try {
			this._ui.doResetAll();
			if (data) this._ui.setStateFrom(data, true);
		} finally {
			this._isLoadingCharacter = false;
		}
	}

	_getActiveSlot () { return this._store.characters[this._store.activeId] || null; }

	async _pDoSaveActive () {
		const slot = this._getActiveSlot();
		if (!slot) return;
		this._isDirty = false;
		slot.data = this._ui.getSaveableState();
		slot.name = this._ui.getCharacterName() || "Unnamed Character";
		slot.lastModified = Date.now();
		this._lastSavedAt = slot.lastModified;
		this._store = await CharBuilderStore.pSetCharacter(slot, {isActive: true});
		this._setSaveStatus("saved");
		if (this._isHomeView()) this._render_home();
	}

	async _pDoSyncFromStore () {
		const store = await CharBuilderStore.pGet();
		const activeId = this._store.activeId;
		this._store = {...store, activeId};
		const slot = store.characters[activeId];
		if (slot && (slot.lastModified || 0) > this._lastSavedAt) {
			this._lastSavedAt = slot.lastModified;
			this._doSetUiState(slot.data);
			this._ui.doRenderActiveStep();
			this._doUpdateWizardName();
		}
		if (this._isHomeView()) this._render_home();
	}

	/** Create a new character from the given saved state, make it active, and save it. */
	async _pDoCreateCharacter ({data = null, name = null} = {}) {
		this._doSetUiState(data);
		if (name) {
			this._isLoadingCharacter = true;
			try {
				this._ui.state.name = name;
			} finally {
				this._isLoadingCharacter = false;
			}
		}
		const slot = CharBuilderStore.getNewSlot({name: this._ui.getCharacterName() || "New Character", data: this._ui.getSaveableState()});
		this._store.activeId = slot.id;
		this._store.characters[slot.id] = slot;
		await this._pDoSaveActive();
		return slot;
	}

	async _pDoActivateCharacter (id) {
		const slot = this._store.characters[id];
		if (!slot) return false;
		this._store.activeId = id;
		this._doSetUiState(slot.data);
		this._lastSavedAt = slot.lastModified || 0;
		this._store = await CharBuilderStore.pSetActiveId(id);
		return true;
	}

	_getSafeFilename (name) {
		return (name || "character").replace(/[^a-z0-9-_ ]/gi, "").trim() || "character";
	}

	// endregion

	/* -------------------------------------------- */

	// region Save status

	_setSaveStatus (status) {
		if (!this._dispSaveStatus) return;
		if (status === "saving") {
			this._dispSaveStatus.vee.html(`<span class="fas fa-rotate ve-mr-1"></span>Saving\u2026`);
			this._dispSaveStatus.vee.attr("title", "Saving\u2026");
			return;
		}
		this._dispSaveStatus.vee.html(`<span class="fas fa-check ve-mr-1"></span>Saved`);
		this._dispSaveStatus.vee.attr("title", `Changes are saved automatically in this browser${this._lastSavedAt ? ` (last saved ${new Date(this._lastSavedAt).toLocaleTimeString()})` : ""}.`);
	}

	// endregion

	/* -------------------------------------------- */

	// region Views and routing

	_isHomeView () { return !!this._wrpHome && !this._wrpHome.classList.contains("ve-hidden"); }

	async _pDoShowHome () {
		// Save any pending change first, so that the list is up to date
		if (this._isDirty) await this._pDoSaveActive();
		this._wrpWizard.classList.add("ve-hidden");
		this._wrpHome.classList.remove("ve-hidden");
		this._render_home();
		this._setHash(this.constructor._HASH_HOME);
	}

	_doShowWizard (stepId = null) {
		this._wrpHome.classList.add("ve-hidden");
		this._wrpWizard.classList.remove("ve-hidden");
		if (stepId) this._ui.setStepById(stepId);
		this._ui.doRenderActiveStep();
		this._doUpdateWizardName();
		this._setHashFromView();
	}

	_setHash (hash) {
		this._isIgnoreHashChanges = true;
		window.history.replaceState({}, document.title, `${location.origin}${location.pathname}#${hash}`);
		this._isIgnoreHashChanges = false;
	}

	_setHashFromView () {
		if (this._isHomeView()) return;
		this._setHash(this._ui.getStepId());
	}

	async _pHandleHashChange () {
		if (this._isIgnoreHashChanges) return;

		const hash = (window.location.hash.slice(1) || "").trim();
		const [modeRaw, ...rest] = hash.split(HASH_PART_SEP);
		const modeLower = decodeURIComponent(modeRaw || "").toLowerCase();
		const mode = CHARBUILDER_STEP_ALIASES[modeLower] || modeLower;
		const stateEncoded = rest.join(HASH_PART_SEP);

		const ixLegacyMode = this.constructor._LEGACY_STATGEN_MODES.indexOf(mode);
		const isLegacy = !!~ixLegacyMode;
		const isStep = CHARBUILDER_STEPS.some(it => it.id === mode);

		// A shared link (or legacy Stat Generator link) containing a character; load it as a new character
		if (stateEncoded?.trim()) {
			try {
				const saved = JSON.parse(decodeURIComponent(stateEncoded));
				await this._pDoCreateCharacter({data: saved});
			} catch (e) {
				JqueryUtil.doToast({type: "danger", content: `Failed to load character from URL!`});
				setTimeout(() => { throw e; });
			}
		}

		if (!isLegacy && !isStep) return this._pDoShowHome();

		if (!this._getActiveSlot()) await this._pDoCreateCharacter();

		if (isLegacy) {
			this._doShowWizard(CHARBUILDER_STEP_ABILITIES);
			this._ui.statGenUi.ixActiveTab = ixLegacyMode;
			return;
		}
		this._doShowWizard(mode);
	}

	// endregion

	/* -------------------------------------------- */

	// region Home

	_render_home () {
		const wrp = this._wrpHome;
		wrp.vee.empty();

		const chars = CharBuilderStore.getSortedCharacters(this._store);

		const wrpCards = veT`<div class="ve-charbuilder-home__cards"></div>`;
		chars.forEach(slot => this._render_home_card({wrpCards, slot}));

		const btnWizard = veT`<button class="ve-btn ve-btn-primary ve-charbuilder-home__btn-create" title="Create a character step by step"><span class="fas fa-hat-wizard ve-mr-2"></span>Create with Wizard</button>`
			.vee.onn("click", async () => {
				await this._pDoCreateCharacter();
				this._doShowWizard(CHARBUILDER_STEP_CLASS);
			});

		const btnEmpty = veT`<button class="ve-btn ve-btn-default ve-charbuilder-home__btn-create" title="Create a blank character, and fill it in on the character sheet"><span class="fas fa-file ve-mr-2"></span>Create Empty</button>`
			.vee.onn("click", async () => {
				const slot = await this._pDoCreateCharacter({name: "New Character"});
				window.location.href = `${CharBuilderStore.getSheetUrl(slot.id)}${HASH_PART_SEP}edit`;
			});

		const btnImport = veT`<button class="ve-btn ve-btn-default ve-charbuilder-home__btn-create" title="Load a Character Builder save, a Stat Generator save, a Foundry VTT (dnd5e) actor export, or a filled-in official character sheet PDF (2014 or 2024)"><span class="fas fa-file-import ve-mr-2"></span>Import&hellip;</button>`
			.vee.onn("click", () => this._pDoLoadFromFile({isOpenWizard: false}));

		veT(wrp)`<div class="ve-flex-col ve-w-100 ve-px-2 ve-py-2">
			<div class="ve-flex-v-center ve-flex-wrap ve-mb-2">
				<h2 class="ve-m-0 ve-mr-auto">Your Characters</h2>
				<div class="ve-muted ve-small"><span class="fas fa-check ve-mr-1"></span>Characters are saved automatically in this browser.</div>
			</div>
			${chars.length ? wrpCards : `<div class="ve-charbuilder-home__empty ve-muted ve-italic ve-text-center ve-p-4">You have no characters yet. Create one to get started!</div>`}
			<div class="ve-flex ve-flex-wrap ve-flex-h-center ve-mt-3 ve-charbuilder-home__actions">
				${btnWizard}
				${btnEmpty}
				${btnImport}
			</div>
		</div>`;
	}

	_render_home_card ({wrpCards, slot}) {
		const meta = this._ui.getCardMeta(slot.data);
		const name = meta.name || slot.name || "Unnamed Character";
		const urlSheet = CharBuilderStore.getSheetUrl(slot.id);

		const btnSheet = veT`<a class="ve-btn ve-btn-primary ve-btn-sm" href="${urlSheet}" title="Open the character sheet"><span class="fas fa-scroll ve-mr-1"></span>Sheet</a>`;

		const btnEdit = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Edit in the builder wizard"><span class="fas fa-hat-wizard ve-mr-1"></span>Builder</button>`
			.vee.onn("click", async () => {
				await this._pDoActivateCharacter(slot.id);
				this._doShowWizard(CHARBUILDER_STEP_CLASS);
			});

		const btnMore = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="More actions"><span class="fas fa-ellipsis-vertical"></span></button>`
			.vee.onn("click", evt => {
				const menu = ContextUtil.getMenu([
					new ContextUtil.Action("Duplicate", async () => {
						await this._pDoCreateCharacter({data: MiscUtil.copyFast(slot.data), name: `${name} (Copy)`});
						this._render_home();
					}),
					new ContextUtil.Action("Download", () => {
						DataUtil.userDownload(this._getSafeFilename(name), slot.data, {fileType: CHARBUILDER_FILE_TYPE});
					}),
					new ContextUtil.Action("Export to Foundry VTT", async () => {
						await this._pDoActivateCharacter(slot.id);
						this._doExportFoundry();
					}),
					...[CharBuilderPdf.SHEET_2024, CharBuilderPdf.SHEET_2014].map(sheetType => new ContextUtil.Action(`Export to PDF (${sheetType} Sheet)`, async () => {
						await this._pDoActivateCharacter(slot.id);
						await CharBuilderPdf.pDoExportWithUi(this._ui, sheetType);
					})),
					null,
					new ContextUtil.Action("Delete", async () => {
						if (!await InputUiUtil.pGetUserBoolean({
							title: "Delete Character",
							htmlDescription: `<div>Are you sure you want to delete &quot;${name.qq()}&quot;?</div>`,
							textYes: "Delete",
							textNo: "Cancel",
						})) return;
						this._store = await CharBuilderStore.pDeleteCharacter(slot.id);
						if (this._store.activeId == null) this._doSetUiState(null);
						this._render_home();
					}),
				]);
				ContextUtil.pOpenMenu(evt, menu);
			});

		const subParts = [meta.raceName, meta.backgroundName].filter(Boolean);

		veT`<div class="ve-flex-col ve-charbuilder-home__card ${meta.isDeceased ? "ve-charbuilder-home__card--deceased" : ""}">
			<div class="ve-flex-v-center ve-min-w-0">
				<div class="ve-charbuilder-home__avatar ve-mr-2 ve-no-shrink">${(name[0] || "?").toUpperCase().qq()}</div>
				<div class="ve-flex-col ve-min-w-0">
					<a class="ve-bold ve-charbuilder-home__name ve-overflow-ellipsis" href="${urlSheet}" title="${name.qq()}">${name.qq()}</a>
					<div class="ve-small ve-overflow-ellipsis">${meta.level ? `Level ${meta.level} ${meta.classesText.qq()}` : `<i class="ve-muted">No class yet</i>`}</div>
					<div class="ve-small ve-muted ve-overflow-ellipsis">${subParts.length ? subParts.join(" \u00B7 ").qq() : "&nbsp;"}</div>
				</div>
			</div>
			<div class="ve-flex-v-center ve-mt-2">
				${meta.isDeceased ? `<span class="ve-charbuilder-sheet__deceased ve-small ve-mr-auto">Deceased</span>` : `<span class="ve-muted ve-small ve-mr-auto" title="Last edited">${slot.lastModified ? new Date(slot.lastModified).toLocaleDateString() : ""}</span>`}
				<div class="ve-btn-group">${btnSheet}${btnEdit}${btnMore}</div>
			</div>
		</div>`.vee.appendTo(wrpCards);
	}

	// endregion

	/* -------------------------------------------- */

	// region Wizard toolbar

	_doUpdateWizardName () {
		if (!this._dispWizardName) return;
		this._dispWizardName.vee.txt(this._ui.getCharacterName() || "Unnamed Character");
	}

	async _pDoOpenSheet () {
		await this._pDoSaveActive();
		window.location.href = CharBuilderStore.getSheetUrl(this._store.activeId);
	}

	_render_wizardToolbar (wrp) {
		const btnHome = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="All Characters"><span class="fas fa-users"></span><span class="ve-charbuilder__toolbar-lbl"> Characters</span></button>`
			.vee.onn("click", async () => {
				await this._pDoShowHome();
			});

		this._dispWizardName = veT`<div class="ve-bold ve-overflow-ellipsis ve-mx-2 ve-charbuilder__toolbar-name"></div>`;

		const btnSheet = veT`<button class="ve-btn ve-btn-primary ve-btn-sm" title="Open the character sheet"><span class="fas fa-scroll"></span><span class="ve-charbuilder__toolbar-lbl"> Sheet</span></button>`
			.vee.onn("click", () => this._pDoOpenSheet());

		const btnDownload = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Download as a file (your character is also saved automatically in this browser)"><span class="glyphicon glyphicon-download"></span></button>`
			.vee.onn("click", () => {
				DataUtil.userDownload(this._getSafeFilename(this._ui.getCharacterName()), this._ui.getSaveableState(), {fileType: CHARBUILDER_FILE_TYPE});
			});

		const btnLoad = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Load from File, as a new character (accepts Character Builder, Stat Generator, Foundry VTT actor, and official character sheet PDF files)"><span class="glyphicon glyphicon-upload"></span></button>`
			.vee.onn("click", () => this._pDoLoadFromFile({isOpenWizard: true}));

		const btnLink = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Copy Link"><span class="glyphicon glyphicon-magnet"></span></button>`
			.vee.onn("click", async () => {
				const encoded = `${window.location.href.split("#")[0]}#${this._ui.getStepId()}${HASH_PART_SEP}${encodeURIComponent(JSON.stringify(this._ui.getSaveableState()))}`;
				await MiscUtil.pCopyTextToClipboard(encoded);
				JqueryUtil.showCopiedEffect(btnLink);
			});

		const btnFoundryExport = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Export to Foundry VTT (dnd5e system). In Foundry, right-click an actor in the Actors sidebar, and choose &quot;Import Data&quot;."><span class="fas fa-file-export"></span><span class="ve-charbuilder__toolbar-lbl"> Foundry</span></button>`
			.vee.onn("click", () => this._doExportFoundry());

		const btnFoundryImport = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Import from Foundry VTT (dnd5e system), as a new character. In Foundry, right-click an actor in the Actors sidebar and choose &quot;Export Data&quot; to get the file."><span class="fas fa-file-import"></span><span class="ve-charbuilder__toolbar-lbl"> Foundry</span></button>`
			.vee.onn("click", () => this._pDoLoadFromFile({isOpenWizard: true, accept: ".json"}));

		const btnPdfExport = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Export to the official character sheet PDF (2014 or 2024)"><span class="fas fa-file-export"></span><span class="ve-charbuilder__toolbar-lbl"> PDF</span></button>`
			.vee.onn("click", evt => CharBuilderPdf.pDoShowExportMenu(evt, this._ui));

		const btnPdfImport = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="Import a filled-in official character sheet PDF (2014 or 2024), as a new character"><span class="fas fa-file-import"></span><span class="ve-charbuilder__toolbar-lbl"> PDF</span></button>`
			.vee.onn("click", () => this._pDoLoadFromFile({isOpenWizard: true, accept: ".pdf"}));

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

		this._dispSaveStatus = veT`<div class="ve-small ve-muted ve-no-wrap ve-ml-auto ve-mb-1 ve-charbuilder__save-status"></div>`;
		this._setSaveStatus("saved");

		veT(wrp)`
			<div class="ve-flex-v-center ve-mr-2 ve-mb-1 ve-min-w-0 ve-charbuilder__wrp-sel-character">
				${btnHome}
				${this._dispWizardName}
			</div>
			<div class="ve-btn-group ve-mr-2 ve-mb-1">${btnSheet}</div>
			<div class="ve-btn-group ve-mr-2 ve-mb-1">${btnDownload}${btnLoad}${btnLink}</div>
			<div class="ve-btn-group ve-mr-2 ve-mb-1" title="Foundry VTT">
				<span class="ve-btn ve-btn-sm ve-btn-default ve-charbuilder__toolbar-tag" title="Foundry VTT (dnd5e system)"><span class="fas fa-dice-d20"></span></span>${btnFoundryExport}${btnFoundryImport}
			</div>
			<div class="ve-btn-group ve-mr-2 ve-mb-1" title="Official character sheet (PDF)">
				<span class="ve-btn ve-btn-sm ve-btn-default ve-charbuilder__toolbar-tag" title="Official character sheet (PDF)"><span class="fas fa-file-pdf"></span></span>${btnPdfExport}${btnPdfImport}
			</div>
			<div class="ve-btn-group ve-mb-1">${btnReset}</div>
			${this._dispSaveStatus}
		`;
	}

	_doExportFoundry () {
		try {
			const actor = CharBuilderFoundry.getActor(this._ui);
			DataUtil.userDownload(`fvtt-Actor-${this._getSafeFilename(this._ui.getCharacterName())}`, actor, {isSkipAdditionalMetadata: true});
			JqueryUtil.doToast(`Exported! In Foundry, right-click an actor in the Actors sidebar and choose "Import Data".`);
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to export character! ${VeCt.STR_SEE_CONSOLE}`});
			throw e;
		}
	}

	// endregion

	/* -------------------------------------------- */

	// region Loading files

	async _pDoLoadFromFile ({isOpenWizard, accept = ".json,.pdf"}) {
		const file = await CharBuilderPdf.pGetUserFile({accept});
		if (!file) return;

		if (CharBuilderPdf.isPdfFile(file)) return this._pDoLoadPdf(await file.arrayBuffer(), {isOpenWizard});

		let json;
		try {
			json = JSON.parse(await file.text());
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to read "${file.name}": ${e.message}`});
			return;
		}
		delete json.fileType;
		delete json.siteVersion;
		await this._pDoLoadJson(json, {isOpenWizard});
	}

	async _pDoLoadPdf (bytes, {isOpenWizard = true} = {}) {
		await this._pDoLoadCharacter({
			isOpenWizard,
			title: "Imported from PDF",
			pFnApply: async () => {
				const {warnings} = await CharBuilderPdf.pDoImport(this._ui, bytes);
				return warnings;
			},
		});
	}

	/**
	 * Load a character from a Character Builder save, a Stat Generator save, or a Foundry VTT actor, as a new character.
	 */
	async _pDoLoadJson (json, {isOpenWizard = true} = {}) {
		const isFoundry = CharBuilderFoundry.isFoundryActor(json);
		if (!isFoundry && !json.builder && !json.state) {
			JqueryUtil.doToast({type: "danger", content: `Unrecognised file! Expected a Character Builder save, a Foundry VTT (dnd5e) actor export, or an official character sheet PDF.`});
			return;
		}

		await this._pDoLoadCharacter({
			isOpenWizard,
			title: "Imported from Foundry VTT",
			pFnApply: async () => {
				if (!isFoundry) {
					this._ui.setStateFrom(json, true);
					return [];
				}
				const {saved} = CharBuilderFoundry.getImportMeta(this._ui, json);
				if (!saved) return CharBuilderFoundry.doImportActor(this._ui, json);
				this._ui.setStateFrom(saved, true);
				return [];
			},
		});
	}

	/**
	 * Load a character as a new character.
	 * @param pFnApply Applies the character to the (reset) builder, and returns any warnings.
	 */
	async _pDoLoadCharacter ({pFnApply, title, isOpenWizard}) {
		let warnings = [];
		this._isLoadingCharacter = true;
		try {
			this._ui.doResetAll();
			warnings = await pFnApply();
			this._ui.state.ixStep = 0;
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to load character! ${e.message}`});
			throw e;
		} finally {
			this._isLoadingCharacter = false;
		}

		await this._pDoCreateCharacter({data: this._ui.getSaveableState()});

		if (isOpenWizard) this._doShowWizard();
		else this._render_home();

		if (!warnings.length) {
			JqueryUtil.doToast("Character loaded!");
			return;
		}

		const {eleModalInner} = UiUtil.getShowModal({
			title,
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
}

const charBuilderPage = new CharBuilderPage();
window.addEventListener("load", () => charBuilderPage.pInit());
globalThis.dbg_charBuilderPage = charBuilderPage;
