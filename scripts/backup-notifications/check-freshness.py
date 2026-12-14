"""Monitor confirmed archives independently of Windows."""
import fcntl
import hashlib
import re
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def stale_archives(receipts, store, now):
    latest = {}
    for receipt in receipts.glob("*.json"):
        identifier = receipt.stem
        kind = identifier.split("-")[0]
        if kind not in {"daily", "weekly"}:
            continue
        try:
            data = json.loads(receipt.read_text())
            if data["status"] != "verified" or data["id"] != identifier:
                continue
            if (store / (identifier + ".tar")).stat().st_size != data["bytes"]:
                continue
            created = datetime.strptime(identifier.split("-")[1], "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc)
        except (ValueError, KeyError, OSError):
            continue
        if created <= now:
            latest[kind] = max(latest.get(kind, created), created)
    return {
        "database": max(latest.values(), default=datetime.min.replace(tzinfo=timezone.utc))
        < now - timedelta(hours=30),
        "weekly": latest.get("weekly", datetime.min.replace(tzinfo=timezone.utc))
        < now - timedelta(days=8),
    }


def send(keys, text):
    request = Request(
        "https://api.telegram.org/bot" + keys["token"] + "/sendMessage",
        data=json.dumps({"chat_id": keys["chatId"], "text": text}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        with urlopen(request, timeout=15) as response:
            result = json.load(response)
            chat = result["result"]["chat"]
            if not result["ok"] or chat["type"] != keys["type"] or chat["id"] != keys["chatId"]:
                return "uncertain"
    except HTTPError as exc:
        if exc.code in (400, 401, 403, 429):
            return "rejected"
        return "uncertain"
    except (OSError, ValueError, KeyError, TypeError):
        return "uncertain"
    return "sent"


def save_json(path, data):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(data))
    temporary.replace(path)


def send_once(keys, text, event, ledger):
    ledger.mkdir(mode=0o700, exist_ok=True)
    raw = f"{event}/{keys['chatId']}".encode()
    marker = ledger / hashlib.sha256(raw).hexdigest()
    try:
        with marker.open("x"):
            pass
    except FileExistsError:
        return "duplicate" if marker.read_text() == "sent" else "uncertain"
    result = send(keys, text)
    if result == "rejected":
        marker.unlink()
    elif result == "sent":
        marker.write_text("sent")
    return result


def monitor(stale, targets, state_dir):
    for name, keys in targets.items():
        state_file = state_dir / ("alerts.json" if name == "private" else "group-alerts.json")
        state = json.loads(state_file.read_text()) if state_file.exists() else {}
        for kind, overdue in stale.items():
            if overdue == state.get(kind, False):
                continue
            sequence_key = kind + "_sequence"
            sequence = state.get(sequence_key, 0) + 1
            event = f"freshness/{kind}/{sequence}/{overdue}"
            label = "⚠️ Backup overdue" if overdue else "✅ Backup recovered"
            result = send_once(keys, f"{label} · ProfiProfit {kind} · Hetzner", event, state_dir / "deliveries")
            if result not in ("sent", "duplicate"):
                print(f"Telegram delivery {result} ({name}, {kind})", file=sys.stderr)
            # Retry a definite rejection on the next existing timer tick.
            if result != "rejected":
                state[kind] = overdue
                state[sequence_key] = sequence
                save_json(state_file, state)


def main():
    keys = json.loads((Path(os.environ["CREDENTIALS_DIRECTORY"]) / "telegram.json").read_text())
    state_dir = Path(os.environ["STATE_DIRECTORY"])
    group_file = Path("/opt/profiprofit-backup/telegram-group.json")
    targets = {}
    if group_file.exists():
        group = json.loads(group_file.read_text())
        if group["chatId"] >= 0 or group["type"] not in ("group", "supergroup"):
            raise SystemExit("Invalid infrastructure Telegram group configuration")
        targets["group"] = dict(group, token=keys["token"])
    targets["private"] = dict(keys, type="private")
    with (state_dir / "delivery.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if len(sys.argv) == 3 and sys.argv[1] == "--test-group":
            if not re.fullmatch(r"[a-zA-Z0-9-]{1,120}", sys.argv[2]) or "group" not in targets:
                raise SystemExit("Invalid Telegram test configuration")
            result = send_once(targets["group"], "TEST · ProfiProfit backup notifications · Hetzner",
                               "test/" + sys.argv[2], state_dir / "deliveries")
            if result not in ("sent", "duplicate"):
                raise SystemExit("Infrastructure Telegram group test not confirmed")
            print("Infrastructure Telegram group test: " + result)
            return
        if sys.argv[1:] == ["--test"]:
            if send(targets["private"], "TEST · ProfiProfit infrastructure Telegram · Hetzner") != "sent":
                raise SystemExit("Infrastructure Telegram test not confirmed")
            print("Infrastructure Telegram test accepted")
            return
        if sys.argv[1:]:
            raise SystemExit("Unrecognized arguments")
        receipts = Path("/srv/profiprofit-sftp/receipts")
        store = Path("/var/lib/profiprofit-backups/verified/automatic")
        stale = stale_archives(receipts, store, datetime.now(timezone.utc))
        monitor(stale, targets, state_dir)


if __name__ == "__main__":
    main()
