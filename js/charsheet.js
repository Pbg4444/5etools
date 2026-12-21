import {CharBuilderRevalidate} from "./charbuilder/charbuilder-revalidate.js";
import {CharBuilderUi} from "./charbuilder/charbuilder-ui.js";
import {CharBuilderData} from "./charbuilder/charbuilder-data.js";
import {CharBuilderStore} from "./charbuilder/charbuilder-store.js";
import {CharSheetUi} from "./charbuilder/charsheet-ui.js";
import {CharBuilderHistory} from "./charbuilder/charbuilder-history.js";
import {CharBuilderUtil} from "./charbuilder/charbuilder-util.js";

/**
 * The Character Sheet page: view and play a character made with the Character Builder. Changes are saved automatically.
 *
 * URL: `charsheet.html#<character ID>`, or `charsheet.html#<character ID>,edit` to start in edit mode.
 */
class CharSheetPage {
	static _HASH_EDIT = "edit";

	constructor () {
		this._ui = null;
		this._sheet = null;
		this._slot = null;

		this._isLoadingCharacter = false;
		/** Counts changes, so that a change made while saving is not taken as saved. */
		this._changeId = 0;
		this._savedChangeId = 0;
		this._isStoragePersistent = true;
		this._lastSavedAt = 0;
	}

	async pInit () {
		const wrpMain = veEs(`#charsheet-main`);

		const {id, isEdit} = this._getHashMeta();
		this._slot = id ? await CharBuilderStore.pGetCharacter(id) : null;
		if (!this._slot) {
			this._render_notFound(wrpMain, {id});
			window.dispatchEvent(new Event("toolsLoaded"));
			return;
		}

		const data = await CharBuilderData.pLoadAll();
		this._ui = new CharBuilderUi(data);
		await this._ui.pInit();

		this._doSetUiState(this._slot.data);
		this._lastSavedAt = this._slot.lastModified || 0;
		this._doUpdateTitle();

		// The builder opens the most recently used character
		await CharBuilderStore.pSetActiveId(this._slot.id);

		this._history = new CharBuilderHistory({
			fnGetState: () => this._ui.getSaveableState(),
			fnSetState: state => {
				this._ui.doResetAll();
				this._ui.setStateFrom(state, true);
				this._sheet.doRender();
			},
		});
		this._history.reset();
		this._history.bindKeyboardShortcuts();

		this._sheet = new CharSheetUi({
			ui: this._ui,
			isEdit,
			fnOnEditModeChange: isEditNxt => this._setHash({isEdit: isEditNxt}),
			pFnOpenBuilder: stepId => this._pOpenBuilder(stepId),
			pFnDelete: () => this._pDoDelete(),
			history: this._history,
			homeUrl: CharBuilderStore.getHomeUrl(),
		});

		wrpMain.vee.empty();
		const wrpSheet = veT`<div class="ve-flex-col ve-w-100 ve-min-w-0 ve-charbuilder-grow"></div>`;
		veT(wrpMain)`${wrpSheet}`;

		this._sheet.render(wrpSheet);

		const pSaveThrottled = MiscUtil.throttle(this._pDoSave.bind(this), 250);
		this._ui.addHookAllCharacter(() => {
			if (this._isLoadingCharacter) return;
			this._history.onChange();
			this._changeId++;
			pSaveThrottled();
		});
		this._isStoragePersistent = await CharBuilderUtil.pIsStoragePersistent();
		CharBuilderUtil.bindLeaveGuard({fnIsUnsaved: () => this._isUnsaved(), pFnSave: () => this._pDoSave()});
		this._ui.addHookBase("name", () => this._doUpdateTitle());

		// Pick up changes made in the builder, or in another tab
		window.addEventListener("focus", () => this._pDoSyncFromStore());
		window.addEventListener("hashchange", () => this._pHandleHashChange());

		window.dispatchEvent(new Event("toolsLoaded"));
	}

	/* -------------------------------------------- */

