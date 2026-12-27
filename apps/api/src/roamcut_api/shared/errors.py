# RoamCut. Author: Ajay Reddy Gopu
"""Errors that the rest of the backend understands, whichever provider raised them."""


class ProviderError(Exception):
    """Base for anything that goes wrong with an outside service."""


class ProviderUnavailable(ProviderError):
    """The service is down or slow. Trying the backup makes sense."""


class ProviderRejected(ProviderError):
    """The service understood and said no. The backup would not help."""


class Refused(ProviderRejected):
    """The database said no, with a sentence that is safe to show."""

    def __init__(self, message: str, status: int) -> None:
        super().__init__(message)
        self.status = status


class ProviderNotReady(ProviderError):
    """The job is switched off, unknown or missing its keys."""
