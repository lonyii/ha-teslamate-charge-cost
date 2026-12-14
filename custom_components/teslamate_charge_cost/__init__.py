"""The TeslaMate Charge Cost integration."""

from __future__ import annotations

import asyncio
import logging
import shutil
from pathlib import Path

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.components.lovelace import LOVELACE_DATA
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

from .client import TeslaMateClient
from .const import (
    CARD_DEFAULTS,
    CONF_AMAP_KEY,
    CONF_AMAP_SECURITY,
    CONF_BATTERY_CAPACITY,
    CONF_CAR_ID,
    CONF_CARD_ICON,
    CONF_CARTO_KEY,
    CONF_ENTITY,
    CONF_MAP_PROVIDER,
    CONF_ONLY_ZERO_COST,
    CONF_SUBTITLE,
    CONF_TITLE,
    DOMAIN,
    MODES,
    SERVICE_SET_COST,
    WS_CHARGE_DETAIL,
    WS_CONFIG,
    WS_LIST_CHARGES,
)

_LOGGER = logging.getLogger(__name__)

CARD_VERSION = "2.5.7"
CARD_FILENAME = "teslamate-charge-cost-card.js"
CARD_PATH = f"/local/community/ha-teslamate-charge-cost/{CARD_FILENAME}"
CARD_RESOURCE_URL = f"{CARD_PATH}?v={CARD_VERSION}"

SERVICE_SCHEMA = vol.Schema(
    {
        vol.Required("charge_id"): cv.positive_int,
        vol.Required("mode"): vol.In(MODES),
        vol.Required("value"): vol.Coerce(float),
        vol.Optional("config_entry_id"): str,
    }
)


def _copy_card_file(hass: HomeAssistant) -> None:
    """Install the bundled card into <config>/www, updating it when changed."""
    source = Path(__file__).with_name("card.js")
    www_dir = Path(hass.config.path("www", "community", "ha-teslamate-charge-cost"))
    www_dir.mkdir(parents=True, exist_ok=True)
    target = www_dir / CARD_FILENAME
    if target.exists() and target.read_bytes() == source.read_bytes():
        return
    shutil.copyfile(source, target)
    _LOGGER.info("Installed Lovelace card at %s", target)


async def _async_register_lovelace_resource(hass: HomeAssistant) -> None:
    """Register the card as a Lovelace module resource in storage mode."""
    lovelace = None
    for _ in range(30):
        lovelace = hass.data.get(LOVELACE_DATA)
        if lovelace is not None:
            break
        await asyncio.sleep(1)

    if lovelace is None:
        _LOGGER.debug("Lovelace not ready yet; card resource was not auto-registered")
        return
    if getattr(lovelace, "resource_mode", "storage") != "storage":
        _LOGGER.debug("Lovelace resources use YAML mode; skipping auto-registration")
        return

    collection = getattr(lovelace, "resources", None)
    if collection is None or not hasattr(collection, "async_create_item"):
        return
    items = collection.async_items() if hasattr(collection, "async_items") else []
    existing = next(
        (item for item in items if (item.get("url") or "").split("?", 1)[0] == CARD_PATH),
        None,
    )
    if existing is not None:
        if existing.get("url") != CARD_RESOURCE_URL and hasattr(collection, "async_update_item"):
            await collection.async_update_item(
                existing["id"], {"res_type": "module", "url": CARD_RESOURCE_URL}
            )
            _LOGGER.info("Updated Lovelace resource %s", CARD_RESOURCE_URL)
        return
    await collection.async_create_item({"res_type": "module", "url": CARD_RESOURCE_URL})
    _LOGGER.info("Registered Lovelace resource %s", CARD_RESOURCE_URL)


async def _async_auto_setup_card(hass: HomeAssistant) -> None:
    try:
        await hass.async_add_executor_job(_copy_card_file, hass)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Failed to install TeslaMate charge cost card file")
    try:
        await _async_register_lovelace_resource(hass)
    except Exception:  # noqa: BLE001
        _LOGGER.exception("Failed to auto-register TeslaMate charge cost card resource")


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    hass.data.setdefault(DOMAIN, {})
    hass.async_create_task(_async_auto_setup_card(hass))

    @websocket_api.websocket_command(
        {
            vol.Required("type"): WS_LIST_CHARGES,
            vol.Optional("limit", default=20): vol.All(vol.Coerce(int), vol.Range(min=1)),
            vol.Optional("offset", default=0): vol.All(vol.Coerce(int), vol.Range(min=0)),
            vol.Optional("only_zero_cost", default=True): cv.boolean,
            vol.Optional("config_entry_id"): str,
        }
    )
    def websocket_list_charges(hass, connection, msg):
        hass.async_create_task(_handle_list_charges(hass, connection, msg))

    @websocket_api.websocket_command(
        {
            vol.Required("type"): WS_CHARGE_DETAIL,
            vol.Required("charge_id"): cv.positive_int,
            vol.Optional("config_entry_id"): str,
        }
    )
    def websocket_charge_detail(hass, connection, msg):
        hass.async_create_task(_handle_charge_detail(hass, connection, msg))

    @websocket_api.websocket_command(
        {
            vol.Required("type"): WS_CONFIG,
            vol.Optional("config_entry_id"): str,
        }
    )
    def websocket_config(hass, connection, msg):
        connection.send_result(msg["id"], _build_card_config(hass, msg.get("config_entry_id")))

    websocket_api.async_register_command(hass, websocket_list_charges)
    websocket_api.async_register_command(hass, websocket_charge_detail)
    websocket_api.async_register_command(hass, websocket_config)
    return True


