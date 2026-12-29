"""The `fastendpoints` command."""

import tomllib
from pathlib import Path
from typing import Annotated

import typer

from fastendpoints.generate import MANIFEST, render
from fastendpoints.spec import SpecError, load

app = typer.Typer(help="Generate a FastAPI API from one YAML file.", no_args_is_help=True)


def _settings() -> tuple[Path, Path]:
    path = Path("pyproject.toml")
    if not path.is_file():
        raise SpecError("No pyproject.toml here. Run this in the service's directory.")
    config = tomllib.loads(path.read_text(encoding="utf-8")).get("tool", {}).get("fastendpoints")
    if config is None or not {"spec", "output"} <= config.keys():
        raise SpecError("pyproject.toml needs [tool.fastendpoints] with 'spec' and 'output'.")
    return Path(config["spec"]), Path(config["output"])


def _changes(files: dict[str, str], output: Path) -> tuple[list[str], list[str]]:
    """Return the files to write and the files to remove."""
    manifest = output / MANIFEST
    if manifest.is_file():
        listed = set(manifest.read_text(encoding="utf-8").splitlines())
    elif output.is_dir() and any(output.iterdir()):
        raise SpecError(f"{output} has files but no {MANIFEST}; refusing to overwrite them.")
    else:
        listed = set()
    write = [
        path
        for path, content in sorted(files.items())
        if not (output / path).is_file() or (output / path).read_text(encoding="utf-8") != content
    ]
    root = output.resolve()
    remove = [
        path
        for path in sorted(listed - files.keys())
        if (output / path).is_file() and (output / path).resolve().is_relative_to(root)
    ]
    return write, remove


def _plan() -> tuple[dict[str, str], Path, list[str], list[str]]:
    try:
        spec, output = _settings()
        files = render(load(spec))
        return files, output, *_changes(files, output)
    except SpecError as error:
        typer.echo(error, err=True)
        raise typer.Exit(1) from error


@app.command()
def generate(
    dry_run: Annotated[
        bool, typer.Option("--dry-run", help="Only show what would change.")
    ] = False,
) -> None:
    """Write the generated code."""
    files, output, write, remove = _plan()
    for path in write:
        typer.echo(f"write {output / path}")
        if not dry_run:
            (output / path).parent.mkdir(parents=True, exist_ok=True)
            (output / path).write_text(files[path], encoding="utf-8")
    for path in remove:
        typer.echo(f"remove {output / path}")
        if not dry_run:
            (output / path).unlink()


@app.command()
def check() -> None:
    """Fail if the generated code is out of date."""
    _, _, write, remove = _plan()
    if write or remove:
        typer.echo("Out of date, run `fastendpoints generate`:", err=True)
        typer.echo("\n".join([*write, *remove]), err=True)
        raise typer.Exit(1)
