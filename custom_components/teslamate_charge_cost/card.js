const TAG = "teslamate-charge-cost-card";
const EDITOR_TAG = "teslamate-charge-cost-card-editor";
const STYLE_ID = "tmcc-global-style";
const CARD_JS_VERSION = "2.5.8";
const DEFAULT_ICON = "mdi:currency-cny";
console.info("[tmcc] teslamate-charge-cost-card.js v" + CARD_JS_VERSION + " loaded");

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);
}

// 金额输入只允许数字和一个小数点，最多两位小数；同时拦截负号、指数等非法字符
function sanitizeAmount(value) {
  let s = String(value ?? "").replace(/[^\d.]/g, "");
  const dot = s.indexOf(".");
  if (dot >= 0) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "");
  const parts = s.split(".");
  if (parts.length > 1) parts[1] = parts[1].slice(0, 2);
  return parts.join(".");
}

// 图标：mdi:xxx 走 ha-icon；普通文本（如默认 ￥）按文本渲染；测试页无 HA 时回退内联文本/闪电
function iconMarkup(name, slotted) {
  const icon = name || DEFAULT_ICON;
  const isMdi = /^mdi:/i.test(icon);
  const textMarkup = `<span class="tmcc-icon-text">${esc(icon)}</span>`;
  if (!isMdi) return slotted ? `<span slot="icon">${textMarkup}</span>` : textMarkup;
  if (customElements.get("ha-icon")) {
    return slotted
      ? `<ha-icon slot="icon" icon="${esc(icon)}"></ha-icon>`
      : `<ha-icon icon="${esc(icon)}"></ha-icon>`;
  }
  const svg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>`;
  return slotted ? `<span slot="icon">${svg}</span>` : svg;
}

// 直接取 ISO 字符串里的日期/时间，避免用浏览器本地时区解析导致跨天误判
function fmtDay(value) {
  if (!value) return "-";
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${Number(m[1])}年${Number(m[2])}月${Number(m[3])}日`;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

function fmtTime(value) {
  if (!value) return "-";
  const m = String(value).match(/T(\d{2}):(\d{2})/);
  if (m) return `${m[1]}:${m[2]}`;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fmtTimeSec(value) {
  if (!value) return "-";
  const m = String(value).match(/T(\d{2}):(\d{2}):(\d{2})/);
  if (m) return `${m[1]}:${m[2]}:${m[3]}`;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return fmtTime(value);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

// ===== 地图辅助：WGS-84 → GCJ-02 转换、地图脚本懒加载、主题检测 =====
const GCJ_PI = Math.PI, GCJ_A = 6378245.0, GCJ_EE = 0.00669342162296594323;
function _gcjOut(lng, lat) { return !(lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55); }
function _gcjLat(x, y) {
  let r = -100 + 2*x + 3*y + 0.2*y*y + 0.1*x*y + 0.2*Math.sqrt(Math.abs(x));
  r += (20*Math.sin(6*x*GCJ_PI) + 20*Math.sin(2*x*GCJ_PI)) * 2/3;
  r += (20*Math.sin(y*GCJ_PI) + 40*Math.sin(y/3*GCJ_PI)) * 2/3;
  r += (160*Math.sin(y/12*GCJ_PI) + 320*Math.sin(y*GCJ_PI/30)) * 2/3;
  return r;
}
function _gcjLng(x, y) {
  let r = 300 + x + 2*y + 0.1*x*x + 0.1*x*y + 0.1*Math.sqrt(Math.abs(x));
  r += (20*Math.sin(6*x*GCJ_PI) + 20*Math.sin(2*x*GCJ_PI)) * 2/3;
  r += (20*Math.sin(x*GCJ_PI) + 40*Math.sin(x/3*GCJ_PI)) * 2/3;
  r += (150*Math.sin(x/12*GCJ_PI) + 300*Math.sin(x/30*GCJ_PI)) * 2/3;
  return r;
}
// WGS-84 -> GCJ-02（高德/国内底图所需坐标系）；境外坐标原样返回
function wgs84ToGcj02(lng, lat) {
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || _gcjOut(lng, lat)) return [lng, lat];
  let dLat = _gcjLat(lng - 105, lat - 35), dLng = _gcjLng(lng - 105, lat - 35);
  const radLat = lat / 180 * GCJ_PI;
  let magic = Math.sin(radLat); magic = 1 - GCJ_EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180) / ((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic) * GCJ_PI);
  dLng = (dLng * 180) / (GCJ_A / sqrtMagic * Math.cos(radLat) * GCJ_PI);
  return [lng + dLng, lat + dLat];
}
// HA 是否深色主题：读 --primary-background-color 亮度，回退 prefers-color-scheme
function tmccIsDark() {
  const lum = (c) => {
    let m = c.match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    if (m) return (Number(m[1])*299 + Number(m[2])*587 + Number(m[3])*114)/1000;
    if (/^#([0-9a-f]{6})$/i.test(c)) {
      const n = parseInt(c.slice(1), 16);
      return (((n>>16)&255)*299 + ((n>>8)&255)*587 + (n&255)*114)/1000;
    }
    return null;
  };
  try {
    // HA 深色主题标记：html/body 上的 data-theme / class
    for (const el of [document.documentElement, document.body]) {
      if (!el) continue;
      const flag = (el.getAttribute && (el.getAttribute("data-theme") || "")) + " " + (el.className || "");
      if (/dark/i.test(flag)) return true;
    }
    // 主题变量可能在 html、body 或任一处；读背景色亮度
    for (const el of [document.body, document.documentElement]) {
      if (!el) continue;
      const cs = getComputedStyle(el);
      const c = cs.getPropertyValue("--primary-background-color").trim()
        || cs.getPropertyValue("--card-background-color").trim()
        || cs.backgroundColor || "";
      const l = lum(c);
      if (l !== null) return l < 128;
    }
  } catch (e) { /* ignore */ }
  try { return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches; } catch (e) { return false; }
}
const _tmccScripts = {};
function loadScriptOnce(key, src, attr) {
  if (_tmccScripts[key]) return _tmccScripts[key];
  _tmccScripts[key] = new Promise((resolve, reject) => {
    if (attr && attr.check && attr.check()) { resolve(); return; }
    const old = document.querySelector(`script[data-tmcc="${key}"]`);
    if (old) { resolve(); return; }
    const s = document.createElement("script");
    s.src = src; s.async = true; s.dataset.tmcc = key;
    s.onload = () => resolve();
    s.onerror = () => { delete _tmccScripts[key]; reject(new Error("脚本加载失败: " + src)); };
    document.head.appendChild(s);
  });
  return _tmccScripts[key];
}
function loadAMap(jsKey, securityCode) {
  if (typeof window.AMap !== "undefined" && window.AMap.Map) return Promise.resolve();
  if (securityCode) window._AMapSecurityConfig = { securityJsCode: securityCode };
  return loadScriptOnce("amap", `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(jsKey||"")}`, {
    check: () => typeof window.AMap !== "undefined" && window.AMap.Map
  });
}
// 车辆定位标记 HTML：蓝色圆形车图标 + 下方地点小字
function tmccCarMarkerHtml(label, dateText) {
  const car = '<svg viewBox="0 0 24 24"><path d="M5 11l1.4-4.2A2 2 0 0 1 8.3 5.5h7.4a2 2 0 0 1 1.9 1.3L19 11h.5a1.5 1.5 0 0 1 1.5 1.5V17a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H6v1a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-4.5A1.5 1.5 0 0 1 4.5 11H5zm1.7-.5h10.6l-1.1-3.2a.7.7 0 0 0-.7-.5H8.5a.7.7 0 0 0-.7.5L6.7 10.5zM7 14a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm10 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z"/></svg>';
  const text = label ? `<div class="tmcc-car-label">${esc(label)}</div>` : "";
  const time = dateText ? `<div class="tmcc-car-time">${esc(dateText)}</div>` : "";
  const info = (text || time) ? `<div class="tmcc-car-info">${text}${time}</div>` : "";
  return `<div class="tmcc-car-marker"><div class="tmcc-car-dot">${car}</div><div class="tmcc-car-stem"></div><div class="tmcc-car-pin"></div>${info}</div>`;
}

function loadLeaflet() {
  if (typeof window.L !== "undefined" && window.L.map) return Promise.resolve();
  if (!document.querySelector('link[data-tmcc="leaflet-css"]')) {
    const l = document.createElement("link");
    l.rel = "stylesheet"; l.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    l.dataset.tmcc = "leaflet-css"; document.head.appendChild(l);
  }
  return loadScriptOnce("leaflet", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js", {
    check: () => typeof window.L !== "undefined" && window.L.map
  });
}

function fmtDayRange(start, end) {
  const s = fmtDay(start);
  const e = fmtDay(end);
  if (s === e) return s;
  // 跨天：同年只显示月日差异，避免整行过长被截断
  const sm = String(start || "").slice(0, 10);
  const em = String(end || "").slice(0, 10);
  const sameYear = sm.slice(0, 4) === em.slice(0, 4);
  const shortEnd = sameYear ? `${Number(em.slice(5, 7))}月${Number(em.slice(8, 10))}日` : e;
  return `${s} → ${shortEnd}`;
}

