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
