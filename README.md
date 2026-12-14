# TeslaMate Charge Cost for Home Assistant

一个 HACS 可安装的 Home Assistant 自定义集成 + Lovelace 卡片，用来在 HA 里登记 TeslaMate 的充电费用。

- 电脑端居中弹窗，手机端底部弹层
- 默认选中最后一次充电记录，可下拉切换其他零费用记录（无条数上限，滚动到底自动加载下一批）
- 支持三种计价方式：总金额 / 每度电 / 每分钟，金额实时预览
- 默认只用一组 TeslaMate Web UI 账号即可读写；TeslaMateApi 字段保留为选填，填上后可显示充入电量和 SOC
- 认证信息只在 Home Assistant 配置页面填写，不写入 YAML，仓库中不含任何密码
- 写入走 TeslaMate Web UI 自带的费用编辑表单（Phoenix LiveView），不需要数据库账号
- 可选的充电位置地图模块：高德地图（自动把 GPS 坐标转成国内 GCJ-02 坐标系）或 CartoDB（原始坐标、免费无需 Key），跟随 HA 明暗主题切换底图；点击缩略图弹出全屏可缩放/拖动地图
- 提供 4 个 sensor 实体：充电费用、待登记充电数、最近一次充电量、最近一次充电时间；写费用后立即刷新，另有 5 分钟定时兜底（见[Sensor 实体](#六sensor-实体)）
- 卡片和地图弹窗支持 ESC 键退出

> 当前版本：**v2.4.2**

---

## 目录

- [一、前置条件](#一前置条件)
- [二、TeslaMate 侧准备](#二teslamate-侧准备)
- [三、安装部署](#三安装部署)
  - [方式 A：HACS（推荐）](#方式-ahacs推荐)
  - [方式 B：手动安装](#方式-b手动安装)
  - [方式 C：仅前端卡片 / HACS Lovelace 插件](#方式-c仅前端卡片--hacs-lovelace-插件)
- [四、添加集成与配置](#四添加集成与配置)
- [五、添加卡片](#五添加卡片)
  - [图形界面添加（推荐）](#图形界面添加推荐)
  - [YAML 添加](#yaml-添加)
  - [作为徽章 badge 显示](#作为徽章-badge-显示)
  - [YAML 模式资源注册](#yaml-模式资源注册)
  - [可选地图模块](#可选地图模块)
- [六、Sensor 实体](#六sensor-实体)
- [七、Service 调用](#七service-调用)
- [八、升级与卸载](#八升级与卸载)
- [九、验证与故障排查](#九验证与故障排查)
- [十、依赖说明（TeslaMate 与 TeslaMateApi）](#十依赖说明teslamate-与-teslamateapi)
- [十一、本地测试页面](#十一本地测试页面)
- [十二、安全说明](#十二安全说明)

---

## 一、前置条件

| 条件 | 要求 | 说明 |
|---|---|---|
| Home Assistant | 较新版本（支持 config flow 与 Lovelace 资源自动注册，建议 2023.x 及以上） | 本集成用 `config_flow`，无需 YAML 配置 |
| TeslaMate | **必须**已部署并可访问 | 费用写入依赖它的 Web UI 表单，见[第二节](#二teslamate-侧准备) |
| TeslaMateApi | 选填 | 只在需要 SOC / 续航 / 温度 / 功率 / 电池加热等 rich 字段时才需要 |
| 网络 | HA 能访问 TeslaMate Web UI 地址 | 反向代理需允许 Basic 认证头透传，见[第二节](#二teslamate-侧准备) |
| 高德 Key（仅高德地图模式） | 高德开放平台「Web端(JS API)」Key + 安全密钥 jsCode | 用 CartoDB 或关闭地图则不需要 |

> 本集成不依赖任何 Python 第三方包（`manifest.json` 的 `requirements` 为空），也**不需要** TeslaMate 的 PostgreSQL 数据库账号。

---

## 二、TeslaMate 侧准备

本集成通过 TeslaMate Web UI 的官方费用编辑页 `/charge-cost/{id}` 读写数据，因此 TeslaMate 必须满足：

1. **Web UI 可访问**：确认浏览器能打开 `https://teslamate.example.com:16666`（地址按你实际部署填写）。
2. **Basic 认证可直接通过**：填写的账号密码必须能直接用 HTTP Basic 认证访问该地址。
   - ⚠️ 如果 TeslaMate 前面挂了 WebAuth / Authelia / OAuth 等独立登录页，访问会跳转到登录界面而不是弹出 Basic 认证，本集成将无法连接。请为该地址配置 Basic 认证，或改用直接暴露 TeslaMate 的地址。
3. **确认车辆 ID**：TeslaMate 里第一辆车通常是 `car_id = 1`，多辆车时按实际情况填写；「车辆名称」用于多车时按 Web UI 页面上的车名过滤记录。
4. **（可选）TeslaMateApi**：如果希望卡片显示真实 SOC、续航、室外温度、功率、电池加热等字段，需另部署 [tobiasehlert/teslamateapi](https://github.com/tobiasehlert/teslamateapi)（读取同一个 PostgreSQL 库并暴露 REST API），并在集成配置里填它的地址与账号。不填也能正常登记费用。

**反向代理注意**（Nginx / Traefik / Caddy 等）：
- 必须把 `Authorization` 请求头透传给后端，否则 Basic 认证失效：
  ```nginx
  proxy_set_header Authorization $http_authorization;
  ```
- Bearer/API 地址同样需要能带 Basic 认证访问（若使用 TeslaMateApi）。

---

## 三、安装部署

### 方式 A：HACS（推荐）

这是最省事的方式，前端卡片会自动安装并注册。

1. 打开 Home Assistant → **HACS** → 右上角「⋮」菜单 → **自定义存储库**。
2. 在「存储库」一栏填写：
   ```
   https://github.com/lonyii/ha-teslamate-charge-cost
   ```
3. 类别选择 **Integration（集成）**，点击添加。
4. 在 HACS 中搜索 `TeslaMate Charge Cost`，点击安装。
5. **重启 Home Assistant**。
6. 继续[第四节：添加集成与配置](#四添加集成与配置)。

> 安装后集成会在加载时自动把卡片 JS 复制到 `config/www/community/ha-teslamate-charge-cost/teslamate-charge-cost-card.js`，并注册为 Lovelace 模块资源（带 `?v=版本号`）。升级时自动更新文件与版本号。

### 方式 B：手动安装

不用 HACS 时，直接拷贝文件：

1. 从 [Releases](https://github.com/lonyii/ha-teslamate-charge-cost/releases) 或仓库下载源码。
2. 把整个 `custom_components/teslamate_charge_cost/` 目录复制到 HA 配置目录下的 `custom_components/`，最终结构应为：
   ```
   <HA配置目录>/
   └── custom_components/
       └── teslamate_charge_cost/
           ├── __init__.py
           ├── card.js
           ├── client.py
           ├── config_flow.py
           ├── const.py
           ├── manifest.json
           ├── services.yaml
           └── strings.json
   ```
3. **重启 Home Assistant**。
4. 继续[第四节：添加集成与配置](#四添加集成与配置)。

> 手动安装同样会自动复制卡片 JS 并注册 Lovelace 资源（在 storage 模式下），无需单独处理前端文件。

### 方式 C：仅前端卡片 / HACS Lovelace 插件

如果你只需要卡片文件（例如自行管理后端），可以：

- 在 HACS 里以 **Lovelace** 类别添加本仓库，或
- 直接取仓库 `www/teslamate-charge-cost-card.js`，放到 `config/www/community/ha-teslamate-charge-cost/`，然后按[YAML 模式资源注册](#yaml-模式资源注册)手动注册。

> 注意：仅装前端卡片时，后端集成（WebSocket 接口、费用写入服务）仍需按方式 A/B 安装，否则卡片无法读取记录和保存费用。

---

## 四、添加集成与配置

1. Home Assistant → **设置** → **设备与服务** → **添加集成** → 搜索 `TeslaMate Charge Cost`。
2. 按表单填写，保存时会校验能否连上 TeslaMate。

| 字段 | 必填 | 说明 |
|---|---|---|
| TeslaMate Web UI 地址 (`base_url`) | ✅ | 例如 `https://teslamate.example.com:16666`，末尾斜杠会自动去掉 |
| Web UI 用户名 (`username`) | ✅ | 能直接 Basic 认证访问 TeslaMate 的账号 |
| Web UI 密码 (`password`) | ✅ | 读写都靠它 |
| 车辆 ID (`car_id`) | ✅ | 正整数，默认 `1` |
| 车辆名称 (`car_name`) | 选填 | 多车时按 Web UI 页面上的车名过滤 |
| TeslaMateApi 地址 (`api_url`) | 选填 | 例如 `https://teslamateapi.example.com:16666` |
| TeslaMateApi 用户名 (`api_username`) | 选填 | 填了 API 地址后按需填写 |
| TeslaMateApi 密码 (`api_password`) | 选填 | 同上 |

- 配置完成后会生成一个名为 `TeslaMate 车辆 {car_id}` 的集成条目；多辆车可重复添加，用不同车辆 ID/名称区分。
- 保存失败常见原因见[故障排查](#八验证与故障排查)：`cannot_connect_web`（Web UI 连不上）、`cannot_connect_api`（TeslaMateApi 连不上）、`invalid_url`（地址格式不对）。

**修改配置**：进入该集成条目 → **配置**（选项），可改全部连接字段和**卡片默认配置**，保存后自动重新加载，无需删除重建。密码由 HA 保存在配置条目中，卡片和前端都拿不到。

### 在集成里配置卡片默认值

卡片的配置项（标题、图标、仅零费用、状态实体、副标题、电池容量、地图服务与 Key）现在也可以在**集成条目的「配置」页**里设置，每辆车独立一份。保存后卡片会自动读取这些值作为默认值——包括从实体卡片 `tap_action` 触发打开的弹窗（无需在卡片 YAML 里重复填地图 Key、电池容量等）。

| 集成配置字段 | 对应卡片配置项 | 默认值 |
|---|---|---|
| 卡片标题 | `title` / `name` | 登记充电费用 |
| 卡片图标 | `icon` | mdi:currency-cny |
| 仅显示零费用记录 | `only_zero_cost` | 开 |
| 状态实体 | `entity` | 空 |
| 副标题 | `subtitle` | 空 |
| 电池容量 kWh | `battery_capacity` | 60 |
| 地图服务 | `map_provider` | none |
| 高德 Key / 安全密钥 | `amap_key` / `amap_security` | 空 |
| CARTO API Key | `carto_key` | 空 |

**优先级**：卡片 YAML 里写了同名字段时，以卡片 YAML 为准；没写的才用集成里的默认值。已有卡片无需改动即可继续工作。

---

## 五、添加卡片

### 完整配置示例（可直接复制）

下面是一份整合了所有用法的视图 YAML，按需删减即可。实体 ID 以车辆 1 为例（`car1`），多车时换成对应编号。

```yaml
type: vertical-stack
cards:
  # 1) 标头徽章：视图顶部一行小图标，点击弹出登记窗口
  - type: heading
    heading_style: title
    icon: mdi:battery-clock
    heading: 充电
    badges:
      - type: custom:teslamate-charge-cost-card
        name: 充电费用                    # 徽章编辑器显示名，必填
        title: 详情                       # 弹窗标题
        icon: mdi:currency-usd            # 图标，默认 mdi:currency-cny

  # 2) 磁贴卡片：完整字段（大部分已在集成「配置」页设过，这里可只留 type）
  - type: custom:teslamate-charge-cost-card
    title: 登记充电费用
    name: 充电费用
    icon: mdi:currency-cny
    only_zero_cost: true                  # 只列未登记费用的充电
    entity: sensor.teslamate_che_liang_1_chong_dian_fei_yong_car1  # 副标题显示该实体值，选填
    subtitle: ""                          # 自定义副标题，优先于 entity
    battery_capacity: 62.5                # kWh，仅无 SOC 时估算用，支持小数
    map_provider: amap                    # none / amap / carto
    amap_key: 你的高德Web端Key            # map_provider=amap 时必填
    amap_security: 你的高德安全密钥jsCode # 同上
    # carto_key: 你的CARTO_APIKey         # map_provider=carto 时选填

  # 3) 实体卡片：点「当前充电」的更多信息直接打开登记弹窗
  - type: entities
    title: 充电状态
    entities:
      - entity: sensor.teslamate_che_liang_1_dang_qian_chong_dian_car1
        name: 当前充电
        tap_action:
          action: more-info               # 本集成 sensor 会自动改成打开登记弹窗
      - entity: sensor.teslamate_che_liang_1_dai_deng_ji_chong_dian_shu_car1
        name: 待登记充电数
        tap_action:
          action: more-info
```

配套集成配置（设置 → 设备与服务 → TeslaMate 车辆 1 → 配置）：

```yaml
# 这些是集成选项页里填的值（在 UI 表单填写，不写进 YAML）
base_url: http://localhost:4000       # TeslaMate Web UI 地址
username: ""                          # 内网免密可留空
password: ""                          # 内网免密可留空
api_url: http://127.0.0.1:8080        # TeslaMateApi 地址（选填，填了才有 SOC/电量）
api_username: ""                      # 免密留空
api_password: ""                      # 免密留空
car_id: 1
car_name: ModelY                      # 多车过滤；用 API 时按 car_id 定位，此项不影响
# 卡片默认值（也可在集成配置页设置，卡片 YAML 写的优先）
card_icon: mdi:currency-cny
card_battery_capacity: 62.5
card_map_provider: amap
```

> 说明：集成是 service 类型，不产生需在 `configuration.yaml` 里写的配置项；上面第二段只是把集成选项页的字段列出来对照，**不用也不能写进 YAML**。

### 图形界面添加（推荐）

1. 进入任意视图 → 编辑 → 添加卡片 → 搜索 `TeslaMate Charge Cost`。
2. 图形化配置项：

| 配置项 | 说明 |
|---|---|
| 标题 / 名称 | 磁贴显示名称；`name` 和 `title` 会同时写入，徽章编辑器用 `name` 显示友好名称 |
| 图标 | HA 原生图标选择器（支持搜索预览、可自定义字符），默认 `mdi:currency-cny`；也可填任意 `mdi:xxx` 图标名 |
| 仅零费用 (`only_zero_cost`) | 只列费用为 0 的记录，默认开 |
| 状态实体 (`entity`) | 原生实体选择器下拉搜索（兼容手填），如 `sensor.xxx`，磁贴副标题显示该实体状态与单位 |
| 副标题 (`subtitle`) | 自定义副标题文字，优先于状态实体 |
| 电池容量 | 默认 60 kWh；Web UI-only 模式读不到 SOC 时，用它按「充电量 ÷ 容量」估算进度条 |

### YAML 添加

```yaml
type: custom:teslamate-charge-cost-card
title: 登记充电费用
name: 充电费用                  # 徽章编辑器里显示的名称
icon: mdi:currency-cny          # 可选，任意字符或 mdi:xxx 图标名，默认 mdi:currency-cny
only_zero_cost: true
entity: sensor.teslamate_cost   # 可选，磁贴副标题显示该实体状态
subtitle: ""                    # 可选，自定义副标题（优先于 entity）
battery_capacity: 60            # 可选，kWh，仅 Web UI-only 估算 SOC 用
```

卡片配置项说明：

- **chart / 地图等**：见下文[可选地图模块](#可选地图模块)。
- **电池容量**：Web UI-only 模式读不到 SOC，弹窗里用「本次充电量 ÷ 电池容量」估算显示进度条；填了 TeslaMateApi 时会显示真实 SOC 变化，此值不影响。

### 作为徽章 badge 显示

v1.2.16 起支持放进视图顶部的徽章区，v1.2.27 起外观与 HA 原生徽章完全一致（透明背景、16px 图标、14px 常规字重、3px 间距），点击弹出登记窗口：

```yaml
badges:
  - type: custom:teslamate-charge-cost-card
    name: 充电费用
    title: 充电费用
```

新版 HA 的**标头徽章**（视图顶部「标头 卡片」里的徽章区，v1.2.19 起支持）同样可用：

```yaml
type: heading
heading: Tesla
badges:
  - type: custom:teslamate-charge-cost-card
    name: 充电费用
    title: 充电费用
```

**务必配置 `name`**：HA 徽章编辑器用 `name` 作为列表显示名称，不填就只会显示 `custom:teslamate-charge-cost-card`。图形配置页里填写「名称 / 标题」会自动同时写入 `name` 和 `title`。

> 若编辑器提示「不支持可视化编辑器 / badges 选项不可用」，属正常现象（自定义徽章无法可视化编辑），直接用 YAML 配置即可，不影响显示。徽章模式下副标题空间有限，默认显示标题；若配置了 `entity` 或 `subtitle` 则显示其值。

### YAML 模式资源注册

集成在 **Lovelace storage 模式**（默认）下会自动注册卡片资源。如果 HA 使用 **YAML 模式**管理 Lovelace 资源（`lovelace: mode: yaml`），自动注册会跳过，需手动在 `configuration.yaml` 添加：

```yaml
lovelace:
  mode: yaml
  resources:
    - url: /local/community/ha-teslamate-charge-cost/teslamate-charge-cost-card.js
      type: module
```

> 注册后如版本升级，URL 里的 `?v=` 不会自动变，手机端可能缓存旧 JS。遇到「改了没生效」时，手动把 URL 改成 `...card.js?v=最新版本号`（如 `?v=2.4.2`），或在手机浏览器/HA App 里清缓存后强刷。

### 可选地图模块

在卡片图形编辑器的「地图（可选）」分组里配置，弹窗顶部会显示当前充电位置的缩略地图，点击可弹出全屏可缩放/拖动的地图：

- **底图服务**：
  - **关闭**（默认）：不显示地图。
  - **高德地图**：需在高德开放平台申请「Web端(JS API)」类型的 Key 与配套安全密钥 jsCode，填到下面两项。国内 GPS 坐标会自动通过内置 GCJ-02 算法转换成高德坐标系后再打点（境外坐标不转换）。底图随 HA 明暗主题切换 `normal` / `dark`（含高德夜间样式）。
  - **CartoDB**：直接使用 TeslaMate 记录的原始 WGS-84 坐标；底图随主题切换 CARTO Voyager（亮）/ dark_all（暗）。可填 API Key，留空则用免费 CARTO 底图。
- **高德 Web端 Key / 安全密钥 jsCode**：仅高德模式需要。
- **CARTO API Key**：仅 CartoDB 模式选填；在 carto.com 申请，以 `?key=` 附加到亮/暗两种 CARTO 瓦片 URL（明暗共用），留空则不加 key。用法与 [ha-map-card-recode](https://github.com/lonyii/ha-map-card-recode) 一致。
- 定位标记：蓝色圆形车图标，下方以小字标注充电地点（同 TeslaMate app）。
- 地图脚本按需加载：高德从 `webapi.amap.com`，Leaflet 从 `unpkg.com`（HA 需能访问这些 CDN）。
- 地图开启时，弹窗内「充电费用设置」模块会自动上移到地图正下方。
- 坐标来源：TeslaMate 充电记录自带的经纬度，无坐标的记录不显示地图。

---

## 六、Sensor 实体

集成会为每辆车创建 4 个 sensor 实体（在「设置 → 设备与服务 → TeslaMate Charge Cost → 实体」里查看）：

| 实体 | 单位 | 说明 |
|---|---|---|
| 充电费用 car{N} | ¥ | 最近一次充电记录的费用金额（零费用为 0） |
| 待登记充电数 car{N} | 条 | 当前费用为 0、尚未登记的充电记录数 |
| 最近一次充电量 car{N} | kWh | 最近一次充电的电量；填了 TeslaMateApi 用充入电量，未填用 Web UI 的合并电量 |
| 最近一次充电时间 car{N} | 时间戳 | 最近一次充电的开始时间 |
| 当前充电 car{N} | 充电记录 ID | 来自 TeslaMateApi `charges/current`；state 是当前充电记录 ID，未充电时为 unknown。属性含地址、电量、费用、SOC 等 |

- `{N}` 为车辆 ID（默认 1），多车时各自独立。
- **刷新机制**：卡片或 Service 写入费用后**立即刷新**这些 sensor；另有每 5 分钟定时轮询兜底外部改动。
- 这些实体可直接用于 HA 的磁贴卡片、自动化触发、历史曲线等任何需要 sensor 的地方。

### 点击实体卡片打开登记弹窗

本集成的 5 个 sensor 都带 `tmcc_open_dialog` 标记，点击它们的"更多信息"会**直接打开完整登记弹窗**（充电记录列表 + 费用表单 + 地图），而不是 HA 默认的 sensor 详情。最简配置：

```yaml
type: entities
entities:
  - entity: sensor.teslamate_che_liang_1_dang_qian_chong_dian_car1
    name: 当前充电
    tap_action:
      action: more-info
```

- 对其它（非本集成）实体，可用 `tap_action: fire-dom-event` + `teslamate_charge_cost: {}` 达到同样效果。
- 打开的是**完整登记弹窗**，与点卡片磁贴一致。
- 点击任意实体（不局限于本集成 sensor）都可用这个方式，只要配上 `tap_action: fire-dom-event` + `teslamate_charge_cost:`。

### 当前充电的状态颜色（需 card_mod）

"当前充电"实体的图标固定为 `mdi:ev-station`，并带 `is_charging` 属性（充电中 `true`、未充电 `false`）。HA 原生不会给 sensor 自动上状态色，配合 [card_mod](https://github.com/thomasloven/lovelace-card-mod) 可让它**充电中绿色、未充电灰色**。

entities 卡片（实体行图标着色）：

```yaml
type: entities
entities:
  - entity: sensor.teslamate_che_liang_1_dang_qian_chong_dian_car1
    name: 当前充电
    card_mod:
      style: |
        :host {
          {% if state_attr(config.entity, 'is_charging') %}
          --paper-item-icon-color: var(--state-sensor-battery-charging-on-color, #4caf50);
          {% else %}
          --paper-item-icon-color: #9e9e9e;
          {% endif %}
        }
```

tile 卡片：

```yaml
type: tile
entity: sensor.teslamate_che_liang_1_dang_qian_chong_dian_car1
name: 当前充电
icon: mdi:ev-station
card_mod:
  style: |
    ha-state-icon {
      {% if state_attr(config.entity, 'is_charging') %}
      color: #4caf50;
      {% else %}
      color: #9e9e9e;
      {% endif %}
    }
```

标头徽章（badge）：

```yaml
type: heading
badges:
  - type: entity
    entity: sensor.teslamate_che_liang_1_dang_qian_chong_dian_car1
    name: 当前充电
    card_mod:
      style: |
        :host {
          {% if state_attr(config.entity, 'is_charging') %}
          --badge-color: #4caf50;
          {% else %}
          --badge-color: #9e9e9e;
          {% endif %}
        }
```

> 颜色值 `#4caf50`（绿）/ `#9e9e9e`（灰）可按主题调整；也可用主题变量。未安装 card_mod 时图标仍正常显示，只是不随状态变色。

## 七、Service 调用

可在自动化或开发者工具 → 操作中调用：

```yaml
service: teslamate_charge_cost.set_cost
data:
  charge_id: 103
  mode: per_kwh
  value: 1.2
  # config_entry_id: xxxxxxxx   # 多车辆时指定配置条目 ID，留空用第一个
```

字段：

| 字段 | 必填 | 说明 |
|---|---|---|
| `charge_id` | ✅ | TeslaMate 的 `charging_process` id |
| `mode` | ✅ | `total`（总金额）/ `per_kwh`（每度电单价）/ `per_minute`（每分钟单价） |
| `value` | ✅ | 总金额或单价，取决于 `mode` |
| `config_entry_id` | 选填 | 多车辆时指定配置条目，留空使用第一个 |

> `per_kwh` 与 `per_minute` 的总费用由 TeslaMate 自己按表单规则计算。

---

## 八、升级与卸载

**升级（HACS）**：HACS → 找到本集成 → 更新 → 重启 HA。前端卡片文件与 Lovelace 资源版本号会自动更新。

**升级（手动）**：用新版文件覆盖 `custom_components/teslamate_charge_cost/` 整个目录 → 重启 HA。

**卸载**：
1. 设置 → 设备与服务 → 找到 `TeslaMate 车辆 X` 条目 → 删除。
2. HACS 中移除该集成（或手动删除 `custom_components/teslamate_charge_cost/`）。
3. 可选清理：删除 `config/www/community/ha-teslamate-charge-cost/` 目录，并在 Lovelace 资源里删掉对应条目。
4. 重启 HA。

---

## 九、验证与故障排查

**安装后快速自检清单**：

- [ ] HACS/手动安装后已重启 HA，集成无报错。
- [ ] 设置 → 设备与服务里能看到 `TeslaMate 车辆 X` 条目。
- [ ] 开发者工具 → 操作里有 `teslamate_charge_cost.set_cost` 服务。
- [ ] 视图里能添加 `TeslaMate Charge Cost` 卡片并正常显示磁贴。
- [ ] 点击磁贴弹出登记窗口，能看到充电记录列表。
- [ ] 浏览器控制台有 `[tmcc] teslamate-charge-cost-card.js v2.4.2 loaded`。

**常见问题**：

| 现象 | 原因 / 处理 |
|---|---|
| 配置保存报 `cannot_connect_web` | Web UI 地址不对、Basic 认证不通、或被独立登录页拦截。用浏览器无痕窗口直接访问该地址确认会弹出 Basic 认证。 |
| 配置报 `cannot_connect_api` | TeslaMateApi 地址/账号不对，或没部署。不需要 rich 字段就留空 API 三项。 |
| 配置报 `invalid_url` | 地址格式不对，需带 `http://` 或 `https://`。 |
| 卡片不显示 / 找不到自定义卡片 | 卡片 JS 未注册。storage 模式下重启会自动注册；YAML 模式按[上面](#yaml-模式资源注册)手动加资源。 |
| 电脑端正常、手机端样式旧或无道路 | 手机缓存了旧 JS。把资源 URL 的 `?v=` 升到最新版本号，或手机浏览器/HA App 清缓存后强刷。 |
| 记不了费用 / 保存失败 | TeslaMate 的 `/charge-cost/{id}` 表单结构变化，或账号无写权限。看 HA 日志里 `Failed to write TeslaMate charge cost` 详情。 |
| 列表为空 | 默认只列零费用记录；把卡片「仅零费用」关掉看看是否有已计费记录。 |
| SOC/功率/温度不显示 | 未填 TeslaMateApi。这是正常降级，登记费用不受影响。 |

**日志**：出现问题时在 HA 日志中搜 `teslamate_charge_cost` / `tmcc`，会打印连接、注册、写入的具体错误。

---

## 十、依赖说明（TeslaMate 与 TeslaMateApi）

本集成涉及两个独立项目，先厘清各自的角色：

| 项目 | 作用 | 本项目是否必须 |
|---|---|---|
| **TeslaMate**（[teslamate-org/teslamate](https://github.com/teslamate-org/teslamate)） | 车辆数据记录主程序（Phoenix + PostgreSQL + Grafana）。提供 Web UI、`/charge-cost/:id` 费用编辑页，数据落在其 PostgreSQL 库 | **必须**。写入费用只能走它的 Web UI LiveView 表单 |
| **TeslaMateApi**（[tobiasehlert/teslamateapi](https://github.com/tobiasehlert/teslamateapi)） | 第三方附加服务，读取同一个 PostgreSQL 库并暴露 REST API | **选填**。只影响充电详情里 richer 字段的展示 |

**关于"只靠 TeslaMate 能不能实现全部功能"——调研结论：不能，除非额外直连 TeslaMate 的数据库。**

- TeslaMate 官方**没有任何数据读取 API**。其路由里只有页面（首页、设置、`/charge-cost/:id` 等）、写费用接口、以及两个日志挂起/恢复接口。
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

**只用 Web UI 时的行为**：集成会扫描 `/charge-cost/{id}` 页面来列出充电记录——404 表示不存在，连续 30 个 404 停止；结果缓存 1 小时。页面能读到时间、地点、`max(充入, 用能)` 合并电量、时长、经纬度、当前费用和车名，但读不到单独的充入电量/用能和 SOC。卡片金额预览按这个合并电量估算；写入的 `per_kwh` 同样由 TeslaMate 按 `max(充入, 用能)` 计算，两者一致。首次打开卡片需要扫描一次，之后走缓存；多车场景建议填「车辆名称」。

---

## 十一、本地测试页面

用浏览器打开 `test/index.html`，可以在没有 Home Assistant 的环境下预览弹窗、切换记录、修改计价方式和查看金额预览。页面里的充电数据全是示例，点击保存只会弹出提示，不会写任何数据。充电记录下拉在选中记录、点击/触摸选择器以外区域、或滚动弹窗内容时都会自动折叠；只想翻看记录列表时，在列表内部滚动不会折叠。展开后标题右侧还会出现「收起」按钮，点它即可强行关掉列表。

如果操作表现与预期不符，通常是浏览器仍加载了旧 JS：打开浏览器控制台应能看到 `[tmcc] teslamate-charge-cost-card.js v2.4.2 loaded`，弹窗遮罩元素的 `data-version` 也应为 `2.4.2`；否则请在 HACS 升级后重启 HA，并用 Ctrl+F5（手机端清除浏览器缓存）强刷。

---

## 十二、安全说明

- TeslaMate 的账号密码只在 HA 集成配置页填写，由 HA 加密保存在配置条目中；前端卡片、浏览器、日志都拿不到密码。
- 写入操作通过 HA 后端代理调用 TeslaMate Web UI 表单，浏览器不直接接触 TeslaMate 凭据。
- 仓库中不含任何密码、Token 或真实站点地址。
- 如果 Web UI 前置了 WebAuth 登录页，请确保填写的账号可以直接通过 Basic 认证访问 TeslaMate，而不是被跳转到独立登录页。
- TeslaMate 官方没有公开 API，数据库结构也不保证稳定；本项目写入的是 Web UI 官方费用表单，升级 TeslaMate 后通常仍然可用。
