"""Load and validate the YAML definition of an API."""

import keyword
import re
from pathlib import Path
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError
from pydantic_core import SchemaError
from ruamel.yaml import YAML
from ruamel.yaml.error import YAMLError
from sqlmodel import SQLModel

from fastendpoints import types

AUTOMATIC_FIELDS = ("id", "created_at", "last_updated_at", "deleted")
SORTABLE_FIELDS = ("id", "created_at", "last_updated_at")
RULES = ("min_length", "max_length", "pattern", "ge", "le")
RULES_BY_TYPE = {
    "string": {"min_length", "max_length", "pattern"},
    "integer": {"ge", "le"},
    "float": {"ge", "le"},
    "decimal": {"ge", "le"},
}
DEFAULT_TYPES = {"string", "integer", "float", "decimal", "boolean", "timezone", "enum"}
# Names the generated modules import or define themselves.
RESERVED_MODELS = set(
    "APIRouter Annotated Base BigInteger BaseModel Claims ConfigDict CurrentAdmin CurrentUser "
    "Database Decimal Depends Field ForeignKeyConstraint Index ListParams "
    "Literal None True False Page Params Relationship UUID UniqueConstraint Scopes Auth".split()
)
# Roles that always exist: everyone, anyone signed in, and platform admins.
GUEST, USER, ADMIN = "guest", "user", "admin"
RESERVED_PARAMS = set(
    "apaginate db ordered page params query scope select size sort types user".split()
)
RESERVED_QUERY_PARAMS = RESERVED_PARAMS | {"row", "one_or_404", "rate_limit"}


class SpecError(Exception):
    """The YAML is invalid; the message lists every problem."""


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class FieldSpec(Strict):
    type: (
        Literal[
            "string",
            "integer",
            "float",
            "decimal",
            "boolean",
            "date",
            "datetime",
            "timezone",
            "enum",
        ]
        | None
    ) = None
    ref: str | None = None
    values: list[str] | None = None
    on_delete: Literal["restrict", "cascade"] | None = None
    optional: bool = False
    hidden: bool = False
    secret: bool = False
    unique: bool = False
    default: Any = None
    min_length: int | None = Field(default=None, ge=0)
    max_length: int | None = Field(default=None, ge=1)
    pattern: str | None = None
    ge: int | float | None = None
    le: int | float | None = None

    @property
    def has_default(self) -> bool:
        return "default" in self.model_fields_set

    @property
    def required(self) -> bool:
        return not self.optional and not self.has_default

    @property
    def private(self) -> bool:
        """Whether responses leave it out."""
        return self.hidden or self.secret

    @property
    def rules(self) -> dict[str, Any]:
        return {r: getattr(self, r) for r in RULES if getattr(self, r) is not None}

    def adapter(self) -> TypeAdapter:
        base = Literal[tuple(self.values)] if self.type == "enum" else types.PYTHON[self.type]
        return TypeAdapter(Annotated[base, Field(**self.rules)] if self.rules else base)


class RelationSpec(Strict):
    model: str
    through: str | None = None


class ModelSpec(Strict):
    table: str
    fields: dict[str, FieldSpec]
    relations: dict[str, RelationSpec] = {}
    index: list[list[str]] = []
    unique: list[list[str]] = []


class AuthUser(Strict):
    model: str
    claims: dict[str, str]
    admin: str | None = None


class AuthSpec(Strict):
    user: AuthUser

    @property
    def subject_field(self) -> str | None:
        return next((f for f, claim in self.user.claims.items() if claim == "sub"), None)


class MembershipSpec(Strict):
    model: str
    user: str
    scope: str
    role: str


class ScopeSpec(Strict):
    model: str
    path: str
    membership: MembershipSpec


class AlsoCreate(Strict):
    model: str
    set: dict[str, Any]


class RateLimit(Strict):
    requests: int = Field(ge=1)
    seconds: int = Field(ge=1)


