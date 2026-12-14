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
WS_CONFIG = "teslamate_charge_cost/config"

MODES = ("total", "per_kwh", "per_minute")

# 卡片配置（可在集成“配置”页设置，作为卡片默认值；卡片 YAML 里写了的优先）
CONF_TITLE = "card_title"
CONF_CARD_ICON = "card_icon"
CONF_ONLY_ZERO_COST = "card_only_zero_cost"
CONF_ENTITY = "card_entity"
CONF_SUBTITLE = "card_subtitle"
CONF_BATTERY_CAPACITY = "card_battery_capacity"
CONF_MAP_PROVIDER = "card_map_provider"
CONF_AMAP_KEY = "card_amap_key"
CONF_AMAP_SECURITY = "card_amap_security"
CONF_CARTO_KEY = "card_carto_key"

CARD_DEFAULTS = {
    CONF_TITLE: "",
    CONF_CARD_ICON: "mdi:currency-cny",
    CONF_ONLY_ZERO_COST: True,
    CONF_ENTITY: "",
    CONF_SUBTITLE: "",
    CONF_BATTERY_CAPACITY: 60,
    CONF_MAP_PROVIDER: "none",
    CONF_AMAP_KEY: "",
    CONF_AMAP_SECURITY: "",
    CONF_CARTO_KEY: "",
}
