"""Build the Kai 2.0.0-preview.1 update archive and its checksum."""

import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


DOCS = Path(__file__).resolve().parent
ROOT = DOCS.parent
APP = ROOT / "app"
RELEASE = ROOT / "Releases" / "2.0.0-preview.1"
ARCHIVE = RELEASE / "Kai-2.0.0-preview.1-Update.zip"
EXCLUDED_DIRS = {"__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", ".cache", ".git", "node_modules"}
EXCLUDED_SUFFIXES = {".pyc", ".pyo"}


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest().upper()


def main():
    files = sorted(
        path for path in APP.rglob("*")
        if path.is_file()
        and path.relative_to(APP).parts[0] != "tests"
        and not any(part in EXCLUDED_DIRS for part in path.relative_to(APP).parts)
        and path.suffix.lower() not in EXCLUDED_SUFFIXES
    )
    manifest = [
        {"path": path.relative_to(APP).as_posix(), "hash": sha256(path)}
        for path in files
    ]
    RELEASE.mkdir(parents=True, exist_ok=True)
    with ZipFile(ARCHIVE, "w", compression=ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, path.relative_to(ROOT).as_posix())
        for name in ("Install-Kai.ps1", "User-Guide.md"):
            archive.write(DOCS / name, name)
        archive.writestr("manifest.json", json.dumps(manifest, indent=2) + "\n")
    (RELEASE / "SHA256SUMS.txt").write_text(
        f"{sha256(ARCHIVE)}  {ARCHIVE.name}\n", encoding="utf-8"
    )
    print(f"Created {ARCHIVE}")


if __name__ == "__main__":
    main()
