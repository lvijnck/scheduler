"""Every kind of mistake in the YAML gives a clear message."""

from pathlib import Path

import pytest

from fastendpoints.generate import render
from fastendpoints.spec import SpecError, load

SAMPLE = Path(__file__).with_name("sample.yaml").read_text()

# (text to replace, replacement, expected message)
MISTAKES = [
    ("table: teams", "tabel: teams", "models.Team.tabel: Extra inputs are not permitted"),
    ("{ type: boolean, default", "{ type: bool, default", "models.User.fields.is_admin.type"),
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
    ("      due_at:", "      role: { type: enum, values: [helper, boss] }\n      due_at:",
     "another model has 'role' with other values"),
    ("count: { type: integer, default: 1", "count: { type: integer, default: -1", "invalid value"),
    ("title: { type: string,", 'title: { type: string, pattern: "(",', "invalid rule"),
    ("[[user, team]]", "[[user, group]]", "unknown field 'group'"),
    ("    unique: [[user, team]]\n", "", "so a user has one role"),
    ("claims: { subject: sub,", "claims: { subject: name,", "'sub' must fill a required field"),
    ("email: { type: string, optional: true }", "email: { type: string }", "may not contain it"),
    ("/teams/{team_id}", "/teams/{id}", "must look like '/teams/{team_id}'"),
    ("scope: team, role: role", "scope: user, role: role", "required reference to Team"),
    ("scope: team, role: role", "scope: team, role: user", "must be a required enum field"),
    ("launch: { ref: Launch }", "launch: { ref: Item }", "only models with exactly one"),
    ("    model: Item\n    scope: team\n", "    model: Item\n", "resources.items.scope: Field req"),
    ("model: Item\n    scope: team", "model: Item\n    scope: none", "Item belongs to a scope"),
    ("model: Team\n    scope: team", "model: Team\n    scope: none", "Team belongs to a scope"),
    ("model: Item\n    scope: team", "model: Item\n    scope: club", "unknown scope 'club'"),
    ("model: Launch\n    scope: none", "model: Launch\n    scope: team", "exactly one"),
    ("model: Launch\n", "model: Country\n", "already published by 'countries'"),
    ("get: { access: [boss, helper] }", "get: {}", "resources.items.operations.get.access: Field"),
    ("get: { access: [boss, helper] }", "get: { access: [king] }", "unknown role 'king'"),
    ("get: { access: [boss, helper] }", "get: { access: [] }", "at least one role"),
    ("get: { access: [boss, helper] }", "read: { access: [boss] }", "Extra inputs"),
    ("list: { access: [user] }", "list: { access: [guest] }", "cannot be 'guest'"),
    ("list: { access: [user] }", "list: { access: [boss] }", "needs a scope in the path"),
    ("create: { access: [user], fields", "create: { access: [boss], fields",
     "needs a scope in the path"),
    ("[title, count, price, secret, country]", "[title, team]", "'team' is set by the scope"),
    ("[title, count, price, secret, country]", "[title, size]", "unknown field 'size'"),
    ("[title, count, price, secret, country]", "[title, id]", "unknown field 'id'"),
    ("filters: [status,", "filters: [secret,", "'secret' is hidden"),
    ("            title,\n", "", "'title' is missing"),
    ("role: boss }", "role: king }", "invalid value 'king'"),
    ("team: $created, role: boss", "team: $created", "required field 'role' is missing"),
    ("user: $user, team: $created", "user: $created, team: $created", "needs a reference to Team"),
    ("user: $user, team: $created", "user: $me, team: $created", "unknown value '$me'"),
    ("        access: [user]\n        fields: [name]\n        also_create:\n"
     "          - model: TeamMember", "        access: [guest]\n        fields: [name]\n"
     "        also_create:\n          - model: TeamMember", "not possible for guests"),
    ("  items:\n    model", "  routes:\n    model", "'routes' is reserved for a generated file"),
    ("    parent: item\n", "    parent: starts\n", "must be a required reference of Visit"),
    ("    parent: item\n", "    parent: tag\n", "must be a required reference of Visit"),
    ("    parent: item\n", "    parent: team\n", "Team must belong to the same scope"),
    ("    model: Tag\n    scope: team", "    model: Tag\n    scope: team\n    parent: team",
     "Team must belong to the same scope"),
    ("fields: [tag, starts]\n", "fields: [item, starts]\n", "'item' is set by the path"),
    ("      list: { access: [boss] }\n", "      list_all: { access: [boss] }\n",
     "needs a 'parent'"),
    ("filters: [item], sort", "filters: [team], sort", "'team' is set by the scope"),
    ("        rate_limit: { requests: 3, seconds: 86400 }\n", "", "needs a 'rate_limit'"),
    ("requests: 3,", "requests: 0,", "create.rate_limit.requests"),
    ("sample_hooks:summarise", "sample_hooks.summarise", "create.before_save"),
    ("        before_save: sample_hooks:summarise\n", "", "'summary' is missing"),
    ("      free_days:", "      visits:", "/items/{item_id}/visits' is already used"),
    ("      summary:\n", "      tags:\n", "path '/teams/{team_id}/tags' is already used"),
    ("      free_days:", "      free-days:", "must be a lowercase name"),
    ("sample_hooks:free_days", "sample_hooks", "queries.free_days.call"),
    ("returns: [date]", "returns: [date, date]", "queries.free_days.returns"),
    ("returns: [date]", "returns: [day]", "queries.free_days.returns"),
    ("tag: { ref: Tag, optional: true }\n          first", "tag: { ref: Label }\n          first",
     "unknown model 'Label'"),
    ("tag: { ref: Tag, optional: true }\n          first", "tag: { ref: Team }\n          first",
     "Team must belong to the same scope"),
    ("          first: {", "          team: {", "'team' is reserved or in use"),
    ("          first: {", "          item_id: {", "'item_id' is reserved or in use"),
    ("          first: {", "          sample_hooks: {", "'sample_hooks' is reserved or in use"),
    ("first: { type: date }", "first: { type: date, ge: 1 }", "not possible on date"),
    ("first: { type: date }", "first: { type: date, unique: true }", "not possible on a parameter"),
    ("        access: [boss]\n        returns", "        access: [king]\n        returns",
     "unknown role 'king'"),
    ("      people:", "      finish:", "/items/{item_id}/finish' is already used"),
    ("returns: { status: string,", "returns: { Status: string,", "must be a lowercase name"),
    ("returns: { status: string,", "returns: { copy: string,", "'copy' is reserved"),
    ("returns: { status: string,", "returns: { status: text,", "actions.finish.returns"),
    ("        rate_limit: { requests: 100000, seconds: 3600 }\n        returns", "        returns",
     "actions.finish: needs a 'rate_limit'"),
    ("sample_hooks:cancel", "cancel", "delete.before_delete"),
    ("token: { type: string,", "token: { type: integer,", "only possible on a string"),
    ("secret: true }", "secret: true, unique: true }", "string that is not unique"),
    ("filters: [status,", "filters: [token,", "'token' is hidden"),
    ("    unique: [[team, name]]", "    unique: [[team, name]]\n"
     "  Key:\n    table: keys\n    fields:\n      code: { type: string, secret: true }\n"
     "    index: [[code]]", "not possible on a secret field"),
    ("{ model: Tag, through: ItemTag }", "{ model: Label, through: ItemTag }", "'Label'"),
    ("{ model: Tag, through: ItemTag }", "{ model: Tag, through: Launch }",
     "Launch needs exactly one reference to Item and one to Tag"),
    ("country: { model: Country }", "country: { model: Launch }",
     "Item and Launch need exactly one reference between them"),
    ("country: { model: Country }", "country: { model: Item }", "relations of its own"),
    ("      tags: { model", "      count: { model", "'count' is reserved or in use"),
    ("  LaunchSlot:\n", "    relations: { slots: { model: LaunchSlot } }\n  LaunchSlot:\n",
     "LaunchSlot needs a resource"),
    ("index: [[item, starts]]", "index: [[item, ends]]", "unknown field 'ends'"),
    ("      summary: { type: string }", "      deleted: { type: string }", "'deleted' is reserved"),
    ("sort: [count, created_at]", "sort: [deleted]", "unknown field 'deleted'"),
    ("resources:\n", "resources:\n  users:\n    model: User\n    scope: none\n    operations:\n"
     "      delete: { access: [admin], soft: true }\n", "they could still sign in"),
    ("  Team:\n", "  User:\n", "duplicate key"),
    ("max_size: 250", "max_size: 199", "'size' is larger than 'max_size'"),
    ("size: 200,", "size: 0,", "list.paging.size"),
    ("get: { access: [boss, helper] }", "get: { access: public }", "valid list"),
    ("get: { access: [boss, helper] }", "get: { access: [boss, user] }", "already includes"),
    ("values: [boss, helper]", "values: [boss, helper, admin]", "'admin' is a built-in role"),
    (", admin: is_admin }", " }", "'admin' needs 'admin' under auth.user"),
    ("admin: is_admin }", "admin: email }", "must be a boolean field with 'default: false'"),
    ("boolean, default: false }", "boolean, default: true }", "must be a boolean field"),
    ("resources:\n", "resources:\n  users:\n    model: User\n    scope: none\n    operations:\n"
     "      update: { access: [user], fields: [is_admin] }\n", "can only be set in the database"),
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
        SAMPLE.replace("ref: Country", "ref: Land").replace("default: open", "default: x", 1)
    )
    with pytest.raises(SpecError) as error:
        load(path)
    assert len(str(error.value).splitlines()) == 2
