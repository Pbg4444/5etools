import {CharBuilderFoundry} from "./charbuilder-foundry.js";
import {CharBuilderPdf} from "./charbuilder-pdf.js";
import {CharBuilderStore} from "./charbuilder-store.js";
import {CHARBUILDER_FILE_TYPE, CHARBUILDER_STEP_OVERVIEW} from "./charbuilder-consts.js";

/**
 * Import and export of characters, in all supported formats, behind a single "Import" and a single "Export" menu.
 */
export class CharBuilderTransfer {
	static EXPORT_FOUNDRY = "foundry";
	static EXPORT_5ETOOLS = "5etools";
	static EXPORT_PDF_2014 = "pdf2014";
	static EXPORT_PDF_2024 = "pdf2024";
	static EXPORT_URL = "url";

	static IMPORT_FOUNDRY = "foundry";
	static IMPORT_5ETOOLS = "5etools";
	static IMPORT_PDF = "pdf";

	static _EXPORT_META = [
		{kind: this.EXPORT_FOUNDRY, name: "Foundry VTT", icon: "fas fa-dice-d20", title: "Download a Foundry VTT (dnd5e system) actor. In Foundry, right-click an actor in the Actors sidebar, and choose \"Import Data\"."},
		{kind: this.EXPORT_5ETOOLS, name: "5etools File", icon: "fas fa-file-code", title: "Download a Character Builder file, which can be imported here again"},
		{kind: this.EXPORT_PDF_2014, name: "PDF (2014 Sheet)", icon: "fas fa-file-pdf", title: "Fill in the official 2014 character sheet"},
		{kind: this.EXPORT_PDF_2024, name: "PDF (2024 Sheet)", icon: "fas fa-file-pdf", title: "Fill in the official 2024 character sheet"},
		{kind: this.EXPORT_URL, name: "Copy Link", icon: "fas fa-link", title: "Copy a link which opens a copy of this character"},
	];

	static _IMPORT_META = [
		{kind: this.IMPORT_FOUNDRY, name: "Foundry VTT", icon: "fas fa-dice-d20", title: "A Foundry VTT (dnd5e system) actor. In Foundry, right-click an actor in the Actors sidebar and choose \"Export Data\" to get the file."},
		{kind: this.IMPORT_5ETOOLS, name: "5etools File", icon: "fas fa-file-code", title: "A Character Builder (or Stat Generator) file"},
		{kind: this.IMPORT_PDF, name: "PDF (Official Sheet)", icon: "fas fa-file-pdf", title: "A filled-in official character sheet (2014 or 2024)"},
	];

	static getSafeFilename (name) {
		return (name || "character").replace(/[^a-z0-9-_ ]/gi, "").trim() || "character";
	}

	/* -------------------------------------------- */

	// region Export

	static async pDoExport (ui, kind) {
		const name = this.getSafeFilename(ui.getCharacterName());
		switch (kind) {
			case this.EXPORT_FOUNDRY: {
				try {
					DataUtil.userDownload(`fvtt-Actor-${name}`, CharBuilderFoundry.getActor(ui), {isSkipAdditionalMetadata: true});
					JqueryUtil.doToast(`Exported! In Foundry, right-click an actor in the Actors sidebar and choose "Import Data".`);
				} catch (e) {
					JqueryUtil.doToast({type: "danger", content: `Failed to export character! ${VeCt.STR_SEE_CONSOLE}`});
					throw e;
				}
				return;
			}
			case this.EXPORT_5ETOOLS: return DataUtil.userDownload(name, ui.getSaveableState(), {fileType: CHARBUILDER_FILE_TYPE});
			case this.EXPORT_PDF_2014: return CharBuilderPdf.pDoExportWithUi(ui, CharBuilderPdf.SHEET_2014);
			case this.EXPORT_PDF_2024: return CharBuilderPdf.pDoExportWithUi(ui, CharBuilderPdf.SHEET_2024);
			case this.EXPORT_URL: {
				await MiscUtil.pCopyTextToClipboard(this.getShareUrl(ui));
				JqueryUtil.doToast("Link copied! Opening it creates a copy of this character.");
				return;
			}
			default: throw new Error(`Unknown export kind "${kind}"!`);
		}
	}

	/** A link which loads a copy of the character in the builder. */
	static getShareUrl (ui) {
		const saved = ui.getSaveableState();
		// Uploaded icons are too large for a link
		if (saved.builder?.state?.icon?.startsWith?.("data:")) saved.builder.state.icon = null;
		const url = new URL(CharBuilderStore.getHomeUrl(), window.location.href);
		url.hash = `${CHARBUILDER_STEP_OVERVIEW}${HASH_PART_SEP}${encodeURIComponent(JSON.stringify(saved))}`;
		return url.toString();
	}

	/**
	 * @param pGetUi Returns (a promise of) the builder UI holding the character to export.
	 */
	static getExportActions (pGetUi, {prefix = ""} = {}) {
		return this._EXPORT_META.map(({kind, name, icon, title}) => new ContextUtil.Action(
			`<span class="${icon} ve-mr-2 ve-charbuilder__ctx-icon"></span>${prefix}${name}`,
			async () => this.pDoExport(await pGetUi(), kind),
			{title},
		));
	}

	static _menuExport = null;

	static async pShowExportMenu (evt, {pGetUi}) {
		this._menuExport ||= ContextUtil.getMenu(this._EXPORT_META.map(({kind, name, icon, title}) => new ContextUtil.Action(
			`<span class="${icon} ve-mr-2 ve-charbuilder__ctx-icon"></span>${name}`,
			async (evt, {userData}) => this.pDoExport(await userData.pGetUi(), kind),
			{title},
		)));
		await ContextUtil.pOpenMenu(evt, this._menuExport, {userData: {pGetUi}});
	}

	// endregion

	/* -------------------------------------------- */

	// region Import

	static _menuImport = null;

	/**
	 * @param evt
	 * @param pFnImport Called with the chosen file and the kind of import.
	 */
	static async pShowImportMenu (evt, {pFnImport}) {
		this._menuImport ||= ContextUtil.getMenu(this._IMPORT_META.map(({kind, name, icon, title}) => new ContextUtil.Action(
			`<span class="${icon} ve-mr-2 ve-charbuilder__ctx-icon"></span>${name}`,
			async (evt, {userData}) => {
				const file = await CharBuilderPdf.pGetUserFile({accept: kind === this.IMPORT_PDF ? ".pdf,application/pdf" : ".json,application/json"});
				if (file) await userData.pFnImport({file, kind});
			},
			{title},
		)));
		await ContextUtil.pOpenMenu(evt, this._menuImport, {userData: {pFnImport}});
	}

	/** Buttons for the "Import" and "Export" menus. */
	static getButtons ({pGetUi, pFnImport, clazzBtn = "ve-btn-sm"}) {
		const btnImport = pFnImport
			? veT`<button class="ve-btn ve-btn-default ${clazzBtn}" title="Import a character (as a new character) from Foundry VTT, a 5etools file, or an official character sheet PDF"><span class="fas fa-file-import"></span> Import <span class="caret"></span></button>`
				.vee.onn("click", evt => this.pShowImportMenu(evt, {pFnImport}))
			: null;
		const btnExport = veT`<button class="ve-btn ve-btn-default ${clazzBtn}" title="Export this character to Foundry VTT, a 5etools file, an official character sheet PDF, or a link"><span class="fas fa-file-export"></span> Export <span class="caret"></span></button>`
			.vee.onn("click", evt => this.pShowExportMenu(evt, {pGetUi}));
		return {btnImport, btnExport};
	}

	// endregion
}
