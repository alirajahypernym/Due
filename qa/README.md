# End-to-end QA

`e2e.py` tests Due from every side of a deal: the seller's owner and teammate, two competing bidders, a vendor, a stranger and a signed-out visitor. That's 177 checks over sign-in, organizations, teams, the data room, requests, review, risks, tasks, vendor questionnaires, two-step sign-in, confidentiality, edge cases and security. The results are in `docs/07-qa-report.md`.

```bash
sh qa/run-local.sh
```

The script builds the Render image, starts it on port 10092 against a fresh database, and runs the suite. It needs the docker compose stack (Postgres, Redis and SeaweedFS) running.
