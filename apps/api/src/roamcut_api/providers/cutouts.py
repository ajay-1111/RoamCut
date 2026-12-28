# RoamCut. Author: Ajay Reddy Gopu
"""Finds the subject of a photo, so it can be cut out of the paper it is printed on."""

import asyncio
import hashlib
from pathlib import Path
from typing import Any

import cv2
import httpx
import numpy as np

from roamcut_api.providers.ports import Settings
from roamcut_api.shared.errors import ProviderNotReady, ProviderUnavailable

SIZE = 1024
type Art = Any
# A mask smaller or larger than this is a mistake, not a subject.
LEAST, MOST = 0.03, 0.82
_models: dict[str, Any] = {}


class OnnxCutouts:
    """An open model on our own server, so no photo is sent anywhere."""

    def __init__(self, settings: Settings, client: httpx.AsyncClient) -> None:
        self._url: str = settings.values["model_url"]
        self._sha: str = settings.values["model_sha256"]
        self._file = Path(settings.values["model_file"]).expanduser()
        self._client = client

    async def check(self) -> None:
        """Load the model."""
        await self._model()

    async def find(self, picture: Art, focus: float) -> Art | None:
        """Return a mask of the subject, or of everything below the sky, or nothing."""
        model = await self._model()
        return await asyncio.to_thread(self._cut, model, picture, focus)

    async def _model(self) -> Any:
        """Open the model, downloading it the first time and checking it is the right file."""
        if self._sha in _models:
            return _models[self._sha]
        if not self._file.exists():
            try:
                reply = await self._client.get(self._url, follow_redirects=True, timeout=300)
                reply.raise_for_status()
            except httpx.HTTPError as error:
                raise ProviderUnavailable("The cut-out model could not be downloaded") from error
            if hashlib.sha256(reply.content).hexdigest() != self._sha:
                raise ProviderNotReady("The cut-out model is not the file we expected")
            await asyncio.to_thread(self._keep, reply.content)
        import onnxruntime  # type: ignore[import-untyped]  # slow to load, so only when needed

        _models[self._sha] = await asyncio.to_thread(
            onnxruntime.InferenceSession, str(self._file), providers=["CPUExecutionProvider"]
        )
        return _models[self._sha]

    def _keep(self, data: bytes) -> None:
        """Save the model in one step, so a half-written file is never used."""
        self._file.parent.mkdir(parents=True, exist_ok=True)
        half = self._file.with_suffix(".part")
        half.write_bytes(data)
        half.replace(self._file)

    def _cut(self, model: Any, picture: Art, focus: float) -> Art | None:
        """Try the whole photo, then the part around its subject, then the skyline."""
        high, wide = picture.shape[:2]
        whole = self._ask(model, picture)
        if self._is_good(whole):
            return whole
        side = min(wide, int(high * 0.8))
        left = int(np.clip(wide * focus - side / 2, 0, wide - side))
        if side < wide * 0.8:
            part = self._ask(model, picture[:, left : left + side])
            if self._is_good(part):
                mask = np.zeros((high, wide), np.uint8)
                mask[:, left : left + side] = part
                return mask
        return self._below_sky(picture)

    @staticmethod
    def _is_good(mask: Art) -> bool:
        """Say whether a mask is one clear thing."""
        sure = float((mask > 200).mean())
        vague = float(((mask > 40) & (mask <= 200)).mean())
        return LEAST < sure < MOST and vague < sure * 0.9

    @staticmethod
    def _ask(model: Any, picture: Art) -> Art:
        """Run the model on one picture."""
        small = cv2.resize(picture, (SIZE, SIZE), interpolation=cv2.INTER_AREA)
        values = small.astype(np.float32).transpose(2, 0, 1)[None] / 255 - 0.5
        [found, *_] = model.run(None, {model.get_inputs()[0].name: values})
        mask = np.clip(found[0, 0], 0, 1) * 255
        return cv2.resize(mask.astype(np.uint8), (picture.shape[1], picture.shape[0]))

    @staticmethod
    def _below_sky(picture: Art) -> Art | None:
        """Cut along the skyline: colour that flows down smoothly from the top is sky."""
        scale = 480 / max(picture.shape[:2])
        small = cv2.resize(picture, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        high, wide = small.shape[:2]
        mask = np.full((high, wide), cv2.GC_PR_FGD, np.uint8)
        mask[: high // 5] = cv2.GC_PR_BGD
        # Smooth areas that reach the top are probably sky, however far down they go.
        grey = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
        busy = cv2.blur(cv2.absdiff(grey, cv2.GaussianBlur(grey, (0, 0), 2)), (7, 7))
        _, areas = cv2.connectedComponents((busy < 3).astype(np.uint8))
        for area in np.unique(areas[0]):
            if area:
                mask[areas == area] = cv2.GC_PR_BGD
        mask[:3] = cv2.GC_BGD
        mask[int(high * 0.8) :] = cv2.GC_FGD
        old, new = np.zeros((1, 65)), np.zeros((1, 65))
        cv2.grabCut(small, mask, None, old, new, 5, cv2.GC_INIT_WITH_MASK)
        ground = np.isin(mask, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8)
        sky = float(1 - ground.mean())
        # A real skyline: open at the top, one piece below, and not a wall or a ceiling.
        if not 0.15 < sky < 0.8 or ground[:3].mean() > 0.02:
            return None
        count, labels, stats, _ = cv2.connectedComponentsWithStats(ground)
        if count < 2:
            return None
        largest = 1 + int(stats[1:, cv2.CC_STAT_AREA].argmax())
        if stats[largest, cv2.CC_STAT_AREA] < ground.sum() * 0.9:
            return None
        body = (labels == largest).astype(np.uint8) * 255
        return cv2.resize(body, (picture.shape[1], picture.shape[0]), interpolation=cv2.INTER_CUBIC)
