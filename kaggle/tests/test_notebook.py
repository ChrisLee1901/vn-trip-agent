import json
from pathlib import Path

import build_notebooks
import pytest

KAGGLE = Path(__file__).resolve().parents[1]
BUILDERS = {"bench": build_notebooks.build_bench, "serve": build_notebooks.build_serve}


def _src(c):
    return c["source"] if isinstance(c["source"], str) else "".join(c["source"])


def _nb(name="bench"):
    return json.loads((KAGGLE / f"{name}.ipynb").read_text(encoding="utf-8"))


@pytest.mark.parametrize("name", BUILDERS)
def test_committed_notebook_is_fresh(name):
    assert _nb(name) == BUILDERS[name]()


@pytest.mark.parametrize("name", BUILDERS)
def test_valid_nbformat4_clean(name):
    nb = _nb(name)
    assert nb["nbformat"] == 4 and "kernelspec" in nb["metadata"]
    for c in nb["cells"]:
        if c["cell_type"] == "code":
            assert c["outputs"] == [] and c["execution_count"] is None


@pytest.mark.parametrize("name", BUILDERS)
def test_embedded_files_match_sources(name):
    cells = {_src(c).split("\n", 1)[0]: _src(c).split("\n", 1)[1] for c in _nb(name)["cells"] if _src(c).startswith("%%writefile")}
    assert len(cells) == len(build_notebooks.EMBED[name])
    for p in build_notebooks.EMBED[name]:
        assert cells[f"%%writefile {p.name}"] == p.read_bytes().decode("utf-8").replace("\r\n", "\n")


@pytest.mark.parametrize("name", BUILDERS)
def test_code_cells_compile(name):
    for c in _nb(name)["cells"]:
        if c["cell_type"] == "code":
            body = _src(c).replace("%%writefile", "#%%writefile", 1) if _src(c).startswith("%%writefile") else _src(c)
            compile(body, "cell", "exec")


def test_bench_command_and_no_keepalive():
    run = next(_src(c) for c in _nb()["cells"] if _src(c).startswith("# [2]"))
    assert '"-fa", "1", "-p", "512", "-n", "128", "-d", "0,32768,65536"' in run
    assert "cache_probe" in run and "bench_results.json" in run
    for bad in ("while True:\n    time.sleep", "ngrok", "-ctk"):
        assert bad not in run


def test_gpu_env_used_for_bench_and_server():
    run = next(_src(c) for c in _nb()["cells"] if _src(c).startswith("# [2]"))
    assert run.count("ENV | gpu_env(cfg)") == 2


def test_server_stop_kills_on_timeout_and_still_dumps():
    run = next(_src(c) for c in _nb()["cells"] if _src(c).startswith("# [2]"))
    stop = run[run.index("finally:"):]
    assert "srv.terminate()" in stop and "srv.wait(timeout=60)" in stop
    assert stop.index("except subprocess.TimeoutExpired:") < stop.index("srv.kill()") < stop.index("json.dump(results")


def test_downloads_from_hf_not_datasets():
    run = next(_src(c) for c in _nb()["cells"] if _src(c).startswith("# [2]"))
    assert "snapshot_download(" in run and "/kaggle/temp/gguf-" in run and "shutil.rmtree" in run
    assert "download_s" in run and "dataset" not in run
    setup = next(_src(c) for c in _nb()["cells"] if _src(c).startswith("# [1]"))
    assert "huggingface_hub" in setup
    md = _nb()["cells"][0]["source"]
    assert "Internet" in md and "llamacpp-sm75-bin" in md


def test_dataset_root_is_discovered_not_hardcoded():
    setup = next(_src(c) for c in _nb()["cells"] if _src(c).startswith("# [1]"))
    assert 'copytree("/kaggle/input/llamacpp-sm75-bin"' not in setup
    assert 'glob.glob("/kaggle/input/**/llamacpp-sm75-bin", recursive=True)' in setup
    assert "min(" in setup and "os.listdir('/kaggle/input')" in setup


def test_llama_bench_tensor_split_uses_slash_and_only_filter():
    run = next(_src(c) for c in _nb()["cells"] if _src(c).startswith("# [2]"))
    assert '["-ts", cfg["tensor_split"].replace(",", "/")]' in run  # llama-bench wants 1/1
    assert 'llama_server_cmd(' in run and '"--tensor-split"' not in run
    assert "ONLY = None" in run and "if ONLY and key not in ONLY: continue" in run
    assert "bench_results.json" in run and "os.path.exists" in run


def _serve_cells():
    return [_src(c) for c in _nb("serve")["cells"] if c["cell_type"] == "code" and not _src(c).startswith("%%writefile")]


def _cell_n(n):
    return next(c for c in _serve_cells() if c.startswith(f"# [{n}]"))


def test_serve_order_deadline_before_health_tunnel_ready():
    body = "\n".join(_serve_cells())
    marks = ["globals().get(\"STOP_TIMER\")", "Popen(", "schedule_stop(", "wait_health(", "ngrok.connect(", 'print("READY")']
    pos = [body.index(m) for m in marks]
    assert pos == sorted(pos)
    assert _cell_n(5).rstrip().endswith('print("READY")')


def test_serve_failure_stops_everything():
    c5 = _cell_n(5)
    assert "except BaseException:\n    stop_all()\n    raise" in c5


def test_serve_key_file_and_server_cmd():
    assert "/kaggle/temp/LLM_API_KEY.key" in _cell_n(2) and "0o600" in _cell_n(2)
    assert 'api_key_env="LLM_API_KEY"' in _cell_n(4)


def test_serve_adr_0003_checklist():
    nb = _nb("serve")
    code = "\n".join(_serve_cells())  # serve.py's own wait_health loop is the one allowed loop
    for bad in ("while True", "keep_alive", "keepalive", "set_auth_token", "requests", "IPython.display"):
        assert bad not in code
    assert "MODEL_KEY = DEFAULT_MODEL" in _cell_n(1)
    assert "assert 0 < DEMO_MINUTES <= 120" in _cell_n(1)
    assert "pyngrok==7.2.3" in _cell_n(3)
    assert "stop_all()" in _cell_n(6) and "STOP_TIMER.cancel()" in _cell_n(6)
    md = nb["cells"][0]["source"]
    assert "Stop session" in md and "owner" in md and "interactive" in md


def test_serve_deps_stay_empty():
    assert "dependencies = []" in (KAGGLE / "pyproject.toml").read_text(encoding="utf-8")
