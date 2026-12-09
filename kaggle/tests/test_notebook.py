import json
from pathlib import Path

import build_notebooks

KAGGLE = Path(__file__).resolve().parents[1]
NB = KAGGLE / "bench.ipynb"


def _src(c):
    return c["source"] if isinstance(c["source"], str) else "".join(c["source"])


def _nb():
    return json.loads(NB.read_text(encoding="utf-8"))


def test_committed_notebook_is_fresh():
    assert _nb() == build_notebooks.build()


def test_valid_nbformat4_clean():
    nb = _nb()
    assert nb["nbformat"] == 4 and "kernelspec" in nb["metadata"]
    for c in nb["cells"]:
        if c["cell_type"] == "code":
            assert c["outputs"] == [] and c["execution_count"] is None


def test_embedded_files_match_sources():
    cells = {_src(c).split("\n", 1)[0]: _src(c).split("\n", 1)[1] for c in _nb()["cells"] if _src(c).startswith("%%writefile")}
    for p in [KAGGLE / "src" / "models.py", KAGGLE / "src" / "bench.py", KAGGLE / "bench_cases.jsonl"]:
        assert cells[f"%%writefile {p.name}"] == p.read_bytes().decode("utf-8").replace("\r\n", "\n")


def test_code_cells_compile():
    for c in _nb()["cells"]:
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
