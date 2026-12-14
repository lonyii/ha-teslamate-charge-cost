"""Sensor platform for TeslaMate Charge Cost.

Exposes a single sensor for the configured vehicle: the currently active
charging process. Clicking its "more info" opens the charge-cost dialog.
"""

from __future__ import annotations

from datetime import timedelta
import logging

from homeassistant.components.sensor import SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, CoordinatorEntity

from .const import CONF_CAR_ID, DOMAIN

_LOGGER = logging.getLogger(__name__)

UPDATE_INTERVAL = timedelta(minutes=5)


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Set up the current-charge sensor for one config entry."""
    client = hass.data[DOMAIN][entry.entry_id]
    coordinator = ChargeDataCoordinator(hass, client, entry)
    hass.data[DOMAIN][f"{entry.entry_id}_coord"] = coordinator

    await coordinator.async_config_entry_first_refresh()

    car_id = entry.data.get(CONF_CAR_ID, 1)
    prefix = f"car{car_id}"
    async_add_entities([CurrentChargeSensor(coordinator, entry, prefix, "current", "当前充电")])


class ChargeDataCoordinator(DataUpdateCoordinator[dict]):
    """Fetch the currently active charge for one vehicle."""

    def __init__(self, hass: HomeAssistant, client, entry: ConfigEntry) -> None:
        super().__init__(
            hass,
            _LOGGER,
            name="TeslaMate Charge Cost",
            update_interval=UPDATE_INTERVAL,
        )
        self.client = client
        self.entry = entry

    async def _async_update_data(self) -> dict:
        # 当前正在充电的记录（需 TeslaMateApi；无充电中时接口非 200，返回空）
        try:
            current = await self.client.async_current_charge()
        except Exception:  # noqa: BLE001
            current = {}
        return {"current": current}


class CurrentChargeSensor(CoordinatorEntity[ChargeDataCoordinator], SensorEntity):
    """Sensor for the currently active charging process (TeslaMateApi only).

    State is the charging process id (charge_id); unknown when not charging.
    Attributes carry the details and a tmcc_open_dialog flag so clicking its
    "more info" opens the charge-cost dialog.
    """

    def __init__(self, coordinator, entry, prefix, key, name) -> None:
        super().__init__(coordinator)
        self._key = key
        self._attr_unique_id = f"{DOMAIN}_{prefix}_{key}"
        self._attr_name = f"{name} {prefix}"
        self._attr_icon = "mdi:ev-station"
        self._attr_device_info = {
            "identifiers": {(DOMAIN, prefix)},
            "name": f"TeslaMate 车辆 {entry.data.get(CONF_CAR_ID, 1)}",
            "manufacturer": "TeslaMate",
        }

    @callback
    def _handle_coordinator_update(self) -> None:
        self.async_write_ha_state()

    @property
    def native_value(self):
        cur = (self.coordinator.data or {}).get(self._key) or {}
        cid = cur.get("charge_id")
        return int(cid) if cid is not None else None

    @property
    def extra_state_attributes(self) -> dict:
        cur = (self.coordinator.data or {}).get(self._key) or {}
        if not cur:
            # 未充电时也要有 is_charging=False，供原生卡片/徽章按状态着色
            return {"tmcc_open_dialog": True, "is_charging": False}
        battery = cur.get("battery_details") or {}
        attrs = {
            "tmcc_open_dialog": True,
            "charge_id": cur.get("charge_id"),
            "is_charging": bool(cur.get("is_charging")),
            "address": cur.get("address"),
            "start_date": cur.get("start_date"),
            "duration_str": cur.get("duration_str"),
            "duration_min": cur.get("duration_min"),
            "charge_energy_added": cur.get("charge_energy_added"),
            "cost": cur.get("cost"),
            "outside_temp_avg": cur.get("outside_temp_avg"),
            "odometer": cur.get("odometer"),
            "start_battery_level": battery.get("start_battery_level"),
            "current_battery_level": battery.get("current_battery_level"),
        }
        return {k: v for k, v in attrs.items() if v is not None}
