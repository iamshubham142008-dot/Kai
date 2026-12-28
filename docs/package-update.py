"""Build the Kai 1.5.0 update archive and its checksum."""

import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parent
APP = ROOT / "app"
RELEASE = ROOT.parent / "Releases" / "1.5.0"
ARCHIVE = RELEASE / "Kai-1.5.0-Update.zip"
EXCLUDED_DIRS = {"__pycache__", ".pytest_cache", ".mypy_cache", ".git", "node_modules"}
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
        and not any(part in EXCLUDED_DIRS for part in path.relative_to(APP).parts)
        and path.suffix.lower() not in EXCLUDED_SUFFIXES
    )
    manifest = [
        {"path": path.relative_to(APP).as_posix(), "hash": sha256(path)}
        for path in files
    ]
    manifest_path = ROOT / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    RELEASE.mkdir(parents=True, exist_ok=True)
    with ZipFile(ARCHIVE, "w", compression=ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, path.relative_to(ROOT).as_posix())
        for name in ("Install-Kai.ps1", "User-Guide.md", "manifest.json"):
            archive.write(ROOT / name, name)
    (RELEASE / "SHA256SUMS.txt").write_text(
        f"{sha256(ARCHIVE)}  {ARCHIVE.name}\n", encoding="utf-8"
    )
    print(f"Created {ARCHIVE}")


if __name__ == "__main__":
    main()
