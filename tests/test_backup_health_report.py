import importlib.util
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
spec=importlib.util.spec_from_file_location("report",Path(__file__).resolve().parents[1]/"scripts/system-health-backup-report.py")
report=importlib.util.module_from_spec(spec)
spec.loader.exec_module(report)

class ReportTests(unittest.TestCase):
    def test_receipt_delivery_and_retry(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            receipts=root/"receipts"; receipts.mkdir()
            archives=root/"archives"; archives.mkdir()
            name="daily-20261209T190000Z-abcdef012345"
            (archives/(name+".tar")).write_bytes(b"synthetic")
            (receipts/(name+".json")).write_text(json.dumps({"id":name,"status":"verified","bytes":9}))
            secret=root/"secret"; secret.write_text("a"*64); secret.chmod(0o600)
            args=SimpleNamespace(receipts=receipts,archives=archives,secret_file=secret,state=root/"state",url="https://stage123.supabase.co/functions/v1/backup-health-report",dry_run=True)
            now=datetime(2026,12,10,16,tzinfo=timezone.utc)
            calls=[]
            def send(*a):
                calls.append(a)
                if len(calls)==1: raise OSError("failure")
                return 1
            self.assertEqual(report.run(args,now,send),"dry run: verified dates available")
            self.assertFalse(args.state.exists())
            args.dry_run=False
            with self.assertRaises(OSError): report.run(args,now,send)
            self.assertFalse(args.state.exists())
            self.assertEqual(report.run(args,now,send),"reported")
            self.assertEqual(report.run(args,now,send),"unchanged")
            self.assertEqual(len(calls),2)
            self.assertEqual(calls[-1][2],{"database":"2026-12-09T19:00:00Z","weekly":None})
            (archives/(name+".tar")).write_bytes(b"x")
            self.assertIsNone(report.collect(receipts,archives,now))
    def test_url_and_secret(self):
        self.assertFalse(report.valid_url("https://evil.invalid/functions/v1/backup-health-report"))
        self.assertFalse(report.valid_url("https://stage123.supabase.co/functions/v1/backup-health-report?x=1"))
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"secret";p.write_text("a"*64);p.chmod(0o644)
            with self.assertRaises(ValueError):report.load_secret(p)
