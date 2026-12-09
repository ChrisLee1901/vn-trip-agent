import importlib.util
import json
from pathlib import Path

SPIKES = Path(__file__).resolve().parents[2] / "spikes"
spec = importlib.util.spec_from_file_location("build_serve_spike", SPIKES / "build_serve_spike.py")
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)


def _src(c):
    return c["source"] if isinstance(c["source"], str) else "".join(c["source"])


def _nb():
    return json.loads((SPIKES / "serve-spike.ipynb").read_text(encoding="utf-8"))


def test_in_sync_with_generator():
    assert _nb() == gen.build()


def test_code_cells_compile():
    for c in _nb()["cells"]:
        if c["cell_type"] == "code":
            compile(_src(c).replace("%%writefile", "#%%writefile", 1), "cell", "exec")


def test_discovers_dataset_and_bounds_runtime():
    code = "\n".join(_src(c) for c in _nb()["cells"] if c["cell_type"] == "code")
    assert '"/kaggle/input/llamacpp-sm75-bin"' not in code.replace('glob.glob("/kaggle/input/**/llamacpp-sm75-bin"', "")
    assert "DEMO_MINUTES" in code and "while time.time() < deadline" in code and "stop_all()" in code
    assert "while True" not in code


def test_no_secret_printing():
    code = "\n".join(_src(c) for c in _nb()["cells"] if c["cell_type"] == "code")
    assert 'replace(token, "***").replace(domain, "***")' in code and "from None" in code
    for line in code.splitlines():
        if "print(" in line:
            assert "token" not in line and "get_secret" not in line


def test_tunnel_url_not_printed():
    code = "\n".join(_src(c) for c in _nb()["cells"] if c["cell_type"] == "code")
    assert 'print("tunnel up")' in code
    for line in code.splitlines():
        if "print(" in line:
            assert "domain" not in line


def test_pyngrok_pinned():
    # unpinned pyngrok pulled a newer ngrok agent that rejects connect(domain=...) (error 103)
    setup = next(_src(c) for c in _nb()["cells"] if _src(c).startswith("# [1]"))
    assert '"pyngrok==7.2.3"' in setup


def test_rerun_safe():
    code = "\n".join(_src(c) for c in _nb()["cells"] if c["cell_type"] == "code")
    assert "set_auth_token" not in code and "pyngrok_config=PyngrokConfig(auth_token=token)" in code
    assert code.index("ngrok.kill()") < code.index("ngrok.connect(")
    assert code.index('"pkill", "-f", "llama-server"') < code.index("subprocess.Popen(llama_server_cmd")
