"""Client for TeslaMateApi (read) and TeslaMate Web UI LiveView (write)."""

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

from .const import CONF_API_PASSWORD, CONF_API_URL, CONF_API_USERNAME, CONF_BASE_URL, CONF_CAR_ID, CONF_PASSWORD, CONF_USERNAME

_LOGGER = logging.getLogger(__name__)

_RE_CSRF = re.compile(r'<meta content="([^"]+)" name="csrf-token">')
_RE_SESSION = re.compile(r'data-phx-session="([^"]+)"')
_RE_STATIC = re.compile(r'data-phx-static="([^"]+)"')
_RE_VIEW = re.compile(r'<div id="(phx-[^"]+)" data-phx-main')
_RE_ASSETS = re.compile(r'(?:href|src)="(/assets/[^"]+)"')


def _basic(user: str, password: str) -> str:
    raw = f"{user}:{password}".encode("utf-8")
    return "Basic " + base64.b64encode(raw).decode("ascii")


def _ws_url(base_url: str) -> str:
    url = urljoin(base_url.rstrip("/") + "/", "live/websocket")
    parsed = urlparse(url)
    scheme = "wss" if parsed.scheme == "https" else "ws"
    return urlunparse(parsed._replace(scheme=scheme))


class TeslaMateClient:
    """Small client using only aiohttp, which Home Assistant already provides."""

    def __init__(self, hass, config: dict):
        self.hass = hass
        self.api_url = config[CONF_API_URL].rstrip("/")
        self.base_url = config[CONF_BASE_URL].rstrip("/")
        self.api_user = config[CONF_API_USERNAME]
        self.api_pass = config[CONF_API_PASSWORD]
        self.user = config[CONF_USERNAME]
        self.password = config[CONF_PASSWORD]
        self.car_id = int(config.get(CONF_CAR_ID, 1))
        self.session = async_get_clientsession(hass)
        self._api_auth = _basic(self.api_user, self.api_pass)
        self._web_auth = _basic(self.user, self.password)

    async def async_validate(self) -> str:
        """Validate both endpoints. Returns 'ok' or raises."""
        try:
            async with self.session.get(
                f"{self.api_url}/api/v1/cars/{self.car_id}/status",
                headers={"Authorization": self._api_auth},
                timeout=aiohttp.ClientTimeout(total=15),
            ) as resp:
                if resp.status == 401:
                    return "cannot_connect_api"
                if resp.status != 200:
                    return "invalid_car"
        except (aiohttp.ClientError, asyncio.TimeoutError):
            return "cannot_connect_api"

        try:
            async with self.session.get(
                self.base_url + "/",
                headers={"Authorization": self._web_auth},
                timeout=aiohttp.ClientTimeout(total=15),
            ) as resp:
                text = await resp.text()
                if resp.status != 200 or "TeslaMate" not in text:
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
            headers={"Authorization": self._api_auth},
            timeout=aiohttp.ClientTimeout(total=30),
        ) as resp:
            if resp.status != 200:
                return []
            data = await resp.json(content_type=None)
        return (data.get("data") or {}).get("charges") or []

    async def async_list_charges(self, limit: int = 20, only_zero_cost: bool = True) -> list:
        """Fetch charges with adaptive year/month windows to bypass the 100-row API cap."""
        now = datetime.now(timezone.utc)
        windows = []
        for year in range(2020, now.year + 2):
            windows.append(
                (datetime(year, 1, 1, tzinfo=timezone.utc), datetime(year + 1, 1, 1, tzinfo=timezone.utc))
            )

        raw: dict[int, dict] = {}
        for start, end in windows:
            rows = await self._fetch_charge_window(start, end)
            if len(rows) >= 100:
                month = start
                while month < end:
                    next_month = datetime(month.year + (month.month == 12), month.month % 12 + 1, 1, tzinfo=timezone.utc)
                    for row in await self._fetch_charge_window(month, next_month):
                        raw[row["charge_id"]] = row
                    month = next_month
            else:
                for row in rows:
                    raw[row["charge_id"]] = row

        charges = []
        for row in raw.values():
            cost = row.get("cost") or 0
            if only_zero_cost and float(cost) != 0:
                continue
            battery = row.get("battery_details") or {}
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
                    "cost": round(float(cost), 2),
                }
            )
        charges.sort(key=lambda c: c.get("start_date") or "", reverse=True)
        return charges[:limit]

    async def async_set_cost(self, charge_id: int, mode: str, value: float) -> dict:
        """Write a charge cost through the official TeslaMate Web UI LiveView form."""
        page_url = f"{self.base_url}/charge-cost/{int(charge_id)}"
        async with self.session.get(
            page_url,
            headers={"Authorization": self._web_auth},
            timeout=aiohttp.ClientTimeout(total=20),
        ) as resp:
            html_text = await resp.text()
            if resp.status != 200 or "data-phx-session" not in html_text:
                raise RuntimeError(f"无法打开充电费用页面 {page_url}（HTTP {resp.status}）")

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

        ws_headers = {"Authorization": self._web_auth, "Origin": self.base_url}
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
                    return {"charge_id": charge_id, "mode": mode, "value": float(value), "joined": joined}
                if frame[3] == "phx_error":
                    raise RuntimeError(f"LiveView 错误: {frame[4]}")
            raise RuntimeError("LiveView 响应超时")
