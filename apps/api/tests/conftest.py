# RoamCut. Author: Ajay Reddy Gopu
import pytest


@pytest.fixture(autouse=True)
def _own_home(monkeypatch: pytest.MonkeyPatch, tmp_path_factory: pytest.TempPathFactory) -> None:
    """Keep tests away from any cut-out model that this computer has already downloaded."""
    monkeypatch.setenv("HOME", str(tmp_path_factory.mktemp("home")))
