import {CharBuilderRevalidate} from "./charbuilder/charbuilder-revalidate.js";
import {CharBuilderUi} from "./charbuilder/charbuilder-ui.js";
import {CharBuilderFoundry} from "./charbuilder/charbuilder-foundry.js";
import {CharBuilderPdf} from "./charbuilder/charbuilder-pdf.js";
import {CharBuilderTransfer} from "./charbuilder/charbuilder-transfer.js";
import {CharBuilderHistory} from "./charbuilder/charbuilder-history.js";
import {CharBuilderIcon} from "./charbuilder/charbuilder-icon.js";
import {CharBuilderData} from "./charbuilder/charbuilder-data.js";
import {CharBuilderStatGenUi} from "./charbuilder/charbuilder-statgen-ui.js";
import {CharBuilderStore} from "./charbuilder/charbuilder-store.js";
import {CharBuilderUtil} from "./charbuilder/charbuilder-util.js";
import {CharSheetUi} from "./charbuilder/charsheet-ui.js";
import {
	CHARBUILDER_STEPS,
	CHARBUILDER_STEP_ABILITIES,
	CHARBUILDER_STEP_CLASS,
} from "./charbuilder/charbuilder-consts.js";

/** Shows (based on the URL hash) the character list, or the builder/character sheet for the active character. */
class CharBuilderPage {
	static _VIEW_HOME = "home";
	static _VIEW_WIZARD = "wizard";
	static _VIEW_SHEET = "sheet";

	static _PAGE_TITLE_SHEET = "Character Sheet";
	static _PAGE_SUBTITLE_SHEET = "Play your character: track hit points, spells, and equipment, and level up.";

	constructor () {
		this._ui = null;

		/** @type {{activeId: ?string, characters: Object<string, {id: string, name: string, lastModified: number, data: object}>}} */
		this._store = {activeId: null, characters: {}};

		this._isLoadingCharacter = false;
		/** Used to detect changes made while saving. */
		this._changeId = 0;
		this._savedChangeId = 0;
		this._isStoragePersistent = true;
		this._isAnySaved = false;
		this._lastSavedAt = 0;
		this._pDoSaveActiveThrottled = null;

		this._view = null;
		/** If the next URL update should add a history entry. */
		this._isViewChanged = false;
		/** If the view is being set from the URL. */
		this._isRouting = false;
		this._wrpHome = null;
		this._wrpWizard = null;
		this._wrpSheet = null;
		/** @type {?CharSheetUi} */
		this._sheet = null;
		this._pageTitleBuilder = null;
		this._dispWizardName = null;
		this._wrpWizardAvatar = null;
	}

	async pInit () {
		try {
			await this._pInit();
		} catch (e) {
			const wrpMain = veEs(`#charbuilder-main`);
			wrpMain.vee.empty();
			veT(wrpMain)`<div class="ve-p-3 ve-text-center text-danger">Failed to load! If you have recently added homebrew, try removing it. ${VeCt.STR_SEE_CONSOLE}</div>`;
			throw e;
		}
	}

