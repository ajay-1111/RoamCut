# RoamCut. Author: Ajay Reddy Gopu
"""Errors that the rest of the backend understands, whichever provider raised them."""


class ProviderError(Exception):
    """Base for anything that goes wrong with an outside service."""


class ProviderUnavailable(ProviderError):
    """The service is down or slow. Trying the backup makes sense."""


class ProviderRejected(ProviderError):
    """The service understood and said no. The backup would not help."""


class ProviderNotReady(ProviderError):
    """The job is switched off, unknown or missing its keys."""
