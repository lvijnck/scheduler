import re
from pathlib import Path

import pytest
from ruamel.yaml import YAML
from typer.testing import CliRunner

from fastendpoints.cli import app

SAMPLE = Path(__file__).with_name("sample.yaml")


@pytest.fixture
def run(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.chdir(tmp_path)
    Path("pyproject.toml").write_text('[tool.fastendpoints]\nspec = "api.yaml"\noutput = "out"\n')
    Path("api.yaml").write_text(SAMPLE.read_text())

    def run(*args: str, fails_with: str | None = None) -> None:
        result = CliRunner().invoke(app, args)
        assert result.exit_code == (0 if fails_with is None else 1), result.output
        assert re.search(fails_with or "", result.output)

    return run


def contents() -> dict[str, str]:
    return {str(p): p.read_text() for p in Path("out").rglob("*") if p.is_file()}


def test_output_does_not_depend_on_yaml_order(run) -> None:
    run("generate")
    before = contents()

    def reverse(node):
        return {k: reverse(node[k]) for k in reversed(node)} if isinstance(node, dict) else node

    yaml = YAML(typ="safe")
    with Path("api.yaml").open("w") as file:
        yaml.dump(reverse(yaml.load(SAMPLE.read_text())), file)
    run("generate")
    assert contents() == before


def test_layout_follows_the_paths(run) -> None:
    run("generate")
    assert Path("out/models/item.py").is_file()
    for directory in ("countries", "teams", "teams/items", "teams/members"):
        assert {"routes.py", "schemas.py"} <= {
            p.name for p in Path("out/routes", directory).iterdir()
        }


def test_check_finds_edits(run) -> None:
    run("generate")
    run("check")
    Path("out/routes/teams/items/routes.py").write_text("# edited")
    run("check", fails_with=r"routes/teams/items/routes\.py")


def test_dry_run_changes_nothing(run) -> None:
    run("generate", "--dry-run")
    assert not Path("out").exists()


def test_files_of_removed_models_are_deleted(run) -> None:
    run("generate")
    text = SAMPLE.read_text()
    start, end = text.index("  launches:\n    model"), len(text)
    text = text[:start] + text[end:]
    start, end = text.index("  Launch:"), text.index("auth:")
    Path("api.yaml").write_text(text[:start] + text[end:])
    Path("out/routes/launches/mine.txt").write_text("not generated")
    run("check", fails_with=r"routes/launches/routes\.py")
    run("generate")
    assert [p.name for p in Path("out/routes/launches").iterdir()] == ["mine.txt"]


def test_foreign_directory_is_not_overwritten(run) -> None:
    Path("out").mkdir()
    Path("out/base.py").write_text("mine")
    run("generate", fails_with="refusing to overwrite")
    assert contents() == {"out/base.py": "mine"}


def test_invalid_yaml_writes_nothing(run) -> None:
    Path("api.yaml").write_text("models: {}\nresorces: {}\n")
    run("generate", fails_with="resorces")
    assert not Path("out").exists()
