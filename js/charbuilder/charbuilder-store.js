/**
 * Persistent storage for characters. Writes re-read the store and update only the given character, to avoid
 * overwriting changes made in other tabs.
 */
export class CharBuilderStore {
	static _PAGE = "charbuilder.html";
	static _KEY = "characters";

	static _KEY_LEGACY_STATGEN = "state";
	static _PAGE_LEGACY_STATGEN = "statgen.html";

	/** @return {Promise<{activeId: ?string, characters: Object<string, {id: string, name: string, lastModified: number, data: object, meta?: object}>}>} */
	static async pGet () {
		const stored = await StorageUtil.pGetForPage(this._KEY, {page: this._PAGE});
		if (stored?.characters) return stored;

		const out = {activeId: null, characters: {}};

		// Migrate state from the legacy Stat Generator page
		const legacy = await StorageUtil.pGetForPage(this._KEY_LEGACY_STATGEN, {page: this._PAGE_LEGACY_STATGEN});
		if (legacy?.state) {
			const id = CryptUtil.uid();
			out.activeId = id;
			out.characters[id] = {id, name: "Imported from Stat Generator", lastModified: Date.now(), data: {statgen: legacy}};
			await this._pSet(out);
		}

		return out;
	}

	static async _pSet (store) {
		await StorageUtil.pSetForPage(this._KEY, store, {page: this._PAGE});
	}

	static _pUpdateLast = Promise.resolve();

	/** Queue updates, to avoid race conditions. */
	static _pUpdate (fnUpdate) {
		const pUpdate = this._pUpdateLast.then(async () => {
			const store = await this.pGet();
			fnUpdate(store);
			await this._pSet(store);
			return store;
		});
		this._pUpdateLast = pUpdate.catch(() => {});
		return pUpdate;
	}

	static pSetCharacter (slot, {isActive = false} = {}) {
		return this._pUpdate(store => {
			store.characters[slot.id] = slot;
			if (isActive) store.activeId = slot.id;
		});
	}

	static pUpdateCharacters (slots) {
		return this._pUpdate(store => slots.forEach(slot => store.characters[slot.id] = slot));
	}

	static pDeleteCharacter (id) {
		return this._pUpdate(store => {
			delete store.characters[id];
			if (store.activeId === id) store.activeId = null;
		});
	}

	static pSetActiveId (id) {
		return this._pUpdate(store => store.activeId = id);
	}

	static getNewSlot ({name = "New Character", data = null} = {}) {
		return {id: CryptUtil.uid(), name, lastModified: Date.now(), data, meta: null};
	}

	static getSortedCharacters (store) {
		return Object.values(store.characters)
			.sort((a, b) => SortUtil.ascSort(b.lastModified || 0, a.lastModified || 0) || SortUtil.ascSortLower(a.name || "", b.name || ""));
	}

	/* -------------------------------------------- */

	// Views of the page, as set by the URL hash
	static HASH_HOME = "home";
	static HASH_SHEET = "sheet";
	static HASH_BUILD = "build";
	static HASH_EDIT = "edit";

	/** `#sheet,<id>[,edit]` */
	static getSheetHash (id, {isEdit = false} = {}) {
		return [this.HASH_SHEET, encodeURIComponent(id), isEdit ? this.HASH_EDIT : null].filter(Boolean).join(HASH_PART_SEP);
	}

	static HASH_STEP_ONLY = "only";

	/** `#build,<id>[,<step ID>[,only]]` */
	static getBuildHash (id, stepId = null, {isStepOnly = false} = {}) {
		return [this.HASH_BUILD, encodeURIComponent(id), stepId, stepId && isStepOnly ? this.HASH_STEP_ONLY : null].filter(Boolean).join(HASH_PART_SEP);
	}

	static getHomeUrl () { return `${UrlUtil.PG_CHARBUILDER}#${this.HASH_HOME}`; }
}
