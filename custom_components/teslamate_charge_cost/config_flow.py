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


def optional_url(value):
    """Accept an empty string or a valid URL, without vol.Any (frontend-safe)."""
    if value == "":
        return value
    return cv.url(value)


DATA_SCHEMA = vol.Schema(
    {
        vol.Optional(CONF_API_URL, default=""): optional_url,
        vol.Optional(CONF_API_USERNAME, default=""): str,
        vol.Optional(CONF_API_PASSWORD, default=""): str,
        vol.Required(CONF_BASE_URL): cv.url,
        vol.Required(CONF_USERNAME): str,
        vol.Required(CONF_PASSWORD): str,
        vol.Optional(CONF_CAR_ID, default=DEFAULT_CAR_ID): cv.positive_int,
        vol.Optional(CONF_CAR_NAME, default=""): str,
    }
)


class ConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for TeslaMate Charge Cost."""

    VERSION = 1

    async def async_step_user(self, user_input=None):
        errors = {}
        if user_input is not None:
            await self.async_set_unique_id(
                f"{(user_input.get(CONF_API_URL) or user_input[CONF_BASE_URL]).rstrip('/')}"
                f"|{user_input[CONF_CAR_ID]}|{user_input.get(CONF_CAR_NAME, '')}"
            )
            self._abort_if_unique_id_configured()
            client = TeslaMateClient(self.hass, user_input)
            result = await client.async_validate()
            if result == "cannot_connect_api":
                errors["base"] = "cannot_connect_api"
            elif result == "cannot_connect_web":
                errors["base"] = "cannot_connect_web"
            elif result == "invalid_car":
                errors["base"] = "invalid_car"
            else:
                return self.async_create_entry(
                    title=f"TeslaMate 车辆 {user_input[CONF_CAR_ID]}",
                    data=user_input,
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
                    ): cv.positive_int,
                    vol.Optional(
                        CONF_CAR_NAME,
                        default=self.config_entry.data.get(CONF_CAR_NAME, ""),
                    ): str,
                }
            ),
        )