function fmtDuration(min) {
  const m = Math.max(0, Number(min) || 0);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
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
.tmcc-tile-ic ha-icon{width:22px;height:22px;--mdc-icon-size:22px;flex:none;display:block}
/* 文本图标（如默认 ￥）：在磁贴圆槽内居中显示 */
.tmcc-tile-ic .tmcc-icon-text{font-size:20px;line-height:1;font-weight:600}
/* 徽章里的文本图标：跟随原生图标尺寸 */
.tmcc-icon-text{display:inline-flex;align-items:center;justify-content:center;line-height:1}
.tmcc-tile-bd{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.tmcc-tile-name{font-size:13px;font-weight:500;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tmcc-tile-state{font-size:11px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--secondary-text-color)}
/* 徽章模式直接复用 HA 原生 <ha-heading-badge>/<ha-badge> 组件，
   字体、颜色、间距、垂直对齐全部由当前 HA 主题决定，不在这里写死任何样式。
   徽章可点击，鼠标悬停显示手形。 */
.tmcc-native-badge{cursor:pointer}

@keyframes tmccFade{from{opacity:0}to{opacity:1}}
@keyframes tmccFadeOut{from{opacity:1}to{opacity:0}}
@keyframes tmccPop{from{opacity:0;transform:translateY(14px) scale(.96)}to{opacity:1;transform:none}}
@keyframes tmccSlide{from{transform:translateY(100%)}to{transform:none}}
.tmcc-overlay{position:fixed;left:0;top:0;right:0;bottom:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(0,0,0,.5);backdrop-filter:blur(3px);font-family:inherit;overscroll-behavior:contain;touch-action:none;animation:tmccFade .18s ease-out;--tmcc-num-font:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display","Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
/* 所有数字改用 app 截图里的圆润等宽字体（tabular figures），仅作用于数字不影响中文/字母 */
.tmcc-panel .tmcc-stat-v,.tmcc-panel .tmcc-stat-sub,.tmcc-panel .tmcc-range-sub,.tmcc-panel .tmcc-soc-top,.tmcc-panel .tmcc-in,.tmcc-panel .tmcc-inunit,.tmcc-panel .tmcc-rec-id,.tmcc-panel .tmcc-rec-t,.tmcc-panel .tmcc-rec-amount,.tmcc-panel .tmcc-chart-info-i,.tmcc-panel .tmcc-chart svg text,.tmcc-panel .tmcc-rec-more{font-family:var(--tmcc-num-font);font-variant-numeric:tabular-nums lining-nums}
.tmcc-overlay.tmcc-closing{animation:tmccFadeOut .15s ease-in forwards}
.tmcc-panel{width:min(500px,100%);max-height:calc(100vh - 24px);background:var(--primary-background-color,#f2f3f5);color:var(--primary-text-color);border-radius:18px;box-shadow:0 12px 40px rgba(0,0,0,.35);display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden;animation:tmccPop .24s cubic-bezier(.2,.85,.25,1);position:relative}
.tmcc-hd{flex:none;display:flex;align-items:center;gap:8px;padding:11px 16px;position:relative;z-index:5}
.tmcc-hd-t{flex:1;font-size:16px;font-weight:600}
.tmcc-x{width:28px;height:28px;display:grid;place-items:center;cursor:pointer;border:0;border-radius:50%;background:rgba(0,0,0,.06);color:var(--secondary-text-color);font-size:18px;line-height:1}
.tmcc-bd{flex:1;min-height:0;overflow-y:auto;scrollbar-width:none;padding:12px 12px 14px;display:flex;flex-direction:column;gap:16px;touch-action:pan-y;overscroll-behavior:contain}
.tmcc-bd::-webkit-scrollbar{width:0;height:0}
/* 加载骨架：预先占据接近最终内容的高度，避免内容填充时卡片高度突变产生跳动。
   skeleton class 加在 overlay（rec 是 panel 子元素、其余在 bd 内，统一用 overlay 选择器） */
.tmcc-overlay.tmcc-skeleton .tmcc-rec{min-height:75px}
.tmcc-overlay.tmcc-skeleton #tmcc-info-card{min-height:216px}
.tmcc-overlay.tmcc-skeleton #tmcc-fee-card{min-height:150px}
.tmcc-card{flex:none;background:var(--card-background-color,#fff);border:1px solid var(--divider-color);border-radius:14px;padding:13px 15px;display:flex;flex-direction:column;gap:12px}
/* 模块标题：图标做左槽位、标题下方通栏横线（参照 TeslaMate app） */
.tmcc-card-t{display:flex;align-items:center;gap:9px;min-height:24px;padding:0 0 9px;font-size:14px;font-weight:600;border-bottom:1px solid var(--divider-color)}
.tmcc-card-t svg{width:23px;height:23px;flex:none;padding:4px;box-sizing:border-box;border-radius:7px;background:rgba(var(--primary-color-rgb,33,150,243),.12);color:var(--primary-color)}
.tmcc-card[hidden]{display:none !important}
/* 图表卡片：标题与图表间距收紧，详情条隐藏时不留空档。禁用长按文本选择/放大镜（触摸长按图表的视觉异常根因） */
#tmcc-chart-card{gap:9px;padding:0;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
/* 卡片自身无 padding：标题/图表各自留边，详情条 100% 通栏到卡片边缘（无负margin，跨端一致） */
#tmcc-chart-card .tmcc-card-t{margin:13px 15px 0}
#tmcc-chart-card .tmcc-chart{margin:0 15px 13px}
.tmcc-info{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px 12px}
/* 参数项作为定位参照，让图标垂直居中于「标题行 + 正文行」整体 */
.tmcc-stat{position:relative;display:flex;flex-direction:column;gap:3px}
.tmcc-stat-k{font-size:11px;color:var(--secondary-text-color);display:flex;align-items:center;min-height:22px;padding-left:32px}
.tmcc-stat-k svg{position:absolute;left:0;top:50%;transform:translateY(-50%);width:24px;height:24px;padding:4px;box-sizing:border-box;border-radius:6px;background:rgba(var(--primary-color-rgb,33,150,243),.10)}
.tmcc-stat-v{font-size:15px;font-weight:600;line-height:1.35;word-break:break-word;padding-left:32px}
.tmcc-stat-v.sm{font-size:13px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tmcc-stat-sub{display:block;font-size:10px;font-weight:400;color:var(--secondary-text-color);line-height:1.3}
.tmcc-range-sub{font-size:11px;font-weight:400;color:var(--secondary-text-color);margin-left:6px}
/* 地点：独占整行并换行完整显示 */
.tmcc-stat.wide{grid-column:1 / -1}
.tmcc-stat.wide .tmcc-stat-v.sm{white-space:normal;overflow:visible;text-overflow:clip;word-break:break-word;line-height:1.4}
.tmcc-bar{height:1px;background:var(--divider-color);margin:0}
/* 图表：电池电量+功率双折线，电池加热以半透明橙线画在 0 刻度；悬浮/长按更新顶部详情条 */
.tmcc-chart{display:flex;flex-direction:column}
.tmcc-chart-plot{position:relative}
.tmcc-chart svg{display:block;width:100%;height:auto;touch-action:pan-y}
/* 详情条：标题与图表之间，参照 TeslaMate app 的时间+色点+数值样式 */
.tmcc-chart-info{display:flex;align-items:center;gap:10px;width:100%;min-height:20px;margin:0;padding:2px 15px;border-radius:0;background:var(--primary-background-color,rgba(0,0,0,.06));box-sizing:border-box;overflow:hidden;visibility:hidden;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.tmcc-chart-info.show{visibility:visible}
/* 图表静态图例：蓝=电量%、绿=功率kW、橙=电池加热 */
.tmcc-chart-legend{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding:4px 0 0;color:var(--secondary-text-color);font-size:11px}
.tmcc-chart-legend span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.tmcc-chart-legend i{width:8px;height:8px;border-radius:50%;flex:none}
.tmcc-chart-info-t{color:var(--secondary-text-color);font-weight:700;font-size:13px;white-space:nowrap}
.tmcc-chart-info-i{display:inline-flex;align-items:center;gap:5px;color:var(--primary-text-color);font-weight:600;font-size:12px;white-space:nowrap;font-variant-numeric:tabular-nums}
.tmcc-chart-info-i i{width:8px;height:8px;border-radius:50%;flex:none}
/* 地图模块：顶部缩略卡片 + 全屏可缩放地图弹窗 */
/* 与其他模块同边框外观：用 inset box-shadow 画边框（不占布局空间），地图天然铺满零间隙，跨端一致 */
.tmcc-map-card{padding:0;border:0;box-shadow:none;background:transparent;overflow:hidden;cursor:pointer;border-radius:14px;position:relative}
.tmcc-map-card:hover{filter:brightness(.97)}
.tmcc-map-card::after{content:"";position:absolute;inset:0;border-radius:14px;box-shadow:inset 0 0 0 1px var(--divider-color);pointer-events:none;z-index:2}
/* thumb 简单铺满卡片；卡片 overflow+圆角裁切，::after 在最上层画边框 */
.tmcc-map-thumb{position:relative;height:200px;width:100%;margin:0;background:transparent;overflow:hidden;border-radius:0}
/* 缩略图不接收指针事件，点击穿透到整张卡片以展开大图；底图铺满到卡片边缘 */
.tmcc-map-thumb-inner,.tmcc-map-thumb .leaflet-container,.tmcc-map-thumb .amap-container{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:0;overflow:hidden}
@media (max-width:600px){
  .tmcc-map-card,.tmcc-map-card::after{border-radius:12px}
}
/* 高德夜间兜底：滤镜直接作用在我自己的地图容器元素上（不用猜高德内部类名），100% 生效。
   车标 marker 用反向滤镜还原，保证图标仍是蓝色。 */
#tmcc-map-thumb.tmcc-amap-night,#tmcc-map-full-body.tmcc-amap-night{filter:invert(1) hue-rotate(180deg) brightness(.88) contrast(.95) saturate(.85)}
#tmcc-map-thumb.tmcc-amap-night .tmcc-car-marker,#tmcc-map-full-body.tmcc-amap-night .tmcc-car-marker{filter:invert(1) hue-rotate(180deg)}
/* 车辆定位标记：车图标 + 下方指示细线 + 地点小字（参照 TeslaMate app）
   容器宽高=图标尺寸(32)，锚点设在细线末端的小圆点处（距容器顶 48px） */
.tmcc-car-marker{position:relative;width:32px;height:32px;overflow:visible}
.tmcc-car-dot{position:absolute;left:0;top:0;width:32px;height:32px;border-radius:50%;background:#1e88e5;border:2px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;box-sizing:border-box}
.tmcc-car-dot svg{width:19px;height:19px;fill:#fff}
/* 定位点下方的细指示线（从图标底部延伸到定位点，共 16px） */
.tmcc-car-stem{position:absolute;left:50%;top:32px;transform:translateX(-50%);width:2px;height:16px;background:#fff;box-shadow:0 0 3px rgba(0,0,0,.7);border-radius:1px}
/* 定位点小圆点：位于容器顶往下 48px，即 marker 锚点 */
.tmcc-car-pin{position:absolute;left:50%;top:48px;transform:translate(-50%,-50%);width:8px;height:8px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px rgba(30,136,229,.95),0 0 6px rgba(0,0,0,.8)}
/* 车标下方的标签容器（地点 + 可选日期时间），绝对定位后内部自然纵向排列 */
.tmcc-car-info{position:absolute;left:50%;top:57px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:3px;width:max-content;max-width:220px}
/* 地点标签：深色磨砂胶囊 + 细描边 + 柔和投影，精致高级 */
.tmcc-car-label{white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis;font-size:10px;line-height:1.4;color:rgba(255,255,255,.96);text-align:center;font-weight:500;letter-spacing:.2px;padding:3px 9px;border-radius:999px;background:rgba(18,22,30,.68);border:1px solid rgba(255,255,255,.16);box-shadow:0 2px 8px rgba(0,0,0,.35);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-sizing:border-box}
/* 展开地图：地点下方的日期时间小字 */
.tmcc-car-time{white-space:nowrap;font-size:10px;line-height:1.3;color:rgba(255,255,255,.9);text-align:center;font-weight:500;letter-spacing:.2px;padding:2px 8px;border-radius:999px;background:rgba(18,22,30,.6);border:1px solid rgba(255,255,255,.12);box-shadow:0 2px 6px rgba(0,0,0,.3);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-sizing:border-box}
/* 地图开启时：地图 → 费用设置 → 充电信息 → 其余 */
.tmcc-bd.map-on > *{order:3}
.tmcc-bd.map-on #tmcc-map-card{order:0}
.tmcc-bd.map-on #tmcc-info-card{order:1}
.tmcc-bd.map-on #tmcc-fee-card{order:2}
/* 缩略图里隐藏底图的矩形版权块与 logo，让底图铺满模块不露方块 */
.tmcc-map-thumb .leaflet-control-attribution,.tmcc-map-thumb .amap-logo,.tmcc-map-thumb .amap-copyright{display:none !important}
.tmcc-map-msg{display:flex;align-items:center;justify-content:center;gap:8px;height:100%;font-size:12px;color:var(--secondary-text-color);text-align:center;padding:12px}
.tmcc-mapdlg{position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;background:var(--card-background-color,#1c1c1c);color:var(--primary-text-color);animation:tmccFade .18s ease-out}
.tmcc-mapdlg-hd{flex:none;display:flex;align-items:center;gap:10px;padding:calc(8px + env(safe-area-inset-top,0px)) 14px 8px}
/* 标题行允许换行以显示长地址 */
.tmcc-mapdlg-hd span{flex:1;min-width:0;font-size:14px;line-height:1.4;white-space:normal;overflow-wrap:anywhere;word-break:break-word}
.tmcc-mapdlg-x{width:34px;height:34px;flex:none;display:grid;place-items:center;border:0;border-radius:50%;background:rgba(127,127,127,.18);color:inherit;font-size:20px;cursor:pointer}
.tmcc-mapdlg-body{flex:1;min-height:0;position:relative}
.tmcc-mapdlg-body .amap-container,.tmcc-mapdlg-body .leaflet-container{width:100%;height:100%}
.tmcc-fld{display:flex;flex-direction:column;gap:7px}
.tmcc-fld>label{font-size:12px;color:var(--secondary-text-color);font-weight:500}
/* 充电记录选择器：固定在弹窗顶部，不随下方内容滚动 */
.tmcc-rec{position:relative;z-index:5;flex:none;margin:0;padding:10px 14px;background:var(--primary-background-color,#f2f3f5);display:flex;flex-direction:column;gap:9px;box-sizing:border-box;transition:box-shadow .18s ease,border-color .18s ease;border-bottom:1px solid transparent}
.tmcc-rec.scrolled{border-bottom-color:var(--divider-color);box-shadow:0 6px 12px -4px rgba(0,0,0,.28)}
.tmcc-rec-hd{cursor:pointer}
.tmcc-rec-cur{display:flex;align-items:center;gap:10px;width:100%;height:54px;padding:8px 10px;border-radius:10px;border:1px solid var(--divider-color);background:var(--card-background-color,#fff);color:var(--primary-text-color);font:inherit;text-align:left;cursor:pointer;box-sizing:border-box;transition:border-color .15s,background .15s}
.tmcc-rec-cur:hover,.tmcc-rec-cur:focus,.tmcc-rec.open .tmcc-rec-cur{border-color:var(--primary-color);outline:none}
.tmcc-rec-cur:active{background:rgba(128,128,128,.16)}
.tmcc-rec-msg{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:54px;padding:8px 10px;border-radius:10px;border:1px solid var(--divider-color);background:var(--card-background-color,#fff);color:var(--secondary-text-color);font:inherit;font-size:13px;text-align:center;box-sizing:border-box}
.tmcc-rec-msg[hidden]{display:none}
.tmcc-rec-msg .tmcc-spin{width:15px;height:15px;border:2px solid var(--divider-color);border-top-color:var(--primary-color);border-radius:50%;animation:tmccSpin .7s linear infinite;flex:none}
/* 整页 loading：覆盖整个弹窗面板的模糊遮罩，加载完成后淡出 */
.tmcc-loadmask{position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:rgba(0,0,0,.28);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);color:var(--primary-text-color);font:inherit;font-size:14px;font-weight:600;border-radius:inherit;opacity:1;transition:opacity .28s ease;pointer-events:auto}
.tmcc-loadmask[hidden]{display:none}
.tmcc-loadmask.fade-out{opacity:0;pointer-events:none}
.tmcc-loadmask .tmcc-spin-lg{width:30px;height:30px;border:3px solid rgba(255,255,255,.35);border-top-color:#fff;border-radius:50%;animation:tmccSpin .7s linear infinite;flex:none}
@keyframes tmccSpin{to{transform:rotate(360deg)}}
.tmcc-rec-id{flex:none;min-width:44px;padding:4px 7px;border-radius:7px;background:rgba(74,163,224,.16);color:var(--primary-color);font-size:12px;font-weight:700;text-align:center}
.tmcc-rec-txt{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.tmcc-rec-t{font-size:13px;font-weight:600;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tmcc-rec-s{font-size:11px;color:var(--secondary-text-color);line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* 选择框高度固定，地址过长单行省略号（不换行，避免撑高） */
.tmcc-rec-cur .tmcc-rec-s{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.tmcc-rec-arrow{flex:none;width:16px;height:16px;color:var(--secondary-text-color);transition:transform .2s}
.tmcc-rec.open .tmcc-rec-arrow{transform:rotate(180deg)}
/* 悬浮下拉面板：脱离文档流，覆盖下方卡片 */
.tmcc-rec-list{position:absolute;top:calc(100% + 4px);left:14px;right:14px;z-index:30;display:flex;flex-direction:column;gap:2px;max-height:min(480px,60vh);overflow-y:auto;border:1px solid var(--divider-color);border-radius:11px;background:var(--card-background-color,#fff);padding:5px;box-shadow:0 12px 32px rgba(0,0,0,.45),0 2px 8px rgba(0,0,0,.2);scrollbar-width:none;animation:tmccPop .16s ease-out}
.tmcc-rec-list[hidden]{display:none}
/* 下拉打开时的模糊遮罩：盖住下方内容，选择器和下拉列表浮在其上 */
.tmcc-rec-mask{display:none;position:absolute;top:0;left:0;right:0;bottom:0;z-index:4;background:rgba(0,0,0,.18);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);border-radius:18px}
.tmcc-rec.open ~ .tmcc-rec-mask{display:block}
.tmcc-rec-list::-webkit-scrollbar{width:0;height:0}
.tmcc-rec-item{display:flex;align-items:center;gap:9px;padding:8px;border-radius:8px;cursor:pointer;transition:background .12s}
.tmcc-rec-item:active{background:rgba(128,128,128,.14)}
/* 仅鼠标设备用 hover；触屏上 :hover 会粘滞导致松手后高亮残留 */
@media (hover:hover){.tmcc-rec-item:hover{background:rgba(128,128,128,.14)}}
.tmcc-rec-item[data-active="1"]{background:rgba(74,163,224,.14)}
.tmcc-rec-item .tmcc-rec-id{min-width:42px}
/* 右侧总金额：垂直居中（父级 align-items:center），不换行 */
.tmcc-rec-amount{flex:none;white-space:nowrap;font-size:12px;font-weight:600;color:var(--primary-color);text-align:right;margin-left:auto}
.tmcc-rec-more{flex:none;text-align:center;font-size:11px;line-height:1.4;color:var(--secondary-text-color);padding:8px 4px 3px;user-select:none}
.tmcc-soc{padding:8px 11px;border-radius:11px;background:var(--secondary-background-color)}
.tmcc-soc:empty{display:none}
.tmcc-soc-top{display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--secondary-text-color);margin-bottom:5px}
.tmcc-soc-top b{font-size:13px;color:var(--primary-text-color);font-weight:600}
.tmcc-soc-track{position:relative;height:6px;border-radius:3px;background:rgba(128,128,128,.28);overflow:hidden}
.tmcc-soc-fill{position:absolute;top:0;bottom:0;border-radius:3px;background:linear-gradient(90deg,#4aa3e0,#57c08a)}
.tmcc-hint{font-size:11px;color:var(--secondary-text-color);margin-top:0}
/* 计价方式：带滑动指示器的分段控件，切换时滑块平滑移动 */
.tmcc-seg{position:relative;display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:4px;border-radius:10px;background:var(--secondary-background-color);overflow:hidden}
.tmcc-seg-ind{position:absolute;z-index:0;top:4px;bottom:4px;left:4px;width:calc((100% - 16px)/3);border-radius:7px;background:var(--primary-color);box-shadow:0 2px 6px rgba(0,0,0,.16);pointer-events:none;transition:transform .3s cubic-bezier(.34,1.2,.64,1)}
.tmcc-seg[data-mode="per_kwh"] .tmcc-seg-ind{transform:translateX(calc(100% + 4px))}
.tmcc-seg[data-mode="per_minute"] .tmcc-seg-ind{transform:translateX(calc(200% + 8px))}
.tmcc-seg.seg-dragging .tmcc-seg-ind{transition:none}
.tmcc-seg{touch-action:pan-y}
.tmcc-seg-b{position:relative;z-index:1;padding:8px 4px;border:0;border-radius:7px;background:transparent;color:var(--secondary-text-color);font:inherit;font-size:13px;cursor:pointer;transition:color .25s ease}
.tmcc-seg-b[data-active="1"]{background:transparent;color:#fff;font-weight:600}
.tmcc-inwrap{position:relative;display:flex;align-items:center}
.tmcc-in{width:100%;height:36px;padding:0 42px 0 11px;border-radius:9px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font:inherit;font-size:14px;box-sizing:border-box;min-width:0}
.tmcc-inunit{position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:12px;color:var(--secondary-text-color);pointer-events:none;white-space:nowrap}
.tmcc-ft{flex:none;display:flex;justify-content:flex-end;gap:10px;padding:10px 14px calc(11px + env(safe-area-inset-bottom,0px));background:var(--primary-background-color,#f2f3f5);border-top:1px solid var(--divider-color);position:sticky;bottom:0;box-sizing:border-box}
.tmcc-act{padding:9px 18px;border-radius:9px;font:inherit;font-size:14px;cursor:pointer;border:1px solid transparent;transition:opacity .15s}
.tmcc-act-ghost{background:transparent;color:var(--primary-text-color);border-color:var(--divider-color)}
.tmcc-act-primary{background:var(--primary-color);color:#fff}
.tmcc-act:disabled{opacity:.45;cursor:not-allowed}

.tmcc-ed{padding:2px 0;display:flex;flex-direction:column;gap:4px}
.tmcc-ed-hd{display:flex;align-items:center;gap:10px;padding:10px 12px;margin-bottom:10px;border-radius:12px;background:rgba(var(--primary-color-rgb,3,169,244),.10)}
.tmcc-ed-hd-ic{width:32px;height:32px;flex:none;display:grid;place-items:center;border-radius:9px;background:var(--primary-color,#03a9f4);color:#fff}
.tmcc-ed-hd-ic svg{width:18px;height:18px}
.tmcc-ed-hd-t{display:flex;flex-direction:column;gap:2px}
.tmcc-ed-hd-t b{font-size:14px;font-weight:600;color:var(--primary-text-color)}
.tmcc-ed-hd-t span{font-size:11px;color:var(--secondary-text-color)}
.tmcc-ed-grp{font-size:11px;font-weight:600;letter-spacing:.04em;color:var(--secondary-text-color);padding:12px 2px 4px;text-transform:uppercase}
.tmcc-ed-r{display:flex;flex-direction:column;gap:5px;padding:8px 2px}
.tmcc-ed-r>label{font-size:12px;font-weight:500;color:var(--primary-text-color)}
.tmcc-ed-r .hint{font-size:11px;color:var(--secondary-text-color);line-height:1.4}
.tmcc-ed-r input[type=text],.tmcc-ed-r input[type=number]{width:100%;height:38px;padding:0 12px;border-radius:9px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font:inherit;font-size:13px;box-sizing:border-box;min-width:0;transition:border-color .15s}
.tmcc-ed-r input[type=text]:focus,.tmcc-ed-r input[type=number]:focus{outline:none;border-color:var(--primary-color,#03a9f4)}
.tmcc-ed-r select{width:100%;height:40px;padding:0 12px;border-radius:9px;border:1px solid var(--divider-color);background:var(--secondary-background-color);color:var(--primary-text-color);font:inherit;font-size:13px;box-sizing:border-box;min-width:0;cursor:pointer;appearance:auto}
.tmcc-ed-r select:focus{outline:none;border-color:var(--primary-color,#03a9f4)}
.tmcc-ed-r input[type=checkbox]{width:18px;height:18px;accent-color:var(--primary-color);cursor:pointer}
.tmcc-ed-check{display:flex;align-items:center;gap:9px;cursor:pointer}
.tmcc-ed-check label{font-size:13px;color:var(--primary-text-color);cursor:pointer}
@media (max-width:600px){
  .tmcc-overlay{align-items:flex-end;padding:0}
  .tmcc-panel{width:100%;height:100vh;height:100dvh;max-height:none;border-radius:18px 18px 0 0;animation:tmccSlide .26s cubic-bezier(.2,.85,.25,1)}
  /* 手机端：内容自然聚拢、上下留白均衡；内容超出时退回顶部对齐并可滚动 */
  .tmcc-hd{padding:calc(8px + env(safe-area-inset-top,0px)) 14px 5px}
  .tmcc-rec{margin:0;padding:8px 14px 10px}
  .tmcc-bd{gap:14px;padding:10px 10px 10px;justify-content:flex-start}
  .tmcc-card{padding:9px 12px;gap:9px;border-radius:12px}
  #tmcc-chart-card .tmcc-card-t{margin:9px 12px 0}
  #tmcc-chart-card .tmcc-chart{margin:0 12px 9px}
  .tmcc-chart-info{padding:2px 12px}
  .tmcc-card-t{font-size:13px}
  .tmcc-info{gap:7px 10px}
  .tmcc-stat-k{font-size:10px}
  .tmcc-stat-v{font-size:14px}
  .tmcc-soc{padding:6px 10px}
  .tmcc-soc-top{margin-bottom:3px}
  .tmcc-fld{gap:4px}
  .tmcc-seg-b{padding:7px 4px;font-size:12px}
  .tmcc-in{height:32px}
  .tmcc-ft{padding:7px 12px calc(8px + env(safe-area-inset-bottom,0px))}
}`;
  document.head.appendChild(style);
}

// HA 把自定义卡片/编辑器渲染在 shadow DOM 中，挂在 document.head 的样式无法穿透。
// 把同一份样式就近复制进元素所在的 shadowRoot，徽章/磁贴/编辑器才能拿到正确样式。
function ensureStyleIn(el) {
  ensureStyle();
  if (!el || typeof el.getRootNode !== "function") return;
  let root;
  try { root = el.getRootNode(); } catch (e) { return; }
  if (!root || root === document || typeof root.getElementById !== "function") return;
  if (root.getElementById(STYLE_ID)) return;
  try {
    const src = document.getElementById(STYLE_ID);
    const s = document.createElement("style");
    s.id = STYLE_ID;
    s.textContent = src ? src.textContent : "";
    root.appendChild(s);
  } catch (e) { /* root 不可写时忽略 */ }
}

class TeslaMateChargeCostCardEditor extends HTMLElement {
  constructor() {
    super();
    this._rendered = false;
  }

  connectedCallback() {
    ensureStyleIn(this);
    if (this._config && !this._rendered) this._render();
  }

  setConfig(config) {
    this._config = { ...(config || {}) };
    ensureStyleIn(this);
    // HA 每次 config-changed 都会回调 setConfig；已渲染时只同步值，
    // 不能重建 DOM，否则手机上每输入一个字输入框失焦、键盘收起。
    if (!this._rendered) this._render();
    else this._syncValues();
  }

  set hass(hass) {
    this._hass = hass;
    // ha-entity-picker 需要 hass 才能加载实体列表
    const ep = this.querySelector && this.querySelector(".e-entity");
    if (ep && ep.tagName && ep.tagName.toLowerCase() === "ha-entity-picker") ep.hass = hass;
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
    const hasIconPicker = !!customElements.get("ha-icon-picker");
    const hasEntityPicker = !!customElements.get("ha-entity-picker");
    this.innerHTML = `
      <div class="tmcc-ed">
        <div class="tmcc-ed-hd">
          <span class="tmcc-ed-hd-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg></span>
          <span class="tmcc-ed-hd-t"><b>充电费用登记</b><span>点击卡片弹出登记窗口，写入 TeslaMate</span></span>
        </div>
        <div class="tmcc-ed-grp">基本</div>
        <div class="tmcc-ed-r">
          <label>名称 / 标题</label>
          <input class="e-title" type="text" value="${esc(c.title !== undefined ? c.title : (c.name !== undefined ? c.name : "登记充电费用"))}">
          <span class="hint">同时写入 name：徽章编辑器会用它显示友好名称；留空即为无标题（不会被默认值覆盖）</span>
        </div>
        <div class="tmcc-ed-r">
          <label>图标</label>
          ${hasIconPicker
            ? `<ha-icon-picker class="e-icon" value="${esc(c.icon || DEFAULT_ICON)}" allow-custom-value></ha-icon-picker>`
            : `<input class="e-icon" type="text" value="${esc(c.icon || DEFAULT_ICON)}" placeholder="${DEFAULT_ICON}">`}
          <span class="hint">HA 图标名（mdi:xxx）或任意字符（如 ￥）；留空默认 ￥</span>
        </div>
        <div class="tmcc-ed-r">
          <div class="tmcc-ed-check">
            <input id="tmcc-ed-zero" class="e-zero" type="checkbox" ${c.only_zero_cost !== false ? "checked" : ""}>
            <label for="tmcc-ed-zero">仅显示零费用记录</label>
          </div>
          <span class="hint">只列出还没登记费用的充电</span>
        </div>
        <div class="tmcc-ed-grp">可选</div>
        <div class="tmcc-ed-r">
          <label>状态实体</label>
          ${hasEntityPicker
            ? `<ha-entity-picker class="e-entity" value="${esc(c.entity || "")}" allow-custom-entity hide-clear-icon></ha-entity-picker>`
            : `<input class="e-entity" type="text" value="${esc(c.entity || "")}" placeholder="可选，如 sensor.xxx">`}
          <span class="hint">磁贴模式下从实体读取状态文字</span>
        </div>
        <div class="tmcc-ed-r">
          <label>副标题</label>
          <input class="e-sub" type="text" value="${esc(c.subtitle || "")}" placeholder="留空则显示状态实体值">
        </div>
        <div class="tmcc-ed-r">
          <label>电池容量</label>
          <input class="e-cap" type="number" min="0.1" step="0.1" value="${Number(c.battery_capacity) || 60}" placeholder="kWh">
          <span class="hint">无 SOC 数据时按此容量估算电量进度</span>
        </div>
        <div class="tmcc-ed-grp">地图（可选）</div>
        <div class="tmcc-ed-r">
          <label>底图服务</label>
          <select class="e-map">
            <option value="none" ${(c.map_provider || "none") === "none" ? "selected" : ""}>关闭</option>
            <option value="amap" ${c.map_provider === "amap" ? "selected" : ""}>高德地图（国内坐标转换）</option>
            <option value="carto" ${c.map_provider === "carto" ? "selected" : ""}>CartoDB（原始坐标）</option>
          </select>
          <span class="hint">在弹窗顶部显示充电位置地图；高德与 CartoDB 均可填对应 Key</span>
        </div>
        <div class="e-amap-wrap" ${c.map_provider === "amap" ? "" : "hidden"}>
          <div class="tmcc-ed-r">
            <label>高德 Web端 Key</label>
            <input class="e-amap-key" type="text" value="${esc(c.amap_key || "")}" placeholder="高德 JS API 的 Key">
            <span class="hint">在高德开放平台申请的「Web端(JS API)」类型 Key</span>
          </div>
          <div class="tmcc-ed-r">
            <label>安全密钥 jsCode</label>
            <input class="e-amap-sec" type="text" value="${esc(c.amap_security || "")}" placeholder="高德 2.0 安全密钥">
            <span class="hint">高德 2.0 必填；与 Key 配套，在高德控制台查看</span>
          </div>
        </div>
        <div class="e-carto-wrap" ${c.map_provider === "carto" ? "" : "hidden"}>
          <div class="tmcc-ed-r">
            <label>CARTO API Key</label>
            <input class="e-carto-key" type="text" value="${esc(c.carto_key || "")}" placeholder="选填">
            <span class="hint">在 carto.com 申请的 Key，明暗底图共用；留空则用免费 CARTO 底图</span>
          </div>
        </div>
      </div>`;
    const title = this.querySelector(".e-title");
    const zero = this.querySelector(".e-zero");
    const entity = this.querySelector(".e-entity");
    const sub = this.querySelector(".e-sub");
    const cap = this.querySelector(".e-cap");
    if (title) title.addEventListener("input", (e) => this._emit({ title: e.target.value, name: e.target.value }));
    const iconEl = this.querySelector(".e-icon");
    if (hasIconPicker && iconEl) {
      iconEl.addEventListener("value-changed", (e) => {
        const v = e.detail && e.detail.value;
        if (v && v !== (this._config.icon || DEFAULT_ICON)) this._emit({ icon: v });
      });
    } else if (iconEl) {
      iconEl.addEventListener("input", (e) => this._emit({ icon: e.target.value.trim() || DEFAULT_ICON }));
    }
    if (zero) zero.addEventListener("change", (e) => this._emit({ only_zero_cost: e.target.checked }));
    if (entity) {
      if (entity.tagName && entity.tagName.toLowerCase() === "ha-entity-picker") {
        entity.addEventListener("value-changed", (e) => {
          const v = e.detail && e.detail.value;
          if (v !== undefined && v !== (this._config.entity || "")) this._emit({ entity: String(v).trim() });
        });
      } else {
        entity.addEventListener("input", (e) => this._emit({ entity: e.target.value.trim() }));
      }
    }
    if (sub) sub.addEventListener("input", (e) => this._emit({ subtitle: e.target.value }));
    if (cap) cap.addEventListener("change", (e) => this._emit({ battery_capacity: Number(e.target.value) || 60 }));
    const mapSel = this.querySelector(".e-map");
    const amapWrap = this.querySelector(".e-amap-wrap");
    const cartoWrap = this.querySelector(".e-carto-wrap");
    const amapKey = this.querySelector(".e-amap-key");
    const amapSec = this.querySelector(".e-amap-sec");
    const cartoKeyEl = this.querySelector(".e-carto-key");
    if (mapSel) mapSel.addEventListener("change", (e) => {
      const v = e.target.value;
      if (amapWrap) amapWrap.hidden = v !== "amap";
      if (cartoWrap) cartoWrap.hidden = v !== "carto";
      this._emit({ map_provider: v });
    });
    if (amapKey) amapKey.addEventListener("input", (e) => this._emit({ amap_key: e.target.value.trim() }));
    if (amapSec) amapSec.addEventListener("input", (e) => this._emit({ amap_security: e.target.value.trim() }));
    if (cartoKeyEl) cartoKeyEl.addEventListener("input", (e) => this._emit({ carto_key: e.target.value.trim() }));
    this._rendered = true;
  }

  // 只同步值，不重建 DOM：保住输入焦点和手机键盘；正在编辑的框绝不回填
  _syncValues() {
    const c = this._config || {};
    const setVal = (sel, val) => {
      const el = this.querySelector(sel);
      if (!el || el.value === val) return;
      const root = typeof el.getRootNode === "function" ? el.getRootNode() : document;
      if (root.activeElement === el) return;
      el.value = val;
    };
    setVal(".e-title", c.title !== undefined ? c.title : (c.name !== undefined ? c.name : "登记充电费用"));
    setVal(".e-icon", c.icon !== undefined ? c.icon : DEFAULT_ICON);
    setVal(".e-entity", c.entity !== undefined ? c.entity : "");
    setVal(".e-sub", c.subtitle !== undefined ? c.subtitle : "");
    setVal(".e-cap", String(Number(c.battery_capacity) || 60));
    const mapSel = this.querySelector(".e-map");
    if (mapSel && mapSel.value !== (c.map_provider || "none")) mapSel.value = c.map_provider || "none";
    const amapWrap = this.querySelector(".e-amap-wrap");
    const cartoWrap = this.querySelector(".e-carto-wrap");
    if (amapWrap) amapWrap.hidden = (c.map_provider || "none") !== "amap";
    if (cartoWrap) cartoWrap.hidden = (c.map_provider || "none") !== "carto";
    setVal(".e-amap-key", c.amap_key || "");
    setVal(".e-amap-sec", c.amap_security || "");
    setVal(".e-carto-key", c.carto_key || "");
    const zero = this.querySelector(".e-zero");
    if (zero) zero.checked = c.only_zero_cost !== false;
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
    return { title: "登记充电费用", name: "充电费用", icon: DEFAULT_ICON, only_zero_cost: true };
  }

  connectedCallback() {
    ensureStyleIn(this);
    this.render();
    // 首次 connectedCallback 时样式刚注入 shadowRoot，重渲染一次确保徽章/磁贴拿到样式
    requestAnimationFrame(() => { if (this.isConnected) this.render(); });
  }

  setConfig(config) {
    this._yamlConfig = { ...(config || {}) };
    this._config = { ...this._yamlConfig };
    this.render();
  }

  // 从集成配置页拉取卡片默认值；卡片 YAML 里写了的字段优先
  async _loadIntegrationConfig() {
    if (!this._hass || !this._hass.callWS) return;
    try {
      const cfg = await this._hass.callWS({ type: "teslamate_charge_cost/config" });
      if (!cfg || typeof cfg !== "object") return;
      // 集成侧的空值不覆盖 YAML；YAML 显式写的值（含空字符串）始终优先
      const defaults = {};
      Object.keys(cfg).forEach((k) => {
        const v = cfg[k];
        if (v !== null && v !== undefined && v !== "") defaults[k] = v;
      });
      this._config = { ...defaults, ...(this._yamlConfig || {}) };
      this.render();
    } catch (e) { /* 集成未加载或旧版本不支持时静默忽略，沿用 YAML 配置 */ }
  }

  set hass(hass) {
    this._hass = hass;
    if (hass && !this._configLoaded) {
      this._configLoaded = true;
      this._loadIntegrationConfig();
    }
    // HA 主题切换时同步全屏地图昼夜（hass.themes.darkMode 是权威来源）
    if (hass && hass.themes && typeof hass.themes.darkMode === "boolean") {
      if (this._lastDarkMode !== undefined && this._lastDarkMode !== hass.themes.darkMode) {
        if (this._mapThemeSync) { try { this._mapThemeSync(hass.themes.darkMode); } catch (e) { /* ignore */ } }
        if (this._thumbThemeSync) { try { this._thumbThemeSync(hass.themes.darkMode); } catch (e) { /* ignore */ } }
      }
      this._lastDarkMode = hass.themes.darkMode;
    }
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

  _badgeKind() {
    // 徽章容器（light DOM）：旧版顶栏 <hui-badge>、新版标头 <hui-heading-badge>
    // 沿父链向上找，兼容中间包装层；返回要复用的 HA 原生组件标签
    let el = this.parentElement;
    let depth = 0;
    while (el && depth < 4) {
      const tag = el.tagName;
      if (tag === "HUI-HEADING-BADGE" || tag === "HA-HEADING-BADGE") return "heading";
      if (tag === "HUI-BADGE" || tag === "HA-BADGE") return "classic";
      if (el.classList && el.classList.contains("heading-badge")) return "heading";
      if (el.classList && el.classList.contains("badge")) return "classic";
      el = el.parentElement;
      depth++;
    }
    return null;
  }

  _isBadge() {
    return !!this._badgeKind();
  }

  render() {
    if (!this.isConnected) return;
    this._rendered = true;
    const label = this._config.title || this._config.name || "登记充电费用";
    const badgeKind = this._badgeKind();
    if (badgeKind) {
      // 直接用 HA 原生徽章组件渲染：不写死任何样式，垂直对齐/字号/颜色随主题自动
      const nativeTag = badgeKind === "heading" ? "ha-heading-badge" : "ha-badge";
      this.innerHTML = `
        <${nativeTag} class="tmcc-native-badge" title="${esc(label)}">
          ${iconMarkup(this._config.icon, true)}
          <span class="tmcc-badge-state"></span>
        </${nativeTag}>`;
    } else {
      this.innerHTML = `
        <div class="tmcc-tile" role="button" tabindex="0">
          <div class="tmcc-tile-ic">
            ${iconMarkup(this._config.icon, false)}
          </div>
          <div class="tmcc-tile-bd">
            <div class="tmcc-tile-name">${esc(label)}</div>
            <div class="tmcc-tile-state"></div>
          </div>
        </div>`;
    }
    const clickable = this.querySelector(".tmcc-tile, .tmcc-native-badge");
    if (clickable) {
      clickable.addEventListener("click", () => this.open());
      clickable.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.open(); }
      });
    }
    this._updateState();
  }

  _updateState() {
    const isBadge = this._isBadge();
    const el = this.querySelector(isBadge ? ".tmcc-badge-state" : ".tmcc-tile-state");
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
      // 徽章空间有限，显示简短标题；卡片显示引导文案
      el.textContent = isBadge ? (this._config.title || this._config.name || "充电费用") : "点击登记充电费用";
    }
  }

  async open() {
    if (!this._hass) {
      alert("Home Assistant 尚未就绪");
      return;
    }
    const pageSize = 20;
    // 直接弹出窗口：窗体大小在 showDialog 里按配置预设（含地图占位），不加载地图脚本；
    // 显示后再异步拉取记录，地图脚本在填充内容时才加载
    this.showDialog([], {
      pageSize,
      total: 0,
      onlyZeroCost: this._config.only_zero_cost !== false,
      lazyLoad: true,
    });
    const fill = this._dialogFill;
    try {
      const resp = await this._hass.callWS({
        type: "teslamate_charge_cost/charges",
        limit: pageSize,
        offset: 0,
        only_zero_cost: this._config.only_zero_cost !== false,
      });
      const charges = (resp && resp.charges) || (resp && resp.result && resp.result.charges) || [];
      const total = (resp && resp.total) || (resp && resp.result && resp.result.total) || charges.length;
      if (fill) {
        if (Array.isArray(charges) && charges.length) fill(charges, total);
        else fill([], 0, "没有符合条件的充电记录");
      }
    } catch (err) {
      if (fill) fill([], 0, "读取充电记录失败：" + (err && err.message ? err.message : err));
    }
  }

  showDialog(charges, paging) {
    this.closeDialog();
    ensureStyle();
    // 主题判断：优先读全局 home-assistant.hass（临时卡片不在 HA 卡片树里，set hass 不会更新它）
    const selfHost = this;
    const isDark = () => {
      const root = document.querySelector("home-assistant");
      const gh = root && root.hass;
      if (gh && gh.themes && typeof gh.themes.darkMode === "boolean") return gh.themes.darkMode;
      const h = selfHost._hass;
      if (h && h.themes && typeof h.themes.darkMode === "boolean") return h.themes.darkMode;
      return tmccIsDark();
    };
    const pageSize = (paging && paging.pageSize) || 20;
    let totalCount = (paging && paging.total) || charges.length;
    const onlyZeroCost = !paging || paging.onlyZeroCost !== false;
    const overlay = document.createElement("div");
    overlay.className = "tmcc-overlay";
    overlay.dataset.version = CARD_JS_VERSION;
    overlay.innerHTML = `
      <div class="tmcc-panel">
        <div class="tmcc-hd">
          <span class="tmcc-hd-t">充电费用登记</span>
          <button class="tmcc-x" aria-label="关闭">×</button>
        </div>
        <div class="tmcc-rec">
          <div class="tmcc-rec-cur" role="button" tabindex="0">
            <span class="tmcc-rec-id"></span>
            <div class="tmcc-rec-txt">
              <div class="tmcc-rec-t"></div>
              <div class="tmcc-rec-s"></div>
            </div>
            <svg class="tmcc-rec-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
          </div>
          <div class="tmcc-rec-msg" hidden></div>
          <div class="tmcc-rec-list" hidden></div>
        </div>
        <div class="tmcc-rec-mask" aria-hidden="true"></div>
        <div class="tmcc-bd">
          <div class="tmcc-card tmcc-map-card" id="tmcc-map-card" hidden>
            <div class="tmcc-map-thumb">
              <div class="tmcc-map-thumb-inner" id="tmcc-map-thumb"></div>
            </div>
          </div>
          <div class="tmcc-card" id="tmcc-info-card">
            <div class="tmcc-card-t">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
              <span>充电信息</span>
            </div>
            <div class="tmcc-info" id="tmcc-detail"></div>
            <div class="tmcc-bar"></div>
            <div class="tmcc-soc" id="tmcc-soc"></div>
          </div>

          <div class="tmcc-card" id="tmcc-fee-card">
            <div class="tmcc-card-t">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M15 9.5a3 3 0 0 0-3-1.5c-1.7 0-3 1-3 2.5s1.3 2.5 3 2.5 3 1 3 2.5-1.3 2.5-3 2.5a3 3 0 0 1-3-1.5M12 6v12"/></svg>
              <span>充电费用设置</span>
            </div>
            <div class="tmcc-fld">
              <div class="tmcc-seg" data-mode="total">
                <div class="tmcc-seg-ind"></div>
                <button class="tmcc-seg-b" data-mode="total" data-active="1">总共</button>
                <button class="tmcc-seg-b" data-mode="per_kwh">每度电</button>
                <button class="tmcc-seg-b" data-mode="per_minute">每分钟</button>
              </div>
            </div>
            <div class="tmcc-fld">
              <div class="tmcc-inwrap">
                <input class="tmcc-in" type="text" inputmode="decimal" pattern="[0-9]*[.]?[0-9]*" autocomplete="off" value="0" aria-label="金额">
                <span class="tmcc-inunit"></span>
              </div>
            </div>
          </div>

          <div class="tmcc-card">
            <div class="tmcc-card-t">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
              <span>充电统计</span>
            </div>
            <div class="tmcc-info" id="tmcc-stats"></div>
          </div>

          <div class="tmcc-card" id="tmcc-tech-card" hidden>
            <div class="tmcc-card-t">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/><circle cx="12" cy="12" r="4"/></svg>
              <span>技术详情</span>
            </div>
            <div class="tmcc-info" id="tmcc-tech"></div>
          </div>

          <div class="tmcc-card" id="tmcc-chart-card" hidden>
            <div class="tmcc-card-t">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><polyline points="7 15 12 9 17 12 21 6"/></svg>
              <span>图表</span>
            </div>
            <div class="tmcc-chart-info" id="tmcc-chart-info"></div>
            <div class="tmcc-chart" id="tmcc-chart"></div>
          </div>
        </div>
        <div class="tmcc-ft">
          <button class="tmcc-act tmcc-act-ghost tmcc-cancel">关闭</button>
          <button class="tmcc-act tmcc-act-primary tmcc-save" disabled>保存</button>
        </div>
        <div class="tmcc-loadmask" hidden><span class="tmcc-spin-lg"></span><span>正在加载充电记录…</span></div>
      </div>`;
    document.body.appendChild(overlay);
    this._dialog = overlay;

    // ESC 关闭卡片弹窗；地图弹窗打开时由它自己的 capture 监听优先处理并阻止冒泡
    const onCardEsc = (e) => {
      if (e.key !== "Escape" && e.key !== "Esc") return;
      e.preventDefault();
      this.closeDialog();
    };
    overlay._escHandler = onCardEsc;
    document.addEventListener("keydown", onCardEsc);

    // 锁定背景页面滚动：固定 body 并记录滚动位置，避免 iOS 上 overflow:hidden 导致跳顶
    this._lockScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    this._prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // 遮罩层拦截滚轮/触摸滚动，但允许弹窗内容区(.tmcc-bd)和充电记录下拉列表自身滚动
    const blockScroll = (e) => {
      if (e.target.closest && (e.target.closest(".tmcc-bd") || e.target.closest(".tmcc-rec-list"))) return;
      if (e.cancelable) e.preventDefault();
    };
    overlay._blockScroll = blockScroll;
    overlay.addEventListener("wheel", blockScroll, { passive: false });
    overlay.addEventListener("touchmove", blockScroll, { passive: false });

    // 充电记录选择器（卡片式，替代原生 select）
    const rec = overlay.querySelector(".tmcc-rec");
    const recCur = overlay.querySelector(".tmcc-rec-cur");
    const recList = overlay.querySelector(".tmcc-rec-list");
    let currentIndex = 0;
    const recText = (c) => `${fmtDay(c.start_date)} ${fmtTime(c.start_date)}`;
    const recAddr = (c) => c.address || "未知地点";
    const renderCurrent = () => {
      const c = charges[currentIndex];
      if (!c) return;
      recCur.querySelector(".tmcc-rec-id").textContent = `#${c.charge_id}`;
      recCur.querySelector(".tmcc-rec-t").textContent = recText(c);
      recCur.querySelector(".tmcc-rec-s").textContent = recAddr(c);
    };
    let openingRec = false;
    const closeRec = () => {
      if (recList.hidden) return;
      recList.hidden = true;
      rec.classList.remove("open");
    };
    // 单条记录 DOM（全量渲染与触底追加共用）
    const createRecItem = (c, index) => {
      const item = document.createElement("div");
      item.className = "tmcc-rec-item";
      item.dataset.index = String(index);
      const costNum = Number(c.cost);
      const costTxt = !Number.isNaN(costNum) && costNum > 0 ? `¥${costNum.toFixed(2)}` : "";
      item.innerHTML = `
        <span class="tmcc-rec-id">#${esc(c.charge_id)}</span>
        <div class="tmcc-rec-txt">
          <div class="tmcc-rec-t">${esc(recText(c))}</div>
          <div class="tmcc-rec-s">${esc(recAddr(c))}</div>
        </div>
        ${costTxt ? `<span class="tmcc-rec-amount">${costTxt}</span>` : ""}`;
      if (index === currentIndex) item.setAttribute("data-active", "1");
      item.addEventListener("click", (e) => {
        e.stopPropagation();
        holdBdScroll();
        currentIndex = index;
        recList.querySelectorAll(".tmcc-rec-item").forEach((el) => el.removeAttribute("data-active"));
        item.setAttribute("data-active", "1");
        renderCurrent();
        closeRec();
        const cc = currentCharge();
        applyAmount(Number(cc && cc.cost) || 0, mode);
        update();
        loadTech();
        renderMap();
      });
      return item;
    };
    const appendItems = (from) => {
      for (let i = from; i < charges.length; i++) recList.appendChild(createRecItem(charges[i], i));
    };
    // 底部加载提示行（不参与记录点击）
    const loadHint = document.createElement("div");
    loadHint.className = "tmcc-rec-more";
    const renderLoadMore = () => {
      if (charges.length >= totalCount) {
        loadHint.textContent = `已全部载入（共 ${totalCount} 条）`;
        loadHint.dataset.done = "1";
      } else {
        loadHint.textContent = "下拉加载更多…";
        loadHint.dataset.done = "0";
      }
      recList.appendChild(loadHint); // 始终置于末尾
    };
    const reRenderList = () => {
      recList.innerHTML = "";
      appendItems(0);
      renderLoadMore();
    };
    // 触底加载下一批
    let loadingMore = false;
    const loadMore = async () => {
      if (loadingMore || charges.length >= totalCount) return;
      loadingMore = true;
      loadHint.textContent = "加载中…";
      try {
        const resp = await this._hass.callWS({
          type: "teslamate_charge_cost/charges",
          limit: pageSize,
          offset: charges.length,
          only_zero_cost: onlyZeroCost,
        });
        const more = (resp && resp.charges) || (resp && resp.result && resp.result.charges) || [];
        totalCount = (resp && resp.total) || (resp && resp.result && resp.result.total) || totalCount;
        const before = charges.length;
        if (Array.isArray(more)) more.forEach((x) => charges.push(x));
        appendItems(before);
        renderLoadMore();
      } catch (e) {
        renderLoadMore();
      } finally {
        loadingMore = false;
      }
    };
    recList.addEventListener("scroll", () => {
      if (loadingMore || charges.length >= totalCount) return;
      if (recList.scrollTop + recList.clientHeight >= recList.scrollHeight - 30) loadMore();
    }, { passive: true });
    reRenderList();
    const toggleRec = () => {
      if (!recList.hidden) { closeRec(); return; }
      recList.hidden = false;
      rec.classList.add("open");
      openingRec = true;
      // 只在下拉列表内部定位选中项，不用 scrollIntoView（它会连带滚动 .tmcc-bd 祖先导致卡片跳顶）
      const active = recList.querySelector('.tmcc-rec-item[data-active="1"]');
      if (active) {
        const top = active.offsetTop, bottom = top + active.offsetHeight;
        if (top < recList.scrollTop) recList.scrollTop = top;
        else if (bottom > recList.scrollTop + recList.clientHeight) recList.scrollTop = bottom - recList.clientHeight;
      }
      requestAnimationFrame(() => { openingRec = false; });
    };
    const bindToggle = (el) => {
      if (!el) return;
      el.addEventListener("click", toggleRec);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleRec(); }
      });
    };
    bindToggle(recCur);

    // 点击/触摸选择器以外区域立即折叠（移动端 click 可能被手势吞掉，故同时监听按下事件）
    const recMask = overlay.querySelector(".tmcc-rec-mask");
    const collapseOnOutside = (e) => {
      if (recList.hidden) return;
      // 遮罩点击不在 pointerdown 阶段折叠：否则遮罩立即隐藏，同一手势后续的 click 会穿透误触后面的卡片
      if (e.target === recMask) return;
      if (!rec.contains(e.target)) closeRec();
    };
    overlay.addEventListener("pointerdown", collapseOnOutside, true);
    overlay.addEventListener("touchstart", collapseOnOutside, true);
    overlay.addEventListener("mousedown", collapseOnOutside, true);
    // 遮罩上的点击/触摸：阻止冒泡，只收起下拉，绝不穿透到后面的元素
    const onMaskTap = (e) => {
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      closeRec();
    };
    recMask.addEventListener("click", onMaskTap);
    recMask.addEventListener("touchend", onMaskTap, { passive: false });
    // 滚动弹窗内容时自动折叠；滚动记录列表本身时保持展开，方便继续选择
    const bd = overlay.querySelector(".tmcc-bd");
    bd.addEventListener("scroll", () => {
      // 内容区离开顶部时，给固定下拉框加框线+阴影，提示下方内容被覆盖
      rec.classList.toggle("scrolled", bd.scrollTop > 1);
      if (!openingRec) closeRec();
    }, { passive: true });

    // 切换记录/保存后重建内容会改变卡片高度，浏览器可能把滚动位置夹回顶部。
    // 在重建前记住 scrollTop、重建后恢复，保持用户当前浏览位置（首层记录生效，嵌套调用不覆盖）。
    let keepBdTop = null, keepTechTop = null;
    const holdBdScroll = () => { if (keepBdTop === null) keepBdTop = bd.scrollTop; };
    const restoreBdScroll = () => {
      if (keepBdTop === null) return;
      const top = keepBdTop;
      keepBdTop = null;
      bd.scrollTop = top;
      requestAnimationFrame(() => { bd.scrollTop = top; });
    };
    // 技术详情/图表异步返回后单独重建，用独立槽位保护，避免与 update 的嵌套互相干扰
    const holdTechScroll = () => { if (keepTechTop === null) keepTechTop = bd.scrollTop; };
    const restoreTechScroll = () => {
      if (keepTechTop === null) return;
      const top = keepTechTop;
      keepTechTop = null;
      bd.scrollTop = top;
      requestAnimationFrame(() => { bd.scrollTop = top; });
    };

    const input = overlay.querySelector(".tmcc-in");
    const inunit = overlay.querySelector(".tmcc-inunit");
    const saveBtn = overlay.querySelector(".tmcc-save");
    let baselineAmount = null; // 上次已保存/初始金额，输入变化且不同才允许保存
    const syncSaveState = () => {
      const cur = Number(input.value);
      const changed = baselineAmount !== null && !Number.isNaN(cur) && Math.abs(cur - baselineAmount) > 0.0001;
      if (saveBtn.dataset.saved !== "1") saveBtn.disabled = !changed;
    };
    const detailEl = overlay.querySelector("#tmcc-detail");
    const socEl = overlay.querySelector("#tmcc-soc");
    const statsEl = overlay.querySelector("#tmcc-stats");
    const techEl = overlay.querySelector("#tmcc-tech");
    const techCard = overlay.querySelector("#tmcc-tech-card");
    const chartEl = overlay.querySelector("#tmcc-chart");
    const chartCard = overlay.querySelector("#tmcc-chart-card");
    const chartInfoEl = overlay.querySelector("#tmcc-chart-info");
    const mapCard = overlay.querySelector("#tmcc-map-card");
    const mapThumb = overlay.querySelector("#tmcc-map-thumb");
    let mode = "total";
    const detailCache = new Map();
    let detailSeq = 0;

    const ico = {
      calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="#4a90d9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
      clock: '<svg viewBox="0 0 24 24" fill="none" stroke="#57c08a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
      hourglass: '<svg viewBox="0 0 24 24" fill="none" stroke="#9b7ede" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2h12M6 22h12M6 2v6l6 6-6 6v2M18 2v6l-6 6 6 6v2"/></svg>',
      bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="#4a90d9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
      leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="#57c08a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 16-9 0 12-4 16-9 16Z"/><path d="M4 21c3-6 7-9 12-11"/></svg>',
      coin: '<svg viewBox="0 0 24 24" fill="none" stroke="#4a90d9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M15 9.5a3 3 0 0 0-3-1.5c-1.7 0-3 1-3 2.5s1.3 2.5 3 2.5 3 1 3 2.5-1.3 2.5-3 2.5a3 3 0 0 1-3-1.5M12 6v12"/></svg>',
      gauge: '<svg viewBox="0 0 24 24" fill="none" stroke="#57c08a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14 16 9"/><path d="M3.5 18a9 9 0 1 1 17 0"/><circle cx="12" cy="14" r="1.4"/></svg>',
      route: '<svg viewBox="0 0 24 24" fill="none" stroke="#4a90d9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><circle cx="18" cy="5" r="3"/><path d="M6 16V8a3 3 0 0 1 3-3h6"/></svg>',
      temp: '<svg viewBox="0 0 24 24" fill="none" stroke="#57c08a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 14.76V5a2 2 0 1 0-4 0v9.76a4 4 0 1 0 4 0Z"/></svg>',
      power: '<svg viewBox="0 0 24 24" fill="none" stroke="#4a90d9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
      wave: '<svg viewBox="0 0 24 24" fill="none" stroke="#57c08a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12h4l3-8 4 16 3-8h6"/></svg>',
      heat: '<svg viewBox="0 0 24 24" fill="none" stroke="#e0803a" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 1 11 12c0-1.38-1-2-1-4 2 0 4 2 4 4a2.5 2.5 0 0 1-5 0Z"/><path d="M12 22c4 0 7-3 7-7 0-4-3-6-4-9-1 2-3 3-3 5 0 1-1 2-2 2s-2-1-2-2c-2 2-3 4-3 6 0 2.8 3 5 7 5Z"/></svg>',
    };
    const stat = (k, kIco, v, small, wide, sub) => `<div class="tmcc-stat${wide ? " wide" : ""}"><div class="tmcc-stat-k">${kIco}${k}</div><div class="tmcc-stat-v${small ? " sm" : ""}">${v}${sub ? `<span class="tmcc-stat-sub">${esc(sub)}</span>` : ""}</div></div>`;

    const currentCharge = () => charges[currentIndex];

    // 以指定金额反推某模式下的输入值：金额保持不变，单价自动换算（不固定）
    const applyAmount = (amt, targetMode) => {
      const c = currentCharge();
      if (!c) return;
      const base = Math.max(Number(c.energy_used) || 0, Number(c.energy_added) || 0);
      const minutes = Number(c.duration_min) || 0;
      if (targetMode === "total") {
        input.value = amt.toFixed(2);
      } else if (targetMode === "per_kwh") {
        input.value = base > 0 ? (amt / base).toFixed(2) : "0";
      } else {
        input.value = minutes > 0 ? (amt / minutes).toFixed(2) : "0";
      }
      baselineAmount = Number(input.value);
    };

    const update = () => {
      const c = currentCharge();
      if (!c) return;
      holdBdScroll();
      inunit.textContent = mode === "total" ? "元" : mode === "per_kwh" ? "元/度" : "元/分钟";

      // 充电信息
      const detail = [];
      detail.push(stat("日期", ico.calendar, esc(fmtDayRange(c.start_date, c.end_date)), true));
      detail.push(stat("时间", ico.clock, `${esc(fmtTime(c.start_date))} – ${esc(fmtTime(c.end_date))}`));
      detail.push(stat("充电时长", ico.hourglass, fmtDuration(c.duration_min)));
      const detailCost = Number(c.cost);
      detail.push(stat("费用", ico.coin, `¥${(!Number.isNaN(detailCost) ? detailCost : 0).toFixed(2)}`));
      detailEl.innerHTML = detail.join("");

      // SOC 进度条：只保留起止/百分比与电量区间，去掉次要说明
      const s0 = Number(c.soc_start);
      const s1 = Number(c.soc_end);
      const hasSoc = c.soc_start !== null && c.soc_start !== undefined && !Number.isNaN(s0);
      if (hasSoc) {
        const s = Math.max(0, Math.min(100, s0));
        const e = Math.max(0, Math.min(100, Number.isNaN(s1) ? s0 : s1));
        const left = Math.min(s, e);
        const width = Math.abs(e - s);
        const delta = e - s;
        const label = width > 0 ? `${s}% → ${e}%` : `${e}%`;
        socEl.innerHTML = `
          <div class="tmcc-soc-top"><span>${esc(label)}</span><b>${delta > 0 ? "+" : ""}${delta.toFixed(0)}%</b></div>
          <div class="tmcc-soc-track"><div class="tmcc-soc-fill" style="left:${left}%;width:${width}%"></div></div>`;
      } else {
        // 无 SOC 数据时按充电量占电池容量估算，只显示电量与百分比
        const used = Number(c.energy_used);
        const kwh = !Number.isNaN(used) && used > 0 ? used : 0;
        const cap = Number(this._config.battery_capacity) || 60;
        if (kwh > 0) {
          const pct = Math.max(1, Math.min(100, (kwh / cap) * 100));
          socEl.innerHTML = `
            <div class="tmcc-soc-top"><span>${kwh.toFixed(1)} / ${cap} kWh</span><b>${pct.toFixed(0)}%</b></div>
            <div class="tmcc-soc-track"><div class="tmcc-soc-fill" style="left:0%;width:${pct}%"></div></div>`;
        } else {
          socEl.innerHTML = "";
        }
      }

      // 充电统计（Web UI-only 模式无充入电量数据，null 不显示为 0）
      const addedRaw = c.energy_added;
      const usedRaw = c.energy_used;
      const hasAdded = addedRaw !== null && addedRaw !== undefined;
      const added = Number(addedRaw);
      const used = Number(usedRaw);
      const curCost = Number(c.cost);
      const cost = !Number.isNaN(curCost) ? curCost : 0;
      const stats = [];
      if (hasAdded && !Number.isNaN(added)) stats.push(stat("充入电量", ico.bolt, `${added.toFixed(1)} kWh`));
      if (usedRaw !== null && usedRaw !== undefined && !Number.isNaN(used)) stats.push(stat("消耗电量", ico.leaf, `${used.toFixed(1)} kWh`));
      stats.push(stat("费用", ico.coin, `¥${cost.toFixed(2)}`));
      if (hasAdded && added > 0 && !Number.isNaN(used) && used > 0) {
        const eff = (added / used) * 100;
        stats.push(stat("效率", ico.gauge, `${eff.toFixed(1)}%`));
      }
      // 每度电成本 / 每公里成本（口径与 TeslaMate app 一致）
      if (cost > 0 && usedRaw !== null && usedRaw !== undefined && !Number.isNaN(used) && used > 0) {
        stats.push(stat("每度电成本", ico.coin, `¥${(cost / used).toFixed(2)}`));
      }
      const r0 = Number(c.range_start);
      const r1 = Number(c.range_end);
      const hasRange = c.range_start !== null && c.range_start !== undefined && !Number.isNaN(r0) && !Number.isNaN(r1);
      if (hasRange) {
        stats.push(stat(`起始：${r0.toFixed(0)} km`, ico.route, `${r1.toFixed(0)} km`));
      }
      if (cost > 0 && hasRange && r1 > r0) {
        stats.push(stat("每公里成本", ico.route, `¥${(cost / (r1 - r0)).toFixed(2)}/km`));
      }
      if (c.outside_temp !== null && c.outside_temp !== undefined && !Number.isNaN(Number(c.outside_temp))) {
        stats.push(stat("室外温度", ico.temp, `${Number(c.outside_temp)} °C`));
      }
      statsEl.innerHTML = stats.join("");
      renderTech();
      syncSaveState();
      restoreBdScroll();
    };

    // 技术详情 + 图表按需渲染（详情接口数据量大，切换记录时才拉取并缓存）
    const renderTech = () => {
      const c = currentCharge();
      if (!c) return;
      holdTechScroll();
      const d = detailCache.get(c.charge_id) || {};
      const rows = [];
      if (d.max_power !== null && d.max_power !== undefined) rows.push(stat("最大功率", ico.power, `${d.max_power.toFixed(0)} kW`));
      if (d.avg_power !== null && d.avg_power !== undefined) rows.push(stat("平均功率", ico.wave, `${d.avg_power.toFixed(0)} kW`));
      if (d.battery_heated !== undefined) rows.push(stat("电池加热", ico.heat, d.battery_heated ? "开启" : "关闭"));
      if (rows.length) { techEl.innerHTML = rows.join(""); techCard.hidden = false; }
      else { techEl.innerHTML = ""; techCard.hidden = true; }
      renderChart(d);
      restoreTechScroll();
    };

    // ===== 地图模块 =====
    const mapProvider = this._config.map_provider || "none";
    const amapKey = this._config.amap_key || "";
    const amapSec = this._config.amap_security || "";
    const cartoKey = this._config.carto_key || "";
    // 高德：只用 showLabel:false 关闭所有文字标注（小区名/POI名/道路名），
    // 保留高德默认底图和全部要素（尤其道路），不调用 setFeatures —— 它在手机 WebView
    // 上会连道路渲染层一起关掉，导致"没有道路"。夜间用容器 CSS 滤镜兜底。

    // CARTO 瓦片（参照 lonyii/ha-map-card-recode）：亮色 Voyager、暗色 dark_all，
    // API Key 以 ?key= 附加，明暗共用；留空则直接用免费瓦片。
    const cartoKeySuffix = cartoKey ? `?key=${encodeURIComponent(cartoKey)}` : "";
    const cartoTileUrl = (dark) => dark
      ? `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png${cartoKeySuffix}`
      : `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png${cartoKeySuffix}`;
    const cartoSubdomains = "abcd";
    const cartoAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';
    let thumbMap = null; // 缩略地图实例（切换记录时销毁重建）

    // 由当前记录计算底图所需坐标：[纬度, 经度]。高德转 GCJ-02，CartoDB 用原始 WGS-84。
    const coordsFor = (c) => {
      if (!c) return null;
      const lat = Number(c.latitude), lng = Number(c.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return null;
      if (mapProvider === "amap") {
        const [glng, glat] = wgs84ToGcj02(lng, lat);
        return [glat, glng];
      }
      return [lat, lng];
    };

    const addressOf = (c) => c && (c.address || "").trim() ? c.address.trim() : "充电位置";

    // 销毁缩略地图实例，避免切换记录时实例叠加
    const destroyThumb = () => {
      try {
        if (thumbMap) {
          if (thumbMap.destroy) thumbMap.destroy();
          else if (window.L && thumbMap.remove) thumbMap.remove();
        }
      } catch (e) { /* ignore */ }
      thumbMap = null;
      mapThumb.innerHTML = "";
    };
    let thumbThemeObs = null;
    overlay._tmccCleanup = () => {
      if (thumbThemeObs) { try { thumbThemeObs.disconnect(); } catch (e) {} thumbThemeObs = null; }
      destroyThumb();
    };

    // 渲染顶部缩略地图（不可交互）
    const renderMap = async (forceDark) => {
      const showMap = () => bd.classList.add("map-on");
      const hideMap = () => bd.classList.remove("map-on");
      if (mapProvider === "none") { mapCard.hidden = true; hideMap(); return; }
      const c = currentCharge();
      const coord = coordsFor(c);
      if (!coord) { destroyThumb(); mapCard.hidden = true; hideMap(); return; }
      mapCard.hidden = false;
      showMap();
      const dark = typeof forceDark === "boolean" ? forceDark : isDark();
      destroyThumb();
      try {
        if (mapProvider === "amap") {
          if (!amapKey) { mapThumb.innerHTML = `<div class="tmcc-map-msg">请先在卡片配置中填写高德 Key</div>`; return; }
          await loadAMap(amapKey, amapSec);
          if (typeof window.AMap === "undefined") throw new Error("高德地图加载失败");
          thumbMap = new window.AMap.Map(mapThumb, {
            center: [coord[1], coord[0]], zoom: 15,
            showLabel: false,
            dragEnable: false, zoomEnable: false, scrollWheel: false, keyboardEnable: false,
          });
          // 夜间兜底：给容器加滤镜 class（高德 mapStyle 因 Key 授权差异可能不生效）
          if (dark) mapThumb.classList.add("tmcc-amap-night"); else mapThumb.classList.remove("tmcc-amap-night");
          new window.AMap.Marker({
            position: [coord[1], coord[0]], map: thumbMap,
            content: tmccCarMarkerHtml(addressOf(c)),
            offset: new window.AMap.Pixel(-16, -48),
          });
        } else {
          await loadLeaflet();
          if (typeof window.L === "undefined") throw new Error("Leaflet 加载失败");
          thumbMap = window.L.map(mapThumb, {
            zoomControl: false, dragging: false, scrollWheelZoom: false,
            doubleClickZoom: false, touchZoom: false, boxZoom: false, keyboard: false,
          }).setView(coord, 15);
          window.L.tileLayer(cartoTileUrl(dark), {
            subdomains: cartoSubdomains, maxZoom: 19,
            attribution: cartoAttribution,
          }).addTo(thumbMap);
          window.L.marker(coord, {
            icon: window.L.divIcon({
              className: "", html: tmccCarMarkerHtml(addressOf(c)),
              iconSize: [32, 64], iconAnchor: [16, 48],
            }),
          }).addTo(thumbMap);
        }
      } catch (e) {
        mapThumb.innerHTML = `<div class="tmcc-map-msg">地图加载失败：${esc(String(e && e.message || e))}</div>`;
      }
    };

    // HA 主题切换时重建缩略图底图（高德夜间样式在构造时传入才生效）
    const self2 = this;
    self2._thumbThemeSync = (isDark) => { if (this._dialog) renderMap(!!isDark); };
    // 兜底：临时卡片不在 HA 卡片树里、切换主题时收不到 set hass，
    // 这里监听 DOM 主题属性变化，从全局 hass/DOM 读最新昼夜并重建底图。
    try {
      let lastDark = isDark();
      thumbThemeObs = new MutationObserver(() => {
        if (!this._dialog) return;
        const now = isDark();
        if (now !== lastDark) {
          lastDark = now;
          renderMap(now);
        }
      });
      thumbThemeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
      thumbThemeObs.observe(document.body, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    } catch (e) { /* ignore */ }

    // 点击地图卡片：弹出全屏可缩放、拖动地图
    mapCard.addEventListener("click", () => {
      const c = currentCharge();
      const coord = coordsFor(c);
      if (!coord) return;
      let dark = isDark();
      // 展开地图车标下方显示的日期时间
      const markerTime = `${fmtDay(c.start_date)} ${fmtTime(c.start_date)} – ${fmtTime(c.end_date)}`;
      const dlg = document.createElement("div");
      dlg.className = "tmcc-mapdlg";
      const bodyId = "tmcc-map-full-body";
      dlg.innerHTML = `
        <div class="tmcc-mapdlg-hd">
          <span>${esc(addressOf(c))}</span>
          <button class="tmcc-mapdlg-x" aria-label="关闭">×</button>
        </div>
        <div class="tmcc-mapdlg-body" id="${bodyId}"></div>`;
      document.body.appendChild(dlg);
      let themeObserver = null;
      const self = this;
      let onMapEsc = null; // 提前声明，供 close 移除监听（避免暂时性死区）
      const close = () => {
        if (onMapEsc) document.removeEventListener("keydown", onMapEsc, true);
        if (themeObserver) { try { themeObserver.disconnect(); } catch (e) {} themeObserver = null; }
        if (self._mapThemeSync) self._mapThemeSync = null;
        try { if (dlg._map) { if (dlg._map.destroy) dlg._map.destroy(); else if (window.L && dlg._map.remove) dlg._map.remove(); } } catch (e) {}
        if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      };
      // ESC 关闭地图弹窗（capture 阶段优先，并阻止冒泡到卡片弹窗的 ESC 处理）
      onMapEsc = (e) => {
        if (e.key !== "Escape" && e.key !== "Esc") return;
        e.preventDefault();
        e.stopPropagation();
        close();
      };
      document.addEventListener("keydown", onMapEsc, true);
      dlg.querySelector(".tmcc-mapdlg-x").addEventListener("click", close);
      dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
      const body = dlg.querySelector("#" + bodyId);
      // 挂载/重建全屏地图。高德夜间样式在构造时传入最可靠（setMapStyle 在 2.0 有 timing 问题）
      const mountFullMap = async () => {
        try { if (dlg._map) { if (dlg._map.destroy) dlg._map.destroy(); else if (window.L && dlg._map.remove) dlg._map.remove(); } } catch (e) {}
        dlg._map = null; dlg._tile = null;
        body.innerHTML = "";
        if (mapProvider === "amap") {
          await loadAMap(amapKey, amapSec);
          if (typeof window.AMap === "undefined") throw new Error("高德地图加载失败");
          dlg._map = new window.AMap.Map(body, {
            center: [coord[1], coord[0]], zoom: 16,
            showLabel: false,
          });
          if (dark) body.classList.add("tmcc-amap-night"); else body.classList.remove("tmcc-amap-night");
          new window.AMap.Marker({
            position: [coord[1], coord[0]], map: dlg._map,
            content: tmccCarMarkerHtml(addressOf(c), markerTime),
            offset: new window.AMap.Pixel(-16, -48),
          });
        } else {
          await loadLeaflet();
          if (typeof window.L === "undefined") throw new Error("Leaflet 加载失败");
          dlg._map = window.L.map(body, { zoomControl: true }).setView(coord, 16);
          dlg._tile = window.L.tileLayer(cartoTileUrl(dark), {
            subdomains: cartoSubdomains, maxZoom: 19,
            attribution: cartoAttribution,
          }).addTo(dlg._map);
          window.L.marker(coord, {
            icon: window.L.divIcon({
              className: "", html: tmccCarMarkerHtml(addressOf(c), markerTime),
              iconSize: [32, 64], iconAnchor: [16, 48],
            }),
          }).addTo(dlg._map);
        }
      };
      // 主题切换：高德重建地图；CARTO 直接换瓦片 URL
      const applyTheme = () => {
        if (!dlg.isConnected) return;
        if (mapProvider === "amap") {
          mountFullMap().catch((e) => { body.innerHTML = `<div class="tmcc-map-msg">地图加载失败：${esc(String(e && e.message || e))}</div>`; });
        } else if (dlg._tile) {
          dlg._tile.setUrl(cartoTileUrl(dark));
        }
      };
      // 由 hass.themes.darkMode 驱动的主题同步（HA 切换主题时 set hass 会触发）
      self._mapThemeSync = (isDark) => {
        if (!dlg.isConnected) return;
        dark = !!isDark;
        applyTheme();
      };
      // 兜底：跟随 HA 主题变化
      try {
        let last = dark;
        themeObserver = new MutationObserver(() => {
          if (!dlg.isConnected) return;
          const now = isDark();
          if (now !== last) { last = now; dark = now; applyTheme(); }
        });
        themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
        themeObserver.observe(document.body, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
      } catch (e) { /* ignore */ }
      mountFullMap().catch((e) => {
        body.innerHTML = `<div class="tmcc-map-msg">地图加载失败：${esc(String(e && e.message || e))}</div>`;
      });
    });

    // 图表：电池电量(蓝,左轴%)+充电功率(绿,右轴kW)双折线；电池加热以半透明橙线画在 0 刻度
    const renderChart = (d) => {
      const series = Array.isArray(d && d.series) ? d.series : [];
      const pts = series.filter((p) => p && p.date && (p.soc != null || p.power != null));
      if (pts.length < 2) { chartCard.hidden = true; chartEl.innerHTML = ""; chartInfoEl.innerHTML = ""; return; }
      const W = 300, H = 128, padL = 26, padR = 8, padT = 10, padB = 18;
      const pw = W - padL - padR, ph = H - padT - padB;
      const t0 = Date.parse(pts[0].date);
      const t1 = Date.parse(pts[pts.length - 1].date);
      const tspan = Number.isFinite(t0) && Number.isFinite(t1) && t1 > t0 ? (t1 - t0) : 0;
      const n = pts.length;
      const frac = (p, i) => tspan ? Math.max(0, Math.min(1, (Date.parse(p.date) - t0) / tspan)) : (n > 1 ? i / (n - 1) : 0);
      const xOf = (p, i) => padL + frac(p, i) * pw;
      const yOf = (v) => padT + ph * (1 - Math.max(0, Math.min(100, Number(v) || 0)) / 100); // 左轴 SOC %
      // 右轴功率：取采样最大值向上取整到 10 的倍数，至少 10
      const pMaxRaw = pts.reduce((m, p) => Math.max(m, Number(p.power) || 0), 0);
      const pMax = Math.max(10, Math.ceil(pMaxRaw / 10) * 10);
      const yPow = (v) => padT + ph * (1 - Math.max(0, Math.min(pMax, Number(v) || 0)) / pMax);
      const poly = (key, yFn) => pts
        .map((p, i) => (p[key] == null ? null : `${xOf(p, i).toFixed(1)},${yFn(p[key]).toFixed(1)}`))
        .filter(Boolean).join(" ");

      // 网格 + 左轴(SOC %)；右侧功率坐标轴已移除
      let grid = "";
      [0, 25, 50, 75, 100].forEach((v) => {
        const y = yOf(v).toFixed(1);
        grid += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="currentColor" stroke-opacity=".13" stroke-width="1"/>`;
        grid += `<text x="${padL - 5}" y="${(+y + 3).toFixed(1)}" text-anchor="end" font-size="8" fill="#4a90d9" fill-opacity=".7">${v}</text>`;
      });
      // X 轴时间：首 / 中 / 尾（首尾贴近边缘时改对齐，避免被裁切）
      const marks = [pts[0], pts[Math.floor(n / 2)], pts[n - 1]];
      marks.forEach((p, mi) => {
        const i = pts.indexOf(p);
        const x = xOf(p, i).toFixed(1);
        const anchor = mi === 0 ? "start" : mi === marks.length - 1 ? "end" : "middle";
        grid += `<text x="${x}" y="${H - 4}" text-anchor="${anchor}" font-size="8" fill="currentColor" fill-opacity=".55">${esc(fmtTime(p.date))}</text>`;
      });

      // 电池加热：按 heat=1 的连续区间，在 0 刻度(y=yOf(0))画半透明橙色粗线
      const y0 = yOf(0).toFixed(1);
      let heatSegs = "";
      let start = null;
      for (let i = 0; i < n; i++) {
        const on = pts[i].heat === 1;
        if (on && start === null) start = i;
        if ((!on || i === n - 1) && start !== null) {
          const end = on ? i : i - 1;
          const x1 = xOf(pts[start], start).toFixed(1);
          const x2 = xOf(pts[end], end).toFixed(1);
          heatSegs += `<line x1="${x1}" y1="${y0}" x2="${x2}" y2="${y0}" stroke="#e8913c" stroke-opacity=".5" stroke-width="5" stroke-linecap="round"/>`;
          start = null;
        }
      }

      const socLine = poly("soc", yOf);
      const powLine = poly("power", yPow);
      chartEl.innerHTML = `<div class="tmcc-chart-plot">`
        + `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="电池电量与充电功率曲线，悬浮或长按查看数值">`
        + grid
        + heatSegs
        + (powLine ? `<polyline points="${powLine}" fill="none" stroke="#57c08a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>` : "")
        + (socLine ? `<polyline points="${socLine}" fill="none" stroke="#4a90d9" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` : "")
        + `<g class="tmcc-cross" style="display:none"><line class="tmcc-cross-v" y1="${padT}" y2="${(padT + ph).toFixed(1)}" stroke="currentColor" stroke-opacity=".45" stroke-dasharray="3 2"/><circle class="tmcc-cross-soc" r="3.2" fill="#4a90d9" stroke="#fff" stroke-width="1"/><circle class="tmcc-cross-pow" r="3.2" fill="#57c08a" stroke="#fff" stroke-width="1"/></g>`
        + `</svg>`
        + `</div>`
        + `<div class="tmcc-chart-legend">`
        + `<span><i style="background:#4a90d9"></i>电量 %</span>`
        + `<span><i style="background:#57c08a"></i>功率 kW</span>`
        + `<span><i style="background:#e8913c"></i>电池加热</span>`
        + `</div>`;
      chartCard.hidden = false;

      // 详情条：默认显示最后一个采样点（当前/latest），悬浮或长按切换为对应采样点
      const showInfo = (p) => {
        if (!p) { chartInfoEl.innerHTML = ""; return; }
        const socTxt = p.soc != null ? `${Number(p.soc).toFixed(0)}%` : "—";
        const powTxt = p.power != null ? `${Number(p.power).toFixed(0)} kW` : "—";
        const heatTxt = p.heat === 1 ? "开" : "关";
        chartInfoEl.innerHTML = `<span class="tmcc-chart-info-t">${esc(fmtTimeSec(p.date))}</span>`
          + `<span class="tmcc-chart-info-i"><i style="background:#4a90d9"></i>${socTxt}</span>`
          + `<span class="tmcc-chart-info-i"><i style="background:#57c08a"></i>${powTxt}</span>`
          + `<span class="tmcc-chart-info-i"><i style="background:#e8913c"></i>${heatTxt}</span>`;
      };
      showInfo(pts[n - 1]);

      // 悬浮 / 长按 / 滑动：按 X 定位最近采样点，更新详情条 + 十字光标
      const plot = chartEl.querySelector(".tmcc-chart-plot");
      const svgEl = plot.querySelector("svg");
      const cross = plot.querySelector(".tmcc-cross");
      const crossV = cross.querySelector(".tmcc-cross-v");
      const crossSoc = cross.querySelector(".tmcc-cross-soc");
      const crossPow = cross.querySelector(".tmcc-cross-pow");
      let active = false, pressTimer = null;
      const nearest = (fx) => {
        let best = 0, bestD = Infinity;
        for (let i = 0; i < n; i++) {
          const px = (xOf(pts[i], i) - padL) / pw;
          const dd = Math.abs(px - fx);
          if (dd < bestD) { bestD = dd; best = i; }
        }
        return best;
      };
      const showAt = (clientX) => {
        const rect = svgEl.getBoundingClientRect();
        if (!rect.width) return;
        // 把 clientX 映射到绘图区（padL..W-padR），而不是整个 SVG（左侧含坐标轴数字区）
        // 这样定位线以 x 轴数据起点为 0，不会偏到坐标轴区域
        const scale = rect.width / W;
        const plotLeft = rect.left + padL * scale;
        const plotWidth = pw * scale;
        const fx = Math.max(0, Math.min(1, (clientX - plotLeft) / plotWidth));
        const idx = nearest(fx);
        const p = pts[idx];
        const vx = xOf(p, idx).toFixed(1);
        cross.style.display = "";
        crossV.setAttribute("x1", vx); crossV.setAttribute("x2", vx);
        if (p.soc != null) { crossSoc.style.display = ""; crossSoc.setAttribute("cx", vx); crossSoc.setAttribute("cy", yOf(p.soc).toFixed(1)); }
        else crossSoc.style.display = "none";
        if (p.power != null) { crossPow.style.display = ""; crossPow.setAttribute("cx", vx); crossPow.setAttribute("cy", yPow(p.power).toFixed(1)); }
        else crossPow.style.display = "none";
        showInfo(p);
        chartInfoEl.classList.add("show");
      };
      const hideTip = () => {
        active = false;
        if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
        cross.style.display = "none";
        chartInfoEl.classList.remove("show");
      };
      const pointX = (e) => (e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX);
      // 鼠标：悬浮即显示详情；触摸：长按 260ms 激活后跟手（避免滑动列表时误触）
      const isTouchEvt = (e) => e.pointerType === "touch" || /^touch/.test(e.type || "");
      const onDown = (e) => {
        const x = pointX(e);
        if (!isTouchEvt(e)) { showAt(x); return; }
        if (pressTimer) clearTimeout(pressTimer);
        pressTimer = setTimeout(() => { active = true; showAt(x); }, 260);
      };
      const onMove = (e) => {
        if (!isTouchEvt(e)) { showAt(pointX(e)); return; }
        if (!active) return;
        if (e.cancelable) e.preventDefault();
        showAt(pointX(e));
      };
      const onUp = (e) => { if (isTouchEvt(e)) hideTip(); };
      plot.addEventListener("pointerdown", onDown);
      plot.addEventListener("pointermove", onMove);
      plot.addEventListener("pointerup", onUp);
      plot.addEventListener("pointercancel", hideTip);
      plot.addEventListener("pointerleave", hideTip);
      plot.addEventListener("touchstart", onDown, { passive: true });
      plot.addEventListener("touchmove", onMove, { passive: false });
      plot.addEventListener("touchend", onUp);
      plot.addEventListener("touchcancel", hideTip);
      plot.addEventListener("contextmenu", (e) => { if (active) e.preventDefault(); });
    };

    const loadTech = async () => {
      const c = currentCharge();
      if (!c || !this._hass) return;
      if (detailCache.has(c.charge_id)) { renderTech(); return; }
      const seq = ++detailSeq;
      try {
        const d = await this._hass.callWS({
          type: "teslamate_charge_cost/detail",
          charge_id: Number(c.charge_id),
          ...(this._config.config_entry_id ? { config_entry_id: this._config.config_entry_id } : {}),
        });
        detailCache.set(c.charge_id, d || {});
        if (seq === detailSeq) renderTech();
      } catch (e) {
        detailCache.set(c.charge_id, {});
      }
    };

    // 输入即过滤：只保留数字和一个小数点，最多两位小数；手机 inputmode=decimal 直接弹数字键盘
    input.addEventListener("input", () => {
      const clean = sanitizeAmount(input.value);
      if (input.value !== clean) input.value = clean;
      update();
    });
    input.addEventListener("blur", () => {
      if (!input.value) input.value = "0";
      update();
    });
    // 仅当原金额为 0（或空）时全选，方便直接输入；已有金额保留光标位置供局部修改
    // 延迟到下一帧：移动端触摸会把光标定位到点击处，同步 select() 可能被覆盖
    input.addEventListener("focus", () => {
      const cur = Number(input.value);
      if (!Number.isNaN(cur) && cur !== 0) return;
      requestAnimationFrame(() => {
        if (document.activeElement === input) input.select();
      });
    });
    // 切换方式：以该记录已有费用为基准反推单价，金额不跳变
    const seg = overlay.querySelector(".tmcc-seg");
    const segInd = seg.querySelector(".tmcc-seg-ind");
    const MODE_KEYS = ["total", "per_kwh", "per_minute"];
    const setMode = (newMode, dragging) => {
      if (!MODE_KEYS.includes(newMode)) return;
      // 拖动过程中 UI 已高亮到目标段但 mode 变量未更新，这种“看似相同”的情况仍要完整应用金额
      if (newMode === mode && seg.dataset.mode === mode) {
        if (dragging) segInd.style.transform = "";
        return;
      }
      const current = currentCharge();
      const amt = Number(current && current.cost) || 0;
      mode = newMode;
      seg.dataset.mode = mode;
      overlay.querySelectorAll(".tmcc-seg-b").forEach((b) => {
        if (b.dataset.mode === mode) b.setAttribute("data-active", "1");
        else b.removeAttribute("data-active");
      });
      // 拖动中先清掉 inline transform，让 CSS data-mode 规则接管目标位置
      if (!dragging) segInd.style.transform = "";
      applyAmount(amt, mode);
      update();
    };
    let segSuppressClick = false;
    overlay.querySelectorAll(".tmcc-seg-b").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (segSuppressClick) { segSuppressClick = false; return; }
        setMode(btn.dataset.mode, false);
      });
    });
    // 拖动滑块切换：滑块抓住按下点跟手移动（像素级），拖动中实时高亮当前段
    let segDrag = null;
    const segSetActive = (idx) => {
      seg.dataset.mode = MODE_KEYS[idx];
      overlay.querySelectorAll(".tmcc-seg-b").forEach((b, i) => {
        if (i === idx) b.setAttribute("data-active", "1");
        else b.removeAttribute("data-active");
      });
    };
    seg.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const r = seg.getBoundingClientRect();
      const indW = segInd.offsetWidth;
      const step = indW + 4;                         // 单段宽 + gap，与 CSS translateX(100%+4px) 一致
      // 按下瞬间就把滑块移到手指下方，做到“按哪抓哪”
      const localX = e.clientX - r.left - 4;
      const offset0 = Math.max(0, Math.min(2 * step, localX - indW / 2));
      segInd.style.transform = `translateX(${offset0}px)`;
      const idx0 = Math.max(0, Math.min(2, Math.round(offset0 / step)));
      segDrag = { indW, step, moved: false, idx: idx0 };
      segSetActive(idx0);
      try { seg.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    seg.addEventListener("pointermove", (e) => {
      if (!segDrag) return;
      if (!segDrag.moved) segDrag.moved = true;
      seg.classList.add("seg-dragging");
      const r = seg.getBoundingClientRect();
      // 滑块中心对准手指：位置 = 手指X - 控件左 - (padding 4) - 半个滑块宽
      const localX = e.clientX - r.left - 4;
      const maxOffset = 2 * segDrag.step;
      const offset = Math.max(0, Math.min(maxOffset, localX - segDrag.indW / 2));
      segInd.style.transform = `translateX(${offset}px)`;
      // 实时高亮当前段：改 data-mode 只切字体色（滑块位置由 inline transform 控制）
      const idx = Math.max(0, Math.min(2, Math.round(offset / segDrag.step)));
      if (idx !== segDrag.idx) { segDrag.idx = idx; segSetActive(idx); }
    });
    const endSegDrag = (e) => {
      if (!segDrag) return;
      seg.classList.remove("seg-dragging");
      if (segDrag.moved) {
        const idx = Math.max(0, segDrag.idx);
        segInd.style.transform = ""; // 交回 CSS，平滑吸附到目标段
        setMode(MODE_KEYS[idx], false);
        segSuppressClick = true;
        setTimeout(() => { segSuppressClick = false; }, 0);
      } else {
        // 纯点击：setPointerCapture 会让 click 落到 seg 而非按钮，这里按落点直接切换
        const r = seg.getBoundingClientRect();
        const localX = e.clientX - r.left - 4;
        const idx = Math.max(0, Math.min(2, Math.floor(localX / segDrag.step)));
        setMode(MODE_KEYS[idx], false);
      }
      segDrag = null;
    };
    seg.addEventListener("pointerup", endSegDrag);
    seg.addEventListener("pointercancel", () => {
      if (segDrag) {
        seg.classList.remove("seg-dragging");
        segInd.style.transform = "";
        seg.dataset.mode = mode;
        overlay.querySelectorAll(".tmcc-seg-b").forEach((b) => {
          if (b.dataset.mode === mode) b.setAttribute("data-active", "1");
          else b.removeAttribute("data-active");
        });
      }
      segDrag = null;
    });
    overlay.querySelector(".tmcc-x").addEventListener("click", () => this.closeDialog());
    overlay.querySelector(".tmcc-cancel").addEventListener("click", () => this.closeDialog());
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) { this.closeDialog(); return; }
      // 点击选择器以外区域时收起展开的记录列表
      if (!rec.contains(e.target)) closeRec();
    });
    const refreshAfterSave = async (savedId) => {
      // 重新拉取列表并就地更新同一数组引用，保持当前选中记录
      try {
        const resp = await this._hass.callWS({
          type: "teslamate_charge_cost/charges",
          limit: Math.max(pageSize, charges.length),
          offset: 0,
          only_zero_cost: onlyZeroCost,
        });
        const fresh = (resp && resp.charges) || (resp && resp.result && resp.result.charges) || [];
        totalCount = (resp && resp.total) || (resp && resp.result && resp.result.total) || fresh.length;
        if (Array.isArray(fresh) && fresh.length) {
          const idx = fresh.findIndex((x) => String(x.charge_id) === String(savedId));
          charges.length = 0;
          fresh.forEach((x) => charges.push(x));
          currentIndex = idx >= 0 ? idx : Math.min(currentIndex, charges.length - 1);
        } else {
          // 保存后该记录已不符合筛选（如仅零费用），就地更新费用而非清空列表
          const cur = charges[currentIndex];
          if (cur) cur.cost = Number(input.value) || 0;
        }
      } catch (e) {
        const cur = charges[currentIndex];
        if (cur) cur.cost = Number(input.value) || 0;
      }
      reRenderList();
      renderCurrent();
      applyAmount(Number((currentCharge() || {}).cost) || 0, mode);
      update();
      detailCache.delete(savedId);
      loadTech();
    };

    saveBtn.addEventListener("click", async () => {
      const c = currentCharge();
      if (saveBtn.disabled) return;
      saveBtn.disabled = true;
      try {
        await this._hass.callService("teslamate_charge_cost", "set_cost", {
          charge_id: c.charge_id,
          mode,
          value: Number(input.value) || 0,
        });
        // 不关闭弹窗，立即刷新显示（保存成功短暂反馈后由新基线自动禁用按钮）
        saveBtn.dataset.saved = "1";
        saveBtn.textContent = "已保存";
        await refreshAfterSave(c.charge_id);
        setTimeout(() => {
          saveBtn.textContent = "保存";
          delete saveBtn.dataset.saved;
          syncSaveState();
        }, 900);
      } catch (err) {
        alert("写入失败：" + (err && err.message ? err.message : err));
        syncSaveState();
      }
    });
    // 延迟加载模式：先显示空壳弹窗 + loading，由 open() 拉到记录后调用 _dialogFill 填充
    const recMsg = overlay.querySelector(".tmcc-rec-msg");
    const loadMask = overlay.querySelector(".tmcc-loadmask");
    const fadeOutMask = () => {
      // 内容已渲染，移除骨架高度约束，让卡片回归真实内容高度
      overlay.classList.remove("tmcc-skeleton");
      if (!loadMask || loadMask.hidden || loadMask.classList.contains("fade-out")) return;
      loadMask.classList.add("fade-out");
      setTimeout(() => { if (loadMask.parentNode) loadMask.hidden = true; }, 300);
    };
    const fill = (fresh, count, errorMsg) => {
      if (!this._dialog || this._dialog !== overlay) return; // 弹窗已关闭则忽略
      // 就地更新同一数组引用，保持所有闭包（currentCharge/renderLoadMore 等）有效
      charges.length = 0;
      (Array.isArray(fresh) ? fresh : []).forEach((x) => charges.push(x));
      totalCount = count || charges.length;
      if (errorMsg || !charges.length) {
        recCur.style.display = "none";
        recMsg.hidden = false;
        recMsg.innerHTML = "";
        recMsg.textContent = errorMsg || "没有符合条件的充电记录";
        fadeOutMask();
        return;
      }
      recMsg.hidden = true;
      recMsg.innerHTML = "";
      recCur.style.display = "";
      reRenderList();
      renderCurrent();
      applyAmount(Number((currentCharge() || {}).cost) || 0, mode);
      update();
      loadTech();
      renderMap();
      fadeOutMask(); // 内容就绪后淡出遮罩
    };
    if (paging && paging.lazyLoad) {
      // 显示前先按配置确定窗体大小：有地图就预留地图占位（200px），但不加载地图脚本；
      // 这样窗体高度从显示起就固定，加载内容后不会跳动。脚本在 fill→renderMap 时才加载。
      const hasMap = mapProvider && mapProvider !== "none";
      mapCard.hidden = !hasMap;
      if (hasMap) bd.classList.add("map-on");
      else bd.classList.remove("map-on");
      // 内容骨架占位：预占接近最终高度，避免内容填充时卡片高度突变
      overlay.classList.add("tmcc-skeleton");
      // 整页模糊遮罩覆盖弹窗，加载完成由 fill 淡出移除
      const mask = overlay.querySelector(".tmcc-loadmask");
      if (mask) mask.hidden = false;
      // 记录区保留空骨架（不显示行内 loading）
      recCur.style.display = "none";
      recMsg.hidden = true;
      // 保存按钮在记录加载前禁用
      overlay.querySelector(".tmcc-save").disabled = true;
      this._dialogFill = fill;
      update(); // 渲染标题/金额区域骨架
      return;
    }
    this._dialogFill = null;
    // 初始：总共模式，显示该记录已有费用（无则 0）
    renderCurrent();
    const first = currentCharge();
    applyAmount(Number(first && first.cost) || 0, mode);
    update();
    loadTech();
    renderMap();
  }

  closeDialog() {
    // 恢复背景页面滚动，并回到弹窗打开前的位置（避免跳顶）
    if (this._prevBodyOverflow !== undefined) {
      document.body.style.overflow = this._prevBodyOverflow;
      this._prevBodyOverflow = undefined;
      if (this._lockScrollY) {
        requestAnimationFrame(() => {
          window.scrollTo(0, this._lockScrollY);
          this._lockScrollY = 0;
        });
      }
    }

    const dlg = this._dialog;
    if (!dlg) return;
    this._dialog = null;
    this._thumbThemeSync = null;
    if (dlg._escHandler) { document.removeEventListener("keydown", dlg._escHandler); dlg._escHandler = null; }
    try { if (dlg._tmccCleanup) dlg._tmccCleanup(); } catch (e) { /* ignore */ }
    if (!dlg.parentNode) return;
    dlg.classList.add("tmcc-closing");
    setTimeout(() => { if (dlg.parentNode) dlg.parentNode.removeChild(dlg); }, 160);
  }
}

if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, TeslaMateChargeCostCardEditor);
if (!customElements.get(TAG)) customElements.define(TAG, TeslaMateChargeCostCard);

/* 全局：允许在任意实体卡片上用 tap_action: fire-dom-event + teslamate_charge_cost 打开完整登记弹窗。
   用法：
     tap_action:
       action: fire-dom-event
       teslamate_charge_cost: {}
   打开的是默认登记弹窗（零费用记录列表），与点击卡片磁贴一致。 */
(function installGlobalHandlers() {
  // 每次脚本执行都先移除旧监听再注册：避免同 URL 下升级内容（浏览器缓存）或多次加载
  // 导致防重标志残留、新监听（如 more-info 拦截）没装上的问题。
  if (window.__tmccOnLlCustom) window.removeEventListener("ll-custom", window.__tmccOnLlCustom, true);
  if (window.__tmccOnMoreInfo) window.removeEventListener("hass-more-info", window.__tmccOnMoreInfo, true);
  window.__tmccFireDomHandlerInstalled = CARD_JS_VERSION;
  const openFromEvent = async (detail) => {
    const hass = document.querySelector("home-assistant") && document.querySelector("home-assistant").hass;
    if (!hass) { alert("Home Assistant 尚未就绪"); return; }
    // 优先复用页面上已有的本卡片实例（带用户配置），否则临时创建一个
    let card = document.querySelector(TAG);
    if (!card) {
      card = document.createElement(TAG);
      card.style.display = "none";
      document.body.appendChild(card);
      // 不写 only_zero_cost 等项，全部用集成配置作默认（YAML 只给 type）
      card.setConfig({ type: "custom:" + TAG });
      card.hass = hass;
      // 等集成配置拉取完成再打开，否则弹窗会用到尚未加载的默认值
      if (card._loadIntegrationConfig) {
        try { await card._loadIntegrationConfig(); } catch (e) { /* 忽略，继续打开 */ }
      }
    }
    // 按集成配置打开登记弹窗（only_zero_cost 由集成/卡片配置决定），不按 charge_id 定位
    await card.open();
  };
  // fire-dom-event 在 HA 里发出的是 ll-custom，detail 即 action 配置对象
  window.__tmccOnLlCustom = (e) => {
    const d = e.detail || {};
    if (!d.teslamate_charge_cost) return;
    e.preventDefault();
    e.stopPropagation();
    openFromEvent(d);
  };
  window.addEventListener("ll-custom", window.__tmccOnLlCustom, true);

  // 本集成 sensor 带 tmcc_open_dialog 标记：点它们的“更多信息”时改为打开登记弹窗。
  // HA 的 more-info 事件（hass-more-info，bubbles+composed）在 document 根节点监听；
  // 我们在 window 的 capture 阶段拦截，抢在 HA 之前阻止事件到达根节点。
  window.__tmccOnMoreInfo = (e) => {
    const entityId = e.detail && e.detail.entityId;
    if (!entityId) return;
    const ha = document.querySelector("home-assistant");
    const st = ha && ha.hass && ha.hass.states && ha.hass.states[entityId];
    if (!st || !(st.attributes && st.attributes.tmcc_open_dialog)) return;
    e.preventDefault();
    e.stopPropagation();
    openFromEvent({});
  };
  window.addEventListener("hass-more-info", window.__tmccOnMoreInfo, true);
})();