# A function of the service, such as api.bookings:schedule
Hook = Annotated[str, Field(pattern=r"^[a-z_]\w*(\.[a-z_]\w*)*:[a-z_]\w*$")]


class Operation(Strict):
    access: list[str]
    rate_limit: RateLimit | None = None


class Create(Operation):
    fields: list[str]
    also_create: list[AlsoCreate] = []
    before_save: Hook | None = None


class Update(Operation):
    fields: list[str]
    before_save: Hook | None = None


class Get(Operation):
    pass


class Paging(Strict):
    size: int = Field(50, ge=1)
    max_size: int = Field(100, ge=1)


class List(Operation):
    filters: list[str] = []
    sort: list[str] = []
    paging: Paging = Paging()


class Delete(Operation):
    soft: bool = False
    before_delete: Hook | None = None


class Operations(Strict):
    create: Create | None = None
    list: List | None = None
    list_all: List | None = None  # across all parents
    get: Get | None = None
    update: Update | None = None
    delete: Delete | None = None

    def items(self):
        return [(n, getattr(self, n)) for n in type(self).model_fields if getattr(self, n)]


Scalar = Literal["string", "integer", "float", "decimal", "boolean", "date", "datetime", "timezone"]


Shape = Annotated[dict[str, Scalar], Field(min_length=1)]


class Action(Operation):
    """A POST below one row, handled by a function of the service, which may change things."""

    returns: Scalar | Shape | Annotated[list[Scalar | Shape], Field(min_length=1, max_length=1)]
    call: Hook

    @property
    def shape(self) -> dict[str, str] | None:
        """The fields of the answer, if it is an object or a list of them."""
        answer = self.returns[0] if isinstance(self.returns, list) else self.returns
        return answer if isinstance(answer, dict) else None


class Query(Action):
    """A GET below one row that only reads, and can have parameters."""

    params: dict[str, FieldSpec] = {}


class ResourceSpec(Strict):
    model: str
    scope: str
    parent: str | None = None
    operations: Operations
    queries: dict[str, Query] = {}
    actions: dict[str, Action] = {}

    @property
    def custom(self) -> list[tuple[str, str, Action]]:
        """The endpoints that call a function, as (section, name, settings)."""
        return [
            (section, name, settings)
            for section in ("queries", "actions")
            for name, settings in getattr(self, section).items()
        ]


class Spec(Strict):
    models: dict[str, ModelSpec]
    auth: AuthSpec | None = None
    scopes: dict[str, ScopeSpec] = {}
    resources: dict[str, ResourceSpec] = {}

    def scope_refs(self, model: str) -> list[str]:
        """Fields of a model that reference any scope's model."""
        targets = {s.model for s in self.scopes.values()}
        return [f for f, field in self.models[model].fields.items() if field.ref in targets]

    def tied_by(self, model: str) -> str | None:
        """The field that ties a model to its scope, if it has exactly one and it is required."""
        refs = self.scope_refs(model)
        if len(refs) != 1 or model in {s.model for s in self.scopes.values()}:
            return None
        return None if self.models[model].fields[refs[0]].optional else refs[0]

    def same_scope(self, model: str, other: str) -> bool:
        """Whether rows of both models always belong to one row of the same scope."""
        ties = [(m, self.tied_by(m)) for m in (model, other)]
        if not all(field for _, field in ties):
            return False
        return len({self.models[m].fields[field].ref for m, field in ties}) == 1

    def refs_to(self, model: str, target: str) -> list[FieldSpec]:
        """The fields of a model that refer to the target."""
        return [f for f in self.models[model].fields.values() if f.ref == target]

    def soft_deletes(self, model: str) -> bool:
        """Whether deleting a row of this model only marks it as deleted."""
        name = self.published(model)
        delete = self.resources[name].operations.delete if name else None
        return delete is not None and delete.soft

    def published(self, model: str) -> str | None:
        """The name of the resource that publishes a model."""
        return next((n for n, r in self.resources.items() if r.model == model), None)

    def scope_field(self, resource: ResourceSpec) -> str | None:
        """The field that ties a resource to its scope; None for global and self resources."""
        if resource.scope == "none" or self.is_self(resource):
            return None
        target = self.scopes[resource.scope].model
        return next(f for f, s in self.models[resource.model].fields.items() if s.ref == target)

    def is_self(self, resource: ResourceSpec) -> bool:
        """Whether a resource publishes the scope's own model."""
        return resource.scope != "none" and self.scopes[resource.scope].model == resource.model

    def base_path(self, name: str) -> str:
        resource = self.resources[name]
        if resource.scope == "none":
            return f"/{name}"
        if resource.parent:
            parent = self.models[resource.model].fields[resource.parent].ref
            return f"{self.base_path(self.published(parent))}/{{{snake(parent)}_id}}/{name}"
        path = self.scopes[resource.scope].path
        return path.rsplit("/", 1)[0] if self.is_self(resource) else f"{path}/{name}"

    def item_path(self, name: str) -> str:
        """The path of one row."""
        resource = self.resources[name]
        param = resource.scope if self.is_self(resource) else snake(resource.model)
        return f"{self.base_path(name)}/{{{param}_id}}"

    def all_path(self, name: str) -> str:
        """The path of `list_all`, which leaves out the parent."""
        return f"{self.scopes[self.resources[name].scope].path}/{name}"


