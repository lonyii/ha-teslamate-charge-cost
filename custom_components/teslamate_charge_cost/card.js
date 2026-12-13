const TAG = "teslamate-charge-cost-card";
const EDITOR_TAG = "teslamate-charge-cost-card-editor";
const STYLE_ID = "tmcc-global-style";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function shortDate(value) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
.tmcc-tile{display:flex;align-items:center;gap:14px;width:100%;min-height:64px;padding:12px 16px;box-sizing:border-box;border-radius:12px;background:var(--card-background-color);color:var(--primary-text-color);cursor:pointer;transition:background .15s}
.tmcc-tile:hover{background:var(--secondary-background-color)}
.tmcc-tile-ic{width:40px;height:40px;flex:0 0 40px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:var(--primary-color);background:rgba(var(--primary-color-rgb,33,150,243),.12)}
.tmcc-tile-ic svg{width:22px;height:22px;flex:none}
.tmcc-tile-bd{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.tmcc-tile-name{font-size:13px;font-weight:500;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tmcc-tile-state{font-size:11px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--secondary-text-color)}

.tmcc-overlay{position:fixed;left:0;top:0;right:0;bottom:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.5);backdrop-filter:blur(3px);font-family:inherit}
.tmcc-panel{width:min(480px,100%);max-height:90vh;overflow:auto;background:var(--card-background-color);color:var(--primary-text-color);border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.35);display:flex;flex-direction:column;box-sizing:border-box}
.tmcc-hd{display:flex;align-items:center;gap:10px;padding:18px 20px;border-bottom:1px solid var(--divider-color)}
.tmcc-hd-t{flex:1;font-size:16px;font-weight:600}
.tmcc-x{width:28px;height:28px;display:grid;place-items:center;cursor:pointer;border:0;border-radius:50%;background:var(--secondary-background-color);color:var(--secondary-text-color);font-size:18px;line-height:1}
.tmcc-bd{padding:18px 20px;display:flex;flex-direction:column;gap:16px}
.tmcc-fld{display:flex;flex-direction:column;gap:7px}
.tmcc-fld>label{font-size:12px;color:var(--secondary-text-color);font-weight:500}
.tmcc-sel{width:100%;height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font:inherit;font-size:14px;box-sizing:border-box}
.tmcc-info{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.tmcc-cell{padding:10px 12px;border-radius:10px;background:var(--secondary-background-color)}
.tmcc-cell-k{font-size:11px;color:var(--secondary-text-color)}
.tmcc-cell-v{font-size:14px;margin-top:3px;line-height:1.4;word-break:break-word}
.tmcc-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px;border-radius:10px;background:var(--secondary-background-color)}
.tmcc-seg-b{padding:8px 4px;border:0;border-radius:7px;background:transparent;color:var(--secondary-text-color);font:inherit;font-size:13px;cursor:pointer;transition:background .15s,color .15s}
.tmcc-seg-b[data-active="1"]{background:var(--primary-color);color:#fff;font-weight:500}
.tmcc-inrow{display:flex;align-items:center;gap:10px}
.tmcc-in{flex:1;height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font:inherit;font-size:14px;box-sizing:border-box;min-width:0}
.tmcc-unit{font-size:13px;color:var(--secondary-text-color);white-space:nowrap}
.tmcc-sum{display:flex;align-items:baseline;justify-content:space-between;padding:14px 16px;border-radius:12px;background:var(--secondary-background-color)}
.tmcc-sum-k{font-size:13px;color:var(--secondary-text-color)}
.tmcc-sum-v{font-size:24px;font-weight:600;color:var(--primary-color)}
.tmcc-ft{display:flex;justify-content:flex-end;gap:10px;padding:14px 20px;border-top:1px solid var(--divider-color)}
.tmcc-act{padding:10px 20px;border-radius:10px;font:inherit;font-size:14px;cursor:pointer;border:1px solid transparent;transition:opacity .15s}
.tmcc-act-ghost{background:transparent;color:var(--primary-text-color);border-color:var(--divider-color)}
.tmcc-act-primary{background:var(--primary-color);color:#fff}
.tmcc-act:disabled{opacity:.5;cursor:default}

.tmcc-ed{padding:2px 0;display:flex;flex-direction:column;gap:14px}
.tmcc-ed-r{display:flex;align-items:center;gap:12px}
.tmcc-ed-r>label{width:112px;flex:none;font-size:13px;color:var(--secondary-text-color)}
.tmcc-ed-r input[type=text],.tmcc-ed-r input[type=number]{flex:1;height:36px;padding:0 10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font:inherit;font-size:13px;box-sizing:border-box;min-width:0}
.tmcc-ed-r input[type=checkbox]{width:18px;height:18px;accent-color:var(--primary-color);cursor:pointer}
@media (max-width:600px){
  .tmcc-overlay{align-items:flex-end;padding:0}
  .tmcc-panel{width:100%;max-height:88vh;border-radius:18px 18px 0 0}
  .tmcc-bd{padding:16px}
}`;
  document.head.appendChild(style);
}

class TeslaMateChargeCostCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...(config || {}) };
    ensureStyle();
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
  }

  _emit(patch) {
    const config = { ...(this._config || {}), ...patch };
    this._config = config;
    // 新旧 HA 监听的事件名不同，两个都发以确保保存生效
    this.dispatchEvent(new CustomEvent("config-changed", {
      detail: { config }, bubbles: true, composed: true,
    }));
    this.dispatchEvent(new CustomEvent("config-value-changed", {
      detail: { config }, bubbles: true, composed: true,
    }));
  }

  _render() {
    const c = this._config || {};
    this.innerHTML = `
      <div class="tmcc-ed">
        <div class="tmcc-ed-r">
          <label>标题</label>
          <input class="e-title" type="text" value="${esc(c.title || "登记充电费用")}">
        </div>
        <div class="tmcc-ed-r">
          <label>最多条数</label>
          <input class="e-limit" type="number" min="1" max="100" value="${Number(c.limit) || 20}">
        </div>
        <div class="tmcc-ed-r">
          <label>仅零费用</label>
          <input class="e-zero" type="checkbox" ${c.only_zero_cost !== false ? "checked" : ""}>
        </div>
        <div class="tmcc-ed-r">
          <label>状态实体</label>
          <input class="e-entity" type="text" value="${esc(c.entity || "")}" placeholder="可选，如 sensor.xxx">
        </div>
        <div class="tmcc-ed-r">
          <label>副标题</label>
          <input class="e-sub" type="text" value="${esc(c.subtitle || "")}" placeholder="可选，默认显示状态实体值">
        </div>
      </div>`;
    const title = this.querySelector(".e-title");
    const limit = this.querySelector(".e-limit");
    const zero = this.querySelector(".e-zero");
    const entity = this.querySelector(".e-entity");
    const sub = this.querySelector(".e-sub");
    if (title) title.addEventListener("input", (e) => this._emit({ title: e.target.value }));
    if (limit) limit.addEventListener("change", (e) => this._emit({ limit: Number(e.target.value) || 20 }));
    if (zero) zero.addEventListener("change", (e) => this._emit({ only_zero_cost: e.target.checked }));
    if (entity) entity.addEventListener("input", (e) => this._emit({ entity: e.target.value.trim() }));
    if (sub) sub.addEventListener("input", (e) => this._emit({ subtitle: e.target.value }));
  }
}

class TeslaMateChargeCostCard extends HTMLElement {
  constructor() {
    super();
    this._config = {};
    this._hass = null;
    this._dialog = null;
    this._rendered = false;
  }

  static getConfigElement() {
    return document.createElement(EDITOR_TAG);
  }

  static getStubConfig() {
    return { title: "登记充电费用", limit: 20, only_zero_cost: true };
  }

  connectedCallback() {
    ensureStyle();
    this.render();
  }

  setConfig(config) {
    this._config = config || {};
    this.render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._rendered) {
      this.render();
    } else {
      this._updateState();
    }
  }

  getCardSize() {
    return 1;
  }

  gridOptions() {
    return { rows: 1, columns: 2 };
  }

  render() {
    if (!this.isConnected) return;
    this._rendered = true;
    const label = this._config.title || "登记充电费用";
    this.innerHTML = `
      <div class="tmcc-tile" role="button" tabindex="0">
        <div class="tmcc-tile-ic">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>
        </div>
        <div class="tmcc-tile-bd">
          <div class="tmcc-tile-name">${esc(label)}</div>
          <div class="tmcc-tile-state"></div>
        </div>
      </div>`;
    const tile = this.querySelector(".tmcc-tile");
    if (tile) {
      tile.addEventListener("click", () => this.open());
      tile.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.open(); }
      });
    }
    this._updateState();
  }

  _updateState() {
    const el = this.querySelector(".tmcc-tile-state");
    if (!el) return;
    if (this._config.subtitle) {
      el.textContent = this._config.subtitle;
      return;
    }
    const entityId = this._config.entity;
    if (entityId && this._hass && this._hass.states && this._hass.states[entityId]) {
      const st = this._hass.states[entityId];
      const unit = st.attributes && st.attributes.unit_of_measurement
        ? " " + st.attributes.unit_of_measurement : "";
      el.textContent = st.state + unit;
    } else {
      el.textContent = "点击登记充电费用";
    }
  }

  async open() {
    if (!this._hass) {
      alert("Home Assistant 尚未就绪");
      return;
    }
    let charges = [];
    try {
      const resp = await this._hass.callWS({
        type: "teslamate_charge_cost/charges",
        limit: Number(this._config.limit) || 20,
        only_zero_cost: this._config.only_zero_cost !== false,
      });
      charges = (resp && resp.charges) || (resp && resp.result && resp.result.charges) || [];
    } catch (err) {
      alert("读取充电记录失败：" + (err && err.message ? err.message : err));
      return;
    }
    if (!Array.isArray(charges) || !charges.length) {
      alert("没有符合条件的充电记录");
      return;
    }
    this.showDialog(charges);
  }

  showDialog(charges) {
    this.closeDialog();
    ensureStyle();
    const overlay = document.createElement("div");
    overlay.className = "tmcc-overlay";
    overlay.innerHTML = `
      <div class="tmcc-panel">
        <div class="tmcc-hd">
          <span class="tmcc-hd-t">充电费用登记</span>
          <button class="tmcc-x" aria-label="关闭">×</button>
        </div>
        <div class="tmcc-bd">
          <div class="tmcc-fld">
            <label>充电记录</label>
            <select class="tmcc-sel"></select>
          </div>
          <div class="tmcc-info"></div>
          <div class="tmcc-fld">
            <label>计价方式</label>
            <div class="tmcc-seg">
              <button class="tmcc-seg-b" data-mode="total" data-active="1">总共</button>
              <button class="tmcc-seg-b" data-mode="per_kwh">每度电</button>
              <button class="tmcc-seg-b" data-mode="per_minute">每分钟</button>
            </div>
          </div>
          <div class="tmcc-fld">
            <label class="tmcc-price-lab">总金额</label>
            <div class="tmcc-inrow">
              <input class="tmcc-in" type="number" min="0" step="0.01" value="0">
              <span class="tmcc-unit">元</span>
            </div>
          </div>
          <div class="tmcc-sum">
            <span class="tmcc-sum-k">预计写入</span>
            <span class="tmcc-sum-v">¥0.00</span>
          </div>
        </div>
        <div class="tmcc-ft">
          <button class="tmcc-act tmcc-act-ghost tmcc-cancel">取消</button>
          <button class="tmcc-act tmcc-act-primary tmcc-save">保存并写入</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    this._dialog = overlay;

    const select = overlay.querySelector(".tmcc-sel");
    charges.forEach((c, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `#${c.charge_id} · ${shortDate(c.start_date)} · ${c.address || "未知地点"}`;
      select.appendChild(option);
    });

    const input = overlay.querySelector(".tmcc-in");
    const unit = overlay.querySelector(".tmcc-unit");
    const priceLab = overlay.querySelector(".tmcc-price-lab");
    const amount = overlay.querySelector(".tmcc-sum-v");
    const info = overlay.querySelector(".tmcc-info");
    let mode = "total";

    // 切换记录/模式时重置输入：总共模式显示该记录已有费用（无则 0），单价模式给默认值
    const resetInput = () => {
      const c = charges[Number(select.value) || 0];
      if (!c) return;
      if (mode === "total") {
        input.value = c.cost ? String(c.cost) : "0";
      } else {
        input.value = "1.20";
      }
    };

    const update = () => {
      const c = charges[Number(select.value) || 0];
      if (!c) return;
      const value = Number(input.value) || 0;
      const base = Math.max(Number(c.energy_used) || 0, Number(c.energy_added) || 0);
      const total = mode === "total" ? value : mode === "per_kwh" ? value * base : value * (Number(c.duration_min) || 0);
      amount.textContent = "¥" + total.toFixed(2);
      unit.textContent = mode === "total" ? "元" : mode === "per_kwh" ? "元/度" : "元/分钟";
      priceLab.textContent = mode === "total" ? "总金额" : "单价";

      const cells = [];
      const cell = (k, v) => `<div class="tmcc-cell"><div class="tmcc-cell-k">${k}</div><div class="tmcc-cell-v">${v}</div></div>`;
      cells.push(cell("时间", `${esc(shortDate(c.start_date))} – ${esc(shortDate(c.end_date))}`));
      cells.push(cell("时长", `${esc(c.duration_min)} 分钟`));
      if (c.address) cells.push(cell("地点", esc(c.address)));
      if (c.soc_start !== null && c.soc_start !== undefined) cells.push(cell("SOC", `${esc(c.soc_start)}% → ${esc(c.soc_end)}%`));
      if (c.energy_added !== null && c.energy_added !== undefined) cells.push(cell("充入", `${esc(c.energy_added)} kWh`));
      if (c.energy_used !== null && c.energy_used !== undefined) cells.push(cell("用能", `${esc(c.energy_used)} kWh`));
      info.innerHTML = cells.join("");
    };

    select.addEventListener("change", () => { resetInput(); update(); });
    input.addEventListener("input", update);
    overlay.querySelectorAll(".tmcc-seg-b").forEach((btn) => {
      btn.addEventListener("click", () => {
        mode = btn.dataset.mode;
        overlay.querySelectorAll(".tmcc-seg-b").forEach((b) => b.removeAttribute("data-active"));
        btn.setAttribute("data-active", "1");
        resetInput();
        update();
      });
    });
    overlay.querySelector(".tmcc-x").addEventListener("click", () => this.closeDialog());
    overlay.querySelector(".tmcc-cancel").addEventListener("click", () => this.closeDialog());
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) this.closeDialog();
    });
    overlay.querySelector(".tmcc-save").addEventListener("click", async () => {
      const c = charges[Number(select.value) || 0];
      const btn = overlay.querySelector(".tmcc-save");
      btn.disabled = true;
      try {
        await this._hass.callService("teslamate_charge_cost", "set_cost", {
          charge_id: c.charge_id,
          mode,
          value: Number(input.value) || 0,
        });
        this.closeDialog();
      } catch (err) {
        alert("写入失败：" + (err && err.message ? err.message : err));
        btn.disabled = false;
      }
    });
    resetInput();
    update();
  }

  closeDialog() {
    if (this._dialog && this._dialog.parentNode) this._dialog.parentNode.removeChild(this._dialog);
    this._dialog = null;
  }
}

if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, TeslaMateChargeCostCardEditor);
if (!customElements.get(TAG)) customElements.define(TAG, TeslaMateChargeCostCard);
