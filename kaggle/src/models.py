from typing import TypedDict


class ModelCfg(TypedDict):
    hf_repo: str
    gguf_glob: str
    tensor_split: str | None
    ctx: int
    sampling: dict


SAMPLING = {"temperature": 0.7, "top_p": 0.8, "top_k": 20, "min_p": 0, "presence_penalty": 1.5}

MODELS: dict[str, ModelCfg] = {
    "qwen36-35b-a3b": {
        "hf_repo": "unsloth/Qwen3.6-35B-A3B-GGUF",
        "gguf_glob": "*UD-Q4_K_XL*.gguf",
        "tensor_split": "1,1",
        "ctx": 65536,
        "sampling": SAMPLING,
    },
    "qwen35-35b-a3b": {
        "hf_repo": "unsloth/Qwen3.5-35B-A3B-GGUF",
        "gguf_glob": "*UD-Q4_K_XL*.gguf",
        "tensor_split": "1,1",
        "ctx": 65536,
        "sampling": SAMPLING,
    },
    "qwen35-9b": {
        "hf_repo": "unsloth/Qwen3.5-9B-GGUF",
        "gguf_glob": "*Q5_K_M*.gguf",
        "tensor_split": None,
        "ctx": 65536,
        "sampling": SAMPLING,
    },
}

DEFAULT_MODEL = "qwen36-35b-a3b"  # chosen in docs/adr/0001-model-choice.md


def gpu_env(cfg: ModelCfg) -> dict[str, str]:
    """Single-GPU models are pinned to GPU 0, otherwise llama.cpp splits them across both T4s."""
    return {} if cfg["tensor_split"] else {"CUDA_VISIBLE_DEVICES": "0"}


def llama_server_cmd(bin_dir: str, gguf: str, cfg: ModelCfg, port: int, api_key_env: str) -> list[str]:
    """api_key_env is the NAME of the env var holding the key; it is also the key file name
    (/kaggle/temp/<api_key_env>.key), which the caller writes from that env var."""
    cmd = [
        f"{bin_dir}/llama-server", "-m", gguf, "--host", "127.0.0.1", "--port", str(port),
        "--jinja", "-ngl", "99", "-c", str(cfg["ctx"]), "-fa", "on", "--parallel", "1",
        "-cms", "4096", "--reasoning-budget", "0",
        "--chat-template-kwargs", '{"enable_thinking":false}',
        "--api-key-file", f"/kaggle/temp/{api_key_env}.key",
        "--alias", "qwen",  # same as the LLM_MODEL default in lib/env.ts
    ]
    s = cfg["sampling"]  # server-side defaults equal what bench sends per request (ADR 0001)
    cmd += ["--temp", str(s["temperature"]), "--top-p", str(s["top_p"]), "--top-k", str(s["top_k"]),
            "--min-p", str(s["min_p"]), "--presence-penalty", str(s["presence_penalty"])]
    if cfg["tensor_split"]:
        cmd += ["--tensor-split", cfg["tensor_split"]]
    return cmd
