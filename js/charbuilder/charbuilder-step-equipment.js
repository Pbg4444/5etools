import {CharBuilderStepBase} from "./charbuilder-step-base.js";
import {CharBuilderSummary} from "./charbuilder-summary.js";
import {CHARBUILDER_STATUS_COMPLETE, CHARBUILDER_STATUS_INCOMPLETE} from "./charbuilder-consts.js";

export class CharBuilderStepEquipment extends CharBuilderStepBase {
	getStatus () {
		const {entries} = this._parent.summary.getInventory();
		if (entries.some(it => it.kind === "equipmentType" && !it.item)) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Choose specific items for your equipment options."};
		if (!this._parent.getClassMetas().length) return {status: CHARBUILDER_STATUS_INCOMPLETE, message: "Choose a class first."};
		return {status: CHARBUILDER_STATUS_COMPLETE};
	}

	render (wrp) {
		const summary = this._parent.summary;
		const srcs = summary.getEquipmentSources();

		const cbSkipStarting = veT`<input type="checkbox">`;
		cbSkipStarting.checked = !!this._state.isSkipStartingEquipment;
		cbSkipStarting.vee.onn("change", () => {
			this._state.isSkipStartingEquipment = cbSkipStarting.checked;
			this._parent.doRenderActiveStep();
		});
		const stgSkipStarting = veT`<label class="ve-flex-v-center ve-mb-2" title="Useful for imported or existing characters, whose inventory is listed under Additional Items.">
			${cbSkipStarting}<span class="ve-ml-1">Don't use starting equipment (list all items under Additional Items instead)</span>
		</label>`;

		const wrpSources = veT`<div class="ve-flex-col"></div>`;
		if (!this._state.isSkipStartingEquipment) {
			if (!srcs.length) veT`<div class="ve-italic ve-muted ve-mb-2">Choose a class and background to see their starting equipment.</div>`.vee.appendTo(wrpSources);
			else srcs.forEach(src => this._render_source({wrpSources, src}));
		}

		// Lock starting equipment if it was chosen when the character was opened
		const isStartingLocked = this._parent.isLocked(({builder}) => builder.isSkipStartingEquipment || builder.isClassStartingGold || Object.keys(builder.equipChoices || {}).length || Object.keys(builder.equipTypeChoices || {}).length);
		CharBuilderStepBase.doApplyLock(stgSkipStarting, isStartingLocked);
		CharBuilderStepBase.doApplyLock(wrpSources, isStartingLocked);

		veT(wrp)`
			${CharBuilderStepBase.getHeader("Equipment", "Choose your starting equipment, add any other items, and record your coins.")}
			${stgSkipStarting}
			${wrpSources}
			${this._render_getCustomItems()}
			${this._render_getCoins()}
			${this._render_getInventorySummary()}
		`;
	}

