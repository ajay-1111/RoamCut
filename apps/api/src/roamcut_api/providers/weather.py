# RoamCut. Author: Ajay Reddy Gopu
"""Weather sources."""

from datetime import datetime, timedelta, timezone

import httpx

from roamcut_api.providers.ports import Light, Settings
from roamcut_api.shared.tools import SharedTools


class OpenMeteoWeather:
    """Open-Meteo forecast."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url = settings.values["base_url"]
        self._key = settings.secrets.get("api_key")
        self._client = client

    async def check(self) -> None:
        """Read the forecast for one known point."""
        await self.light(51.5074, -0.1278)

    async def light(self, latitude: float, longitude: float) -> Light:
        """Read the current sky and today's sunset, in the place's own time zone."""
        params = {
            "latitude": str(latitude),
            "longitude": str(longitude),
            "current": "temperature_2m,cloud_cover,precipitation_probability",
            "daily": "sunset",
            "forecast_days": "1",
            "timezone": "auto",
        }
        if self._key:
            params["apikey"] = self._key
        body = await SharedTools.request_json(
            self._client, "GET", f"{self._url}/v1/forecast", params=params
        )
        now = body["current"]
        zone = timezone(timedelta(seconds=body["utc_offset_seconds"]))
        return Light(
            temperature_c=now["temperature_2m"],
            cloud_percent=now["cloud_cover"],
            rain_percent=now.get("precipitation_probability") or 0,
            sunset=datetime.fromisoformat(body["daily"]["sunset"][0]).replace(tzinfo=zone),
        )
