"""Client for TeslaMate Web UI (read + write) and optional TeslaMateApi (read)."""

from __future__ import annotations

import asyncio
import base64
import html
import logging
import os
import re
from datetime import datetime, timezone
from urllib.parse import urlencode, urljoin, urlparse, urlunparse

import aiohttp
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import (
    CONF_API_PASSWORD,
    CONF_API_URL,
    CONF_API_USERNAME,
    CONF_BASE_URL,
    CONF_CAR_ID,
    CONF_CAR_NAME,
    CONF_PASSWORD,
    CONF_USERNAME,
)

_LOGGER = logging.getLogger(__name__)

_RE_CSRF = re.compile(r'<meta content="([^"]+)" name="csrf-token">')
_RE_SESSION = re.compile(r'data-phx-session="([^"]+)"')
_RE_STATIC = re.compile(r'data-phx-static="([^"]+)"')
_RE_VIEW = re.compile(r'<div id="(phx-[^"]+)" data-phx-main')
_RE_ASSETS = re.compile(r'(?:href|src)="(/assets/[^"]+)"')
_RE_DATES = re.compile(r'data-start-date="([^"]+)"\s+data-end-date="([^"]+)"')
_RE_CAR = re.compile(r'id="car-tag".*?<span class="tag">\s*([^<]+?)\s*</span>', re.S)
_RE_ENERGY = re.compile(r'id="energy-tag".*?<span class="tag">\s*([\d.]+)\s*kWh', re.S)
_RE_DURATION = re.compile(r'id="duration-tag".*?<span class="tag">\s*(\d+)\s*min', re.S)
_RE_ADDRESS = re.compile(r'id="location-tag".*?<span class="tag">\s*([^<]+?)\s*</span>', re.S)
_RE_COST = re.compile(r'id="charging_process_cost"[^>]*value="([^"]*)"')
_RE_POSITION = re.compile(r'id="position_\d+"[^>]*value="([^"]+)"')


def _basic(user: str, password: str) -> str:
    raw = f"{user}:{password}".encode("utf-8")
    return "Basic " + base64.b64encode(raw).decode("ascii")


def _auth_headers(user: str, password: str) -> dict:
    """No Authorization header when both user and password are empty (LAN anonymous access)."""
    if not user and not password:
        return {}
    return {"Authorization": _basic(user, password)}


def _ws_url(base_url: str) -> str:
    url = urljoin(base_url.rstrip("/") + "/", "live/websocket")
    parsed = urlparse(url)
    scheme = "wss" if parsed.scheme == "https" else "ws"
    return urlunparse(parsed._replace(scheme=scheme))


def _first(regex, text: str, default=None):
    match = regex.search(text)
    return match.group(1) if match else default


def _clean(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(text or "")).strip()


