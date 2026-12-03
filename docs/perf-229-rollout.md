# PR #229 local acceptance and rollout

Candidate code 1a8c175f, based on refactor-modules d484f7b1. Keep this PR in Draft pending release authorization.

## Local results

Dedicated Docker project pp229-lab on loopback ports 55791–55794. Restored schema only, used synthetic Auth and lesson data, disabled cron, applied the four new RPC overloads in a separate transaction, and reloaded PostgREST metadata.

- PostgREST accepted the original and new secure read signatures. The initial result matched the original payload, unchanged results omitted the document, edited notes returned an updated token, invalid secure tokens received 42501, and an unrelated UUID received no material.
- Two Chrome profiles on the full site covered teacher sign-in and calendar entry, student cabinet entry, Presence, simultaneous teacher note and student answer, teacher seeing the answer, Bring here, Follow me, teacher Pointer reaching the student, simulated network loss and reconnection, and the student's retained answer. The finish action removed the teacher finish control and returned completed to the student's RPC. The database independently showed completed, ended_at and saved answers on a prior finish run. A separate fresh run changed the material through the teacher's ordinary RPC and the student saw the changed exercise without reloading. The exact visual read-only affordance after finishing was not established.
- Pointer on the same machine, two browser profiles on loopback, 16 samples per variant. CDP input dispatch to the first observed change in the remote marker's DOM style, with short movements spaced 220 ms apart. Baseline median/p95 29/150 ms, candidate 30/66 ms. This is a small local sample and includes browser and measurement overhead. It does not characterize sustained movement, remote network latency, or #203.
- TypeScript/Vite and six affected automated tests passed after syncing production.

## Deploy and recover

1. Confirm production base, Draft head and CI before any separately authorized release. Verify that the four original (uuid,bigint) functions are present and match the expected access model. Apply only 20261203_conditional_classroom_reads.sql in one transaction on that authorization.
2. Wait for PostgREST's schema cache to reload. Existing clients continue using the two-argument versions. Confirm both signatures resolve before publishing the new frontend and Classroom bundle.
3. For frontend rollback, restore the previous frontend/bundle first and leave the additive SQL in place. If a separate SQL rollback is required, drop only the four (uuid,bigint,text) overloads and reload the schema cache. This was rehearsed with transactional rollback locally. The original four functions remained available. No lesson or answer tables are changed.
4. Integrate #203 after #229. Rebase or merge the then-current production into #203. Preserve its protected transport and Storage policies and the #229 conditional readers. Recheck hook access for both signatures and update any signature-specific RPC inventory. The Pointer changes in #229 affect the present channel. Reconcile any overlapping adapter code with #203 while preserving protected dispatch/receive authorization and drawing events. Re-test the two flows before #203 release.
