# RoamCut. Author: Ajay Reddy Gopu
"""Entry point for the web server: `uvicorn roamcut_api.asgi:app`."""

from roamcut_api.main import create_app

app = create_app()
