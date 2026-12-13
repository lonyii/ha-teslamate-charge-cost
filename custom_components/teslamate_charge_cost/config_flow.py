"""Config flow for TeslaMate Charge Cost."""

from __future__ import annotations

import voluptuous as vol
from homeassistant import config_entries
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import callback
from homeassistant.helpers import config_validation as cv

from .client import TeslaMateClient
from .const import (
    CONF_API_PASSWORD,
    CONF_API_URL,
    CONF_API_USERNAME,
    CONF_BASE_URL,
    CONF_CAR_ID,
    CONF_CAR_NAME,
    DEFAULT_CAR_ID,
    DOMAIN,
)


DATA_SCHEMA = vol.Schema(
    {
        vol.Optional(CONF_API_URL, default=""): str,
        vol.Optional(CONF_API_USERNAME, default=""): str,
        vol.Optional(CONF_API_PASSWORD, default=""): str,
        vol.Required(CONF_BASE_URL): str,
        vol.Required(CONF_USERNAME): str,
        vol.Required(CONF_PASSWORD): str,
        vol.Optional(CONF_CAR_ID, default=DEFAULT_CAR_ID): int,
        vol.Optional(CONF_CAR_NAME, default=""): str,
    }
)


class ConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for TeslaMate Charge Cost."""

    VERSION = 1

    async def async_step_user(self, user_input=None):
        errors = {}
        if user_input is not None:
            api_url = (user_input.get(CONF_API_URL) or "").strip().rstrip("/")
            base_url = user_input[CONF_BASE_URL].strip().rstrip("/")
            try:
                if api_url:
                    api_url = cv.url(api_url)
                base_url = cv.url(base_url)
            except vol.Invalid:
                errors["base"] = "invalid_url"

            car_id = int(user_input.get(CONF_CAR_ID, DEFAULT_CAR_ID) or DEFAULT_CAR_ID)
            car_name = (user_input.get(CONF_CAR_NAME) or "").strip()
            if car_id < 1:
                errors["base"] = "invalid_car"

            if not errors:
                cleaned = dict(user_input)
                cleaned.update(
                    {
                        CONF_API_URL: api_url,
                        CONF_BASE_URL: base_url,
                        CONF_CAR_ID: car_id,
                        CONF_CAR_NAME: car_name,
                    }
                )
                await self.async_set_unique_id(f"{api_url or base_url}|{car_id}|{car_name}")
                self._abort_if_unique_id_configured()
                client = TeslaMateClient(self.hass, cleaned)
                result = await client.async_validate()
                if result == "cannot_connect_api":
                    errors["base"] = "cannot_connect_api"
                elif result == "cannot_connect_web":
                    errors["base"] = "cannot_connect_web"
                elif result == "invalid_car":
                    errors["base"] = "invalid_car"
                else:
                    return self.async_create_entry(
                        title=f"TeslaMate 车辆 {car_id}",
                        data=cleaned,
                    )
        return self.async_show_form(step_id="user", data_schema=DATA_SCHEMA, errors=errors)

    @staticmethod
    @callback
    def async_get_options_flow(config_entry):
        return OptionsFlow(config_entry)


class OptionsFlow(config_entries.OptionsFlow):
    """Allow changing the car id without re-entering passwords."""

    def __init__(self, config_entry):
        self.config_entry = config_entry

    async def async_step_init(self, user_input=None):
        if user_input is not None:
            return self.async_create_entry(title="", data=user_input)
        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(
                {
                    vol.Optional(
                        CONF_CAR_ID,
                        default=self.config_entry.data.get(CONF_CAR_ID, DEFAULT_CAR_ID),
                    ): int,
                    vol.Optional(
                        CONF_CAR_NAME,
                        default=self.config_entry.data.get(CONF_CAR_NAME, ""),
                    ): str,
                }
            ),
        )