def snake(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", "_", name).lower()


def column(name: str, field: FieldSpec) -> str:
    return f"{name}_id" if field.ref else name


def load(path: Path) -> Spec:
    try:
        document = YAML().load(path.read_text(encoding="utf-8"))
    except (YAMLError, OSError, UnicodeDecodeError) as error:
        raise SpecError(f"{path}: {error}") from error
    if not isinstance(document, dict):
        raise SpecError(f"{path}: expected a mapping with 'models' and 'resources'")
    try:
        spec = Spec.model_validate(document)
    except ValidationError as error:
        problems = [(e["loc"], e["msg"]) for e in error.errors()]
    else:
        problems = _Checker(spec).run()
    if problems:
        lines = {_describe(document, path, loc, message): None for loc, message in problems}
        raise SpecError("\n".join(lines))
    return spec


def _describe(document: Any, path: Path, loc: tuple, message: str) -> str:
    line, node, shown = 1, document, []
    for key in loc:
        # Pydantic adds union member names to the location; those are not in the document.
        try:
            position = node.lc.key(key) if isinstance(node, dict) else node.lc.item(key)
            node = node[key]
        except (AttributeError, KeyError, IndexError, TypeError):
            if key is loc[-1] and isinstance(key, str) and isinstance(node, dict):
                shown.append(key)
            continue
        line = position[0] + 1
        shown.append(str(key))
    return f"{path}:{line}: {'.'.join(shown)}: {message}"


class _Checker:
    """Checks that need more than one part of the document."""

    def __init__(self, spec: Spec):
        self.spec = spec
        self.problems: list[tuple[tuple, str]] = []

    def add(self, *loc: Any, message: str) -> None:
        self.problems.append((loc, message))

    def run(self) -> list[tuple[tuple, str]]:
        self.names()
        self.models()
        # Later checks look up models and fields, so they need those to be sound.
        for check in (
            self.relations,
            self.auth,
            self.scopes,
            self.references,
            self.resources,
        ):
            if self.problems:
                break
            check()
        return self.problems

    def names(self) -> None:
        def identifier(name: str, *loc: str) -> None:
            if not re.fullmatch(r"[a-z][a-z0-9_]{0,50}", name) or keyword.iskeyword(name):
                self.add(*loc, message="must be a lowercase name such as 'due_at'")

        for name, model in self.spec.models.items():
            if not re.fullmatch(r"[A-Z][A-Za-z0-9]{0,50}", name) or name in RESERVED_MODELS:
                self.add("models", name, message="must be an unreserved name such as 'Project'")
            identifier(model.table, "models", name, "table")
            for field in model.fields:
                identifier(field, "models", name, "fields", field)
            for relation in model.relations:
                identifier(relation, "models", name, "relations", relation)
        for section in ("scopes", "resources"):
            for name in getattr(self.spec, section):
                identifier(name, section, name)
        for name, resource in self.spec.resources.items():
            for section, custom_name, custom in resource.custom:
                at = ("resources", name, section, custom_name)
                identifier(custom_name, *at)
                for param in getattr(custom, "params", {}):
                    identifier(param, *at, "params", param)
                for key in custom.shape or {}:
                    identifier(key, *at, "returns", key)
                    if hasattr(BaseModel, key) or key.startswith("model_"):
                        self.add(*at, "returns", key, message=f"'{key}' is reserved")
        for name in {"routes", "schemas"} & self.spec.resources.keys():
            self.add("resources", name, message=f"'{name}' is reserved for a generated file")
        if "none" in self.spec.scopes:
            self.add("scopes", "none", message="'none' is reserved")
        for kind, names in (
            ("table", [(m.table, n, "table") for n, m in self.spec.models.items()]),
            ("module name", [(snake(n), n) for n in self.spec.models]),
        ):
            seen = set()
            for value, *loc in names:
                if value in seen:
                    self.add("models", *loc, message=f"{kind} '{value}' is already used")
                seen.add(value)

    def models(self) -> None:
        enums: dict[str, list[str]] = {}
        for name, model in self.spec.models.items():
            at = ("models", name)
            columns = set(AUTOMATIC_FIELDS)
            for field_name, field in model.fields.items():
                col = column(field_name, field)
                if col in columns or hasattr(SQLModel, col) or col.startswith("model_"):
                    self.add(*at, "fields", field_name, message=f"'{col}' is reserved or in use")
                columns.add(col)
                self.field(field, *at, "fields", field_name)
                # shortcut: one Postgres type per field name, add a type name when two must differ
                if field.values and enums.setdefault(field_name, field.values) != field.values:
                    self.add(*at, "fields", field_name, "values", message=(
                        f"another model has '{field_name}' with other values, and they share a type"
                    ))  # fmt: skip
            secrets = {n for n, field in model.fields.items() if field.secret}
            for key in ("unique", "index"):
                for i, group in enumerate(getattr(model, key)):
                    if not group or len(set(group)) != len(group):
                        self.add(*at, key, i, message="must list different fields")
                    self.known(group, model, *at, key, i)
                    if secrets & set(group):  # the same text is encrypted differently every time
                        self.add(*at, key, i, message="not possible on a secret field")

    def relations(self) -> None:
        for name, model in self.spec.models.items():
            columns = {*AUTOMATIC_FIELDS, *(column(n, f) for n, f in model.fields.items())}
            for relation_name, relation in model.relations.items():
                loc = ("models", name, "relations", relation_name)
                if relation_name in columns or hasattr(SQLModel, relation_name):
                    self.add(*loc, message=f"'{relation_name}' is reserved or in use")
                self.relation(name, relation, *loc)

    def relation(self, model: str, relation: RelationSpec, *at: Any) -> None:
        for key in ("model", "through") if relation.through else ("model",):
            other = self.spec.models.get(getattr(relation, key))
            if other is None:
                return self.add(*at, key, message=f"unknown model '{getattr(relation, key)}'")
            if other.relations:  # keeps the generated modules free of circular imports
                self.add(*at, key, message="a model with relations of its own is not supported")
        refs_to = self.spec.refs_to
        if relation.through is None:
            refs = refs_to(model, relation.model) + refs_to(relation.model, model)
            if relation.model == model or len(refs) != 1:
                self.add(*at, message=(
                    f"{model} and {relation.model} need exactly one reference between them, "
                    "or a model to go 'through'"
                ))  # fmt: skip
        elif relation.model == model or any(
            len(refs_to(relation.through, end)) != 1 for end in (model, relation.model)
        ):
            self.add(*at, "through", message=(
                f"{relation.through} needs exactly one reference to {model} "
                f"and one to {relation.model}"
            ))  # fmt: skip

    def field(self, field: FieldSpec, *at: Any) -> None:
        if (field.type is None) == (field.ref is None):
            return self.add(*at, message="needs exactly one of 'type' and 'ref'")
        if field.ref:
            if field.ref not in self.spec.models:
                self.add(*at, "ref", message=f"unknown model '{field.ref}'")
            if field.has_default:
                self.add(*at, "default", message="not possible on a reference")
        elif field.on_delete:
            self.add(*at, "on_delete", message="only possible on a reference")
        if field.secret and (field.type != "string" or field.unique):
            self.add(*at, "secret", message="only possible on a string that is not unique")
        for rule in set(field.rules) - RULES_BY_TYPE.get(field.type or "", set()):
            self.add(*at, rule, message=f"not possible on {field.type or 'a reference'}")
        if (field.type == "enum") != bool(field.values):
            return self.add(*at, message="'values' is required for enum, and only for enum")
        if field.values and len(set(field.values)) != len(field.values):
            self.add(*at, "values", message="must be different")
        if field.has_default and field.type and field.type not in DEFAULT_TYPES:
            return self.add(*at, "default", message=f"not possible on {field.type}")
        if field.type:
            self.literal(field, field.default, field.has_default, *at)

    def literal(self, field: FieldSpec, value: Any, check: bool, *at: Any) -> None:
        try:
            adapter = field.adapter()
            if check:
                adapter.validate_python(value)
        except ValidationError as error:
            self.add(*at, message=f"invalid value {value!r}: {error.errors()[0]['msg']}")
        except SchemaError as error:
            self.add(*at, message=f"invalid rule: {error}")

    def known(self, names: list[str], model: ModelSpec, *at: Any) -> None:
        for name in names:
            if name not in model.fields:
                self.add(*at, message=f"unknown field '{name}'")

    def auth(self) -> None:
        spec = self.spec
        if spec.auth is None:
            needs = [
                name
                for name, resource in spec.resources.items()
                for op in (
                    *dict(resource.operations.items()).values(),
                    *(c for *_, c in resource.custom),
                )
                if GUEST not in op.access
            ]
            if spec.scopes or needs:
                self.add(message="'auth' is required for scopes and for any role but 'guest'")
            return
        user, at = spec.auth.user, ("auth", "user")
        if user.model not in spec.models:
            return self.add(*at, "model", message=f"unknown model '{user.model}'")
        fields = spec.models[user.model].fields
        for name in user.claims:
            if name not in fields or fields[name].type != "string" or fields[name].secret:
                return self.add(*at, "claims", name, message="must be a string field")
        subject = spec.auth.subject_field
        if subject is None or not fields[subject].unique or not fields[subject].required:
            self.add(*at, "claims", message="'sub' must fill a required field with 'unique: true'")
        admin = fields.get(user.admin) if user.admin else None
        if user.admin and (
            admin is None
            or admin.type != "boolean"
            or admin.default is not False
            or admin.optional
            or user.admin in user.claims
        ):
            self.add(*at, "admin", message="must be a boolean field with 'default: false'")
        for name, field in fields.items():
            if name != subject and field.required:
                self.add("models", user.model, "fields", name, message=(
                    "must be optional or have a default, because a token may not contain it"
                ))  # fmt: skip

    def scopes(self) -> None:
        for name, scope in self.spec.scopes.items():
            at, member = ("scopes", name), scope.membership
            for loc, model in ((("model",), scope.model), (("membership", "model"), member.model)):
                if model not in self.spec.models:
                    return self.add(*at, *loc, message=f"unknown model '{model}'")
            if not re.fullmatch(rf"(/[a-z][a-z0-9_-]*)+/\{{{name}_id\}}", scope.path):
                self.add(*at, "path", message=f"must look like '/{name}s/{{{name}_id}}'")
            model = self.spec.models[member.model]
            at = (*at, "membership")
            for key, ref in (("user", self.spec.auth.user.model), ("scope", scope.model)):
                field = model.fields.get(getattr(member, key))
                if field is None or field.ref != ref or field.optional:
                    self.add(*at, key, message=f"must be a required reference to {ref}")
            role = model.fields.get(member.role)
            if role is None or role.type != "enum" or role.optional:
                self.add(*at, "role", message="must be a required enum field")
            elif taken := {GUEST, USER, ADMIN} & set(role.values):
                names = ", ".join(sorted(taken))
                self.add("models", member.model, "fields", member.role, "values",
                         message=f"'{names}' is a built-in role")  # fmt: skip
            if {member.user, member.scope} not in [set(group) for group in model.unique]:
                self.add(*at, message=(
                    f"{member.model} needs 'unique: [[{member.user}, {member.scope}]]', "
                    "so a user has one role"
                ))  # fmt: skip

    def references(self) -> None:
        for name, model in self.spec.models.items():
            for field_name, field in model.fields.items():
                if (
                    field.ref
                    and self.spec.scope_refs(field.ref)
                    and not self.spec.same_scope(name, field.ref)
                ):
                    self.add("models", name, "fields", field_name, "ref", message=(
                        f"{field.ref} belongs to a scope, so only models with exactly one "
                        "required reference to that same scope can refer to it"
                    ))  # fmt: skip

    def resources(self) -> None:
        used: dict[str, str] = {}
        paths: dict[str, str] = {}
        for name, resource in self.spec.resources.items():
            at = ("resources", name)
            if resource.model not in self.spec.models:
                self.add(*at, "model", message=f"unknown model '{resource.model}'")
                continue
            if resource.model in used:
                other = used[resource.model]
                self.add(*at, "model", message=f"already published by '{other}'")
            used[resource.model] = name
            for relation_name, relation in self.spec.models[resource.model].relations.items():
                if self.spec.published(relation.model) is None:
                    self.add("models", resource.model, "relations", relation_name, "model",
                             message=f"{relation.model} needs a resource, "
                                     "because responses include it")  # fmt: skip
            if self.resource_scope(resource, *at) and self.parent(resource, *at):
                used_paths = [(self.spec.base_path(name), at)]
                if resource.operations.list_all and resource.parent:
                    used_paths.append((self.spec.all_path(name), at))
                for section, custom_name, _ in resource.custom:
                    path = f"{self.spec.item_path(name)}/{custom_name}"
                    used_paths.append((path, (*at, section, custom_name)))
                for path, loc in used_paths:
                    if path in paths:
                        self.add(*loc, message=f"path '{path}' is already used by '{paths[path]}'")
                    paths[path] = name
                if not resource.operations.items():
                    self.add(*at, "operations", message="needs at least one operation")
                for operation, settings in resource.operations.items():
                    self.operation(resource, operation, settings, *at, "operations", operation)
                for query_name, query in resource.queries.items():
                    self.query(resource, query, *at, "queries", query_name)
                for action_name, action in resource.actions.items():
                    self.access(resource, "", action, *at, "actions", action_name, "access")
                    self.guest_limit(action, *at, "actions", action_name)

    def resource_scope(self, resource: ResourceSpec, *at: Any) -> bool:
        spec, at = self.spec, (*at, "scope")
        before = len(self.problems)
        if resource.scope == "none":
            if spec.scope_refs(resource.model) or resource.model in {
                s.model for s in spec.scopes.values()
            }:
                self.add(*at, message=f"{resource.model} belongs to a scope, so it needs one")
        elif resource.scope not in spec.scopes:
            self.add(*at, message=f"unknown scope '{resource.scope}'")
        elif not spec.is_self(resource):
            target = spec.scopes[resource.scope].model
            fields = spec.models[resource.model].fields.values()
            refs = [f for f in fields if f.ref == target]
            if len(refs) != 1 or refs[0].optional:
                self.add(*at, message=(
                    f"{resource.model} needs exactly one required reference to {target}"
                ))  # fmt: skip
            if f"{snake(resource.model)}_id" == f"{resource.scope}_id":
                self.add(*at, message="scope and model need different names")
        return len(self.problems) == before

    def parent(self, resource: ResourceSpec, *at: Any) -> bool:
        if resource.parent is None:
            return True
        spec, message = self.spec, None
        field = spec.models[resource.model].fields.get(resource.parent)
        if field is None or not field.ref or field.optional:
            message = f"must be a required reference of {resource.model}"
        elif not spec.same_scope(resource.model, field.ref):
            message = f"{field.ref} must belong to the same scope"
        elif (name := spec.published(field.ref)) is None:
            message = f"{field.ref} needs a resource, which gives it a path"
        elif spec.resources[name].parent:
            message = f"'{name}' has a parent itself; only one level is supported"
        elif spec.resources[name].scope != resource.scope:
            message = f"'{name}' must have the same scope"
        if message:
            self.add(*at, "parent", message=message)
        return message is None

    def operation(self, resource: ResourceSpec, name: str, op: Any, *at: Any) -> None:
        spec, model = self.spec, self.spec.models[resource.model]
        self.access(resource, name, op, *at, "access")
        if name in ("list", "list_all") and op.paging.size > op.paging.max_size:
            self.add(*at, "paging", message="'size' is larger than 'max_size'")
        if name == "list_all" and not resource.parent:
            self.add(*at, message="needs a 'parent'; without one, 'list' already shows all")

        if name == "delete" and op.soft and spec.auth and resource.model == spec.auth.user.model:
            self.add(*at, "soft", message="not possible for users; they could still sign in")
        if name not in ("get", "list", "list_all"):
            self.guest_limit(op, *at)

        scope_field = spec.scope_field(resource)
        for key in ("fields", "filters", "sort"):
            names = getattr(op, key, [])
            if len(set(names)) != len(names):
                self.add(*at, key, message="must be different")
            for field_name in names:
                if key == "sort" and field_name in SORTABLE_FIELDS:
                    continue
                field = model.fields.get(field_name)
                if field is None:
                    self.add(*at, key, message=f"unknown field '{field_name}'")
                elif key == "fields" and self.is_admin_flag(resource.model, field_name):
                    self.add(*at, key, message=f"'{field_name}' can only be set in the database")
                elif field_name == scope_field:
                    self.add(*at, key, message=f"'{field_name}' is set by the scope")
                elif field_name == resource.parent and name != "list_all":
                    self.add(*at, key, message=f"'{field_name}' is set by the path")
                elif key != "fields" and field.private:
                    self.add(*at, key, message=f"'{field_name}' is hidden")
                elif key == "filters" and field_name in RESERVED_PARAMS and not field.ref:
                    self.add(*at, key, message=f"'{field_name}' is reserved as a parameter")
        if name in ("create", "update") and not op.fields:
            self.add(*at, "fields", message="must name at least one field")
        if name == "create":
            given = {*op.fields, scope_field, resource.parent}
            for field_name, field in model.fields.items():
                # The before_save function may fill the others.
                if field.required and field_name not in given and not op.before_save:
                    self.add(*at, "fields", message=f"required field '{field_name}' is missing")
            for i, extra in enumerate(op.also_create):
                self.also_create(resource, op, extra, *at, "also_create", i)

    def guest_limit(self, op: Operation, *at: Any) -> None:
        if GUEST in op.access and op.rate_limit is None:
            self.add(*at, message=(
                "needs a 'rate_limit' because guests may use it, such as "
                "{ requests: 10, seconds: 3600 }"
            ))  # fmt: skip

    def query(self, resource: ResourceSpec, query: Query, *at: Any) -> None:
        spec = self.spec
        self.access(resource, "", query, *at, "access")
        scope = None if resource.scope == "none" else spec.scopes[resource.scope].model
        # Everything that the generated endpoint and the call have a name for.
        taken = {*RESERVED_QUERY_PARAMS, query.call.split(".")[0].split(":")[0]}
        taken |= {snake(resource.model), f"{snake(resource.model)}_id", f"{resource.scope}_id"}
        taken |= {spec.scope_field(resource), f"{resource.parent}_id"}
        if resource.parent:
            taken.add(f"{snake(spec.models[resource.model].fields[resource.parent].ref)}_id")
        for name, field in query.params.items():
            loc = (*at, "params", name)
            names = {name, column(name, field), *([f"{name}_row"] if field.ref else [])}
            if used := sorted(names & taken):
                self.add(*loc, message=f"'{used[0]}' is reserved or in use")
            taken |= names
            for option in {"hidden", "secret", "unique", "on_delete"} & field.model_fields_set:
                self.add(*loc, option, message="not possible on a parameter")
            self.field(field, *loc)
            if field.ref not in spec.models:
                continue
            tie = spec.tied_by(field.ref)
            tied_to = spec.models[field.ref].fields[tie].ref if tie else None
            if field.ref in {s.model for s in spec.scopes.values()} or (
                spec.scope_refs(field.ref) and (scope is None or tied_to != scope)
            ):
                self.add(*loc, "ref", message=f"{field.ref} must belong to the same scope")

    def is_admin_flag(self, model: str, field: str) -> bool:
        user = self.spec.auth.user if self.spec.auth else None
        return user is not None and (model, field) == (user.model, user.admin)

    def access(self, resource: ResourceSpec, name: str, op: Any, *at: Any) -> None:
        spec, own = self.spec, self.spec.is_self(resource)
        if not op.access:
            return self.add(*at, message="must name at least one role")
        for role in (GUEST, USER):
            if role in op.access and len(op.access) > 1:
                return self.add(*at, message=f"'{role}' already includes the other roles")
        if own and name == "list" and GUEST in op.access:
            self.add(*at, message="cannot be 'guest'; it lists the user's own")
        if ADMIN in op.access and not spec.auth.user.admin:
            self.add(*at, message="'admin' needs 'admin' under auth.user")
        roles = set(op.access) - {GUEST, USER, ADMIN}
        if not roles:
            return
        if resource.scope == "none" or (own and name in ("create", "list")):
            return self.add(*at, message="this role needs a scope in the path")
        member = spec.scopes[resource.scope].membership
        for role in roles - set(spec.models[member.model].fields[member.role].values):
            self.add(*at, message=f"unknown role '{role}'")

    def also_create(self, resource: ResourceSpec, op: Create, extra: AlsoCreate, *at: Any) -> None:
        if extra.model not in self.spec.models:
            return self.add(*at, "model", message=f"unknown model '{extra.model}'")
        fields = self.spec.models[extra.model].fields
        for name, field in fields.items():
            if field.required and name not in extra.set:
                self.add(*at, "set", message=f"required field '{name}' is missing")
        for name, value in extra.set.items():
            loc = (*at, "set", name)
            field = fields.get(name)
            if field is None:
                self.add(*loc, message=f"unknown field '{name}'")
            elif self.is_admin_flag(extra.model, name):
                self.add(*loc, message=f"'{name}' can only be set in the database")
            elif value == "$user":
                if GUEST in op.access:
                    self.add(*loc, message="'$user' is not possible for guests")
                elif field.ref != self.spec.auth.user.model:
                    self.add(*loc, message=f"'$user' needs a reference to "
                                           f"{self.spec.auth.user.model}")  # fmt: skip
            elif value == "$created":
                if field.ref != resource.model:
                    self.add(*loc, message=f"'$created' needs a reference to {resource.model}")
            elif isinstance(value, str) and value.startswith("$"):
                self.add(*loc, message=f"unknown value '{value}'; use $user or $created")
            elif field.ref:
                self.add(*loc, message="a reference needs $user or $created")
            elif field.type not in DEFAULT_TYPES:
                self.add(*loc, message=f"a fixed value is not possible on {field.type}")
            else:
                self.literal(field, value, True, *loc)
