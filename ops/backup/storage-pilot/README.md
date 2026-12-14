# #370 — Storage traffic pilot (do not install)

## Scope

Standalone branch only, no connection to the production weekly wrapper, scheduled tasks, Hetzner retention/receipts, DPAPI, Supabase permissions or current archives. No production API calls have been made by the tests. This is a Storage-only experiment, not a complete recovery package.

### Metadata-only check

`metadata-only.mjs --metadata-only` has a deliberately separate request path. It reads project identity and deployed-function list through Management API, then bucket list and paginated recursive Storage object lists. No GET object, signed URL, file body, function source, secrets or reveal-key endpoint. JSON response byte count excludes headers/TLS and is not the Supabase billing meter. This tests list permissions, not permission to download individual objects or completeness against an authoritative inventory. A 401/403 is reported safely; do not broaden credentials or fall back to a full export. No response data, filenames or credentials are printed, only aggregate counts.

When explicitly approved for a local diagnostic, launch via the existing secured credential-loading process (never copy keys into chat/arguments/repo): inherit PP370_PROJECT_REF, PP370_MANAGEMENT_TOKEN and PP370_STORAGE_KEY from that process, run Node 24 with `node ops/backup/storage-pilot/metadata-only.mjs --metadata-only`, then clear child environment. DPAPI integration and actual production credentials have not been tested or changed.

### Incremental prototype

- Read a verified baseline, using the expected SHA-256 and exact byte count from its independently verified receipt. Validate every original object against its stored plaintext SHA-256 and size.
- Source adapter contract: `list()` returns sourceId, all bucket IDs (including empty), and all objects with bucket/path/size; optional version is an authoritative immutable per-write UUID, not an arbitrary upload metadata field. `download(row)` returns bytes and actual server-confirmed version (never echoes the requested version). No live download adapter is included. Supabase storage.objects.version is a candidate; verify read access and per-write behavior on the actual isolated stack, including overwrite/move/copy, before using it. Do not enable bucket versioning or change grants for this experiment. ETag, id, update timestamp are additional comparison signals, not sufficient alone.
- Reuse only when a reliable non-null version and all comparison metadata match. Recheck size and SHA-256 on the locally reused copy. Missing/untrusted marker always downloads anew. Before/after inventory must match, and downloaded known-version entries must match the expected version. Unknown-version entries cannot prove a point-in-time content freeze; no claim of transactional Storage/DB consistency.
- Each snapshot has independent AES-256-GCM encrypted payload copies and encrypted authenticated manifest; no shared mutable paths, no hard links or retention deletes. New snapshot is published only after all objects and manifest validate; failed snapshot leaves earlier ones intact. AES key is supplied by caller, never committed. Pilot format is NOT the existing PPBK format; before real use require reviewed integration with existing key recovery/PPBK encryption and authenticated restore, including independent recovery of the key. It is not a replacement weekly.
- Restore verifies all payloads before writing to a caller-supplied isolated sink. Do not use a production restore sink. One object is buffered in memory; memory bounds, streaming encryption, file-size limits and crash/disk-full tests are rollout gates.

## Real baseline gate — not yet executed

Use the latest independently verified weekly from 6 Dec, not the diagnostic export. Reported archive size is 195362816 bytes; independently confirm receipt ID, verified status, SHA-256 and exact size locally. Existing source and decoder are outside the maintained repo. Existing encrypted indexes include storage/buckets-before.ppbk, storage/objects-before.ppbk and storage/file-index.ppbk. Inspect their exact fields, confirm completeness and stable before/after inventory, authenticate and decrypt using the existing local PPBK reader. Map the exact bucket/path/size/verified SHA-256 and genuinely preserved version; unknown versions remain null. Never fabricate a version from a timestamp or from today's metadata alone. The `seedVerifiedArchive` decoder contract allows that adapter to read the archive locally without any Storage network traffic; no real decoder or credentials are included here. Do not extract production plaintext to a persistent folder or upload it to GitHub. If historical version was not captured reliably, first pilot must redownload those unknown entries only if separately approved; zero-byte unchanged result is conditional on proven version metadata. No extra production full download for diagnostics.

## Acceptance results (synthetic files, real loopback HTTP)

Run in a separate checkout with Node 24 (no npm install):
```powershell
node --test ops/backup/storage-pilot/storage-pilot.test.mjs
```

[CI run 47847454993](https://github.com/ttsnmrz-cmd/tutor-finance/actions/runs/47847454993), commit 1d70e16c27ecbe75adcb6d59296ab3dfc8d88ad8: Windows and Linux each 3/3 tests PASS. Diagnostic: 7 metadata requests, 433 JSON response bytes, 0 object-content requests, 0 object-content bytes. Server counts independently verify transferred payloads.

| Scenario | Download files / bytes | Reuse files / bytes |
|---|---:|---:|
| Synthetic verified archive import | 0 / 0 | 3 / 60 |
| Unchanged repeat | 0 / 0 | 3 / 60 |
| Add 40-byte file, replace 20-byte file (same path/size/other metadata, new version), delete 30-byte file | 2 / 60 | 1 / 10 |
| Repeat with one missing version | 1 / 10 | 2 / 60 |

Both versions restored into separate temporary directories and read back; all SHA-256 values match. Old deleted object and old overwritten bytes remain recoverable; original test archive SHA-256 unchanged. Test rejects wrong receipt, different source, duplicate inventory, concurrent mutation, wrong returned version, corrupted encrypted object; 401/403 and no content downloads on diagnostic errors tested. Temporary synthetic data removed.

## Rollback

Nothing is installed. Stop using the isolated candidate; retain verified weekly exactly as-is. Do not replace current weekly scripts, scheduler, keys, archive directory or receipt handling. No rollback SQL, scheduler change or archive rewrite needed. If a separate pilot directory is created, keep it isolated; don't remove any existing weekly/daily backup. No merge/deploy or actual production pilot without approval and the local baseline/decoder, real staging version semantics and recovery/key gates above.
