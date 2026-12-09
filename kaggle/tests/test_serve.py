import subprocess
import threading

import pytest
from serve import find_one, make_stop_all, schedule_stop, wait_health


def _getter(codes):
    it = iter(codes)
    calls = []

    def get(url):
        calls.append(url)
        c = next(it)
        return c, ({"status": "ok"} if c == 200 else {})

    return get, calls


def test_wait_health_ok_after_retries():
    get, calls = _getter([503, 503, 200])
    assert wait_health("http://x/health", 900, lambda: True, sleep=lambda s: None, get=get) == {"status": "ok"}
    assert len(calls) == 3


def test_wait_health_timeout():
    get, _ = _getter([503] * 1000)
    with pytest.raises(TimeoutError):
        wait_health("http://x/health", 0, lambda: True, sleep=lambda s: None, get=get)


def test_wait_health_dead_process_raises_without_sleep():
    def sleep(s):
        raise AssertionError("must not sleep")

    get, calls = _getter([200])
    with pytest.raises(RuntimeError, match="llama.log"):
        wait_health("http://x/health", 900, lambda: False, sleep=sleep, get=get)
    assert calls == []


@pytest.mark.parametrize("m", [0, -1, 120.1])
def test_schedule_stop_rejects_bad_minutes(m):
    with pytest.raises(ValueError):
        schedule_stop(m, lambda: None)


def test_schedule_stop_fires_once_daemon():
    done = threading.Event()
    hits = []
    t = schedule_stop(0.0005, lambda: (hits.append(1), done.set()))
    assert t.daemon and isinstance(t, threading.Timer)
    assert done.wait(5)
    assert hits == [1]


class FakeProc:
    def __init__(self, hang=False):
        self.hang, self.killed, self.terminated = hang, 0, 0

    def terminate(self):
        self.terminated += 1

    def wait(self, timeout=None):
        if self.hang and timeout:
            raise subprocess.TimeoutExpired("llama-server", timeout)

    def kill(self):
        self.killed += 1


def test_stop_all_idempotent(capsys):
    kills = []
    p = FakeProc()
    stop = make_stop_all(p, lambda: kills.append(1))
    stop()
    stop()
    assert p.killed == 0
    assert capsys.readouterr().out.count("STOPPED: now Stop session") == 1


def test_stop_all_kills_on_timeout():
    p = FakeProc(hang=True)
    make_stop_all(p, lambda: None)()
    assert p.terminated == 1 and p.killed == 1


def test_find_one_missing(tmp_path):
    with pytest.raises(FileNotFoundError, match=r"\*\.gguf"):
        find_one(str(tmp_path), "*.gguf")


def test_find_one_found(tmp_path):
    (tmp_path / "a").mkdir()
    (tmp_path / "a" / "m-00001-of-2.gguf").write_text("x")
    assert find_one(str(tmp_path), "*.gguf").endswith("m-00001-of-2.gguf")
