"""Config flow for TeslaMate Charge Cost."""

from __future__ import annotations

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import callback
from homeassistant.helpers import config_validation as cv

from .client import TeslaMateClient
from .const import (
    CARD_DEFAULTS,
    CONF_AMAP_KEY,
    CONF_AMAP_SECURITY,
    CONF_API_PASSWORD,
    CONF_API_URL,
    CONF_API_USERNAME,
    CONF_BATTERY_CAPACITY,
    CONF_BASE_URL,
    CONF_CAR_ID,
    CONF_CAR_NAME,
    CONF_CARD_ICON,
    CONF_CARTO_KEY,
    CONF_ENTITY,
    CONF_MAP_PROVIDER,
    CONF_ONLY_ZERO_COST,
    CONF_SUBTITLE,
    CONF_TITLE,
    DEFAULT_CAR_ID,
    DOMAIN,
)


DATA_SCHEMA = vol.Schema(
    {
        vol.Optional(CONF_API_URL, default=""): str,
        vol.Optional(CONF_API_USERNAME, default=""): str,
        vol.Optional(CONF_API_PASSWORD, default=""): str,
        vol.Optional(CONF_BASE_URL, default=""): str,
        vol.Optional(CONF_USERNAME, default=""): str,
        vol.Optional(CONF_PASSWORD, default=""): str,
        vol.Optional(CONF_CAR_ID, default=DEFAULT_CAR_ID): vol.All(vol.Coerce(int), vol.Range(min=1)),
        vol.Optional(CONF_CAR_NAME, default=""): str,
    }
)


def _clean_input(user_input: dict) -> tuple[dict, str]:
    """Normalize URLs / car id and return (cleaned, error_code)."""
    cleaned = dict(user_input)
    api_url = (cleaned.get(CONF_API_URL) or "").strip().rstrip("/")
    base_url = (cleaned.get(CONF_BASE_URL) or "").strip().rstrip("/")
    try:
        if api_url:
            api_url = cv.url(api_url)
        if base_url:
            base_url = cv.url(base_url)
    except vol.Invalid:
        return cleaned, "invalid_url"
    if not base_url:
        return cleaned, "invalid_url"
    try:
        car_id = int(cleaned.get(CONF_CAR_ID, DEFAULT_CAR_ID) or DEFAULT_CAR_ID)
    except (TypeError, ValueError):
        return cleaned, "invalid_car"
    if car_id < 1:
        return cleaned, "invalid_car"
    cleaned.update(
        {
            CONF_API_URL: api_url,
            CONF_BASE_URL: base_url,
            CONF_CAR_ID: car_id,
            CONF_CAR_NAME: (cleaned.get(CONF_CAR_NAME) or "").strip(),
        }
    )
    return cleaned, ""


def _validate_result(result: str) -> str:
    return {
        "cannot_connect_api": "cannot_connect_api",
        "cannot_connect_web": "cannot_connect_web",
        "invalid_car": "invalid_car",
    }.get(result, "")


class ConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for TeslaMate Charge Cost."""

    VERSION = 1

    async def async_step_user(self, user_input=None):
        errors = {}
        if user_input is not None:
            cleaned, error = _clean_input(user_input)
            if error:
                errors["base"] = error
            else:
                await self.async_set_unique_id(
                    f"{cleaned[CONF_API_URL] or cleaned[CONF_BASE_URL]}|"
                    f"{cleaned[CONF_CAR_ID]}|{cleaned[CONF_CAR_NAME]}"
                )
                self._abort_if_unique_id_configured()
                result = await TeslaMateClient(self.hass, cleaned).async_validate()
                error = _validate_result(result)
                if error:
                    errors["base"] = error
                else:
                    return self.async_create_entry(
                        title=f"TeslaMate 车辆 {cleaned[CONF_CAR_ID]}",
                        data=cleaned,
                    )
        return self.async_show_form(
            step_id="user",
            data_schema=self._schema_with_defaults(user_input or {}),
            errors=errors,
        )

    @staticmethod
    def _schema_with_defaults(values: dict) -> vol.Schema:
        def default(key, fallback=""):
            return values.get(key, fallback)

        return vol.Schema(
            {
                vol.Optional(CONF_BASE_URL, default=default(CONF_BASE_URL)): str,
                vol.Optional(CONF_USERNAME, default=default(CONF_USERNAME)): str,
                vol.Optional(CONF_PASSWORD, default=default(CONF_PASSWORD)): str,
                vol.Optional(CONF_API_URL, default=default(CONF_API_URL)): str,
                vol.Optional(CONF_API_USERNAME, default=default(CONF_API_USERNAME)): str,
                vol.Optional(CONF_API_PASSWORD, default=default(CONF_API_PASSWORD)): str,
                vol.Optional(
                    CONF_CAR_ID, default=default(CONF_CAR_ID, DEFAULT_CAR_ID)
                ): vol.All(vol.Coerce(int), vol.Range(min=1)),
                vol.Optional(CONF_CAR_NAME, default=default(CONF_CAR_NAME)): str,
            }
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return OptionsFlow()


class OptionsFlow(config_entries.OptionsFlow):
    """Allow changing connection settings and card defaults without recreating the entry."""

    @property
    def _current(self) -> dict:
        return {**self.config_entry.data, **self.config_entry.options}

    @staticmethod
    def _schema(values: dict) -> vol.Schema:
        base = ConfigFlow._schema_with_defaults(values).schema
        card = {
            vol.Optional(CONF_TITLE, default=values.get(CONF_TITLE, CARD_DEFAULTS[CONF_TITLE])): str,
            vol.Optional(CONF_CARD_ICON, default=values.get(CONF_CARD_ICON, CARD_DEFAULTS[CONF_CARD_ICON])): str,
            vol.Optional(CONF_ONLY_ZERO_COST, default=values.get(CONF_ONLY_ZERO_COST, CARD_DEFAULTS[CONF_ONLY_ZERO_COST])): bool,
            vol.Optional(CONF_ENTITY, default=values.get(CONF_ENTITY, CARD_DEFAULTS[CONF_ENTITY])): str,
            vol.Optional(CONF_SUBTITLE, default=values.get(CONF_SUBTITLE, CARD_DEFAULTS[CONF_SUBTITLE])): str,
            vol.Optional(CONF_BATTERY_CAPACITY, default=values.get(CONF_BATTERY_CAPACITY, CARD_DEFAULTS[CONF_BATTERY_CAPACITY])): vol.All(vol.Coerce(float), vol.Range(min=0.1)),
            vol.Optional(CONF_MAP_PROVIDER, default=values.get(CONF_MAP_PROVIDER, CARD_DEFAULTS[CONF_MAP_PROVIDER])): vol.In(("none", "amap", "carto")),
            vol.Optional(CONF_AMAP_KEY, default=values.get(CONF_AMAP_KEY, CARD_DEFAULTS[CONF_AMAP_KEY])): str,
            vol.Optional(CONF_AMAP_SECURITY, default=values.get(CONF_AMAP_SECURITY, CARD_DEFAULTS[CONF_AMAP_SECURITY])): str,
            vol.Optional(CONF_CARTO_KEY, default=values.get(CONF_CARTO_KEY, CARD_DEFAULTS[CONF_CARTO_KEY])): str,
        }
        return vol.Schema({**base, **card})

    async def async_step_init(self, user_input=None):
        errors = {}
        if user_input is not None:
            cleaned, error = _clean_input(user_input)
            if error:
                errors["base"] = error
            else:
                result = await TeslaMateClient(self.hass, cleaned).async_validate()
                error = _validate_result(result)
                if error:
                    errors["base"] = error
                else:
                    # 全部字段写入 options，覆盖原 data，无需删条目重建
                    return self.async_create_entry(title="", data=cleaned)
        return self.async_show_form(
            step_id="init",
            data_schema=self._schema(self._current),
            errors=errors,
        )
