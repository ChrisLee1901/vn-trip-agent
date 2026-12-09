import json
from pathlib import Path

from bench import score_case

CASE = {"lang": "vi", "expect_tool": "search_places", "required_args": ["destination"]}


def _resp(name="search_places", args='{"destination": "Đà Lạt"}', content=""):
    return {"choices": [{"message": {"content": content, "tool_calls": [
        {"function": {"name": name, "arguments": args}}]}}]}


def test_right_tool():
    r = score_case(CASE, _resp())
    assert r == {"valid_json": True, "right_tool": True, "args_ok": True, "vi_ok": True}


def test_bare_message_accepted():
    assert score_case(CASE, _resp()["choices"][0]["message"])["right_tool"] is True


def test_wrong_tool_and_missing_args():
    r = score_case(CASE, _resp(name="get_weather", args="{}"))
    assert not r["right_tool"] and not r["args_ok"] and r["valid_json"]


def test_broken_args():
    r = score_case(CASE, _resp(args="{destination: "))
    assert r["valid_json"] is False and r["args_ok"] is False


def test_no_tool_call():
    r = score_case(CASE, {"choices": [{"message": {"content": "Xin chào"}}]})
    assert not (r["valid_json"] or r["right_tool"] or r["args_ok"])


def test_unaccented_vi():
    assert score_case(CASE, _resp(content="Toi se tim dia diem o Da Lat"))["vi_ok"] is False
    assert score_case(CASE, _resp(content="Tôi sẽ tìm địa điểm"))["vi_ok"] is True
    assert score_case({**CASE, "lang": "en"}, _resp(content="Toi se tim"))["vi_ok"] is True


def test_bench_cases_file():
    cases = [json.loads(x) for x in (Path(__file__).parents[1] / "bench_cases.jsonl").read_text(encoding="utf-8").splitlines()]
    assert len(cases) == 30
    assert sum(c["lang"] == "vi" for c in cases) == 15
    tools = {"search_places", "get_weather", "get_travel", "convert_currency", "get_holidays", "submit_itinerary"}
    assert any(any(m["role"] == "tool" for m in c["messages"]) for c in cases)
    for c in cases:
        assert c["expect_tool"] in tools
        assert {t["function"]["name"] for t in c["tools"]} == tools
        props = next(t for t in c["tools"] if t["function"]["name"] == c["expect_tool"])["function"]["parameters"]["properties"]
        assert set(c["required_args"]) <= set(props)


def test_submit_cases_have_places_and_weather_in_history():
    # submit_itinerary is only the right next call once both places and weather are known
    cases = [json.loads(x) for x in (Path(__file__).parents[1] / "bench_cases.jsonl").read_text(encoding="utf-8").splitlines()]
    submit = [c for c in cases if c["expect_tool"] == "submit_itinerary"]
    assert submit
    for c in submit:
        called = {t["function"]["name"] for m in c["messages"] for t in m.get("tool_calls", [])}
        assert {"search_places", "get_weather"} <= called, c["id"]
