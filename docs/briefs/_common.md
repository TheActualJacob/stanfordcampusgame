# Working rules for every brief

1. Read `docs/ARCHITECTURE.md`, `src/core/types.ts`, `src/core/events.ts`, `src/core/mapdata.ts` and `tests/harness.ts` first. Then `bash tools/cloud-setup.sh`.
2. This session has no GPU. Do not spend time on looks; visuals are judged later on a Mac. Correct behaviour, clean structure, tests and performance are the job.
3. Work in small steps. Commit and push your branch as soon as something useful works (aim for a first push early), then keep improving and pushing. The owner is away for about an hour and will merge what is on your branch when they return, so your branch must always typecheck, pass tests and boot.
4. Open one draft pull request into `main`, titled `[<system>] ...`. Never merge it, never push to `main`, never touch other branches.
5. Stay inside your folders (see Ownership rules). Other systems are being rewritten at the same time, so code only against the contracts.
6. Nobody is available to answer questions. Pick the sensible option and record it in your notes.
7. Quality bar: senior engineers shipping a real game. No TODO stubs left in paths a player can reach. Split code into readable modules; no giant files.
8. Finish by writing `docs/notes/<system>.md`: what exists, tuning knobs, known gaps, anything the visual pass needs, contract additions. Report honestly what you could not verify.
