import glob
import json
import os
import subprocess
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable


def find_one(root: str, pattern: str) -> str:
    hits = sorted(glob.glob(os.path.join(root, "**", pattern), recursive=True))
    if not hits:
        raise FileNotFoundError(f"no {pattern!r} under {root}; found: {os.listdir(root) if os.path.isdir(root) else 'no such dir'}")
    return hits[0]


def _http_get(url: str) -> tuple[int, dict]:
    try:
        with urllib.request.urlopen(url, timeout=2) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, {}
    except (OSError, ValueError):
        return 0, {}


def wait_health(url: str, timeout_s: int, alive: Callable[[], bool], sleep=time.sleep, get=_http_get) -> dict:
    t0 = time.monotonic()
    while True:
        if not alive():
            raise RuntimeError("llama-server exited, see /kaggle/temp/llama.log")
        code, body = get(url)
        if code == 200:
            return body
        if time.monotonic() - t0 >= timeout_s:
            raise TimeoutError(f"llama-server not healthy after {timeout_s} s")
        sleep(3)


def smoke_tool_call(base_url: str, api_key: str) -> dict:
    body = {
        "model": "qwen", "max_tokens": 256, "temperature": 0,
        "messages": [{"role": "user", "content": "Thời tiết Đà Lạt hôm nay thế nào? Hãy gọi tool."}],
        "tools": [{"type": "function", "function": {
            "name": "get_weather", "description": "Weather for a city",
            "parameters": {"type": "object", "properties": {"city": {"type": "string"}}, "required": ["city"]}}}],
        "tool_choice": {"type": "function", "function": {"name": "get_weather"}},
    }
    req = urllib.request.Request(
        f"{base_url}/v1/chat/completions", json.dumps(body).encode(),
        {"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        msg = json.load(r)["choices"][0]["message"]
    call = (msg.get("tool_calls") or [{}])[0].get("function", {})
    if call.get("name") != "get_weather":
        raise RuntimeError(f"smoke: expected a get_weather tool call, got {msg!r}")
    return call


def schedule_stop(minutes: float, stop: Callable[[], None]) -> threading.Timer:
    if not 0 < minutes <= 120:
        raise ValueError(f"minutes must be in (0, 120], got {minutes}")
    t = threading.Timer(minutes * 60, stop)
    t.daemon = True
    t.start()
    return t


def make_stop_all(proc: subprocess.Popen, kill_tunnel: Callable[[], None]) -> Callable[[], None]:
    done = threading.Lock()

    def stop_all() -> None:
        if not done.acquire(blocking=False):  # already stopped (timer and manual cell can race)
            return
        try:
            kill_tunnel()
        except Exception as e:  # the server must still be stopped
            print("tunnel stop failed:", type(e).__name__)
        proc.terminate()
        try:
            proc.wait(timeout=60)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
        print("STOPPED: now Stop session")

    return stop_all