	_render_source ({wrpSources, src}) {
		const summary = this._parent.summary;

		const isGoldInstead = src.isClass && src.goldAlternative && this._state.isClassStartingGold;

		let stgGold = null;
		if (src.isClass && src.goldAlternative) {
			const cbGold = veT`<input type="checkbox">`;
			cbGold.checked = !!this._state.isClassStartingGold;
			cbGold.vee.onn("change", () => {
				this._state.isClassStartingGold = cbGold.checked;
				this._parent.doRenderActiveStep();
			});

			const iptGold = veT`<input class="ve-form-control ve-input-xs ve-text-right ve-charbuilder__ipt-num" type="number" min="0">`;
			iptGold.vee.val(this._state.classStartingGold || 0);
			iptGold.vee.onn("change", () => {
				this._state.classStartingGold = Math.max(0, Number(iptGold.vee.val()) || 0);
				this._parent.doRenderActiveStep();
			});

			const formula = Renderer.stripTags(src.goldAlternative).replace(/\u00D7/g, "*").replace(/\s+/g, "").replace(/x/gi, "*");
			const btnRoll = veT`<button class="ve-btn ve-btn-default ve-btn-xs ve-ml-2"><span class="fas fa-dice"></span> Roll</button>`
				.vee.onn("click", async () => {
					const total = await Renderer.dice.pRoll2(formula, {isUser: false, name: "Starting Gold"}, {isResultUsed: true});
					if (typeof total !== "number") return;
					this._state.classStartingGold = total;
					this._state.isClassStartingGold = true;
					this._parent.doRenderActiveStep();
				});

			stgGold = veT`<div class="ve-flex-v-center ve-flex-wrap ve-mb-2">
				<label class="ve-flex-v-center ve-mr-2">${cbGold}<span class="ve-ml-1">Take starting gold instead (${Renderer.get().render(src.goldAlternative)} gp)</span></label>
				${isGoldInstead ? veT`<div class="ve-flex-v-center">${iptGold}<span class="ve-ml-1">gp</span>${btnRoll}</div>` : null}
			</div>`;
		}

		const wrpGroups = isGoldInstead ? null : src.groups.map((group, ixGroup) => {
			const optKeys = CharBuilderSummary.getGroupOptionKeys(group);
			const optKeyChosen = summary.getEquipChoice(src, ixGroup);

			const htmlAlways = (group._ || []).length
				? veT`<div class="ve-flex-col ve-mb-1">${(group._ || []).map((ref, ixItem) => this._render_getRef({src, ixGroup, optKey: "_", ixItem, ref, isActive: true}))}</div>`
				: null;

			const wrpOpts = optKeys.length
				? optKeys.map(optKey => {
					const isActive = optKey === optKeyChosen;
					const rb = veT`<input type="radio" class="ve-mr-2 ve-mt-1" name="charbuilder-equip-${src.key}-${ixGroup}">`;
					rb.checked = isActive;
					rb.vee.onn("change", () => {
						if (!rb.checked) return;
						this._parent.setStateObjKey("equipChoices", summary.getEquipChoiceKey(src, ixGroup), optKey);
						this._parent.doRenderActiveStep();
					});
					return veT`<label class="ve-flex ve-charbuilder__equip-opt ve-py-1 ${isActive ? "" : "ve-muted"}">
						${rb}
						<div class="ve-bold ve-mr-2">(${optKey})</div>
						<div class="ve-flex-col">${(group[optKey] || []).map((ref, ixItem) => this._render_getRef({src, ixGroup, optKey, ixItem, ref, isActive}))}</div>
					</label>`;
				})
				: null;

			return veT`<div class="ve-flex-col ve-mb-2 ve-charbuilder__equip-group ve-p-1">
				${htmlAlways}
				${wrpOpts}
			</div>`;
		});

		const htmlText = this._getSourceDescriptionHtml(src);

		veT`<div class="ve-flex-col ve-mb-2 ve-p-2 ve-charbuilder__prof-source">
			<div class="ve-bold ve-mb-1">${src.label}</div>
			${htmlText ? `<div class="ve-small ve-muted ve-mb-2">${htmlText}</div>` : ""}
			${stgGold}
			${wrpGroups}
		</div>`.vee.appendTo(wrpSources);
	}

	_getSourceDescriptionHtml (src) {
		if (!src.isClass) return null;
		const se = src.ent.startingEquipment;
		if (se.entries?.length) return Renderer.get().render({type: "entries", entries: se.entries});
		if (se.default?.length) return `You start with: ${se.default.map(it => Renderer.get().render(it)).join("; ")}`;
		return null;
	}

	_render_getRef ({src, ixGroup, optKey, ixItem, ref, isActive}) {
		const summary = this._parent.summary;
		const typeKey = summary.getEquipTypeChoiceKey(src, ixGroup, optKey, ixItem);
		const typeChoiceUid = this._state.equipTypeChoices?.[typeKey];
		const resolved = summary.resolveEquipmentRef(ref, {typeChoiceUid});

		if (resolved.kind !== "equipmentType" || !isActive) return veT`<div>${resolved.html}</div>`;

		const options = summary.getEquipmentTypeOptions(resolved.equipmentType);
		const sel = CharBuilderStepBase.getSelSearchable({
			values: options,
			value: resolved.item ? options.find(it => this._parent.constructor.getUid(it) === resolved.uid) : null,
			fnDisplay: it => CharBuilderStepBase.getEntityDisplayName(it),
			nullDisplay: `Choose ${CharBuilderSummary.EQUIPMENT_TYPE_TO_NAME[resolved.equipmentType] || "item"}\u2026`,
			clazz: "ve-charbuilder__sel-equip",
			fnChange: item => {
				this._parent.setStateObjKey("equipTypeChoices", typeKey, item ? this._parent.constructor.getUid(item) : undefined);
				this._parent.doRenderActiveStep();
			},
		});
		sel.vee.onn("click", evt => evt.stopPropagation());

		return veT`<div class="ve-flex-v-center">${resolved.quantity > 1 ? `<span class="ve-mr-1">${resolved.quantity}\u00D7</span>` : ""}${sel}</div>`;
	}

