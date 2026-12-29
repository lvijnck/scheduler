"""Generate a FastAPI API from one YAML file."""

from fastendpoints.auth import OIDCAuth
from fastendpoints.runtime import FastEndpoints

__all__ = ["FastEndpoints", "OIDCAuth"]
