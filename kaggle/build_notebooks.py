"""Generate kaggle/bench.ipynb and kaggle/serve.ipynb. The files listed in EMBED are embedded verbatim
with %%writefile, so edit them, then run: uv run --project kaggle python kaggle/build_notebooks.py
"""

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
EMBED = {
    "bench": [HERE / "src" / "models.py", HERE / "src" / "bench.py", HERE / "bench_cases.jsonl"],
    "serve": [HERE / "src" / "models.py", HERE / "src" / "serve.py"],
}

SETUP = r"""# [1] setup + llama.cpp binaries (dataset llamacpp-sm75-bin)
import glob, os, secrets, shutil, subprocess, sys

os.makedirs("/kaggle/working", exist_ok=True)
os.makedirs("/kaggle/temp", exist_ok=True)
os.chdir("/kaggle/working")
DEST = "/kaggle/working/llama-bin"
shutil.rmtree(DEST, ignore_errors=True)
# Kaggle mount paths vary (/kaggle/input/<slug> or /kaggle/input/datasets/<owner>/<slug>); the shortest hit is the outer root, not a nested folder of the same name
roots = [d for d in glob.glob("/kaggle/input/**/llamacpp-sm75-bin", recursive=True) if os.path.isdir(d)]
if not roots:
    raise FileNotFoundError(f"dataset llamacpp-sm75-bin not attached; /kaggle/input has: {os.listdir('/kaggle/input')}")
shutil.copytree(min(roots, key=len), DEST, symlinks=True)
for exe in glob.glob(f"{DEST}/**/llama-*", recursive=True):
    if os.path.isfile(exe) and "." not in os.path.basename(exe):
        os.chmod(exe, 0o755)
BIN_DIR = os.path.dirname(glob.glob(f"{DEST}/**/llama-server", recursive=True)[0])
os.environ["LD_LIBRARY_PATH"] = f"{BIN_DIR}:" + os.environ.get("LD_LIBRARY_PATH", "")
os.environ["BENCH_KEY"] = secrets.token_hex(16)  # local-only key, never leaves the notebook
with open("/kaggle/temp/BENCH_KEY.key", "w") as f:
    f.write(os.environ["BENCH_KEY"])
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub"], check=True)
try:  # public repos need no token; use one from Kaggle Secrets only if present
    from kaggle_secrets import UserSecretsClient
    os.environ["HF_TOKEN"] = UserSecretsClient().get_secret("HF_TOKEN").strip()
except Exception:
    pass
print("bin dir:", BIN_DIR)
print(subprocess.run(["nvidia-smi", "-L"], capture_output=True, text=True).stdout)
"""

RUN = r"""# [2] bench every model: llama-bench, server, 30 cases x3, cache probe -> bench_results.json
import glob, json, os, shutil, subprocess, sys, time, urllib.request

sys.path.insert(0, "/kaggle/working")
from models import MODELS, gpu_env, llama_server_cmd
from bench import cache_probe, run_cases
from huggingface_hub import snapshot_download

PORT, KEY = 8080, os.environ["BENCH_KEY"]
CASES = [json.loads(x) for x in open("bench_cases.jsonl", encoding="utf-8")]
ENV = {k: os.environ[k] for k in ("PATH", "LD_LIBRARY_PATH", "HOME") if k in os.environ}
ONLY = None  # e.g. ["qwen36-35b-a3b"] to re-run just those; other models keep their earlier results
results = json.load(open("bench_results.json")) if ONLY and os.path.exists("bench_results.json") else {}


def vram_mib():
    out = subprocess.run(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"], capture_output=True, text=True).stdout
    return [int(x) for x in out.split()]


for key, cfg in MODELS.items():
    if ONLY and key not in ONLY: continue
    gdir = f"/kaggle/temp/gguf-{key}"  # /kaggle/working is too small for the 35B GGUF (~22 GB)
    r = results[key] = {}
    srv = None
    try:
        t0 = time.time()
        snapshot_download(repo_id=cfg["hf_repo"], allow_patterns=[cfg["gguf_glob"]], local_dir=gdir)
        gguf = sorted(glob.glob(f"{gdir}/**/*.gguf", recursive=True))[0]  # shards: the -00001-of-N file
        r["gguf"], r["download_s"] = os.path.basename(gguf), round(time.time() - t0, 1)
        cmd = [f"{BIN_DIR}/llama-bench", "-m", gguf, "-ngl", "99", "-fa", "1", "-p", "512", "-n", "128", "-d", "0,32768,65536", "-o", "json"]
        if cfg["tensor_split"]:
            cmd += ["-ts", cfg["tensor_split"].replace(",", "/")]  # llama-bench wants 1/1, llama-server 1,1
        p = subprocess.run(cmd, capture_output=True, text=True, env=ENV | gpu_env(cfg))
        try:
            r["llama_bench"] = json.loads(p.stdout)
        except ValueError:
            r["llama_bench"] = {"error": (p.stdout + p.stderr)[-500:]}
        t0 = time.time()
        log = open(f"/kaggle/temp/llama-{key}.log", "w")
        srv = subprocess.Popen(llama_server_cmd(BIN_DIR, gguf, cfg, PORT, "BENCH_KEY"), stdout=log, stderr=subprocess.STDOUT, env=ENV | gpu_env(cfg))
        while True:
            if srv.poll() is not None:
                raise RuntimeError(f"llama-server exited with {srv.returncode}, see /kaggle/temp/llama-{key}.log")
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=2)
                break
            except OSError:
                time.sleep(3)
            if time.time() - t0 > 900:
                raise TimeoutError("llama-server not healthy after 900 s")
        r["cold_start_s"] = round(time.time() - t0, 1)
        r["vram_mib"] = vram_mib()
        r["cases"] = run_cases(f"http://127.0.0.1:{PORT}", KEY, CASES, cfg["sampling"], k=3)
        r["cache"] = cache_probe(f"http://127.0.0.1:{PORT}", KEY)
    except Exception as e:  # incl. OSError for a missing binary: record it, go on to the next model
        r["error"] = repr(e)
    finally:
        if srv:
            srv.terminate()  # the bench stops its own server; nothing here keeps the notebook alive
            try:
                srv.wait(timeout=60)
            except subprocess.TimeoutExpired:  # must not escape: the results dump below would be skipped
                srv.kill()
                srv.wait()
        shutil.rmtree(gdir, ignore_errors=True)  # keep disk flat across models
    print(key, {k: v for k, v in r.items() if k not in ("llama_bench", "cases")}, r.get("cases", {}).get("pass_pow_k"))
    json.dump(results, open("bench_results.json", "w"), indent=2, ensure_ascii=False)

print("DONE: download bench_results.json from the Output tab, then Stop session.")
"""


