import json
import re
import time
import urllib.request

# Vietnamese letters that never occur in unaccented text
_VI = re.compile(r"[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]", re.I)


def _message(response: dict) -> dict:
    return response["choices"][0]["message"] if "choices" in response else response


def score_case(case: dict, response: dict) -> dict:
    msg = _message(response)
    calls = msg.get("tool_calls") or []
    fn = calls[0]["function"] if calls else {}
    args = fn.get("arguments")
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except ValueError:
            args = None
    valid = isinstance(args, dict)
    text = msg.get("content") or ""
    return {
        "valid_json": valid,
        "right_tool": fn.get("name") == case["expect_tool"],
        "args_ok": valid and all(args.get(k) not in (None, "") for k in case["required_args"]),
        "vi_ok": case.get("lang") != "vi" or not text.strip() or bool(_VI.search(text)),
    }


def chat(base_url: str, key: str, body: dict, timeout: int = 300) -> dict:
    req = urllib.request.Request(
        f"{base_url}/v1/chat/completions", json.dumps(body).encode(),
        {"Content-Type": "application/json", "Authorization": f"Bearer {key}"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def run_cases(base_url: str, key: str, cases: list[dict], sampling: dict, k: int = 3) -> dict:
    """Each case k times; pass = all four score flags true. pass^k = share of cases passing all k runs."""
    per_case = []
    for c in cases:
        runs = []
        for _ in range(k):
            t0 = time.time()
            try:
                resp = chat(base_url, key, {"messages": c["messages"], "tools": c["tools"], "max_tokens": 512, **sampling})
                s = score_case(c, resp)
            except Exception as e:  # a failed request counts as a failed run
                s = {"valid_json": False, "right_tool": False, "args_ok": False, "vi_ok": False, "error": str(e)[:200]}
            s["pass"] = all(s[f] for f in ("valid_json", "right_tool", "args_ok", "vi_ok"))
            s["sec"] = round(time.time() - t0, 2)
            runs.append(s)
        per_case.append({"id": c["id"], "runs": runs})
    n = len(per_case)
    return {
        "pass_at_1": sum(r["runs"][0]["pass"] for r in per_case) / n,
        "pass_pow_k": sum(all(x["pass"] for x in r["runs"]) for r in per_case) / n,
        "tool_acc": sum(x["right_tool"] for r in per_case for x in r["runs"]) / (n * k),
        "k": k,
        "cases": per_case,
    }


def cache_probe(base_url: str, key: str) -> dict:
    """Two requests with the same long prefix; timings.cache_n > 0 on the 2nd means prompt cache works."""
    prefix = "Bạn là trợ lý du lịch. " + "Đà Lạt có nhiều điểm tham quan đẹp. " * 400
    body = {"messages": [{"role": "system", "content": prefix}, {"role": "user", "content": "Chào"}], "max_tokens": 8}
    chat(base_url, key, body)
    t = chat(base_url, key, body).get("timings", {})
    return {"cache_n": t.get("cache_n", 0), "prompt_n": t.get("prompt_n"), "ok": t.get("cache_n", 0) > 0}
