"""Sensor platform for TeslaMate Charge Cost.

Exposes four sensors about the configured vehicle's charging records:
- latest charge cost (CNY)
- number of charges still pending (zero cost)
- energy added in the latest charge (kWh)
- start time of the latest charge (timestamp)
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, CoordinatorEntity

from .const import CONF_CAR_ID, DOMAIN

_LOGGER = logging.getLogger(__name__)

UPDATE_INTERVAL = timedelta(minutes=5)


def _parse_dt(value) -> datetime | None:
    """Parse an ISO-8601 datetime (with Z or offset) into an aware datetime."""
    if not value:
        return None
    text = str(value).strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(text)
    except (ValueError, TypeError):
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _num(value, default=0.0) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Set up charge-cost sensors for one config entry."""
    client = hass.data[DOMAIN][entry.entry_id]
    coordinator = ChargeDataCoordinator(hass, client, entry)
    hass.data[DOMAIN][f"{entry.entry_id}_coord"] = coordinator

    await coordinator.async_config_entry_first_refresh()

    car_id = entry.data.get(CONF_CAR_ID, 1)
    prefix = f"car{car_id}"
    async_add_entities(
        [
            ChargeValueSensor(coordinator, entry, prefix, "cost", "充电费用", "¥", SensorStateClass.MEASUREMENT),
            ChargeValueSensor(coordinator, entry, prefix, "pending", "待登记充电数", "条", SensorStateClass.MEASUREMENT),
            ChargeValueSensor(coordinator, entry, prefix, "energy", "最近一次充电量", "kWh", SensorStateClass.MEASUREMENT),
            ChargeTimeSensor(coordinator, entry, prefix, "last_time", "最近一次充电时间"),
            CurrentChargeSensor(coordinator, entry, prefix, "current", "当前充电"),
        ]
    )


class ChargeDataCoordinator(DataUpdateCoordinator[dict]):
    """Fetch all charges and derive sensor values for one vehicle."""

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
        try:
            resp = await self.client.async_list_charges(limit=0, only_zero_cost=False)
        except Exception as err:  # noqa: BLE001
            raise Exception(f"读取充电记录失败: {err}") from err
        charges = resp.get("charges") or []
        # 最近一次充电：按 start_date 倒序取第一条
        latest = None
        for c in charges:
            if _parse_dt(c.get("start_date")) is not None:
                if latest is None or (c.get("start_date") or "") > (latest.get("start_date") or ""):
                    latest = c
        if latest is None and charges:
            latest = charges[0]
        pending = sum(1 for c in charges if _num(c.get("cost")) == 0)
        # Web UI-only 模式读不到 energy_added，用合并电量 energy_used 兜底
        energy = None
        if latest:
            added = latest.get("energy_added")
            used = latest.get("energy_used")
            energy = _num(added) if added is not None else (_num(used) if used is not None else None)
        # 当前正在充电的记录（需 TeslaMateApi；无充电中时接口非 200，返回空）
        current = {}
        try:
            current = await self.client.async_current_charge()
        except Exception:  # noqa: BLE001
            current = {}
        return {
            "cost": _num(latest.get("cost")) if latest else 0.0,
            "pending": pending,
            "energy": energy,
            "last_time": _parse_dt(latest.get("start_date")) if latest else None,
            "current": current,
        }


class ChargeValueSensor(CoordinatorEntity[ChargeDataCoordinator], SensorEntity):
    """Numeric charge sensor backed by the coordinator."""

    def __init__(self, coordinator, entry, prefix, key, name, unit, state_class) -> None:
        super().__init__(coordinator)
        self._key = key
        self._attr_unique_id = f"{DOMAIN}_{prefix}_{key}"
        self._attr_name = f"{name} {prefix}"
        self._attr_native_unit_of_measurement = unit
        self._attr_state_class = state_class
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
        if not self.coordinator.data:
            return None
        return self.coordinator.data.get(self._key)

    @property
    def extra_state_attributes(self) -> dict:
        # 标记：前端点击此实体的“更多信息”时改为打开充电费用登记弹窗
        return {"tmcc_open_dialog": True}


class ChargeTimeSensor(CoordinatorEntity[ChargeDataCoordinator], SensorEntity):
    """Latest charge start time sensor."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, coordinator, entry, prefix, key, name) -> None:
        super().__init__(coordinator)
        self._key = key
        self._attr_unique_id = f"{DOMAIN}_{prefix}_{key}"
        self._attr_name = f"{name} {prefix}"
        self._attr_device_info = {
            "identifiers": {(DOMAIN, prefix)},
            "name": f"TeslaMate 车辆 {entry.data.get(CONF_CAR_ID, 1)}",
            "manufacturer": "TeslaMate",
        }

    @callback
    def _handle_coordinator_update(self) -> None:
        self.async_write_ha_state()

    @property
    def native_value(self) -> datetime | None:
        if not self.coordinator.data:
            return None
        return self.coordinator.data.get(self._key)

    @property
    def extra_state_attributes(self) -> dict:
        return {"tmcc_open_dialog": True}


class CurrentChargeSensor(CoordinatorEntity[ChargeDataCoordinator], SensorEntity):
    """Sensor for the currently active charging process (TeslaMateApi only).

    State is the charging process id (charge_id); unknown when not charging.
    Attributes carry the details so a card tap_action can open the dialog
    targeting this exact charge.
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