def _cell(src: str) -> dict:
    return {"cell_type": "code", "metadata": {}, "source": src, "outputs": [], "execution_count": None}


def _notebook(name: str, intro: str, before: list[str], after: list[str]) -> dict:
    """Cell order: intro, `before` cells, one %%writefile per EMBED file, `after` cells."""
    files = [_cell(f"%%writefile {p.name}\n" + p.read_bytes().decode("utf-8").replace("\r\n", "\n")) for p in EMBED[name]]
    return {
        "cells": [{"cell_type": "markdown", "metadata": {}, "source": intro}, *map(_cell, before), *files, *map(_cell, after)],
        "metadata": {
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
        },
        "nbformat": 4,
        "nbformat_minor": 4,
    }


BENCH_INTRO = "# vn-trip-agent: bench 3 models (T4 x2)\nGenerated by `kaggle/build_notebooks.py`; do not edit by hand. Settings: Internet **On** (GGUFs are downloaded from Hugging Face inside the notebook), GPU T4 x2, the only dataset to attach is `llamacpp-sm75-bin`. Stop the session when done."

SERVE_INTRO = "# vn-trip-agent: serve llama-server behind ngrok (T4 x2)\nGenerated by `kaggle/build_notebooks.py`; do not edit by hand. Only the owner runs this, in an interactive session, to demo or to run the eval (docs/adr/0003-kaggle-bounded-hold.md). Settings: Internet **On**, GPU T4 x2, attach only the dataset `llamacpp-sm75-bin`, Secrets `NGROK_AUTHTOKEN`, `NGROK_DOMAIN`, `LLM_API_KEY` (optional `HF_TOKEN`). Run All. No cell keeps running: server and tunnel run in the background and shut down by themselves after `DEMO_MINUTES` (max 120). When done, run the \"Stop now\" cell, then **Stop session**."

SERVE_CONFIG = r"""# [1] config
from models import DEFAULT_MODEL, MODELS, gpu_env, llama_server_cmd
from serve import find_one, make_stop_all, schedule_stop, smoke_tool_call, wait_health

MODEL_KEY = DEFAULT_MODEL  # switch by hand to "qwen35-9b" for the fallback
DEMO_MINUTES = 120
assert 0 < DEMO_MINUTES <= 120
"""