	_render_getCustomItems () {
		const items = this._state.customItems || [];

		const btnAdd = veT`<button class="ve-btn ve-btn-default ve-btn-xs"><span class="glyphicon glyphicon-plus"></span> Add Items</button>`
			.vee.onn("click", async () => {
				const selected = await this._parent.modalFilterItems.pGetUserSelection();
				if (!selected?.length) return;
				const toAdd = selected
					.map(li => this._parent.items.find(it => it.name === li.name && it.source === li.values.sourceJson))
					.filter(Boolean)
					.map(it => ({id: CryptUtil.uid(), uid: this._parent.constructor.getUid(it), quantity: 1}));
				this._state.customItems = [...items, ...toAdd];
				this._parent.doRenderActiveStep();
			});

		const rows = items.map((meta, ix) => {
			const item = this._parent.getItemByUid(meta.uid);
			const iptQty = veT`<input class="ve-form-control ve-input-xs ve-text-right ve-charbuilder__ipt-num" type="number" min="0">`;
			iptQty.vee.val(meta.quantity ?? 1);
			iptQty.vee.onn("change", () => {
				const nxt = MiscUtil.copyFast(this._state.customItems);
				nxt[ix].quantity = Math.max(0, Math.round(Number(iptQty.vee.val())) || 0);
				this._state.customItems = nxt;
				this._parent.doRenderActiveStep();
			});

			const btnRemove = veT`<button class="ve-btn ve-btn-danger ve-btn-xxs ve-ml-2" title="Remove"><span class="glyphicon glyphicon-trash"></span></button>`
				.vee.onn("click", () => {
					const nxt = MiscUtil.copyFast(this._state.customItems);
					nxt.splice(ix, 1);
					this._state.customItems = nxt;
					this._parent.doRenderActiveStep();
				});

			let htmlName = `<i class="ve-muted">(Unknown item: ${`${meta.uid}`.qq()})</i>`;
			if (meta.isHomebrew) htmlName = `${(meta.name || "(Unnamed item)").qq()} <span class="ve-small ve-muted" title="Added on the character sheet">(custom)</span>`;
			else if (item) htmlName = Renderer.get().render(`{@item ${item.name}|${item.source}}`);

			return veT`<div class="ve-flex-v-center ve-py-1">
				<div class="ve-mr-auto">${htmlName}</div>
				${iptQty}
				${btnRemove}
			</div>`;
		});

		return veT`<div class="ve-flex-col ve-mb-2">
			${CharBuilderStepBase.getSectionHeader("Additional Items", {htmlRight: btnAdd})}
			${rows.length ? rows : `<div class="ve-italic ve-muted ve-small">No additional items.</div>`}
		</div>`;
	}

	_render_getCoins () {
		const coins = [
			{prop: "coinPp", abv: "pp"},
			{prop: "coinGp", abv: "gp"},
			{prop: "coinEp", abv: "ep"},
			{prop: "coinSp", abv: "sp"},
			{prop: "coinCp", abv: "cp"},
		];

		// Coins set on the character sheet override the total
		const override = this._state.coinsOverride;
		const ipts = coins.map(({prop, abv}) => {
			const ipt = veT`<input class="ve-form-control ve-input-xs ve-text-right ve-charbuilder__ipt-num" type="number" ${override ? `min="0"` : ""}>`;
			ipt.vee.val((override ? override[abv] : this._state[prop]) || 0);
			ipt.vee.onn("change", () => {
				const nxt = Number(ipt.vee.val()) || 0;
				if (override) this._state.coinsOverride = {...override, [abv]: Math.max(0, nxt)};
				else this._state[prop] = nxt;
				this._parent.doRenderActiveStep();
			});
			return veT`<label class="ve-flex-v-center ve-mr-3 ve-mb-1">${ipt}<span class="ve-ml-1">${abv}</span></label>`;
		});

		return veT`<div class="ve-flex-col ve-mb-2">
			${CharBuilderStepBase.getSectionHeader(override ? "Coins" : "Additional Coins")}
			<div class="ve-small ve-muted ve-italic ve-mb-1">${override ? "Your coins, as entered on the character sheet." : "Coins from your starting equipment are added automatically. Use these fields to adjust your total (negative values are allowed)."}</div>
			<div class="ve-flex ve-flex-wrap">${ipts}</div>
		</div>`;
	}

	_render_getInventorySummary () {
		const {entries, coinsCp} = this._parent.summary.getInventory();
		return veT`<div class="ve-flex-col ve-mb-2">
			${CharBuilderStepBase.getSectionHeader("Inventory")}
			${entries.length ? `<ul class="ve-mb-1">${entries.map(it => `<li>${it.html} <span class="ve-muted ve-small">(${it.source})</span></li>`).join("")}</ul>` : `<div class="ve-italic ve-muted ve-small">No items.</div>`}
			<div><b>Coins:</b> ${CharBuilderSummary.getCurrencyDisplay(coinsCp)}</div>
		</div>`;
	}
}