	_getHashMeta () {
		const [idRaw, ...rest] = (window.location.hash.slice(1) || "").split(HASH_PART_SEP);
		return {
			id: decodeURIComponent(idRaw || "").trim() || null,
			isEdit: rest.some(it => it.toLowerCase() === this.constructor._HASH_EDIT),
		};
	}

	_setHash ({isEdit}) {
		const hash = `${encodeURIComponent(this._slot.id)}${isEdit ? `${HASH_PART_SEP}${this.constructor._HASH_EDIT}` : ""}`;
		window.history.replaceState({}, document.title, `${location.origin}${location.pathname}#${hash}`);
	}

	async _pHandleHashChange () {
		const {id} = this._getHashMeta();
		// A different character; reload the page to show it
		if (id && id !== this._slot?.id) window.location.reload();
	}

	_doUpdateTitle () {
		const name = this._ui?.getCharacterName();
		document.title = `${name ? `${name} \u2014 ` : ""}Character Sheet - 5etools`;
	}

	/* -------------------------------------------- */

	_doSetUiState (data) {
		this._isLoadingCharacter = true;
		try {
			this._ui.doResetAll();
			if (data) this._ui.setStateFrom(data, true);
		} finally {
			this._isLoadingCharacter = false;
		}
	}

	async _pDoSave () {
		if (!this._slot) return;
		const changeId = this._changeId;
		this._slot.data = this._ui.getSaveableState();
		this._slot.name = this._ui.getCharacterName() || "Unnamed Character";
		this._slot.lastModified = Date.now();
		this._lastSavedAt = this._slot.lastModified;
		await CharBuilderStore.pSetCharacter(this._slot);
		this._savedChangeId = Math.max(this._savedChangeId, changeId);
	}

	/** If the browser can't keep characters, any change made here is lost when the page is closed. */
	_isUnsaved () {
		if (!this._slot) return false;
		if (!this._isStoragePersistent) return this._changeId > 0;
		return this._changeId !== this._savedChangeId;
	}

	async _pDoSyncFromStore () {
		if (!this._slot) return;
		const slot = await CharBuilderStore.pGetCharacter(this._slot.id);
		if (!slot) return;
		if ((slot.lastModified || 0) <= this._lastSavedAt) return;
		this._slot = slot;
		this._lastSavedAt = slot.lastModified;
		this._doSetUiState(slot.data);
		this._history.reset();
		this._sheet.doRender();
		this._doUpdateTitle();
	}

	async _pOpenBuilder (stepId) {
		await this._pDoSave();
		await CharBuilderStore.pOpenInBuilder(this._slot.id, stepId);
	}

	async _pDoDelete () {
		const name = this._ui.getCharacterName() || "Unnamed Character";
		if (!await InputUiUtil.pGetUserBoolean({
			title: "Delete Character",
			htmlDescription: `<div>Are you sure you want to delete &quot;${name.qq()}&quot;? This can't be undone.</div>`,
			textYes: "Delete",
			textNo: "Cancel",
		})) return;
		await CharBuilderStore.pDeleteCharacter(this._slot.id);
		this._slot = null;
		window.location.href = CharBuilderStore.getHomeUrl();
	}

	/* -------------------------------------------- */

	_render_notFound (wrpMain, {id}) {
		wrpMain.vee.empty();
		veT(wrpMain)`<div class="ve-flex-col ve-flex-vh-center ve-w-100 ve-h-100 ve-p-3 ve-text-center">
			<h3>${id ? "Character not found" : "No character selected"}</h3>
			<p class="ve-muted">${id ? "This character may have been deleted, or was made in a different browser." : "Open a character from the list of your characters."}</p>
			<a class="ve-btn ve-btn-primary" href="${CharBuilderStore.getHomeUrl()}"><span class="fas fa-users ve-mr-1"></span>Your Characters</a>
		</div>`;
	}
}

const charSheetPage = new CharSheetPage();
window.addEventListener("load", () => {
	charSheetPage.pInit();
	CharBuilderRevalidate.pInit();
});
globalThis.dbg_charSheetPage = charSheetPage;
