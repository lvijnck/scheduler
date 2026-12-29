"""The `fastendpoints` command."""

import argparse
import sys
import tomllib
from pathlib import Path

from fastendpoints.generate import MANIFEST, render
from fastendpoints.spec import SpecError, load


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


def main() -> None:
    parser = argparse.ArgumentParser(prog="fastendpoints")
    commands = parser.add_subparsers(dest="command", required=True)
    generate = commands.add_parser("generate", help="write the generated code")
    generate.add_argument("--dry-run", action="store_true", help="only show what would change")
    commands.add_parser("check", help="fail if the generated code is out of date")
    args = parser.parse_args()

    try:
        spec, output = _settings()
        files = render(load(spec))
        write, remove = _changes(files, output)
    except SpecError as error:
        sys.exit(str(error))

    if args.command == "check":
        if write or remove:
            sys.exit("\n".join(["Out of date, run `fastendpoints generate`:", *write, *remove]))
        return
    for path in write:
        print(f"write {output / path}")
        if not args.dry_run:
            (output / path).parent.mkdir(parents=True, exist_ok=True)
            (output / path).write_text(files[path], encoding="utf-8")
    for path in remove:
        print(f"remove {output / path}")
        if not args.dry_run:
            (output / path).unlink()
