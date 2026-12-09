"""Throwaway: generate spikes/serve-spike.ipynb (llama-server + ngrok tunnel for the Task 0.3 spike).
Run: uv run --project kaggle python spikes/build_serve_spike.py
Bounded: stops llama-server and ngrok after DEMO_MINUTES. No auto-restart, no keep-alive (Kaggle ToS).
"""

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS_PY = HERE.parent / "kaggle" / "src" / "models.py"

SETUP = r"""# [1] setup: llama.cpp binaries (dataset llamacpp-sm75-bin) + deps
import glob, os, shutil, subprocess, sys

os.makedirs("/kaggle/working", exist_ok=True)
os.makedirs("/kaggle/temp", exist_ok=True)
os.chdir("/kaggle/working")
DEST = "/kaggle/working/llama-bin"
shutil.rmtree(DEST, ignore_errors=True)
# Kaggle mount paths vary (/kaggle/input/<slug> or /kaggle/input/datasets/<owner>/<slug>); the shortest hit is the outer root
roots = [d for d in glob.glob("/kaggle/input/**/llamacpp-sm75-bin", recursive=True) if os.path.isdir(d)]
if not roots:
    raise FileNotFoundError(f"dataset llamacpp-sm75-bin not attached; /kaggle/input has: {os.listdir('/kaggle/input')}")
shutil.copytree(min(roots, key=len), DEST, symlinks=True)
for exe in glob.glob(f"{DEST}/**/llama-*", recursive=True):
    if os.path.isfile(exe) and "." not in os.path.basename(exe):
        os.chmod(exe, 0o755)
BIN_DIR = os.path.dirname(glob.glob(f"{DEST}/**/llama-server", recursive=True)[0])
os.environ["LD_LIBRARY_PATH"] = f"{BIN_DIR}:" + os.environ.get("LD_LIBRARY_PATH", "")
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "huggingface_hub", "pyngrok==7.2.3"], check=True)
print("bin dir:", BIN_DIR)
"""

SERVE = r"""# [2] download GGUF, start llama-server, wait for /health, open ngrok tunnel, bounded keep-open loop
import glob, json, os, re, subprocess, sys, time, urllib.request

sys.path.insert(0, "/kaggle/working")
from huggingface_hub import snapshot_download
from kaggle_secrets import UserSecretsClient
from models import DEFAULT_MODEL, MODELS, gpu_env, llama_server_cmd
from pyngrok import ngrok
from pyngrok.conf import PyngrokConfig

DEMO_MINUTES = int(os.environ.get("DEMO_MINUTES", "120"))  # hard stop; Stop the session yourself earlier if done
PORT = 8080
cfg = MODELS[DEFAULT_MODEL]
sec = UserSecretsClient()
with open("/kaggle/temp/LLM_API_KEY.key", "w") as f:  # read by llama-server via --api-key-file; never printed
    f.write(sec.get_secret("LLM_API_KEY").strip())
token = sec.get_secret("NGROK_AUTHTOKEN").strip()
domain = sec.get_secret("NGROK_DOMAIN").strip().removeprefix("https://").removeprefix("http://").strip("/")

subprocess.run(["pkill", "-f", "llama-server"])  # re-run safe: drop a server left by an earlier run of this cell
time.sleep(3)
gdir = f"/kaggle/temp/gguf-{DEFAULT_MODEL}"
t0 = time.time()
snapshot_download(repo_id=cfg["hf_repo"], allow_patterns=[cfg["gguf_glob"]], local_dir=gdir)
gguf = sorted(glob.glob(f"{gdir}/**/*.gguf", recursive=True))[0]  # shards: the -00001-of-N file
print(f"downloaded {os.path.basename(gguf)} in {int(time.time() - t0)} s")

ENV = {k: os.environ[k] for k in ("PATH", "LD_LIBRARY_PATH", "HOME") if k in os.environ} | gpu_env(cfg)
log = open("/kaggle/temp/llama-server.log", "w")
srv = subprocess.Popen(llama_server_cmd(BIN_DIR, gguf, cfg, PORT, "LLM_API_KEY"), stdout=log, stderr=subprocess.STDOUT, env=ENV)


def healthy():
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{PORT}/health", timeout=2)
        return True
    except OSError:
        return False


def stop_all():
    try:
        ngrok.kill()
    except Exception:
        pass
    srv.terminate()
    try:
        srv.wait(timeout=60)
    except subprocess.TimeoutExpired:
        srv.kill()


try:
    t0 = time.time()
    while not healthy():
        if srv.poll() is not None:
            print(open("/kaggle/temp/llama-server.log", errors="replace").read()[-3000:])
            raise RuntimeError(f"llama-server exited with {srv.returncode}")
        if time.time() - t0 > 900:
            raise TimeoutError("llama-server not healthy after 900 s")
        time.sleep(3)
    print(f"llama-server healthy after {int(time.time() - t0)} s")
    try:
        ngrok.kill()
        # token goes to the agent via config, not to ngrok.yml (persisting it fails on a re-run: "already set")
        ngrok.connect(PORT, "http", domain=domain, pyngrok_config=PyngrokConfig(auth_token=token))
    except Exception as e:
        # pyngrok puts the authtoken in its exception text: report only the type and the ERR_NGROK code
        msg = str(e).replace(token, "***").replace(domain, "***")
        code = re.search(r"ERR_NGROK_\d+", msg)
        raise RuntimeError(f"ngrok setup failed: {type(e).__name__} {code.group() if code else msg[-300:]}") from None
    print("tunnel up")  # the URL is never printed: CLAUDE.md forbids publishing it
    deadline = time.time() + DEMO_MINUTES * 60
    while time.time() < deadline:
        if srv.poll() is not None:
            raise RuntimeError(f"llama-server died with {srv.returncode}")
        print(f"[{time.strftime('%H:%M:%S')}] health={'ok' if healthy() else 'DOWN'}, {int((deadline - time.time()) / 60)} min left")
        time.sleep(60)
    print(f"DEMO_MINUTES={DEMO_MINUTES} reached: stopping.")
finally:
    stop_all()
print("stopped llama-server and ngrok. Now Stop session.")
"""


def _cell(src: str) -> dict:
    return {"cell_type": "code", "metadata": {}, "source": src, "outputs": [], "execution_count": None}


def build() -> dict:
    md = (
        "# vn-trip-agent: serve spike (Task 0.3, throwaway)\nGenerated by `spikes/build_serve_spike.py`. "
        "Settings: GPU T4 x2, Internet **On**, attach dataset `llamacpp-sm75-bin`, secrets `LLM_API_KEY`, "
        "`NGROK_AUTHTOKEN`, `NGROK_DOMAIN`. Run All, then Stop session when done. DEMO_MINUTES counts from tunnel-up, after the model download and health wait, so wall time is longer."
    )
    cells = [{"cell_type": "markdown", "metadata": {}, "source": md}, _cell(SETUP)]
    cells.append(_cell("%%writefile models.py\n" + MODELS_PY.read_bytes().decode("utf-8").replace("\r\n", "\n")))
    cells.append(_cell(SERVE))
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
    (HERE / "serve-spike.ipynb").write_text(json.dumps(build(), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
