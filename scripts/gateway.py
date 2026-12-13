"""Pi or vehicle gateway. The logger atomically publishes complete JSON batches."""

import hashlib
import logging
import os
import time
from pathlib import Path
from urllib.parse import urlsplit

import httpx

ROUTES = {
    "um980": "um980/batch",
    "vehicle": "vehicle/batch",
    "field": "lfmc/sample",
    "fixed_ir": "gnss-ir",
}


def deliver(client, outbox, url):
    pending = False
    for file in sorted(outbox.glob("*.json")):
        data = file.read_bytes()
        checksum = hashlib.sha256(data).hexdigest()
        receipt = outbox / (checksum + ".ack")
        if receipt.exists():
            continue
        try:
            response = client.post(url, content=data)
            if response.status_code in (400, 409, 413, 422):
                logging.getLogger(__name__).error(
                    "Review batch %s HTTP %d", checksum, response.status_code
                )
                pending = True
                continue
            response.raise_for_status()
            result = response.json()
            if result.get("checksum") != checksum:
                raise ValueError("Mismatched receipt")
            receipt.write_text(result["batch"], encoding="ascii")
        except (httpx.HTTPError, ValueError, KeyError):
            logging.getLogger(__name__).warning("Pending batch %s", checksum)
            return False
    return not pending


def main():
    base = os.environ["API_ORIGIN"].rstrip("/")
    if urlsplit(base).scheme != "https" or not urlsplit(base).hostname:
        raise ValueError("HTTPS API_ORIGIN required")
    url = base + "/api/v1/ingest/" + ROUTES[os.getenv("DEVICE_KIND", "um980")]
    outbox = Path(os.getenv("OUTBOX", "data/raw/outbox"))
    outbox.mkdir(exist_ok=True, parents=True)
    headers = {
        "X-Device-ID": os.environ["DEVICE_ID"],
        "Authorization": "Bearer " + os.environ["DEVICE_TOKEN"],
        "Content-Type": "application/json",
    }
    delay = 1
    with httpx.Client(headers=headers, timeout=45) as client:
        while True:
            ok = deliver(client, outbox, url)
            delay = 1 if ok else min(60, delay * 2)
            time.sleep(delay)


if __name__ == "__main__":
    main()
