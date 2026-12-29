import sys
from pathlib import Path

import pytest
from ruamel.yaml import YAML

from fastendpoints.cli import main

SAMPLE = Path(__file__).with_name("sample.yaml")


@pytest.fixture
def run(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.chdir(tmp_path)
    Path("pyproject.toml").write_text('[tool.fastendpoints]\nspec = "api.yaml"\noutput = "out"\n')
    Path("api.yaml").write_text(SAMPLE.read_text())

    def run(*args: str) -> None:
        monkeypatch.setattr(sys, "argv", ["fastendpoints", *args])
        main()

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


def test_check_finds_edits(run) -> None:
    run("generate")
    run("check")
    Path("out/item/routes.py").write_text("# edited")
    with pytest.raises(SystemExit, match=r"item/routes\.py"):
        run("check")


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
    Path("out/launch/mine.txt").write_text("not generated")
    with pytest.raises(SystemExit, match=r"launch/routes\.py"):
        run("check")
    run("generate")
    assert [p.name for p in Path("out/launch").iterdir()] == ["mine.txt"]


def test_foreign_directory_is_not_overwritten(run) -> None:
    Path("out").mkdir()
    Path("out/base.py").write_text("mine")
    with pytest.raises(SystemExit, match="refusing to overwrite"):
        run("generate")
    assert contents() == {"out/base.py": "mine"}


def test_invalid_yaml_writes_nothing(run) -> None:
    Path("api.yaml").write_text("models: {}\nresorces: {}\n")
    with pytest.raises(SystemExit, match="resorces"):
        run("generate")
    assert not Path("out").exists()
