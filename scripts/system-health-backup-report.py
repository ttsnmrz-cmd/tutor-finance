#!/usr/bin/env python3
"""Independent, bounded delivery of verified receipt dates; never touches backups."""
import argparse
import hashlib
import hmac
import importlib.util
import json
import os
import re
import stat
import sys
import tempfile
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from urllib.parse import urlsplit

spec = importlib.util.spec_from_file_location("backup_receipts", Path(__file__).with_name("system-health-backups.py"))
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def collect(receipts, archives, now):
    observations = adapter.observations(receipts, archives, now)
    def event(metric):
        row = observations.get(metric)
        if not row:
            return None
        dt = datetime.fromisoformat(row["event_at"])
        return iso(dt) if now - timedelta(days=90) <= dt <= now else None
    database = event("backup_database")
    if database is None:
        return None
    return {"database": database, "weekly": event("backup_weekly")}


def load_secret(path):
    if not stat.S_ISREG(path.stat().st_mode) or path.stat().st_mode & 0o077:
        raise ValueError("secret permissions")
    secret = path.read_text(encoding="ascii").strip()
    if not re.fullmatch(r"[a-f0-9]{64}", secret):
        raise ValueError("secret format")
    return secret


def valid_url(url):
    u = urlsplit(url)
    return (u.scheme == "https" and re.fullmatch(r"[a-z0-9]+\.supabase\.co", u.netloc)
            and u.path == "/functions/v1/backup-health-report" and not u.query and not u.fragment)


def post(url, secret, dates, now):
    payload = json.dumps({**dates, "sent_at": iso(now)}, separators=(",", ":"), sort_keys=True).encode()
    signature = hmac.new(secret.encode("ascii"), payload, hashlib.sha256).hexdigest()
    request = Request(url, data=payload, method="POST",
                      headers={"Content-Type": "application/json", "X-PP-Signature": signature})
    with build_opener(NoRedirect()).open(request, timeout=15) as result:
        response = json.loads(result.read(1024))
    if response.get("ok") is not True or type(response.get("updated")) is not int or not 0 <= response["updated"] <= 2:
        raise ValueError("ack")
    return response["updated"]


def atomic_save(path, value):
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".backup-health-")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as file:
            json.dump(value, file)
            file.flush()
            os.fsync(file.fileno())
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)


def run(args, now=None, send=post):
    now = now or datetime.now(timezone.utc)
    if not valid_url(args.url) or not args.receipts.is_dir() or not args.archives.is_dir():
        raise ValueError("configuration")
    dates = collect(args.receipts, args.archives, now)
    if not dates:
        return "no verified receipt"
    marker = {"url": args.url, "dates": dates}
    try:
        if json.loads(args.state.read_text(encoding="utf-8")) == marker:
            return "unchanged"
    except (OSError, ValueError):
        pass
    if args.dry_run:
        return "dry run: verified dates available"
    secret = load_secret(args.secret_file)
    send(args.url, secret, dates, now)
    atomic_save(args.state, marker)
    return "reported"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("receipts", "archives", "secret-file", "state"):
        parser.add_argument("--"+name, type=Path, required=True)
    parser.add_argument("--url", required=True)
    parser.add_argument("--dry-run", action="store_true")
    try:
        print(run(parser.parse_args()))
    except Exception:
        # No URL, headers, secret, body or exception text in service logs.
        print("backup health delivery failed; will retry on next invocation", file=sys.stderr)
        sys.exit(1)
