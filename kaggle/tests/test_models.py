import pytest
from models import MODELS, llama_server_cmd


def _cmd(key):
    return llama_server_cmd("/bin", "/m/x.gguf", MODELS[key], 8080, "BENCH_KEY")


def _joined(key):
    return " ".join(_cmd(key))


def test_keys():
    assert set(MODELS) == {"qwen36-35b-a3b", "qwen35-35b-a3b", "qwen35-9b"}


@pytest.mark.parametrize("key", list(MODELS))
def test_required_flags(key):
    c = _cmd(key)
    j = " ".join(c)
    for flag in ["--jinja", "-ngl 99", "--reasoning-budget 0", "-c 65536", "-fa on", "-cms 4096"]:
        assert flag in j
    assert c[c.index("--host") + 1] == "127.0.0.1"
    assert '--chat-template-kwargs {"enable_thinking":false}' in j
    assert "--api-key-file" in c
    assert "dry" not in j.lower()
    for bad in ["--context-shift", "--cache-ram", "-ctk", "-ctv", "--rope", "--yarn"]:
        assert bad not in j


@pytest.mark.parametrize("key", ["qwen36-35b-a3b", "qwen35-35b-a3b"])
def test_35b_tensor_split(key):
    assert "--tensor-split 1,1" in _joined(key)


def test_9b_single_gpu():
    assert "--tensor-split" not in _joined("qwen35-9b")


def test_sampling():
    for cfg in MODELS.values():
        assert cfg["sampling"] == {
            "temperature": 0.7, "top_p": 0.8, "top_k": 20, "min_p": 0, "presence_penalty": 1.5,
        }


def test_gpu_pinning():
    from models import gpu_env

    assert gpu_env(MODELS["qwen35-9b"]) == {"CUDA_VISIBLE_DEVICES": "0"}
    assert gpu_env(MODELS["qwen36-35b-a3b"]) == {}
    assert gpu_env(MODELS["qwen35-35b-a3b"]) == {}


def test_no_dataset_field():
    assert all("dataset" not in cfg and cfg["hf_repo"] and cfg["gguf_glob"] for cfg in MODELS.values())


def test_default_model_is_a_key():
    from models import DEFAULT_MODEL

    assert DEFAULT_MODEL in MODELS


def test_server_side_sampling_and_alias():
    cfg = MODELS["qwen35-9b"]
    c = llama_server_cmd("/bin", "/m/x.gguf", cfg, 8080, "LLM_API_KEY")
    s = cfg["sampling"]
    for flag, val in [("--temp", s["temperature"]), ("--top-p", s["top_p"]), ("--top-k", s["top_k"]),
                      ("--min-p", s["min_p"]), ("--presence-penalty", s["presence_penalty"])]:
        assert c[c.index(flag) + 1] == str(val)
    assert c[c.index("--alias") + 1] == "qwen"
    assert c[c.index("--api-key-file") + 1] == "/kaggle/temp/LLM_API_KEY.key"
    assert "dry" not in " ".join(c).lower()
