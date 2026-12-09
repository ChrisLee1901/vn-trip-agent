# spikes (Task 0.3, throwaway: delete this folder in Step 4)

## Kaggle (once per session)

1. New notebook, upload `spikes/serve-spike.ipynb`.
2. Settings: GPU **T4 x2**, Internet **On**, add dataset `llamacpp-sm75-bin`.
3. Add-ons > Secrets, attach: `LLM_API_KEY` (any long random string), `NGROK_AUTHTOKEN`, `NGROK_DOMAIN` (e.g. `xxx.ngrok-free.app`).
4. Run All. Wait for `tunnel up` (the URL is not printed). It stops itself `DEMO_MINUTES` (default 120) after the tunnel is up, i.e. after the model download and health wait, so wall time is longer. Then **Stop session**. Clear outputs before sharing the notebook.

Regenerate the notebook after editing `kaggle/src/models.py`: `uv run --project kaggle python spikes/build_serve_spike.py`.

## Local runs (PowerShell; `LLM_BASE_URL` with or without `/v1`, the script adds it)

```powershell
# build the URL locally from your own NGROK_DOMAIN; must match https://<name>.ngrok-free.(app|dev)
$env:LLM_BASE_URL="https://<NGROK_DOMAIN>"; $env:LLM_API_KEY="<your key>"
pnpm exec tsx spikes/stream-tools.ts stream --runs 5        # Step 2: tool-call chunks, TTFT, cuts
pnpm exec tsx spikes/stream-tools.ts enum --runs 10         # Step 3 (a)(b): enum leak + latency
pnpm exec tsx spikes/stream-tools.ts long                   # Step 2: one 2-3 min plain stream, does ngrok cut it
pnpm exec tsx spikes/stream-tools.ts prepare-step           # Step 3 (c): activeTools / tools override
```
Results go to `spikes/out/*.json` (git-ignored).

## Dry run without Kaggle

`node spikes/stub-llm.mjs 8091`, then `ALLOW_LOCAL_LLM=1 LLM_BASE_URL=http://127.0.0.1:8091 LLM_API_KEY=x` (env `STUB_CHUNKS`, `STUB_CHUNK_MS` shape the `long` stream).

## Cleanup (Task 0.3 Step 4)

In the same commit: delete `spikes/`, remove devDependency `tsx`, the `!spikes/out` entry in `biome.json` and the `spikes/out/` line in `.gitignore`. Keep `ai` and `@ai-sdk/openai-compatible` (Phase 3 needs them as runtime deps).