	async _pInit () {
		const {problems, ...data} = await CharBuilderData.pLoadAll();

		this._ui = new CharBuilderUi(data);
		this._ui.setPFnOnFinish(() => this._pDoOpenSheet());
		this._ui.setPFnOnDone(() => this._pDoOpenSheet());
		this._ui.setPFnImport(({file, kind}) => this._pDoImportFile({file, kind, isOpenWizard: true}));
		await this._ui.pInit();

		this._history = new CharBuilderHistory({
			fnGetState: () => this._ui.getSaveableState(),
			fnSetState: state => {
				this._doWithoutSaving(() => {
					this._ui.doResetAll();
					this._ui.setStateFrom(state);
				});
				this._onChangeCharacter();
				this._ui.doRenderActiveStep();
				this._doUpdateWizardName();
				this._sheet?.doRender();
			},
		});
		this._history.bindKeyboardShortcuts({fnIsActive: () => !this._isHomeView()});

		this._store = await CharBuilderStore.pGet();

		const wrpMain = veEs(`#charbuilder-main`);
		wrpMain.vee.empty();

		this._wrpHome = veT`<div class="ve-flex-col ve-w-100 ve-charbuilder-grow ve-charbuilder-home"></div>`;

		const wrpToolbar = veT`<div class="ve-flex-v-center ve-flex-wrap ve-charbuilder__toolbar ve-print__hidden ve-mb-1"></div>`;
		this._render_wizardToolbar(wrpToolbar);
		this._wrpWizardToolbar = wrpToolbar;
		const wrpUi = veT`<div class="ve-flex-col ve-w-100 ve-min-w-0 ve-charbuilder-grow"></div>`;
		this._wrpWizard = veT`<div class="ve-flex-col ve-w-100 ve-min-w-0 ve-charbuilder-grow">${wrpToolbar}${wrpUi}</div>`;
		this._wrpSheet = veT`<div class="ve-flex-col ve-w-100 ve-min-w-0 ve-charbuilder-grow ve-hidden"></div>`;

		veT(wrpMain)`${this._wrpHome}${this._wrpWizard}${this._wrpSheet}`;

		const active = this._getActiveSlot();
		if (active?.data) {
			this._doSetUiState(active.data);
			this._lastSavedAt = active.lastModified || 0;
		}

		this._ui.render(wrpUi);

		this._sheet = new CharSheetUi({
			ui: this._ui,
			fnOnEditModeChange: () => this._setHashFromView(),
			pFnOpenBuilder: (stepId, opts) => this._pDoOpenBuilderFromSheet(stepId, opts),
			pFnDelete: () => this._pDoDeleteFromSheet(),
			history: this._history,
			homeUrl: `#${CharBuilderStore.HASH_HOME}`,
		});
		this._sheet.render(this._wrpSheet);
		this._pageTitleBuilder = {
			title: document.getElementById("page__title")?.textContent,
			subtitle: document.getElementById("page__subtitle")?.textContent,
		};

		this._pDoSaveActiveThrottled = MiscUtil.throttle(this._pDoSaveActive.bind(this), 250);
		this._ui.addHookAllCharacter(() => this._onChangeCharacter());
		this._isStoragePersistent = await CharBuilderUtil.pIsStoragePersistent();
		if (this._isStoragePersistent) CharBuilderUtil.pRequestPersistentStorage().then(null);
		CharBuilderUtil.bindLeaveGuard({fnIsUnsaved: () => this._isUnsaved(), pFnSave: () => this._pDoSaveActive()});
		this._ui.addHookStep(() => this._setHashFromView());
		this._ui.addHookBase("name", () => {
			this._doUpdateWizardName();
			this._doUpdatePageTitle();
		});
		this._ui.addHookBase("icon", () => this._doUpdateWizardAvatar());

		await this._pHandleHashChange();

		window.addEventListener("hashchange", () => this._pHandleHashChange());
		// Pick up changes made in other tabs
		window.addEventListener("focus", () => this._pDoSyncFromStore());

		if (problems.length) JqueryUtil.doToast({type: "warning", content: `Some homebrew could not be loaded: ${problems.join(", ")}.`});

		window.dispatchEvent(new Event("toolsLoaded"));
	}

	/* -------------------------------------------- */

	// region Character state

	_onChangeCharacter () {
		if (this._isLoadingCharacter || !this._getActiveSlot()) return;
		this._history.onChange();
		this._changeId++;
		this._pDoSaveActiveThrottled();
	}

	/** Make changes to the builder without saving in between, to avoid saving a partially-loaded character. */
	_doWithoutSaving (fn) {
		this._isLoadingCharacter = true;
		try {
			fn();
		} finally {
			this._isLoadingCharacter = false;
		}
	}

	_doSetUiState (data) {
		this._doWithoutSaving(() => {
			this._ui.doResetAll();
			if (data) this._ui.setStateFrom(data);
		});
		// Lock existing choices
		this._ui.setLockBaseline(data ? this._ui.getSaveableState() : null);
		this._doUpdateBtnForceEdit();
		// Clear the previous character's history
		this._history?.reset();
	}