SERVE_SECRETS = r"""# [2] secrets (values are never printed)
import os
from kaggle_secrets import UserSecretsClient

os.makedirs("/kaggle/temp", exist_ok=True)
_s = UserSecretsClient()
NGROK_AUTHTOKEN, NGROK_DOMAIN, LLM_API_KEY = (_s.get_secret(k).strip() for k in ("NGROK_AUTHTOKEN", "NGROK_DOMAIN", "LLM_API_KEY"))
try:  # public repos need no token
    os.environ["HF_TOKEN"] = _s.get_secret("HF_TOKEN").strip()
except Exception:
    pass
with open("/kaggle/temp/LLM_API_KEY.key", "w") as f:
    f.write(LLM_API_KEY)
os.chmod("/kaggle/temp/LLM_API_KEY.key", 0o600)
print("secrets ok")
"""

SERVE_PREP = r"""# [3] child env, pyngrok, llama.cpp binaries, GGUF
import glob, os, shutil, subprocess, sys

os.chdir("/kaggle/working")
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "pyngrok==7.2.3", "huggingface_hub"], check=True)
from huggingface_hub import snapshot_download
from pyngrok import ngrok
from pyngrok.conf import PyngrokConfig

DEST = "/kaggle/working/llama-bin"
shutil.rmtree(DEST, ignore_errors=True)
# Kaggle mount paths vary; the shortest hit is the outer dataset root
roots = [d for d in glob.glob("/kaggle/input/**/llamacpp-sm75-bin", recursive=True) if os.path.isdir(d)]
if not roots:
    raise FileNotFoundError(f"dataset llamacpp-sm75-bin not attached; /kaggle/input has: {os.listdir('/kaggle/input')}")
shutil.copytree(min(roots, key=len), DEST, symlinks=True)
for exe in glob.glob(f"{DEST}/**/llama-*", recursive=True):
    if os.path.isfile(exe) and "." not in os.path.basename(exe):
        os.chmod(exe, 0o755)
BIN_DIR = os.path.dirname(find_one(DEST, "llama-server"))
os.environ["LD_LIBRARY_PATH"] = f"{BIN_DIR}:" + os.environ.get("LD_LIBRARY_PATH", "")
ENV = {k: os.environ[k] for k in ("PATH", "LD_LIBRARY_PATH", "HOME") if k in os.environ}  # keeps secrets out of the child
cfg = MODELS[MODEL_KEY]
gdir = f"/kaggle/temp/gguf-{MODEL_KEY}"
snapshot_download(repo_id=cfg["hf_repo"], allow_patterns=[cfg["gguf_glob"]], local_dir=gdir)
gguf = find_one(gdir, "*.gguf")  # sorted: the -00001-of-N shard comes first
print("model:", MODEL_KEY, os.path.basename(gguf))
"""

SERVE_START = r"""# [4] start llama-server and set the shutdown deadline right away
if (t := globals().get("STOP_TIMER")):  # previous run of this notebook
    t.cancel()
subprocess.run(["pkill", "-f", "llama-server"])
log = open("/kaggle/temp/llama.log", "w")
proc = subprocess.Popen(
    llama_server_cmd(BIN_DIR, gguf, cfg, 8080, api_key_env="LLM_API_KEY"),
    stdout=log, stderr=subprocess.STDOUT, env=ENV | gpu_env(cfg),
)
stop_all = make_stop_all(proc, ngrok.kill)
STOP_TIMER = schedule_stop(DEMO_MINUTES, stop_all)
print(f"server starting; auto stop in {DEMO_MINUTES} min")
"""

SERVE_TUNNEL = r"""# [5] wait for health, open the tunnel, smoke test; any failure stops everything
try:
    wait_health("http://127.0.0.1:8080/health", 900, alive=lambda: proc.poll() is None)
    ngrok.kill()
    try:
        ngrok.connect(8080, "http", domain=NGROK_DOMAIN, pyngrok_config=PyngrokConfig(auth_token=NGROK_AUTHTOKEN))
    except Exception as e:  # the message can carry the token or the domain
        msg = str(e).replace(NGROK_AUTHTOKEN, "***").replace(NGROK_DOMAIN, "***")
        if "334" in msg:
            print("ngrok 334: the domain is already online elsewhere; stop the other endpoint or session")
        raise RuntimeError(f"ngrok failed: {msg}") from None
    smoke_tool_call("http://127.0.0.1:8080", LLM_API_KEY)
except BaseException:
    stop_all()
    raise
print("READY")
"""

SERVE_STOP = r"""# [6] Stop now
stop_all()
STOP_TIMER.cancel()
"""


def build_bench() -> dict:
    return _notebook("bench", BENCH_INTRO, [SETUP], [RUN])


def build_serve() -> dict:
    return _notebook("serve", SERVE_INTRO, [], [SERVE_CONFIG, SERVE_SECRETS, SERVE_PREP, SERVE_START, SERVE_TUNNEL, SERVE_STOP])


if __name__ == "__main__":
    for name, nb in (("bench", build_bench()), ("serve", build_serve())):
        (HERE / f"{name}.ipynb").write_text(json.dumps(nb, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
