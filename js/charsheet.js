import {CharBuilderUi} from "./charbuilder/charbuilder-ui.js";
import {CharBuilderData} from "./charbuilder/charbuilder-data.js";
import {CharBuilderStore} from "./charbuilder/charbuilder-store.js";
import {CharBuilderFoundry} from "./charbuilder/charbuilder-foundry.js";
import {CharSheetUi} from "./charbuilder/charsheet-ui.js";
import {CHARBUILDER_FILE_TYPE} from "./charbuilder/charbuilder-consts.js";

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

		this._sheet = new CharSheetUi({
			ui: this._ui,
			isEdit,
			fnOnEditModeChange: isEditNxt => this._setHash({isEdit: isEditNxt}),
			pFnOpenBuilder: stepId => this._pOpenBuilder(stepId),
			fnExportFoundry: () => this._doExportFoundry(),
			fnDownload: () => DataUtil.userDownload(this._getSafeFilename(), this._ui.getSaveableState(), {fileType: CHARBUILDER_FILE_TYPE}),
			pFnDelete: () => this._pDoDelete(),
		});

		wrpMain.vee.empty();
		const wrpToolbar = veT`<div class="ve-flex-v-center ve-charsheet__toolbar ve-print__hidden">
			<a class="ve-btn ve-btn-default ve-btn-xs" href="${CharBuilderStore.getHomeUrl()}" title="All characters"><span class="fas fa-users ve-mr-1"></span>Characters</a>
		</div>`;
		const wrpSheet = veT`<div class="ve-flex-col ve-w-100 ve-h-100 ve-min-h-0 ve-min-w-0"></div>`;
		veT(wrpMain)`${wrpToolbar}${wrpSheet}`;

		this._sheet.render(wrpSheet);
		this._sheet.setSaveStatus("saved", {lastSavedAt: this._lastSavedAt});

		const pSaveThrottled = MiscUtil.throttle(this._pDoSave.bind(this), 250);
		this._ui.addHookAllCharacter(() => {
			if (this._isLoadingCharacter) return;
			this._sheet.setSaveStatus("saving");
			pSaveThrottled();
		});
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

	_getSafeFilename () {
		return (this._ui.getCharacterName() || "character").replace(/[^a-z0-9-_ ]/gi, "").trim() || "character";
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
		this._slot.data = this._ui.getSaveableState();
		this._slot.name = this._ui.getCharacterName() || "Unnamed Character";
		this._slot.lastModified = Date.now();
		this._lastSavedAt = this._slot.lastModified;
		await CharBuilderStore.pSetCharacter(this._slot);
		this._sheet.setSaveStatus("saved", {lastSavedAt: this._lastSavedAt});
	}

	async _pDoSyncFromStore () {
		if (!this._slot) return;
		const slot = await CharBuilderStore.pGetCharacter(this._slot.id);
		if (!slot) return;
		if ((slot.lastModified || 0) <= this._lastSavedAt) return;
		this._slot = slot;
		this._lastSavedAt = slot.lastModified;
		this._doSetUiState(slot.data);
		this._sheet.doRender();
		this._doUpdateTitle();
	}

	async _pOpenBuilder (stepId) {
		await this._pDoSave();
		await CharBuilderStore.pOpenInBuilder(this._slot.id, stepId);
	}

	_doExportFoundry () {
		try {
			const actor = CharBuilderFoundry.getActor(this._ui);
			DataUtil.userDownload(`fvtt-Actor-${this._getSafeFilename()}`, actor, {isSkipAdditionalMetadata: true});
			JqueryUtil.doToast(`Exported! In Foundry, right-click an actor in the Actors sidebar and choose "Import Data".`);
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: `Failed to export character! ${VeCt.STR_SEE_CONSOLE}`});
			throw e;
		}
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
window.addEventListener("load", () => charSheetPage.pInit());
globalThis.dbg_charSheetPage = charSheetPage;
