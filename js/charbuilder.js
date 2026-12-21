import {CharBuilderRevalidate} from "./charbuilder/charbuilder-revalidate.js";
import {CharBuilderUi} from "./charbuilder/charbuilder-ui.js";
import {CharBuilderFoundry} from "./charbuilder/charbuilder-foundry.js";
import {CharBuilderPdf} from "./charbuilder/charbuilder-pdf.js";
import {CharBuilderTransfer} from "./charbuilder/charbuilder-transfer.js";
import {CharBuilderHistory} from "./charbuilder/charbuilder-history.js";
import {CharBuilderIcon} from "./charbuilder/charbuilder-icon.js";
import {CharBuilderData} from "./charbuilder/charbuilder-data.js";
import {CharBuilderStore} from "./charbuilder/charbuilder-store.js";
import {CharBuilderUtil} from "./charbuilder/charbuilder-util.js";
import {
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
		/** Counts changes, so that a change made while saving is not taken as saved. */
		this._changeId = 0;
		this._savedChangeId = 0;
		this._isStoragePersistent = true;
		this._isAnySaved = false;
		this._lastSavedAt = 0;

		this._wrpHome = null;
		this._wrpWizard = null;
		this._dispWizardName = null;
		this._wrpWizardAvatar = null;
	}

	async pInit () {
		const data = await CharBuilderData.pLoadAll();

		this._ui = new CharBuilderUi(data);
		this._ui.setPFnOnFinish(() => this._pDoOpenSheet());
		this._ui.setPFnImport(({file, kind}) => this._pDoImportFile({file, kind, isOpenWizard: true}));
		await this._ui.pInit();

		this._history = new CharBuilderHistory({
			fnGetState: () => this._ui.getSaveableState(),
			fnSetState: state => {
				this._ui.doResetAll();
				this._ui.setStateFrom(state, true);
				this._ui.doRenderActiveStep();
				this._doUpdateWizardName();
			},
		});
		this._history.bindKeyboardShortcuts({fnIsActive: () => !this._isHomeView()});

		this._store = await CharBuilderStore.pGet();

		const wrpMain = veEs(`#charbuilder-main`);
		wrpMain.vee.empty();

		this._wrpHome = veT`<div class="ve-flex-col ve-w-100 ve-charbuilder-grow ve-charbuilder-home"></div>`;

		const wrpToolbar = veT`<div class="ve-flex-v-center ve-flex-wrap ve-charbuilder__toolbar ve-print__hidden ve-mb-1"></div>`;
		this._render_wizardToolbar(wrpToolbar);
		const wrpUi = veT`<div class="ve-flex-col ve-w-100 ve-min-w-0 ve-charbuilder-grow"></div>`;
		this._wrpWizard = veT`<div class="ve-flex-col ve-w-100 ve-min-w-0 ve-charbuilder-grow">${wrpToolbar}${wrpUi}</div>`;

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
			this._history.onChange();
			this._changeId++;
			pSaveThrottled();
		});
		this._isStoragePersistent = await CharBuilderUtil.pIsStoragePersistent();
		if (this._isStoragePersistent) CharBuilderUtil.pRequestPersistentStorage().then(null);
		CharBuilderUtil.bindLeaveGuard({fnIsUnsaved: () => this._isUnsaved(), pFnSave: () => this._pDoSaveActive()});
		this._ui.addHookStep(() => this._setHashFromView());
		this._ui.addHookBase("name", () => this._doUpdateWizardName());
		this._ui.addHookBase("icon", () => this._doUpdateWizardAvatar());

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
		// Choices the character already has are locked, until "Force Edit" is turned on. New characters have none.
		this._ui.setLockBaseline(data ? this._ui.getSaveableState() : null);
		this._doUpdateBtnForceEdit();
		// A different (or reloaded) character; its changes so far can't be undone from here
		this._history?.reset();
	}

	_getActiveSlot () { return this._store.characters[this._store.activeId] || null; }

	async _pDoSaveActive () {
		const slot = this._getActiveSlot();
		if (!slot) return;
		const changeId = this._changeId;
		slot.data = this._ui.getSaveableState();
		slot.name = this._ui.getCharacterName() || "Unnamed Character";
		slot.lastModified = Date.now();
		this._lastSavedAt = slot.lastModified;
		this._store = await CharBuilderStore.pSetCharacter(slot, {isActive: true});
		this._savedChangeId = Math.max(this._savedChangeId, changeId);
		this._isAnySaved = true;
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
		this._history?.reset();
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

	/** If the browser can't keep characters, every one made or changed here is lost when the page is closed. */
	_isUnsaved () {
		if (!this._isStoragePersistent) return this._isAnySaved || this._changeId > 0;
		return this._changeId !== this._savedChangeId;
	}

	// endregion

	/* -------------------------------------------- */

	// region Views and routing

	_isHomeView () { return !!this._wrpHome && !this._wrpHome.classList.contains("ve-hidden"); }

	async _pDoShowHome () {
		// Save any pending change first, so that the list is up to date
		if (this._isUnsaved()) await this._pDoSaveActive();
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

		const btnImport = veT`<button class="ve-btn ve-btn-default ve-charbuilder-home__btn-create" title="Load a Character Builder save, a Stat Generator save, a Foundry VTT (dnd5e) actor export, or a filled-in official character sheet PDF (2014 or 2024)"><span class="fas fa-file-import ve-mr-2"></span>Import <span class="caret"></span></button>`
			.vee.onn("click", evt => CharBuilderTransfer.pShowImportMenu(evt, {pFnImport: ({file, kind}) => this._pDoImportFile({file, kind, isOpenWizard: false})}));

		veT(wrp)`<div class="ve-flex-col ve-w-100 ve-px-2 ve-py-2">
			<div class="ve-flex-v-center ve-flex-wrap ve-mb-2">
				<h2 class="ve-m-0 ve-mr-auto">Your Characters</h2>
				${this._isStoragePersistent
		? `<div class="ve-muted ve-small"><span class="fas fa-check ve-mr-1"></span>Characters are saved automatically in this browser.</div>`
		: `<div class="ve-small ve-text-danger" title="This browser does not allow the site to store data (e.g. in a private window). Export your characters to keep them."><span class="fas fa-triangle-exclamation ve-mr-1"></span>This browser can't save characters; they are lost when the page is closed.</div>`}
			</div>
			${chars.length ? wrpCards : `<div class="ve-charbuilder-home__empty ve-muted ve-italic ve-text-center ve-p-4">You have no characters yet. Create one to get started!</div>`}
			<div class="ve-flex ve-flex-wrap ve-flex-h-center ve-mt-3 ve-charbuilder-home__actions">
				${btnWizard}
				${btnImport}
			</div>
		</div>`;
	}

	_render_home_card ({wrpCards, slot}) {
		const meta = this._ui.getCardMeta(slot.data);
		const name = meta.name || slot.name || "Unnamed Character";
		const urlSheet = CharBuilderStore.getSheetUrl(slot.id);

		const btnMore = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-charbuilder-home__btn-more" title="More actions"><span class="fas fa-ellipsis-vertical"></span></button>`
			.vee.onn("click", evt => {
				const menu = ContextUtil.getMenu([
					new ContextUtil.Action("Open in Builder", async () => {
						await this._pDoActivateCharacter(slot.id);
						this._doShowWizard(CHARBUILDER_STEP_CLASS);
					}),
					null,
					new ContextUtil.Action("Change Icon\u2026", evtAction => CharBuilderIcon.pShowMenu(evtAction || evt, {
						icon: meta.icon,
						pFnSetIcon: icon => this._pDoSetCharacterIcon(slot.id, icon),
					})),
					new ContextUtil.Action("Duplicate", async () => {
						await this._pDoCreateCharacter({data: MiscUtil.copyFast(slot.data), name: `${name} (Copy)`});
						this._render_home();
					}),
					null,
					...CharBuilderTransfer.getExportActions(async () => {
						await this._pDoActivateCharacter(slot.id);
						return this._ui;
					}, {prefix: "Export: "}),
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

		// The whole card opens the character sheet (its name is a link stretched over the card), apart from the "more" button
		veT`<div class="ve-flex-col ve-charbuilder-home__card ${meta.isDeceased ? "ve-charbuilder-home__card--deceased" : ""}">
			<div class="ve-flex-v-center ve-min-w-0">
				${CharBuilderIcon.getAvatar({icon: meta.icon, name, clazz: "ve-charbuilder-home__avatar ve-mr-2 ve-no-shrink"})}
				<div class="ve-flex-col ve-min-w-0">
					<a class="ve-bold ve-charbuilder-home__name ve-overflow-ellipsis" href="${urlSheet}" title="Open the character sheet of ${name.qq()}">${name.qq()}</a>
					<div class="ve-small ve-overflow-ellipsis">${meta.level ? `Level ${meta.level} ${meta.classesText.qq()}` : `<i class="ve-muted">No class yet</i>`}</div>
					<div class="ve-small ve-muted ve-overflow-ellipsis">${subParts.length ? subParts.join(" \u00B7 ").qq() : "&nbsp;"}</div>
				</div>
			</div>
			<div class="ve-flex-v-center ve-mt-2">
				${meta.isDeceased ? `<span class="ve-charbuilder-sheet__deceased ve-small ve-mr-auto">Deceased</span>` : `<span class="ve-muted ve-small ve-mr-auto" title="Last edited">${slot.lastModified ? new Date(slot.lastModified).toLocaleDateString() : ""}</span>`}
				${btnMore}
			</div>
		</div>`.vee.appendTo(wrpCards);
	}

	async _pDoSetCharacterIcon (id, icon) {
		await this._pDoActivateCharacter(id);
		this._ui.state.icon = icon;
		await this._pDoSaveActive();
		this._render_home();
	}

	// endregion

	/* -------------------------------------------- */

	// region Wizard toolbar

	_doUpdateWizardName () {
		if (!this._dispWizardName) return;
		this._dispWizardName.vee.txt(this._ui.getCharacterName() || "Unnamed Character");
		this._doUpdateWizardAvatar();
	}

	/** The character's icon, beside its name; click it to change the icon. */
	_doUpdateWizardAvatar () {
		if (!this._wrpWizardAvatar) return;
		const avatar = CharBuilderIcon.getAvatar({
			icon: this._ui.state.icon,
			name: this._ui.getCharacterName(),
			clazz: "ve-charbuilder__toolbar-avatar",
			pFnSetIcon: icon => { this._ui.state.icon = icon; },
		});
		this._wrpWizardAvatar.vee.empty();
		this._wrpWizardAvatar.vee.appends(avatar);
	}

	async _pDoOpenSheet () {
		await this._pDoSaveActive();
		window.location.href = CharBuilderStore.getSheetUrl(this._store.activeId);
	}

	async _pDoToggleForceEdit () {
		if (this._ui.isForceEdit) {
			this._ui.setIsForceEdit(false);
			return this._doUpdateBtnForceEdit();
		}

		const isConfirmed = await InputUiUtil.pGetUserBoolean({
			title: "Force Edit",
			htmlDescription: `<div class="ve-mb-2">Choices this character already had when you opened it (class, subclass, species, background, ability scores, proficiencies, spells, and so on) are locked, so that they aren't changed by accident.</div>
				<div>Force Edit unlocks them. Changing earlier choices can leave the character inconsistent with how it was levelled up. Continue?</div>`,
			textYes: "Unlock Choices",
			textNo: "Cancel",
		});
		if (!isConfirmed) return;
		this._ui.setIsForceEdit(true);
		this._doUpdateBtnForceEdit();
	}

	_doUpdateBtnForceEdit () {
		const btn = this._btnForceEdit;
		if (!btn) return;
		const isOn = this._ui.isForceEdit;
		btn.vee.toggle(this._ui.isLockable);
		btn.classList.toggle("ve-btn-danger", isOn);
		btn.classList.toggle("ve-btn-default", !isOn);
		btn.title = isOn
			? "Force Edit is on: earlier choices can be changed. Click to lock them again."
			: "Earlier choices are locked. Click to unlock them (Force Edit).";
		btn.innerHTML = `<span class="fas ${isOn ? "fa-lock-open" : "fa-lock"}"></span><span class="ve-charbuilder__toolbar-lbl"> ${isOn ? "Force Editing" : "Force Edit"}</span>`;
	}

	_render_wizardToolbar (wrp) {
		const btnHome = veT`<button class="ve-btn ve-btn-default ve-btn-sm" title="All Characters"><span class="fas fa-users"></span><span class="ve-charbuilder__toolbar-lbl"> Characters</span></button>`
			.vee.onn("click", async () => {
				await this._pDoShowHome();
			});

		this._dispWizardName = veT`<div class="ve-bold ve-overflow-ellipsis ve-mr-2 ve-charbuilder__toolbar-name"></div>`;
		this._wrpWizardAvatar = veT`<div class="ve-flex-v-center ve-no-shrink ve-mr-2"></div>`;
		btnHome.classList.add("ve-no-shrink");

		const btnSheet = veT`<button class="ve-btn ve-btn-primary ve-btn-sm" title="Open the character sheet"><span class="fas fa-scroll"></span><span class="ve-charbuilder__toolbar-lbl"> Sheet</span></button>`
			.vee.onn("click", () => this._pDoOpenSheet());

		this._btnForceEdit = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-charbuilder__btn-force-edit"></button>`
			.vee.onn("click", () => this._pDoToggleForceEdit());
		this._doUpdateBtnForceEdit();

		// A single row, in which the name gives way first
		veT(wrp)`
			${this._wrpWizardAvatar}
			${this._dispWizardName}
			<div class="ve-flex-v-center ve-no-shrink ve-charbuilder__toolbar-btns">
				${btnSheet}
				${this._btnForceEdit}
				${btnHome}
				${this._history.getButtons()}
			</div>
		`;
	}

	// endregion

	/* -------------------------------------------- */

	// region Loading files

	/** Import a character from a file, as a new character. */
	async _pDoImportFile ({file, kind, isOpenWizard}) {
		if (kind === CharBuilderTransfer.IMPORT_PDF || CharBuilderPdf.isPdfFile(file)) return this._pDoLoadPdf(await file.arrayBuffer(), {isOpenWizard});

		let json;
		try {
			json = JSON.parse(await file.text());
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to read "${file.name}": ${e.message}`});
			return;
		}
		delete json.fileType;
		delete json.siteVersion;

		const isFoundry = CharBuilderFoundry.isFoundryActor(json);
		if (kind === CharBuilderTransfer.IMPORT_FOUNDRY && !isFoundry) {
			JqueryUtil.doToast({type: "danger", content: `"${file.name}" is not a Foundry VTT (dnd5e) actor export.`});
			return;
		}
		if (kind === CharBuilderTransfer.IMPORT_5ETOOLS && isFoundry) {
			JqueryUtil.doToast({type: "warning", content: `"${file.name}" is a Foundry VTT actor; importing it as one.`});
		}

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
window.addEventListener("load", () => {
	charBuilderPage.pInit();
	CharBuilderRevalidate.pInit();
});
globalThis.dbg_charBuilderPage = charBuilderPage;
