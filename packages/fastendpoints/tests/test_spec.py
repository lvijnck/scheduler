"""Every kind of mistake in the YAML gives a clear message."""

from pathlib import Path

import pytest

from fastendpoints.generate import render
from fastendpoints.spec import SpecError, load

SAMPLE = Path(__file__).with_name("sample.yaml").read_text()

# (text to replace, replacement, expected message)
MISTAKES = [
    ("table: teams", "tabel: teams", "models.Team.tabel: Extra inputs are not permitted"),
    ("{ type: boolean, default", "{ type: bool, default", "models.Item.fields.urgent.type"),
    ("ref: Country, optional", "ref: Land, optional", "unknown model 'Land'"),
    ("  Launch:\n", "  Field:\n", "models.Field: must be an unreserved name"),
    ("due_at:", "class:", "models.Item.fields.class: must be a lowercase name"),
    ("due_at:", "metadata:", "'metadata' is reserved"),
    ("due_at:", "created_at:", "'created_at' is reserved"),
    ("due_at:", "country_id:", "'country_id' is reserved or in use"),
    ("table: launches", "table: items", "table 'items' is already used"),
    ("table: launches", 'table: "x\\"); import os"', "models.Launch.table: must be a lowercase"),
    ("{ type: date, optional", "{ type: date, ge: 1, optional", "not possible on date"),
    ("values: [open, done], ", "", "'values' is required for enum"),
    ("default: open", "default: closed", "invalid value 'closed'"),
    ("count: { type: integer, default: 1", "count: { type: integer, default: -1", "invalid value"),
    ("title: { type: string,", 'title: { type: string, pattern: "(",', "invalid rule"),
    ("[[user, team]]", "[[user, group]]", "unknown field 'group'"),
    ("    unique: [[user, team]]\n", "", "so a user has one role"),
    ("claims: { subject: sub,", "claims: { subject: name,", "'sub' must fill a required field"),
    ("email: { type: string, optional: true }", "email: { type: string }", "may not contain it"),
    ("/teams/{team_id}", "/teams/{id}", "must look like '/teams/{team_id}'"),
    ("scope: team, role: role", "scope: user, role: role", "required reference to Team"),
    ("scope: team, role: role", "scope: team, role: user", "must be a required enum field"),
    ("launch: { ref: Launch }", "launch: { ref: Item }", "not supported yet"),
    ("    model: Item\n    scope: team\n", "    model: Item\n", "resources.items.scope: Field req"),
    ("model: Item\n    scope: team", "model: Item\n    scope: none", "Item belongs to a scope"),
    ("model: Team\n    scope: team", "model: Team\n    scope: none", "Team belongs to a scope"),
    ("model: Item\n    scope: team", "model: Item\n    scope: club", "unknown scope 'club'"),
    ("model: Launch\n    scope: none", "model: Launch\n    scope: team", "exactly one"),
    ("model: Launch\n", "model: Country\n", "already published by 'countries'"),
    ("get: { access: [boss, helper] }", "get: {}", "resources.items.operations.get.access: Field"),
    ("get: { access: [boss, helper] }", "get: { access: [admin] }", "unknown role 'admin'"),
    ("get: { access: [boss, helper] }", "get: { access: [] }", "at least one role"),
    ("get: { access: [boss, helper] }", "read: { access: [boss] }", "Extra inputs"),
    ("list: { access: authenticated }", "list: { access: public }", "must be 'authenticated'"),
    ("list: { access: authenticated }", "list: { access: [boss] }", "need a scope in the path"),
    ("create: { access: authenticated, fields", "create: { access: [boss], fields",
     "need a scope in the path"),
    ("[title, count, price, secret, country]", "[title, team]", "'team' is set by the scope"),
    ("[title, count, price, secret, country]", "[title, size]", "unknown field 'size'"),
    ("[title, count, price, secret, country]", "[title, id]", "unknown field 'id'"),
    ("filters: [status,", "filters: [secret,", "'secret' is hidden"),
    ("[title, status, count, price, ratio", "[status, count, price, ratio", "'title' is missing"),
    ("role: boss }", "role: king }", "invalid value 'king'"),
    ("team: $created, role: boss", "team: $created", "required field 'role' is missing"),
    ("user: $user, team: $created", "user: $created, team: $created", "needs a reference to Team"),
    ("user: $user, team: $created", "user: $me, team: $created", "unknown value '$me'"),
    ("        access: authenticated\n        fields: [name]\n        also_create:\n"
     "          - model: TeamMember", "        access: public\n        fields: [name]\n"
     "        also_create:\n          - model: TeamMember", "not possible on a public operation"),
    ("  Team:\n", "  User:\n", "duplicate key"),
]  # fmt: skip


@pytest.mark.parametrize(("old", "new", "message"), MISTAKES, ids=[m[2] for m in MISTAKES])
def test_mistake_is_reported(tmp_path: Path, old: str, new: str, message: str) -> None:
    assert old in SAMPLE
    path = tmp_path / "api.yaml"
    path.write_text(SAMPLE.replace(old, new, 1))
    with pytest.raises(SpecError) as error:
        render(load(path))
    assert message in str(error.value)


def test_message_has_the_line(tmp_path: Path) -> None:
    path = tmp_path / "api.yaml"
    path.write_text(SAMPLE.replace("ref: Country, optional", "ref: Land, optional"))
    line = SAMPLE[: SAMPLE.index("ref: Country")].count("\n") + 1
    with pytest.raises(SpecError, match=rf"api\.yaml:{line}: models\.Item\.fields\.country\.ref"):
        load(path)


def test_all_problems_are_reported_together(tmp_path: Path) -> None:
    path = tmp_path / "api.yaml"
    path.write_text(
        SAMPLE.replace("ref: Country", "ref: Land").replace("default: open", "default: x")
    )
    with pytest.raises(SpecError) as error:
        load(path)
    assert len(str(error.value).splitlines()) == 2
