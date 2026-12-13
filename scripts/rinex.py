"""Catalog, inspect and translate local observation files with the gnssrefl CLI."""

import argparse
import getpass
import json
from datetime import date
from pathlib import Path

from app.reflectometry import (
    analyze_arc,
    convert_rinex,
    discover,
    download,
    gps_l1_samples,
    inspect_rinex,
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    catalog = actions.add_parser("discover")
    catalog.add_argument("day", type=date.fromisoformat)
    catalog.add_argument("--station", default="")
    fetch = actions.add_parser("download")
    fetch.add_argument("day", type=date.fromisoformat)
    fetch.add_argument("--station", required=True)
    fetch.add_argument(
        "--product",
        choices=["observation", "compact", "gps_navigation"],
        default="observation",
    )
    fetch.add_argument("--directory", type=Path, default=Path("data/raw/cddis"))
    for action in ["inspect", "convert"]:
        actions.add_parser(action).add_argument("file", type=Path)
    arc = actions.add_parser("arc")
    arc.add_argument("file", type=Path)
    arc.add_argument("--gps-day", type=date.fromisoformat, required=True)
    arc.add_argument("--gps-utc-offset-s", type=int, required=True)
    arc.add_argument("--prn", type=int, required=True)
    arc.add_argument("--start-s", type=float, required=True)
    arc.add_argument("--end-s", type=float, required=True)
    arc.add_argument("--height-m", type=float, required=True)
    arc.add_argument("--mask", type=float, nargs=2, default=(0, 360))
    arc.add_argument("--stationary", action="store_true", required=True)
    args = parser.parse_args()
    if args.action == "discover":
        for item in discover(args.day, args.station):
            print(json.dumps(item))
    elif args.action == "download":
        items = [
            item
            for item in discover(args.day, args.station)
            if item["product"] == args.product
        ]
        if len(items) != 1:
            parser.error("Choose one available station, day and product with discover")
        username = getpass.getpass("Earthdata username: ")
        password = getpass.getpass("Earthdata password: ")
        path = download(items[0], args.directory, username, password)
        print(json.dumps(inspect_rinex(path), indent=2))
    elif args.action == "inspect":
        print(json.dumps(inspect_rinex(args.file), indent=2))
    elif args.action == "arc":
        samples = list(
            gps_l1_samples(
                args.file,
                args.gps_day,
                args.gps_utc_offset_s,
                args.prn,
                args.start_s,
                args.end_s,
            )
        )
        result = analyze_arc(
            samples,
            stationary=args.stationary,
            antenna_height_m=args.height_m,
            azimuth_mask=tuple(args.mask),
        )
        print(json.dumps(result, indent=2))
    else:
        print(json.dumps(convert_rinex(args.file), indent=2))


if __name__ == "__main__":
    main()
