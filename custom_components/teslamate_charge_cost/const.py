"""Constants for TeslaMate Charge Cost integration."""

DOMAIN = "teslamate_charge_cost"

CONF_API_URL = "api_url"
CONF_BASE_URL = "base_url"
CONF_USERNAME = "username"
CONF_PASSWORD = "password"
CONF_API_USERNAME = "api_username"
CONF_API_PASSWORD = "api_password"
CONF_CAR_ID = "car_id"
CONF_CAR_NAME = "car_name"

DEFAULT_CAR_ID = 1

SERVICE_SET_COST = "set_cost"
WS_LIST_CHARGES = "teslamate_charge_cost/charges"
WS_CHARGE_DETAIL = "teslamate_charge_cost/detail"

MODES = ("total", "per_kwh", "per_minute")
