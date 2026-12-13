const TAG = "teslamate-charge-cost-card";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

function money(value) {
  return "¥" + Number(value || 0).toFixed(2);
}

function shortDate(value) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  return `${d.getMonth() + 1}-${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function energyText(value) {
  return value === null || value === undefined ? "-" : esc(value) + " kWh";
}

function socText(start, end) {
  return start === null || start === undefined ? "-" : `${esc(start)}% → ${esc(end)}%`;
}

class TeslaMateChargeCostCard extends HTMLElement {
  constructor() {
    super();
    this._config = {};
    this._hass = null;
    this._dialog = null;
  }

  static getConfig() {
    const labels = {
      title: "标题",
      limit: "最多显示条数",
      only_zero_cost: "只显示零费用记录",
    };
    return {
      schema: [
        { name: "title", selector: { text: {} } },
        {
          name: "limit",
          selector: { number: { min: 1, max: 100, mode: "box" } },
        },
        { name: "only_zero_cost", selector: { boolean: {} } },
      ],
      computeLabel: (schema) => labels[schema.name] || schema.name,
      computeHelper: (schema) => {
        if (schema.name === "limit") return "默认 20 条";
        if (schema.name === "only_zero_cost") return "关闭后显示所有充电记录";
        return undefined;
      },
    };
  }

  connectedCallback() {
    this.render();
    this._status(this._hass ? "就绪" : "等待 Home Assistant");
  }

  setConfig(config) {
    this._config = config || {};
    this.render();
  }

  set hass(hass) {
    this._hass = hass;
    this.render();
    this._status(hass ? "就绪" : "等待 Home Assistant");
  }

  _status(text) {
    const el = this.querySelector(".tmcc-status");
    if (el) el.textContent = text;
  }

  getCardSize() {
    return 1;
  }

  render() {
    if (!this.isConnected) return;
    const label = this._config.title || "登记充电费用";
    this.innerHTML = `
      <style>
        .tmcc-btn{display:flex;align-items:center;gap:10px;width:100%;cursor:pointer;
          border:1px solid var(--divider-color,#444);border-radius:12px;padding:14px 16px;
          background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color,#fff);
          font:inherit;font-size:14px;text-align:left}
        .tmcc-dot{width:9px;height:9px;border-radius:50%;background:var(--state-active-color,#4caf50);flex:none}
        .tmcc-status{font-size:12px;opacity:.65;margin-top:6px}
      </style>
      <button class="tmcc-btn" type="button">
        <span class="tmcc-dot"></span><span>${esc(label)}</span>
      </button>
      <div class="tmcc-status"></div>`;
    this.querySelector("button").addEventListener("click", () => this.open());
  }

  async open() {
    if (!this._hass) {
      this._status("等待 Home Assistant");
      return;
    }
    this._status("读取中…");
    let charges = [];
    try {
      const result = await this._hass.callWS({
        type: "teslamate_charge_cost/charges",
        limit: this._config.limit || 20,
        only_zero_cost: this._config.only_zero_cost !== false,
      });
      charges = result.charges || [];
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      this._status("读取失败：" + message);
      console.error("TeslaMate charge cost card: callWS failed", err);
      return;
    }
    if (!charges.length) {
      this._status("没有符合条件的充电记录");
      return;
    }
    this._status("就绪");
    this.showDialog(charges);
  }

  showDialog(charges) {
    this.closeDialog();
    const overlay = document.createElement("div");
    overlay.className = "tmcc-overlay";
    overlay.innerHTML = `
      <style>
        .tmcc-overlay{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;
          background:rgba(0,0,0,.45);padding:20px;font-family:inherit}
        .tmcc-panel{width:min(560px,100%);max-height:90vh;overflow:auto;background:var(--card-background-color,#1c1c1c);
          color:var(--primary-text-color,#fff);border:1px solid var(--divider-color,#444);border-radius:16px;padding:20px}
        .tmcc-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}
        .tmcc-title{font-size:16px;font-weight:500}
        .tmcc-close{cursor:pointer;background:none;border:0;color:inherit;font-size:22px;line-height:1;padding:0 4px}
        .tmcc-select{width:100%;padding:10px;border-radius:8px;border:1px solid var(--divider-color,#444);
          background:var(--secondary-background-color,#262626);color:inherit;font:inherit}
        .tmcc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:14px 0}
        .tmcc-kv{background:var(--secondary-background-color,#262626);border-radius:8px;padding:9px 10px}
        .tmcc-lab{font-size:12px;opacity:.65;margin:0}
        .tmcc-val{font-size:13px;margin:3px 0 0;word-break:break-all}
        .tmcc-modes{display:flex;gap:8px;margin:0 0 10px;flex-wrap:wrap}
        .tmcc-mode{cursor:pointer;padding:7px 12px;border-radius:8px;border:1px solid var(--divider-color,#444);
          background:none;color:inherit;font:inherit;font-size:13px}
        .tmcc-mode[data-active="1"]{background:var(--state-active-color,#4caf50);color:#fff;border-color:transparent}
        .tmcc-inputrow{display:flex;align-items:center;gap:10px}
        .tmcc-input{flex:1;padding:10px;border-radius:8px;border:1px solid var(--divider-color,#444);
          background:var(--secondary-background-color,#262626);color:inherit;font:inherit}
        .tmcc-unit{font-size:12px;opacity:.65}
        .tmcc-preview{margin-top:12px;padding:12px;border-radius:8px;background:var(--secondary-background-color,#262626)}
        .tmcc-amount{font-size:20px;font-weight:500;margin:4px 0 0}
        .tmcc-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
        .tmcc-save{cursor:pointer;border:0;border-radius:8px;padding:10px 18px;background:var(--state-active-color,#4caf50);color:#fff;font:inherit}
        @media (max-width:600px){
          .tmcc-overlay{align-items:flex-end;padding:0}
          .tmcc-panel{width:100%;max-height:88vh;border-radius:16px 16px 0 0;padding:18px}
        }
      </style>
      <div class="tmcc-panel">
        <div class="tmcc-head">
          <div class="tmcc-title">充电费用登记</div>
          <button class="tmcc-close" aria-label="关闭">×</button>
        </div>
        <select class="tmcc-select"></select>
        <div class="tmcc-grid"></div>
        <div class="tmcc-modes">
          <button class="tmcc-mode" data-mode="total">总共</button>
          <button class="tmcc-mode" data-mode="per_kwh" data-active="1">每度电</button>
          <button class="tmcc-mode" data-mode="per_minute">每分钟</button>
        </div>
        <div class="tmcc-inputrow">
          <input class="tmcc-input" type="number" min="0" step="0.01" value="1.20">
          <span class="tmcc-unit">元/度</span>
        </div>
        <div class="tmcc-preview">
          <p class="tmcc-lab">预计写入金额</p>
          <p class="tmcc-amount">¥0.00</p>
        </div>
        <div class="tmcc-actions">
          <button class="tmcc-mode tmcc-cancel">取消</button>
          <button class="tmcc-save">保存并写入</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    this._dialog = overlay;

    const select = overlay.querySelector(".tmcc-select");
    charges.forEach((c, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `#${c.charge_id} · ${shortDate(c.start_date)} · ${c.address || "未知地点"}`;
      select.appendChild(option);
    });

    const input = overlay.querySelector(".tmcc-input");
    const unit = overlay.querySelector(".tmcc-unit");
    const amount = overlay.querySelector(".tmcc-amount");
    const grid = overlay.querySelector(".tmcc-grid");
    let mode = "per_kwh";

    const update = () => {
      const c = charges[Number(select.value) || 0];
      const value = Number(input.value) || 0;
      const base = Math.max(c.energy_used || 0, c.energy_added || 0);
      const total = mode === "total" ? value : mode === "per_kwh" ? value * base : value * (c.duration_min || 0);
      amount.textContent = money(total);
      unit.textContent = mode === "total" ? "元" : mode === "per_kwh" ? "元/度" : "元/分钟";
      grid.innerHTML = `
        <div class="tmcc-kv"><p class="tmcc-lab">时间</p><p class="tmcc-val">${esc(shortDate(c.start_date))} – ${esc(shortDate(c.end_date))}</p></div>
        <div class="tmcc-kv"><p class="tmcc-lab">时长</p><p class="tmcc-val">${esc(c.duration_min)} 分钟</p></div>
        <div class="tmcc-kv"><p class="tmcc-lab">地点</p><p class="tmcc-val">${esc(c.address || "-")}</p></div>
        <div class="tmcc-kv"><p class="tmcc-lab">SOC</p><p class="tmcc-val">${socText(c.soc_start, c.soc_end)}</p></div>
        <div class="tmcc-kv"><p class="tmcc-lab">充入</p><p class="tmcc-val">${energyText(c.energy_added)}</p></div>
        <div class="tmcc-kv"><p class="tmcc-lab">用能</p><p class="tmcc-val">${esc(c.energy_used)} kWh</p></div>`;
    };

    select.addEventListener("change", update);
    input.addEventListener("input", update);
    overlay.querySelectorAll(".tmcc-mode[data-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        mode = btn.dataset.mode;
        overlay.querySelectorAll(".tmcc-mode[data-mode]").forEach((b) => b.removeAttribute("data-active"));
        btn.setAttribute("data-active", "1");
        update();
      });
    });
    overlay.querySelector(".tmcc-close").addEventListener("click", () => this.closeDialog());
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
        alert("写入失败：" + (err.message || err));
        btn.disabled = false;
      }
    });
    update();
  }

  closeDialog() {
    if (this._dialog && this._dialog.parentNode) this._dialog.parentNode.removeChild(this._dialog);
    this._dialog = null;
  }
}

if (!customElements.get(TAG)) {
  customElements.define(TAG, TeslaMateChargeCostCard);
}
