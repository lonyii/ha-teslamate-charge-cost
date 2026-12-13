# TeslaMate Charge Cost for Home Assistant

一个 HACS 可安装的 Home Assistant 自定义集成 + Lovelace 卡片，用来在 HA 里登记 TeslaMate 的充电费用。

- 电脑端居中弹窗，手机端底部弹层
- 默认选中最后一次充电记录，可下拉切换其他零费用记录
- 支持三种计价方式：总金额 / 每度电 / 每分钟，金额实时预览
- 认证信息只在 Home Assistant 配置页面填写，不写入 YAML，仓库中不含任何密码
- 写入走 TeslaMate Web UI 自带的费用编辑表单（Phoenix LiveView），不需要数据库账号

## 安装

1. HACS → 右上角菜单 → **自定义存储库**
2. 仓库地址填写：`https://github.com/lonyii/ha-teslamate-charge-cost`
3. 类别选择 **Integration（集成）**，添加后搜索 `TeslaMate Charge Cost` 并安装
4. 重启 Home Assistant
5. 设置 → 设备与服务 → 添加集成 → 搜索 `TeslaMate Charge Cost`

## 配置页填写内容

| 字段 | 说明 |
|---|---|
| TeslaMateApi 地址 | 例如 `https://teslamateapi.example.com:16666` |
| TeslaMateApi 用户名 / 密码 | 只读接口凭据，用来拉取充电记录 |
| TeslaMate Web UI 地址 | 例如 `https://teslamate.example.com:16666` |
| Web UI 用户名 / 密码 | 用来写入费用；需要能直接用 Basic 认证访问该地址 |
| 车辆 ID | 默认 `1` |

密码由 Home Assistant 保存在配置条目中，卡片和前端都拿不到密码。

## 卡片用法

把 `www/teslamate-charge-cost-card.js` 复制到 HA 的 `config/www/` 目录，然后在 Lovelace 资源里添加：

```yaml
url: /local/teslamate-charge-cost-card.js
type: module
```

再添加卡片：

```yaml
type: custom:teslamate-charge-cost-card
title: 登记充电费用
limit: 20
only_zero_cost: true
```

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

用浏览器打开 `test/index.html`，可以在没有 Home Assistant 的环境下预览弹窗、切换记录、修改计价方式和查看金额预览。页面里的充电数据全是示例，点击保存只会弹出提示，不会写任何数据。

## 说明

- TeslaMate 官方没有公开 API，数据库结构也不保证稳定；本项目写入的是 Web UI 官方费用表单，升级 TeslaMate 后通常仍然可用。
- 如果 Web UI 前置了 WebAuth 登录页，请确保填写的账号可以直接通过 Basic 认证访问 TeslaMate，而不是被跳转到独立登录页。
- 本集成不会在仓库、日志或前端暴露任何凭据。
