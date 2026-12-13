"""Fetch or inspect source bytes without making database changes."""

import argparse
import hashlib
import json
from pathlib import Path

from app.public_data import fetch_public, parse_public


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "source", choices=("dryad_field", "dryad_model", "zenodo_nmri", "pbo_h2o")
    )
    parser.add_argument("--file", type=Path, help="Use local bytes instead of fetching")
    parser.add_argument("--site-id")
    parser.add_argument("--good-flags", nargs="+")
    parser.add_argument(
        "--bbox", type=float, nargs=4, metavar=("WEST", "SOUTH", "EAST", "NORTH")
    )
    parser.add_argument("--start")
    parser.add_argument("--end")
    args = vars(parser.parse_args())
    source = args.pop("source")
    if source == "dryad_model" and not all(args[k] for k in ("bbox", "start", "end")):
        parser.error("Select a model subset with --bbox, --start and --end")
    path = args.pop("file") or fetch_public(
        source, Path("data/raw/public"), site_id=args["site_id"]
    )
    options = {key: value for key, value in args.items() if value is not None}
    with path.open("rb") as file:
        digest = hashlib.file_digest(file, "sha256").hexdigest()
    count = eligible = 0
    for count, row in enumerate(parse_public(source, path, **options), 1):
        if count == 1:
            print(json.dumps(row, default=str, allow_nan=False))
        eligible += int(row["quality"])
    print(
        json.dumps(
            {
                "path": str(path),
                "sha256": digest,
                "records": count,
                "quality_pass": eligible,
            }
        )
    )


if __name__ == "__main__":
    main()
