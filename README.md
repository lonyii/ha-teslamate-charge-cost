# TeslaMate Charge Cost for Home Assistant

一个 HACS 可安装的 Home Assistant 自定义集成 + Lovelace 卡片，用来在 HA 里登记 TeslaMate 的充电费用。

- 电脑端居中弹窗，手机端底部弹层
- 默认选中最后一次充电记录，可下拉切换其他零费用记录
- 支持三种计价方式：总金额 / 每度电 / 每分钟，金额实时预览
- 默认只用一组 TeslaMate Web UI 账号即可读写；TeslaMateApi 字段保留为选填，填上后可显示充入电量和 SOC
- 认证信息只在 Home Assistant 配置页面填写，不写入 YAML，仓库中不含任何密码
- 写入走 TeslaMate Web UI 自带的费用编辑表单（Phoenix LiveView），不需要数据库账号
- 可选的充电位置地图模块：高德地图（自动把 GPS 坐标转成国内 GCJ-02 坐标系）或 CartoDB（原始坐标、免费无需 Key），跟随 HA 明暗主题切换底图；点击缩略图弹出全屏可缩放/拖动地图

## 依赖说明（TeslaMate 与 TeslaMateApi）

本集成涉及两个独立项目，先厘清各自的角色：

| 项目 | 作用 | 本项目是否必须 |
|---|---|---|
| **TeslaMate**（[teslamate-org/teslamate](https://github.com/teslamate-org/teslamate)） | 车辆数据记录主程序（Phoenix + PostgreSQL + Grafana）。提供 Web UI、`/charge-cost/:id` 费用编辑页，数据落在其 PostgreSQL 库 | **必须**。写入费用只能走它的 Web UI LiveView 表单 |
| **TeslaMateApi**（[tobiasehlert/teslamateapi](https://github.com/tobiasehlert/teslamateapi)） | 第三方附加服务，读取同一个 PostgreSQL 库并暴露 REST API | **选填**。只影响充电详情里 richer 字段的展示 |

**关于"只靠 TeslaMate 能不能实现全部功能"——调研结论：不能，除非额外直连 TeslaMate 的数据库。**

- TeslaMate 官方**没有任何数据读取 API**。其路由里只有页面（首页、设置、`/charge-cost/:id` 等）、写费用接口、以及两个日志挂起/恢复接口。README 里"官方没有公开 API"的说法成立。
- `/charge-cost/:id` 页面渲染的字段有限：起止时间、车名、`max(充入电量, 用能)` 合并后的单一 kWh 值、时长、地点、经纬度、当前费用。页面模板把 `charge_energy_added` 与 `charge_energy_used` 用 `Decimal.max` **合并成一个标签**，因此读不到单独的"充入电量 / 用能"，也完全没有 SOC、续航、室外温度、充电功率、电池加热、里程这些字段。
- 这些 rich 字段在 TeslaMate 的 PostgreSQL `charging_processes` / `charges` 表里都是齐全的（`start_battery_level`、`end_battery_level`、`start/end_ideal_range_km`、`outside_temp_avg`、关联的功率与电池加热等）。TeslaMateApi 就是把这些数据读出来给本项目用的。

因此现有"全部功能"的依赖是：

- **登记费用（写）、零费用记录列表、时间/地点/时长/合并电量/当前费用** → 只需 TeslaMate Web UI。
- **充入电量与用能分开、SOC 起止、续航里程、每公里成本、室外温度、最大/平均功率、电池加热** → 需要能读到数据库。当前通过 TeslaMateApi 实现；也可改为让集成直连 PostgreSQL（见下）。

**如果不想部署 TeslaMateApi**，有三条可行路线，按改动量从小到大：

1. **保持现状**：不填 TeslaMateApi，费用登记照常可用；rich 字段留空，SOC 进度条按「电量 ÷ 电池容量」估算（配置页可填电池容量）。这是零额外依赖的方案。
2. **让集成直连 TeslaMate 的 PostgreSQL**：这些字段都在库里，集成按 `charge_id` 查询即可拿到与 TeslaMateApi 等价的全部数据，从而彻底去掉对 TeslaMateApi 这个附加服务的依赖。代价是需要在配置页多填数据库连接信息，且要跟随 TeslaMate 的表结构升级。
3. **直读 LiveView 状态**：技术上可在打开 `/charge-cost/:id` 时从 LiveView 会话中拿到该 `charging_process` 的内部 assign（含 batteries/range/temp），但字段仍不含功率与电池加热（那些在 `charges` 明细表里），且依赖 LiveView 内部结构、升级易碎，不推荐。

> 结论：想"只要一个 TeslaMate、不加任何服务"又要全部 rich 字段，最稳妥的是路线 2（集成直连它的 PostgreSQL）；TeslaMateApi 只是把这一步封装成了 REST 服务。

## 安装

1. HACS → 右上角菜单 → **自定义存储库**
2. 仓库地址填写：`https://github.com/lonyii/ha-teslamate-charge-cost`
3. 类别选择 **Integration（集成）**，添加后搜索 `TeslaMate Charge Cost` 并安装
4. 重启 Home Assistant
5. 设置 → 设备与服务 → 添加集成 → 搜索 `TeslaMate Charge Cost`

## 配置页填写内容

| 字段 | 说明 |
|---|---|
| TeslaMate Web UI 地址 | 例如 `https://teslamate.example.com:16666` |
| Web UI 用户名 / 密码 | 必填；读写都靠它，需要能直接用 Basic 认证访问该地址 |
| 车辆 ID | 默认 `1` |
| 车辆名称 | 选填；多车时按 Web UI 页面上的车名过滤 |
| TeslaMateApi 地址 | 选填，例如 `https://teslamateapi.example.com:16666` |
| TeslaMateApi 用户名 / 密码 | 选填；填写后列表会额外显示充入电量和 SOC |

密码由 Home Assistant 保存在配置条目中，卡片和前端都拿不到密码。

### 只用 Web UI 时的行为

集成会扫描 `/charge-cost/{id}` 页面来列出充电记录：404 表示不存在，连续 30 个 404 停止；结果缓存 1 小时。页面能读到时间、地点、`max(充入, 用能)` 合并电量、时长、经纬度、当前费用和车名，但读不到单独的充入电量/用能和 SOC（模板把两者合并成了一个标签）。因此卡片上的金额预览按这个合并电量估算；写入的 `per_kwh` 同样由 TeslaMate 按 `max(充入, 用能)` 计算，两者一致。SOC、续航、温度、功率等 rich 字段需填 TeslaMateApi 后才会显示。

首次打开卡片需要扫描一次，之后走缓存。多车场景建议填“车辆名称”。

## 卡片用法

**v1.2.0 起无需手动安装卡片 JS**：集成加载时会自动把卡片放到 `config/www/community/ha-teslamate-charge-cost/teslamate-charge-cost-card.js`，并自动注册为 Lovelace 资源 `/local/community/ha-teslamate-charge-cost/teslamate-charge-cost-card.js?v=1.2.58`（JavaScript 模块）。升级版本时会自动更新文件并刷新资源版本号。

卡片是 HA 原生 tile（磁贴）风格：圆形图标 + 名称 + 状态副标题，电脑端和手机端一致。支持图形化配置，添加卡片时可填写：

- **标题**：磁贴显示的名称
- **仅零费用**：只列出费用为 0 的记录（默认开）

弹窗内的充电记录列表**无条数上限**：首次加载最近 20 条，下拉到列表底部会自动加载下一批 20 条，直到全部载入（底部显示「已全部载入（共 N 条）」）。
- **状态实体**（选填）：如 `sensor.xxx`，磁贴副标题显示该实体的状态与单位
- **副标题**（选填）：自定义副标题文字，优先于状态实体
- **电池容量**（选填，默认 60 kWh）：Web UI-only 模式读不到 SOC，弹窗里用「本次充电量 ÷ 电池容量」估算显示进度条，填你的车型实际容量可让估算更准；填了 TeslaMateApi 时会显示真实 SOC 变化，此值不影响。

### 地图模块（可选）

在卡片图形编辑器的「地图（可选）」分组里配置，弹窗顶部会显示当前充电位置的缩略地图，点击可弹出全屏可缩放/拖动的地图：

- **底图服务**：
  - **关闭**（默认）：不显示地图。
  - **高德地图**：需在高德开放平台申请「Web端(JS API)」类型的 Key 与配套安全密钥 jsCode，填到下面两项。国内 GPS 坐标会自动通过内置的 GCJ-02 算法转换成高德坐标系后再打点（对齐高德底图，境外坐标不转换）。底图随 HA 明暗主题切换 `normal` / `dark`（含高德夜间样式）。
  - **CartoDB**：直接使用 TeslaMate 记录的原始 WGS-84 坐标；底图随主题切换 CARTO Voyager（亮）/ dark_all（暗）。可填 API Key（见下），留空则用免费 CARTO 底图。
- **高德 Web端 Key / 安全密钥 jsCode**：仅高德模式需要。
- **CARTO API Key**：仅 CartoDB 模式选填；在 carto.com 申请，以 `?key=` 附加到亮/暗两种 CARTO 瓦片 URL（明暗共用），留空则不加 key。用法与 [ha-map-card-recode](https://github.com/lonyii/ha-map-card-recode) 一致。
- 定位标记：蓝色圆形车图标，下方以小字标注充电地点（同 TeslaMate app）。
- 地图脚本按需加载：高德从 `webapi.amap.com`，Leaflet 从 `unpkg.com`。
- 地图开启时，弹窗内「充电费用设置」模块会自动上移到地图正下方，方便登记；点击缩略地图任意位置展开全屏可缩放/拖动大图。
- 坐标来源：TeslaMate 充电记录自带的经纬度（Web UI `/charge-cost/:id` 页或 TeslaMateApi 均可），无坐标的记录不显示地图。

如果你的 HA 使用 YAML 模式管理 Lovelace 资源，自动注册会跳过，请手动在 `configuration.yaml` 的 `lovelace.resources` 里添加：

```yaml
- url: /local/community/ha-teslamate-charge-cost/teslamate-charge-cost-card.js
  type: module
```

然后添加卡片：

```yaml
type: custom:teslamate-charge-cost-card
title: 登记充电费用
name: 充电费用                  # 徽章编辑器里显示的名称
icon: mdi:flash                 # 可选，任意 HA 图标名，默认 mdi:flash
only_zero_cost: true
entity: sensor.teslamate_cost   # 可选，磁贴副标题显示该实体状态
subtitle: ""                    # 可选，自定义副标题（优先于 entity）
```

图形配置页里"名称 / 标题"会同时写入 `name` 和 `title`，"图标"使用 HA 原生图标选择器（支持搜索和预览）。

### 作为徽章（badge）显示

v1.2.16 起支持放进视图顶部的徽章区，v1.2.27 起外观与 HA 原生徽章完全一致（透明背景、16px 图标、14px 常规字重、3px 间距），点击弹出登记窗口：

```yaml
badges:
  - type: custom:teslamate-charge-cost-card
    name: 充电费用
    title: 充电费用
```

新版 HA 的**标头徽章**（视图顶部的"标头 卡片"里的徽章区，v1.2.19 起支持）同样可用。在标头卡片的 `badges` 里加一项即可：

```yaml
type: heading
heading: Tesla
badges:
  - type: custom:teslamate-charge-cost-card
    name: 充电费用
    title: 充电费用
```

**务必配置 `name`**：HA 徽章编辑器用 `name` 作为列表显示名称，不填就只会显示 `custom:teslamate-charge-cost-card`。图形配置页里填写"名称 / 标题"会自动同时写入 `name` 和 `title`。

若编辑器提示"不支持可视化编辑器 / badges 选项不可用"，属正常现象（自定义徽章无法可视化编辑），直接用 YAML 配置即可，不影响显示。

徽章模式下副标题空间有限，默认显示标题；若配置了 `entity` 或 `subtitle` 则显示其值。

如果用 HACS 安装前端资源，也可以在 HACS 的 Lovelace 插件中添加本仓库的 `www` 目录。

## Service

也可直接在自动化或开发者工具中调用：

```yaml
service: teslamate_charge_cost.set_cost
data:
  charge_id: 103
  mode: per_kwh
  value: 1.2
```

`mode` 可选 `total`、`per_kwh`、`per_minute`。`per_kwh` 与 `per_minute` 由 TeslaMate 自己按表单规则计算总费用。

## 本地测试页面

用浏览器打开 `test/index.html`，可以在没有 Home Assistant 的环境下预览弹窗、切换记录、修改计价方式和查看金额预览。页面里的充电数据全是示例，点击保存只会弹出提示，不会写任何数据。充电记录下拉在选中记录、点击/触摸选择器以外区域、或滚动弹窗内容时都会自动折叠；只想翻看记录列表时，在列表内部滚动不会折叠。展开后标题右侧还会出现「收起」按钮，点它即可强行关掉列表。

如果操作表现与上述不符，通常是浏览器仍加载了旧 JS：打开浏览器控制台应能看到 `[tmcc] teslamate-charge-cost-card.js v1.2.58 loaded`，弹窗遮罩元素的 `data-version` 也应为 `1.2.58`；否则请在 HACS 升级后重启 HA，并用 Ctrl+F5（手机端清除浏览器缓存）强刷。

## 说明

- TeslaMate 官方没有公开 API，数据库结构也不保证稳定；本项目写入的是 Web UI 官方费用表单，升级 TeslaMate 后通常仍然可用。
- 如果 Web UI 前置了 WebAuth 登录页，请确保填写的账号可以直接通过 Basic 认证访问 TeslaMate，而不是被跳转到独立登录页。
- 本集成不会在仓库、日志或前端暴露任何凭据。
