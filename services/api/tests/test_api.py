"""Handwritten endpoints only; fastendpoints tests what it generates."""


def test_me(client, issuer) -> None:
    headers = issuer.headers("me", email="me@example.com")
    first, again = (client.get("/me", headers=headers).json() for _ in range(2))
    assert first == again and first["email"] == "me@example.com"
    assert first["is_admin"] is False
    assert client.get("/me").status_code == 401
