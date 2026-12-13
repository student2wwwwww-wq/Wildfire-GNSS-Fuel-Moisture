"""Run one scheduler alongside an initialized API."""

import argparse
import logging

import httpx
from apscheduler.schedulers.blocking import BlockingScheduler
from dotenv import load_dotenv

from app.config import Settings
from app.db import connect
from app.schemas import ImportOptions
from app.sources import FIRE, synchronize


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("sources", choices=sorted(FIRE), nargs="+")
    parser.add_argument("--minutes", type=int, default=60)
    args = parser.parse_args()
    if args.minutes < 1:
        parser.error("Expected a positive polling interval")
    load_dotenv(".env")
    settings = Settings()
    engine = connect(settings.database_url)
    jobs = BlockingScheduler(timezone="UTC")

    def sync(source):
        try:
            synchronize(engine, settings.raw_dir, source, ImportOptions())
        except (httpx.HTTPError, ValueError) as exc:
            logging.getLogger(__name__).error(
                "%s synchronization failed (%s)", source, type(exc).__name__
            )

    for source in set(args.sources):
        jobs.add_job(
            sync,
            "interval",
            minutes=args.minutes,
            args=[source],
            coalesce=True,
            max_instances=1,
        )
    jobs.start()


if __name__ == "__main__":
    main()
