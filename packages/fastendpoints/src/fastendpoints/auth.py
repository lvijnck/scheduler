"""Verify access tokens from an OpenID Connect provider."""

import json
import threading
import urllib.request
from typing import Annotated, Any

import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

# Asymmetric only: with HS256, the provider's public key could be used to forge tokens.
ALGORITHMS = ["RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "EdDSA"]


class OIDCAuth:
    def __init__(self, issuer: str, audience: str):
        self.issuer = issuer
        self.audience = audience
        self._keys: jwt.PyJWKClient | None = None
        self._lock = threading.Lock()

    def _key_client(self) -> jwt.PyJWKClient:
        with self._lock:
            if self._keys is None:
                url = self.issuer.rstrip("/") + "/.well-known/openid-configuration"
                with urllib.request.urlopen(url, timeout=5) as response:
                    config = json.load(response)
                if config["issuer"] != self.issuer:
                    raise ValueError(f"provider reports issuer {config['issuer']!r}")
                self._keys = jwt.PyJWKClient(config["jwks_uri"], timeout=5)
            return self._keys

    def verify(self, token: str) -> dict[str, Any]:
        key = self._key_client().get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            key,
            algorithms=ALGORITHMS,
            issuer=self.issuer,
            audience=self.audience,
            options={"require": ["exp", "iss", "aud", "sub"]},
        )


_bearer = HTTPBearer(auto_error=False)


# Not async: FastAPI then runs it in a thread, because fetching keys blocks.
def verified_claims(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> dict[str, Any]:
    unauthorized = HTTPException(401, "Not signed in", headers={"WWW-Authenticate": "Bearer"})
    if credentials is None:
        raise unauthorized
    try:
        claims = request.app.state.fastendpoints.auth.verify(credentials.credentials)
    except (jwt.PyJWKClientConnectionError, OSError, ValueError, KeyError) as error:
        raise HTTPException(503, "Sign-in provider is unavailable") from error
    except jwt.PyJWTError as error:
        raise unauthorized from error
    if not claims["sub"]:
        raise unauthorized
    return claims


Claims = Annotated[dict[str, Any], Depends(verified_claims)]
