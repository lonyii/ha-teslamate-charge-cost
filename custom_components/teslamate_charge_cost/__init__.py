"""The TeslaMate Charge Cost integration."""

from __future__ import annotations

import logging

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import config_validation as cv

from .client import TeslaMateClient
from .const import (
    CONF_CAR_ID,
    DOMAIN,
    MODES,
    SERVICE_SET_COST,
    WS_LIST_CHARGES,
)

_LOGGER = logging.getLogger(__name__)

SERVICE_SCHEMA = vol.Schema(
    {
        vol.Required("charge_id"): cv.positive_int,
        vol.Required("mode"): vol.In(MODES),
        vol.Required("value"): vol.Coerce(float),
        vol.Optional("config_entry_id"): str,
    }
)


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    hass.data.setdefault(DOMAIN, {})

    @websocket_api.websocket_command(
        {
            vol.Required("type"): WS_LIST_CHARGES,
            vol.Optional("limit", default=20): vol.All(vol.Coerce(int), vol.Range(min=1, max=100)),
            vol.Optional("only_zero_cost", default=True): cv.boolean,
            vol.Optional("config_entry_id"): str,
        }
    )
    async def websocket_list_charges(hass, connection, msg):
        await _handle_list_charges(hass, connection, msg)

    websocket_api.async_register_command(hass, websocket_list_charges)
    return True


async def _handle_list_charges(hass, connection, msg):
    client = _get_client(hass, msg.get("config_entry_id"))
    try:
        charges = await client.async_list_charges(
            limit=msg.get("limit", 20),
            only_zero_cost=msg.get("only_zero_cost", True),
        )
        connection.send_result(msg["id"], {"charges": charges})
    except Exception as err:  # noqa: BLE001
        _LOGGER.exception("Failed to list TeslaMate charges")
        connection.send_error(msg["id"], "list_failed", str(err))


def _get_client(hass: HomeAssistant, entry_id: str | None = None) -> TeslaMateClient:
    entries = hass.data.get(DOMAIN, {})
    if entry_id and entry_id in entries:
        return entries[entry_id]
    if not entries:
        raise HomeAssistantError("TeslaMate Charge Cost 尚未配置")
    return next(iter(entries.values()))


async def async_setup_entry(hass: HomeAssistant, entry) -> bool:
    client = TeslaMateClient(hass, entry.data)
    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = client

    async def async_set_cost(call):
        client = _get_client(hass, call.data.get("config_entry_id"))
        try:
            result = await client.async_set_cost(
                charge_id=call.data["charge_id"],
                mode=call.data["mode"],
                value=call.data["value"],
            )
            _LOGGER.info("TeslaMate charge cost written: %s", result)
        except Exception as err:  # noqa: BLE001
            raise HomeAssistantError(f"写入 TeslaMate 充电费用失败: {err}") from err

    if not hass.services.has_service(DOMAIN, SERVICE_SET_COST):
        hass.services.async_register(DOMAIN, SERVICE_SET_COST, async_set_cost, schema=SERVICE_SCHEMA)

    return True


async def async_unload_entry(hass: HomeAssistant, entry) -> bool:
    hass.data.get(DOMAIN, {}).pop(entry.entry_id, None)
    if not hass.data.get(DOMAIN) and hass.services.has_service(DOMAIN, SERVICE_SET_COST):
        hass.services.async_remove(DOMAIN, SERVICE_SET_COST)
    return True
