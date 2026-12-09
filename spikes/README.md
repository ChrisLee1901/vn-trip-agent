# spikes (Task 0.3, throwaway: delete this folder in Step 4)

## Kaggle (once per session)

1. New notebook, upload `spikes/serve-spike.ipynb`.
2. Settings: GPU **T4 x2**, Internet **On**, add dataset `llamacpp-sm75-bin`.
3. Add-ons > Secrets, attach: `LLM_API_KEY` (any long random string), `NGROK_AUTHTOKEN`, `NGROK_DOMAIN` (e.g. `xxx.ngrok-free.app`).
4. Run All. Wait for `tunnel up: <domain>`. It stops itself after `DEMO_MINUTES` (default 120; set env `DEMO_MINUTES` to change). Then **Stop session**.

Regenerate the notebook after editing `kaggle/src/models.py`: `uv run --project kaggle python spikes/build_serve_spike.py`.

## Local runs (PowerShell; `LLM_BASE_URL` with or without `/v1`, the script adds it)

```powershell
$env:LLM_BASE_URL="https://<NGROK_DOMAIN>"; $env:LLM_API_KEY="<your key>"
pnpm exec tsx spikes/stream-tools.ts stream --runs 5        # Step 2: tool-call chunks, TTFT, cuts
pnpm exec tsx spikes/stream-tools.ts enum --runs 10         # Step 3 (a)(b): enum leak + latency
pnpm exec tsx spikes/stream-tools.ts prepare-step           # Step 3 (c): activeTools / tools override
```
Results go to `spikes/out/*.json` (git-ignored).

## Dry run without Kaggle

`node spikes/stub-llm.mjs 8091` then `LLM_BASE_URL=http://127.0.0.1:8091` with `LLM_API_KEY=x`.
