#!/usr/bin/env python3
"""Verify the exact reviewed vocabulary audit output before local staging use."""
import argparse
import hashlib
import json
import pathlib
import re
import zipfile

EXPECTED_ZIP = "dfda7860f740d4c3c4a79a65c2a3ae194b363e901ed08ba2ef357bd9397e31d1"
EXPECTED = {"format": 2, "words": 8397, "senses": 74197, "translation_context_groups": 24050, "translation_only_groups": 0, "shards": 3554, "bytes": 25594955}
ALLOWED = {"manifest.json", "ATTRIBUTION.txt", "input-sha256.txt"}

def verify(directory):
    directory = pathlib.Path(directory)
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    for key, value in EXPECTED.items():
        if manifest.get(key) != value:
            raise ValueError(f"Unexpected manifest {key}: {manifest.get(key)!r}")
    files = list(directory.iterdir())
    if any(not p.is_file() or p.is_symlink() or (p.name not in ALLOWED and not re.fullmatch(r"[a-f0-9]{3}\.json", p.name)) for p in files):
        raise ValueError("Unexpected corpus file")
    shards = sorted(p for p in files if re.fullmatch(r"[a-f0-9]{3}\.json", p.name))
    counts = {"words": 0, "senses": 0, "translation_context_groups": 0, "translation_only_groups": 0}
    size = 0
    for p in shards:
        raw = p.read_bytes()
        size += len(raw)
        if len(raw) > 262144:
            raise ValueError(f"Oversize shard {p.name}")
        words = json.loads(raw)
        for word, rows in words.items():
            if hashlib.sha256(word.encode()).hexdigest()[:3] != p.stem:
                raise ValueError(f"Wrong shard for {word}")
            if not isinstance(rows, list) or not rows:
                raise ValueError(f"Empty entry for {word}")
            counts["words"] += 1
            ids = set()
            for row in rows:
                if row["id"] in ids:
                    raise ValueError(f"Duplicate row for {word}")
                ids.add(row["id"])
                kind = row["kind"]
                if kind != "definition" and row["definition"]:
                    raise ValueError(f"Unverified definition for {word}")
                counts[{"definition": "senses", "translation_context": "translation_context_groups", "translation_only": "translation_only_groups"}[kind]] += 1
    if len(shards) != EXPECTED["shards"] or size != EXPECTED["bytes"] or any(EXPECTED[k] != v for k,v in counts.items()):
        raise ValueError("Corpus totals differ from the audited artifact")
    if not all((directory / name).is_file() and (directory / name).stat().st_size for name in ALLOWED):
        raise ValueError("Missing attribution or provenance")
    print(f"PASS vocabulary corpus: {counts['words']} words, {len(shards)} shards, {size} bytes")

def extract(archive, directory):
    archive = pathlib.Path(archive)
    if archive.stat().st_size != 7079486 or hashlib.sha256(archive.read_bytes()).hexdigest() != EXPECTED_ZIP:
        raise ValueError("ZIP differs from the exact audit artifact")
    directory = pathlib.Path(directory)
    directory.mkdir(parents=True, exist_ok=False)
    with zipfile.ZipFile(archive) as z:
        names = z.namelist()
        if len(names) != 3557 or len(names) != len(set(names)):
            raise ValueError("Unexpected archive member count")
        for entry in z.infolist():
            if entry.filename not in ALLOWED and not re.fullmatch(r"[a-f0-9]{3}\.json", entry.filename):
                raise ValueError("Unexpected archive path")
            if entry.file_size > 262144:
                raise ValueError("Oversize archive entry")
            (directory / entry.filename).write_bytes(z.read(entry))
    verify(directory)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", required=True, type=pathlib.Path)
    parser.add_argument("--archive", type=pathlib.Path)
    args = parser.parse_args()
    if args.archive:
        extract(args.archive, args.directory)
    else:
        verify(args.directory)
