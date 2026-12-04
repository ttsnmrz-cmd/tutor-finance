#!/usr/bin/env python3
"""Export safe aggregates from the existing Hetzner verifier receipts."""

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path


def observations(receipts, archives, now):
    latest = {}
    for path in receipts.glob("*.json"):
        match = re.fullmatch(r"(daily|weekly)-(\d{8}T\d{6}Z)-[a-f0-9]{12}", path.stem)
        if not match:
            continue
        kind, stamp = match.groups()
        try:
            receipt = json.loads(path.read_text(encoding="utf-8"))
            created = datetime.strptime(stamp, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
            if not isinstance(receipt, dict) or receipt.get("status") != "verified" or receipt.get("id") != path.stem:
                continue
            if (archives / f"{path.stem}.tar").stat().st_size != receipt.get("bytes"):
                continue
        except (ValueError, OSError):
            continue
        if created <= now and (kind not in latest or created > latest[kind]):
            latest[kind] = created
    result = {}
    database = max(latest.values(), default=None)
    if database:
        result["backup_database"] = {"measured_at": now.isoformat(), "event_at": database.isoformat()}
    if "weekly" in latest:
        result["backup_weekly"] = {"measured_at": now.isoformat(), "event_at": latest["weekly"].isoformat()}
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--receipts", type=Path, required=True)
    parser.add_argument("--archives", type=Path, required=True)
    args = parser.parse_args()
    if not args.receipts.is_dir() or not args.archives.is_dir():
        parser.error("Both existing verifier directories must be available")
    print(json.dumps(observations(args.receipts, args.archives, datetime.now(timezone.utc))))