class TeslaMateClient:
    """Read charges from Web UI and write cost through its LiveView form."""

    def __init__(self, hass, config: dict):
        self.hass = hass
        self.api_url = (config.get(CONF_API_URL) or "").rstrip("/")
        self.base_url = (config.get(CONF_BASE_URL) or "").rstrip("/")
        # TeslaMate 的 LiveView session 会编码请求 host；本机回环地址用 localhost
        # 才能与内部校验一致（127.0.0.1 会导致 phx_join 返回 stale）。
        if self.base_url.startswith("http://127.0.0.1"):
            self.base_url = "http://localhost" + self.base_url[len("http://127.0.0.1"):]
        elif self.base_url.startswith("https://127.0.0.1"):
            self.base_url = "https://localhost" + self.base_url[len("https://127.0.0.1"):]
        self.api_user = config.get(CONF_API_USERNAME) or ""
        self.api_pass = config.get(CONF_API_PASSWORD) or ""
        self.user = config.get(CONF_USERNAME) or ""
        self.password = config.get(CONF_PASSWORD) or ""
        self.car_id = int(config.get(CONF_CAR_ID, 1))
        self.car_name = (config.get(CONF_CAR_NAME) or "").strip()
        self.session = async_get_clientsession(hass)
        self._api_auth = _auth_headers(self.api_user, self.api_pass) if self.api_url else {}
        self._web_auth = _auth_headers(self.user, self.password)
        self._web_cache: dict = {"ts": None, "charges": []}

    async def _async_web_get(self, path: str) -> tuple[int, str]:
        async with self.session.get(
            self.base_url + path,
            headers=self._web_auth,
            timeout=aiohttp.ClientTimeout(total=20),
        ) as resp:
            return resp.status, await resp.text()

    async def async_validate(self) -> str:
        """Validate Web UI always; validate API only when configured."""
        if self.api_url:
            try:
                async with self.session.get(
                    f"{self.api_url}/api/v1/cars/{self.car_id}/status",
                    headers=self._api_auth,
                    timeout=aiohttp.ClientTimeout(total=15),
                ) as resp:
                    if resp.status == 401:
                        return "cannot_connect_api"
                    if resp.status != 200:
                        return "invalid_car"
            except (aiohttp.ClientError, asyncio.TimeoutError):
                return "cannot_connect_api"

        try:
            status, text = await self._async_web_get("/")
            if status != 200 or "TeslaMate" not in text:
                return "cannot_connect_web"
        except (aiohttp.ClientError, asyncio.TimeoutError):
            return "cannot_connect_web"
        return "ok"

    async def _fetch_charge_window(self, start: datetime, end: datetime) -> list:
        params = {
            "startDate": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "endDate": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        url = f"{self.api_url}/api/v1/cars/{self.car_id}/charges?{urlencode(params)}"
        async with self.session.get(
            url,
            headers=self._api_auth,
            timeout=aiohttp.ClientTimeout(total=30),
        ) as resp:
            if resp.status != 200:
                return []
            data = await resp.json(content_type=None)
        return (data.get("data") or {}).get("charges") or []

    async def _async_api_charges(self) -> list:
        """Adaptive year/month windows to bypass the API 100-row cap."""
        now = datetime.now(timezone.utc)
        raw: dict[int, dict] = {}
        for year in range(2020, now.year + 2):
            start = datetime(year, 1, 1, tzinfo=timezone.utc)
            end = datetime(year + 1, 1, 1, tzinfo=timezone.utc)
            rows = await self._fetch_charge_window(start, end)
            if len(rows) >= 100:
                month = start
                while month < end:
                    next_month = datetime(
                        month.year + (month.month == 12), month.month % 12 + 1, 1, tzinfo=timezone.utc
                    )
                    for row in await self._fetch_charge_window(month, next_month):
                        raw[row["charge_id"]] = row
                    month = next_month
            else:
                for row in rows:
                    raw[row["charge_id"]] = row

        def _coord(row, *keys):
            for k in keys:
                v = row.get(k)
                if v is None or v == "":
                    continue
                try:
                    return round(float(v), 6)
                except (TypeError, ValueError):
                    continue
            return None

        charges = []
        for row in raw.values():
            battery = row.get("battery_details") or {}
            range_ideal = row.get("range_ideal") or row.get("range_rated") or {}
            charges.append(
                {
                    "charge_id": row.get("charge_id"),
                    "start_date": row.get("start_date"),
                    "end_date": row.get("end_date"),
                    "address": row.get("address") or "",
                    "energy_added": round(float(row.get("charge_energy_added") or 0), 2),
                    "energy_used": round(float(row.get("charge_energy_used") or 0), 2),
                    "duration_min": int(row.get("duration_min") or 0),
                    "soc_start": battery.get("start_battery_level"),
                    "soc_end": battery.get("end_battery_level"),
                    "cost": round(float(row.get("cost") or 0), 2),
                    "range_start": round(float(range_ideal.get("start_range") or 0), 1) or None,
                    "range_end": round(float(range_ideal.get("end_range") or 0), 1) or None,
                    "outside_temp": row.get("outside_temp_avg"),
                    "odometer": row.get("odometer"),
                    # 地理坐标：Web 路线来自 position 隐藏字段；API 路线容错多字段名
                    "latitude": _coord(row, "latitude", "lat", "start_latitude"),
                    "longitude": _coord(row, "longitude", "lon", "lng", "start_longitude"),
                    "car_name": "",
                }
            )
        return charges

    async def async_current_charge(self) -> dict:
        """Get the currently active charge from TeslaMateApi (data.charge, single object)."""
        if not self.api_url:
            return {}
        url = f"{self.api_url}/api/v1/cars/{self.car_id}/charges/current"
        try:
            async with self.session.get(
                url,
                headers=self._api_auth,
                timeout=aiohttp.ClientTimeout(total=30),
            ) as resp:
                if resp.status != 200:
                    return {}
                data = await resp.json(content_type=None)
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
            return {}
        return ((data.get("data") or {}).get("charge") or {})

    async def async_charge_detail(self, charge_id: int) -> dict:
        """Get power/heating stats for one charge from the detail endpoint (API only)."""
        if not self.api_url:
            return {}
        url = f"{self.api_url}/api/v1/cars/{self.car_id}/charges/{int(charge_id)}"
        try:
            async with self.session.get(
                url,
                headers=self._api_auth,
                timeout=aiohttp.ClientTimeout(total=30),
            ) as resp:
                if resp.status != 200:
                    return {}
                data = await resp.json(content_type=None)
        except (aiohttp.ClientError, asyncio.TimeoutError, ValueError):
            return {}
        charge = ((data.get("data") or {}).get("charge") or {})
        details = charge.get("charge_details") or []
        powers = []
        heated = False
        points = []
        for item in details:
            power = (item.get("charger_details") or {}).get("charger_power")
            pval = None
            if power is not None:
                try:
                    pval = float(power)
                    powers.append(pval)
                except (TypeError, ValueError):
                    pass
            # TeslaMate app 用 battery_heater 表示电池加热状态；
            # battery_heater_on 在该车型几乎恒为 false，不能用来判定
            if (item.get("battery_info") or {}).get("battery_heater"):
                heated = True

            def _num(value):
                try:
                    return float(value)
                except (TypeError, ValueError):
                    return None

            points.append(
                {
                    "date": item.get("date"),
                    "soc": _num(item.get("battery_level")),
                    "power": pval,
                    "heat": 1 if (item.get("battery_info") or {}).get("battery_heater") else 0,
                    "temp": _num(item.get("outside_temp")),
                }
            )

        # 降采样：细节点很多（数百条），按步长取样保留曲线形状，控制 WS 负载
        max_points = 80
        step = max(1, len(points) // max_points + 1)
        series = points[::step]
        if series and points and series[-1] is not points[-1]:
            series.append(points[-1])

        return {
            "max_power": round(max(powers), 1) if powers else None,
            "avg_power": round(sum(powers) / len(powers), 1) if powers else None,
            "battery_heated": heated,
            "series": series,
        }

    def _parse_web_page(self, charge_id: int, text: str) -> dict | None:
        dates = _RE_DATES.search(text)
        if not dates:
            return None
        position = _RE_POSITION.search(text)
        lat = lon = None
        if position:
            parts = position.group(1).split(",")
            if len(parts) >= 2:
                try:
                    lat, lon = float(parts[0]), float(parts[1])
                except ValueError:
                    pass
        cost_raw = _first(_RE_COST, text, "0") or "0"
        try:
            cost = round(float(cost_raw), 2)
        except ValueError:
            cost = 0.0
        energy_raw = _first(_RE_ENERGY, text, "0") or "0"
        duration_raw = _first(_RE_DURATION, text, "0") or "0"
        return {
            "charge_id": charge_id,
            "start_date": dates.group(1),
            "end_date": dates.group(2),
            "address": _clean(_first(_RE_ADDRESS, text, "") or ""),
            "energy_added": None,
            "energy_used": round(float(energy_raw), 2),
            "duration_min": int(duration_raw),
            "soc_start": None,
            "soc_end": None,
            "cost": cost,
            "latitude": lat,
            "longitude": lon,
            "car_name": _clean(_first(_RE_CAR, text, "") or ""),
        }

    async def _async_web_charges(self) -> list:
        """Scan /charge-cost/{id} pages; cache for one hour."""
        now = datetime.now(timezone.utc)
        cached_ts = self._web_cache.get("ts")
        if cached_ts and (now - cached_ts).total_seconds() < 3600:
            return list(self._web_cache.get("charges", []))

        charges = []
        misses = 0
        for charge_id in range(1, 5001):
            try:
                status, text = await self._async_web_get(f"/charge-cost/{charge_id}")
            except (aiohttp.ClientError, asyncio.TimeoutError):
                misses += 1
                if misses >= 30:
                    break
                continue
            if status == 404:
                misses += 1
                if misses >= 30:
                    break
                continue
            if status == 200 and "data-phx-session" in text:
                misses = 0
                parsed = self._parse_web_page(charge_id, text)
                if parsed:
                    charges.append(parsed)

        self._web_cache = {"ts": now, "charges": charges}
        return list(charges)

    async def async_list_charges(
        self, limit: int = 20, only_zero_cost: bool = True, offset: int = 0
    ) -> dict:
        """Return a page of charges plus the total count for infinite scrolling.

        ``limit`` is the page size (default 20); ``offset`` is how many records
        to skip. The full filtered/sorted list comes from the in-memory cache,
        so paging through it is cheap. Returns ``{"charges": [...], "total": n}``.
        """
        charges = await self._async_api_charges() if self.api_url else await self._async_web_charges()

        # car_name 过滤只用于 Web UI 路线（扫页面需按车名区分）；
        # API 路线已由 car_id 精确定位车辆，且其记录不带 car_name，不能按名字过滤。
        if self.car_name and not self.api_url:
            charges = [c for c in charges if c.get("car_name") == self.car_name]
        if only_zero_cost:
            charges = [c for c in charges if float(c.get("cost") or 0) == 0]
        charges.sort(key=lambda c: c.get("start_date") or "", reverse=True)
        total = len(charges)
        start = max(0, int(offset or 0))
        end = start + max(0, int(limit or 0)) if limit else total
        return {"charges": charges[start:end], "total": total}

    async def async_set_cost(self, charge_id: int, mode: str, value: float) -> dict:
        """Write a charge cost through the official TeslaMate Web UI LiveView form."""
        page_url = f"{self.base_url}/charge-cost/{int(charge_id)}"
        status, html_text = await self._async_web_get(f"/charge-cost/{int(charge_id)}")
        if status != 200 or "data-phx-session" not in html_text:
            raise RuntimeError(f"无法打开充电费用页面 {page_url}（HTTP {status}）")

        csrf = _RE_CSRF.search(html_text)
        session = _RE_SESSION.search(html_text)
        static = _RE_STATIC.search(html_text)
        view = _RE_VIEW.search(html_text)
        if not all((csrf, session, static, view)):
            raise RuntimeError("无法解析 TeslaMate LiveView 会话参数")
        base = urlparse(self.base_url)
        assets = [base.scheme + "://" + base.netloc + html.unescape(a) for a in _RE_ASSETS.findall(html_text)]

        ws_params = urlencode(
            {
                "_csrf_token": csrf.group(1),
                "baseUrl": self.base_url,
                "referrer": "",
                "tz": os.environ.get("TZ", "Asia/Shanghai"),
                "vsn": "2.0.0",
            }
        )
        join_payload = {
            "url": page_url,
            "params": {
                "_csrf_token": csrf.group(1),
                "baseUrl": self.base_url,
                "referrer": "",
                "tz": os.environ.get("TZ", "Asia/Shanghai"),
                "_track_static": assets,
                "_mounts": 0,
                "_mount_attempts": 0,
            },
            "session": session.group(1),
            "static": static.group(1),
            "sticky": False,
        }
        form_value = urlencode(
            {
                "charging_process[mode]": mode,
                "charging_process[cost]": f"{float(value):.2f}",
            }
        )

        ws_headers = {**self._web_auth, "Origin": self.base_url}
        async with self.session.ws_connect(
            _ws_url(self.base_url) + "?" + ws_params,
            headers=ws_headers,
            timeout=aiohttp.ClientTimeout(total=20),
        ) as ws:
            await ws.send_json(["4", "4", f"lv:{view.group(1)}", "phx_join", join_payload])
            joined = False
            for _ in range(40):
                msg = await ws.receive(timeout=20)
                if msg.type != aiohttp.WSMsgType.TEXT:
                    continue
                frame = msg.json()
                if frame[3] == "phx_reply" and str(frame[1]) == "4":
                    if frame[4].get("status") != "ok":
                        raise RuntimeError(f"LiveView 加入失败: {frame[4]}")
                    joined = True
                    await ws.send_json(
                        [
                            frame[0],
                            "5",
                            frame[2],
                            "event",
                            {"type": "form", "event": "save", "value": form_value, "meta": {}},
                        ]
                    )
                    continue
                if frame[3] == "phx_reply" and str(frame[1]) == "5":
                    if frame[4].get("status") != "ok":
                        raise RuntimeError(f"保存失败: {frame[4]}")
                    self._web_cache["ts"] = None
                    return {"charge_id": charge_id, "mode": mode, "value": float(value), "joined": joined}
                if frame[3] == "phx_error":
                    raise RuntimeError(f"LiveView 错误: {frame[4]}")
            raise RuntimeError("LiveView 响应超时")