	_getActiveSlot () { return this._store.characters[this._store.activeId] || null; }

	async _pDoSaveActive () {
		const slot = this._getActiveSlot();
		// Skip while the builder does not hold the active character
		if (!slot || this._isLoadingCharacter) return;
		const changeId = this._changeId;
		slot.data = this._ui.getSaveableState();
		slot.name = this._ui.getCharacterName() || "Unnamed Character";
		slot.stepIncomplete = this._ui.getFirstIncompleteStepId();
		slot.lastModified = Date.now();
		this._lastSavedAt = slot.lastModified;
		const store = await CharBuilderStore.pSetCharacter(slot, {isActive: true});
		// Another character may have been opened in the meantime
		this._store = {...store, activeId: this._store.activeId};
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
			this._sheet.doRender();
			this._doUpdatePageTitle();
		}
		// Deleted in another tab
		if (!slot && !this._isHomeView()) return this._pDoShowHome();
		if (this._isHomeView()) this._render_home();
	}

	async _pDoCreateCharacter ({data = null, name = null} = {}) {
		this._doSetUiState(data);
		if (name) this._doWithoutSaving(() => this._ui.state.name = name);
		this._history?.reset();
		const slot = CharBuilderStore.getNewSlot({name: this._ui.getCharacterName() || "New Character", data: this._ui.getSaveableState()});
		this._store.activeId = slot.id;
		this._store.characters[slot.id] = slot;
		await this._pDoSaveActive();
		return slot;
	}

	async _pDoActivateCharacter (id) {
		if (!this._store.characters[id]) return false;
		// Save any pending changes to the current character
		if (this._isUnsaved()) await this._pDoSaveActive();
		const slot = this._store.characters[id];
		if (!slot) return false;
		this._store.activeId = id;
		this._doSetUiState(slot.data);
		this._lastSavedAt = slot.lastModified || 0;
		this._store = await CharBuilderStore.pSetActiveId(id);
		return true;
	}

	async _pDoDeleteCharacter (id) {
		// The stored active character may be that of another tab
		const activeId = this._store.activeId === id ? null : this._store.activeId;
		// Avoid saving the character again while it is being deleted
		this._store.activeId = activeId;
		this._store = {...await CharBuilderStore.pDeleteCharacter(id), activeId};
		if (activeId == null) this._doSetUiState(null);
	}

	/** If storage is not persistent, all changes are treated as unsaved. */
	_isUnsaved () {
		if (!this._isStoragePersistent) return this._isAnySaved || this._changeId > 0;
		if (!this._getActiveSlot()) return false;
		return this._changeId !== this._savedChangeId;
	}

	/** Re-lock the character's current choices, e.g. after returning from the character sheet. */
	_doResetLockBaseline () {
		this._ui.setLockBaseline(this._ui.getSaveableState());
		if (this._ui.isForceEdit) this._ui.setIsForceEdit(false);
		this._doUpdateBtnForceEdit();
	}

	// endregion

	/* -------------------------------------------- */

	// region Views and routing

	_isHomeView () { return this._view === this.constructor._VIEW_HOME; }

	_setView (view) {
		const isChanged = view !== this._view;
		this._view = view;
		this._isViewChanged ||= isChanged;
		this._wrpHome.classList.toggle("ve-hidden", view !== this.constructor._VIEW_HOME);
		this._wrpWizard.classList.toggle("ve-hidden", view !== this.constructor._VIEW_WIZARD);
		this._wrpSheet.classList.toggle("ve-hidden", view !== this.constructor._VIEW_SHEET);
		document.body.classList.toggle("ve-charbuilder-view--sheet", view === this.constructor._VIEW_SHEET);
		this._doUpdatePageTitle();
		if (isChanged) CharBuilderUtil.getScrollParent(this._wrpHome).scrollTop = 0;
	}

	_doUpdatePageTitle () {
		const isSheet = this._view === this.constructor._VIEW_SHEET;
		const title = isSheet ? this.constructor._PAGE_TITLE_SHEET : this._pageTitleBuilder?.title;
		const subtitle = isSheet ? this.constructor._PAGE_SUBTITLE_SHEET : this._pageTitleBuilder?.subtitle;

		const eleTitle = document.getElementById("page__title");
		if (eleTitle && title) eleTitle.textContent = title;
		const eleSubtitle = document.getElementById("page__subtitle");
		if (eleSubtitle && subtitle) eleSubtitle.textContent = subtitle;

		const name = isSheet ? this._ui?.getCharacterName() : null;
		document.title = `${name ? `${name} \u2014 ` : ""}${title || "Character Builder"} - 5etools`;
	}

	async _pDoShowHome () {
		// Save any pending changes, to update the list
		if (this._isUnsaved()) await this._pDoSaveActive();
		this._setView(this.constructor._VIEW_HOME);
		this._render_home();
		this._setHashFromView();
	}

	_doShowWizard (stepId = null, {isStepOnly = false} = {}) {
		this._setView(this.constructor._VIEW_WIZARD);
		if (stepId) this._ui.setStepById(stepId);
		this._ui.setIsStepOnly(isStepOnly && !!stepId);
		this._wrpWizardToolbar?.classList.toggle("ve-hidden", this._ui.isStepOnly);
		this._ui.doRenderActiveStep();
		this._doUpdateWizardName();
		this._setHashFromView();
	}

	_doShowSheet ({isEdit = false} = {}) {
		this._sheet.setIsEdit(isEdit);
		this._setView(this.constructor._VIEW_SHEET);
		this._sheet.doRender();
		this._setHashFromView();
	}

	_setHashFromView () {
		// Add a history entry for new views, unless opened from the URL
		const isPush = this._isViewChanged && !this._isRouting;
		this._isViewChanged = false;
		const hash = this._getHashFromView();
		if (hash) window.history[isPush ? "pushState" : "replaceState"]({}, document.title, `${location.origin}${location.pathname}#${hash}`);
	}

	_getHashFromView () {
		switch (this._view) {
			case this.constructor._VIEW_HOME: return CharBuilderStore.HASH_HOME;
			case this.constructor._VIEW_WIZARD: return this._ui.isStepOnly
				? CharBuilderStore.getBuildHash(this._store.activeId, this._ui.getStepId(), {isStepOnly: true})
				: this._ui.getStepId();
			case this.constructor._VIEW_SHEET: return CharBuilderStore.getSheetHash(this._store.activeId, {isEdit: this._sheet.isEdit});
			default: return null;
		}
	}

	async _pHandleHashChange () {
		this._isRouting = true;
		try {
			await this._pHandleHashChange_();
		} finally {
			this._isRouting = false;
		}
	}

	/** The URL may have been edited by hand. */
	static _getHashPartDecoded (str) {
		try {
			return decodeURIComponent(str || "").trim();
		} catch {
			return "";
		}
	}

	async _pHandleHashChange_ () {
		const hash = (window.location.hash.slice(1) || "").trim();
		const [modeRaw, ...rest] = hash.split(HASH_PART_SEP);
		const mode = this.constructor._getHashPartDecoded(modeRaw).toLowerCase();

		// Saved character
		if (mode === CharBuilderStore.HASH_SHEET || mode === CharBuilderStore.HASH_BUILD) {
			const [idRaw, extra, extra2] = rest.map(it => this.constructor._getHashPartDecoded(it));
			if (!idRaw || !await this._pDoActivateCharacter(idRaw)) {
				JqueryUtil.doToast({type: "warning", content: `Character not found! It may have been deleted, or made in a different browser.`});
				return this._pDoShowHome();
			}
			if (mode === CharBuilderStore.HASH_SHEET) return this._doShowSheet({isEdit: extra?.toLowerCase() === CharBuilderStore.HASH_EDIT});
			const stepId = CHARBUILDER_STEPS.find(it => it.id === extra)?.id;
			return this._doShowWizard(stepId || CHARBUILDER_STEP_CLASS, {isStepOnly: !!stepId && extra2?.toLowerCase() === CharBuilderStore.HASH_STEP_ONLY});
		}

		const stateEncoded = rest.join(HASH_PART_SEP);

		// Ability score modes, as linked to by e.g. the "Point Buy" rule
		const isStatgenMode = CharBuilderStatGenUi.MODES.includes(mode);
		const isStep = CHARBUILDER_STEPS.some(it => it.id === mode);

		// Shared link; load as a new character
		if (stateEncoded?.trim()) {
			try {
				const saved = JSON.parse(decodeURIComponent(stateEncoded));
				if (!saved?.builder) throw new Error(`Link did not contain a character!`);
				if (this._isUnsaved()) await this._pDoSaveActive();
				await this._pDoCreateCharacter({data: saved});
			} catch (e) {
				JqueryUtil.doToast({type: "danger", content: `Failed to load character from URL!`});
				setTimeout(() => { throw e; });
			}
		}

		if (!isStatgenMode && !isStep) return this._pDoShowHome();

		if (!this._getActiveSlot()) await this._pDoCreateCharacter();

		if (isStatgenMode) {
			this._doShowWizard(CHARBUILDER_STEP_ABILITIES);
			// Avoid changing the scores of a character which already uses a mode
			if (!this._ui.state.statgenIxTab) this._ui.statGenUi.mode = mode;
			return;
		}
		this._doShowWizard(mode);
	}

	/* -------------------------------------------- */

	async _pDoOpenSheet () {
		await this._pDoSaveActive();
		this._doShowSheet();
	}

	/**
	 * @param stepId
	 * @param [opts]
	 * @param [opts.isStepOnly] If only the step should be shown.
	 */
	async _pDoOpenBuilderFromSheet (stepId, {isStepOnly = false} = {}) {
		await this._pDoSaveActive();
		this._doResetLockBaseline();
		this._doShowWizard(stepId || CHARBUILDER_STEP_CLASS, {isStepOnly});
	}

	async _pDoDeleteFromSheet () {
		const name = this._ui.getCharacterName() || "Unnamed Character";
		if (!await InputUiUtil.pGetUserBoolean({
			title: "Delete Character",
			htmlDescription: `<div>Are you sure you want to delete &quot;${name.qq()}&quot;? This can't be undone.</div>`,
			textYes: "Delete",
			textNo: "Cancel",
		})) return;
		await this._pDoDeleteCharacter(this._store.activeId);
		await this._pDoShowHome();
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
		// Open incomplete characters in the builder, at the first incomplete step
		const stepIncomplete = CHARBUILDER_STEPS.find(it => it.id === slot.stepIncomplete) || null;
		const href = stepIncomplete
			? `#${CharBuilderStore.getBuildHash(slot.id, stepIncomplete.id)}`
			: `#${CharBuilderStore.getSheetHash(slot.id)}`;
		const titleLink = stepIncomplete
			? `Unfinished (next: ${stepIncomplete.name}); continue building ${name}`
			: `Open the character sheet of ${name}`;

		const btnMore = veT`<button class="ve-btn ve-btn-default ve-btn-sm ve-charbuilder-home__btn-more" title="More actions"><span class="fas fa-ellipsis-vertical"></span></button>`
			.vee.onn("click", evt => {
				const menu = ContextUtil.getMenu([
					...(stepIncomplete
						? [new ContextUtil.Action("Open Sheet", async () => {
							await this._pDoActivateCharacter(slot.id);
							this._doShowSheet();
						})]
						: []),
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
					}),
					null,
					new ContextUtil.Action("Delete", async () => {
						if (!await InputUiUtil.pGetUserBoolean({
							title: "Delete Character",
							htmlDescription: `<div>Are you sure you want to delete &quot;${name.qq()}&quot;?</div>`,
							textYes: "Delete",
							textNo: "Cancel",
						})) return;
						await this._pDoDeleteCharacter(slot.id);
						this._render_home();
					}),
				]);
				ContextUtil.pOpenMenu(evt, menu);
			});

		const subParts = [meta.raceName, meta.backgroundName].filter(Boolean);

		// The name's link is stretched to cover the card
		veT`<div class="ve-flex-col ve-charbuilder-home__card ${meta.isDeceased ? "ve-charbuilder-home__card--deceased" : ""}">
			<div class="ve-flex-v-center ve-min-w-0">
				${CharBuilderIcon.getAvatar({icon: meta.icon, name, clazz: "ve-charbuilder-home__avatar ve-mr-2 ve-no-shrink"})}
				<div class="ve-flex-col ve-min-w-0">
					<a class="ve-bold ve-charbuilder-home__name ve-overflow-ellipsis" href="${href}" title="${titleLink.qq()}">${name.qq()}</a>
					<div class="ve-small ve-overflow-ellipsis">${meta.level ? `Level ${meta.level} ${meta.classesText.qq()}` : `<i class="ve-muted">No class yet</i>`}</div>
					<div class="ve-small ve-muted ve-overflow-ellipsis">${subParts.length ? subParts.join(" \u00B7 ").qq() : "&nbsp;"}</div>
				</div>
			</div>
			<div class="ve-flex-v-center ve-mt-2">
				${stepIncomplete ? `<span class="ve-small ve-mr-2 ve-charbuilder-home__wip" title="Unfinished: ${stepIncomplete.name.qq()} still needs a choice">WIP</span>` : ""}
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

	async _pDoToggleForceEdit () {
		if (this._ui.isForceEdit) {
			this._ui.setIsForceEdit(false);
			return this._doUpdateBtnForceEdit();
		}

		const isConfirmed = await InputUiUtil.pGetUserBoolean({
			title: "Force Edit",
			htmlDescription: `<div>Choices this character already had when you opened it (class, subclass, species, background, ability scores, proficiencies, and so on) are locked, so that they aren't changed by accident. Force Edit unlocks them, but changing earlier choices can leave the character inconsistent with how it was levelled up. Continue?</div>`,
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

		this._btnForceEdit = veT`<button class="ve-btn ve-btn-default ve-btn-sm"></button>`
			.vee.onn("click", () => this._pDoToggleForceEdit());
		this._doUpdateBtnForceEdit();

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

	async _pDoImportFile ({file, kind, isOpenWizard}) {
		if (kind === CharBuilderTransfer.IMPORT_PDF || CharBuilderPdf.isPdfFile(file)) return this._pDoLoadPdf(await file.arrayBuffer(), {isOpenWizard});

		let json;
		try {
			json = JSON.parse(await file.text());
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to read "${file.name}": ${e.message}`});
			return;
		}
		if (json == null || typeof json !== "object") json = {};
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
			pFnApply: () => CharBuilderPdf.pDoImport(this._ui, bytes),
		});
	}

	/** Load a Character Builder save, or Foundry VTT actor, as a new character. */
	async _pDoLoadJson (json, {isOpenWizard = true} = {}) {
		const isFoundry = CharBuilderFoundry.isFoundryActor(json);
		if (!isFoundry && !json.builder) {
			JqueryUtil.doToast({type: "danger", content: `Unrecognised file! Expected a Character Builder save, a Foundry VTT (dnd5e) actor export, or an official character sheet PDF.`});
			return;
		}

		await this._pDoLoadCharacter({
			isOpenWizard,
			title: "Imported from Foundry VTT",
			pFnApply: () => {
				if (isFoundry) return CharBuilderFoundry.doImport(this._ui, json);
				this._ui.setStateFrom(json);
				return [];
			},
		});
	}

	/** @param pFnApply Apply the character to the (reset) builder, returning any warnings. */
	async _pDoLoadCharacter ({pFnApply, title, isOpenWizard}) {
		if (this._isUnsaved()) await this._pDoSaveActive();

		let warnings = [];
		this._isLoadingCharacter = true;
		try {
			this._ui.doResetAll();
			warnings = await pFnApply();
			this._ui.state.ixStep = 0;
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to load character! ${e.message}`});
			// Restore the previous character on failure, to avoid overwriting it
			this._doSetUiState(this._getActiveSlot()?.data || null);
			this._ui.doRenderActiveStep();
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