def _build_card_config(hass: HomeAssistant, entry_id: str | None = None) -> dict:
    """Build card config from the integration options for one vehicle."""
    entries = hass.config_entries.async_entries(DOMAIN) if hasattr(hass, "config_entries") else []
    entry = None
    if entry_id:
        entry = next((e for e in entries if e.entry_id == entry_id), None)
    if entry is None:
        entry = next(iter(entries), None)
    if entry is None:
        return {}
    cfg = {**entry.data, **entry.options}
    title = cfg.get(CONF_TITLE, CARD_DEFAULTS[CONF_TITLE])
    icon = cfg.get(CONF_CARD_ICON) or CARD_DEFAULTS[CONF_CARD_ICON]
    # 旧默认值 ￥ 自动迁移到更合适的 mdi 图标（用户显式设成 ￥ 的也会被迁移，影响很小）
    if icon == "￥":
        icon = CARD_DEFAULTS[CONF_CARD_ICON]
    return {
        "title": title or None,
        "name": title or None,
        "icon": icon,
        "only_zero_cost": cfg.get(CONF_ONLY_ZERO_COST, CARD_DEFAULTS[CONF_ONLY_ZERO_COST]),
        "entity": cfg.get(CONF_ENTITY, CARD_DEFAULTS[CONF_ENTITY]),
        "subtitle": cfg.get(CONF_SUBTITLE, CARD_DEFAULTS[CONF_SUBTITLE]),
        "battery_capacity": cfg.get(CONF_BATTERY_CAPACITY, CARD_DEFAULTS[CONF_BATTERY_CAPACITY]),
        "map_provider": cfg.get(CONF_MAP_PROVIDER, CARD_DEFAULTS[CONF_MAP_PROVIDER]),
        "amap_key": cfg.get(CONF_AMAP_KEY, CARD_DEFAULTS[CONF_AMAP_KEY]),
        "amap_security": cfg.get(CONF_AMAP_SECURITY, CARD_DEFAULTS[CONF_AMAP_SECURITY]),
        "carto_key": cfg.get(CONF_CARTO_KEY, CARD_DEFAULTS[CONF_CARTO_KEY]),
    }


async def _handle_charge_detail(hass, connection, msg):
    client = _get_client(hass, msg.get("config_entry_id"))
    try:
        detail = await client.async_charge_detail(msg["charge_id"])
        connection.send_result(msg["id"], detail)
    except Exception as err:  # noqa: BLE001
        _LOGGER.exception("Failed to load TeslaMate charge detail")
        connection.send_error(msg["id"], "detail_failed", str(err))


async def _handle_list_charges(hass, connection, msg):
    client = _get_client(hass, msg.get("config_entry_id"))
    try:
        result = await client.async_list_charges(
            limit=msg.get("limit", 20),
            only_zero_cost=msg.get("only_zero_cost", True),
            offset=msg.get("offset", 0),
        )
        connection.send_result(msg["id"], result)
    except Exception as err:  # noqa: BLE001
        _LOGGER.exception("Failed to list TeslaMate charges")
        connection.send_error(msg["id"], "list_failed", str(err))


def _get_client(hass: HomeAssistant, entry_id: str | None = None) -> TeslaMateClient:
    entries = hass.data.get(DOMAIN, {})
    if entry_id and entry_id in entries:
        return entries[entry_id]
    # 跳过 f"{entry_id}_coord" 键，只返回 TeslaMateClient
    clients = [v for k, v in entries.items() if not k.endswith("_coord")]
    if not clients:
        raise HomeAssistantError("TeslaMate Charge Cost 尚未配置")
    return clients[0]


async def async_setup_entry(hass: HomeAssistant, entry) -> bool:
    # options 中的连接信息优先于初始 data，便于在 UI 里直接修改配置
    config = {**entry.data, **entry.options}
    client = TeslaMateClient(hass, config)
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = client

    # sensor 平台复用同一个 client；coordinator 由 sensor.py 创建并存到 f"{entry_id}_coord"
    await hass.config_entries.async_forward_entry_setups(entry, ["sensor"])

    async def _async_update_listener(hass: HomeAssistant, entry) -> None:
        await hass.config_entries.async_reload(entry.entry_id)

    entry.async_on_unload(entry.add_update_listener(_async_update_listener))

    async def async_set_cost(call):
        entry_id = call.data.get("config_entry_id")
        client = _get_client(hass, entry_id)
        try:
            result = await client.async_set_cost(
                charge_id=call.data["charge_id"],
                mode=call.data["mode"],
                value=call.data["value"],
            )
            _LOGGER.info("TeslaMate charge cost written: %s", result)
        except Exception as err:  # noqa: BLE001
            raise HomeAssistantError(f"写入 TeslaMate 充电费用失败: {err}") from err
        # 写费用后立即刷新 sensor（不等待 5 分钟轮询）
        coordinators = hass.data.get(DOMAIN, {})
        targets = [entry_id] if entry_id and f"{entry_id}_coord" in coordinators else [
            k[:-6] for k in coordinators if k.endswith("_coord")
        ]
        for eid in targets:
            coord = coordinators.get(f"{eid}_coord")
            if coord:
                await coord.async_request_refresh()

    if not hass.services.has_service(DOMAIN, SERVICE_SET_COST):
        hass.services.async_register(DOMAIN, SERVICE_SET_COST, async_set_cost, schema=SERVICE_SCHEMA)

    return True


async def async_unload_entry(hass: HomeAssistant, entry) -> bool:
    unload_ok = await hass.config_entries.async_unload_platforms(entry, ["sensor"])
    if unload_ok:
        hass.data.get(DOMAIN, {}).pop(f"{entry.entry_id}_coord", None)
        hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
    if not hass.data.get(DOMAIN) and hass.services.has_service(DOMAIN, SERVICE_SET_COST):
        hass.services.async_remove(DOMAIN, SERVICE_SET_COST)
    return unload_ok
