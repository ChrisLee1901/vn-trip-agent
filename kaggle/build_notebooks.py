"""Generate kaggle/bench.ipynb. models.py, bench.py and bench_cases.jsonl are embedded verbatim
with %%writefile, so edit them, then run: uv run --project kaggle python kaggle/build_notebooks.py
"""

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
EMBED = [HERE / "src" / "models.py", HERE / "src" / "bench.py", HERE / "bench_cases.jsonl"]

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


def build() -> dict:
    cells = [{"cell_type": "markdown", "metadata": {}, "source": "# vn-trip-agent: bench 3 models (T4 x2)\nGenerated by `kaggle/build_notebooks.py`; do not edit by hand. Settings: Internet **On** (GGUFs are downloaded from Hugging Face inside the notebook), GPU T4 x2, the only dataset to attach is `llamacpp-sm75-bin`. Stop the session when done."}]
    cells.append(_cell(SETUP))
    for p in EMBED:
        cells.append(_cell(f"%%writefile {p.name}\n" + p.read_bytes().decode("utf-8").replace("\r\n", "\n")))
    cells.append(_cell(RUN))
    return {
        "cells": cells,
        "metadata": {
            "kernelspec": {"display_name": "Python 3", "language": "python", "name": "python3"},
            "language_info": {"name": "python"},
        },
        "nbformat": 4,
        "nbformat_minor": 4,
    }


if __name__ == "__main__":
    (HERE / "bench.ipynb").write_text(json.dumps(build(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
