# ADR 0001: Chọn model chính

- Trạng thái: chấp nhận
- Ngày: 2026-12-09
- Dữ liệu: `docs/adr/0001-bench-results.json` (9B lấy từ lần chạy đầu, hai model 35B lấy từ lần chạy lại với `-ts 1/1`), sinh bởi `kaggle/bench.ipynb`.

## Bối cảnh

Én cần một LLM open-weight tự host trên Kaggle (T4 x2, llama.cpp `llama-server`, GGUF, KV f16, thinking tắt, `-c 65536`). Ba ứng viên: Qwen3.6-35B-A3B (`UD-Q4_K_XL`, tách 2 GPU), Qwen3.5-35B-A3B (`UD-Q4_K_XL`, tách 2 GPU) và Qwen3.5-9B (`Q5_K_M`, 1 GPU). Luật chọn trong plan: lấy model có pass^3 cao nhất với tg ≥ 15 tok/s; nếu chênh ≤ 5 điểm thì chọn model nhanh hơn.

## Số đo

Tốc độ từ `llama-bench -fa 1 -p 512 -n 128 -d 0,32768,65536` (`avg_ts`, tok/s, một lần chạy mỗi độ sâu).

| Model | pp512 @0 | pp512 @32k | pp512 @64k | tg128 @0 | tg128 @32k | tg128 @64k |
|---|---|---|---|---|---|---|
| qwen36-35b-a3b | 1261.7 | 725.9 | 518.5 | 62.2 | 53.0 | 46.5 |
| qwen35-35b-a3b | 1234.0 | 696.1 | 510.8 | 61.4 | 52.2 | 45.9 |
| qwen35-9b | 964.1 | 675.3 | 506.1 | 19.7 | 18.9 | 16.6 |

TTFT ước cho prompt dài, không có cache: `TTFT ≈ số_token / pp`, lấy pp ở độ sâu 32k (cận dưới) và 64k (cận trên).

| Model | Prompt | TTFT ước |
|---|---|---|
| qwen36-35b-a3b | 40k | 40000/725.9 đến 40000/518.5 = 55 đến 77 s |
| qwen35-35b-a3b | 40k | 40000/696.1 đến 40000/510.8 = 57 đến 78 s |
| qwen35-9b | 32k (ngân sách của 9B) | 32000/675.3 đến 32000/506.1 = 47 đến 63 s |

Prompt cache: request thứ 2 cùng prefix có `timings.cache_n = 3622`, `prompt_n = 4` ở cả ba model, nên prompt cache hoạt động. Lưu ý prefix của probe chỉ khoảng 3,6k token, chưa phải 40k.

Chất lượng tool-call (30 case x 3 lần, `kaggle/bench_cases.jsonl`):

| Model | tool_acc | pass@1 | pass^3 | Độ trễ trung vị mỗi lượt |
|---|---|---|---|---|
| qwen36-35b-a3b | 0.922 | 0.933 | 0.900 | 1.29 s |
| qwen35-35b-a3b | 0.911 | 0.933 | 0.867 | 1.28 s |
| qwen35-9b | 0.922 | 0.933 | 0.900 | 2.88 s |

Tài nguyên:

| Model | VRAM GPU0 / GPU1 (MiB) | Cold start | Tải GGUF từ HF |
|---|---|---|---|
| qwen36-35b-a3b | 11847 / 11319 | 9 s | 107 s |
| qwen35-35b-a3b | 11841 / 11213 | 9 s | 105 s |
| qwen35-9b | 7991 / 0 (ghim GPU 0) | 6 s | 31 s |

## Quyết định

Chọn **Qwen3.6-35B-A3B** (`qwen36-35b-a3b`) làm model chính.

Áp luật: cả ba đều có tg ≥ 15 tok/s (9B thấp nhất, 16,6 ở độ sâu 64k). pass^3 cao nhất là 0,900, đồng hạng giữa qwen36-35b-a3b và qwen35-9b; qwen35-35b-a3b thấp hơn 3,3 điểm. Cả ba cùng nằm trong ngưỡng 5 điểm, nên chọn model nhanh nhất: qwen36-35b-a3b có tg 62,2 tok/s ở độ sâu 0 và 46,5 ở 64k, nhanh gấp khoảng 3 lần 9B (19,7 và 16,6), và nhỉnh hơn qwen35-35b-a3b ở mọi phép đo tốc độ. Độ trễ mỗi lượt cũng thấp hơn 9B hơn hai lần (1,29 s so với 2,88 s).

Dự phòng: `qwen35-9b` nếu 35B gặp vấn đề VRAM (nó chỉ cần một GPU, 8 GB). Ngân sách context theo CLAUDE.md: mỗi bước prompt ≤ 40k token với 35B-A3B, ≤ 32k với 9B. Mặc định trong code: `DEFAULT_MODEL` ở `kaggle/src/models.py`.

## Hạn chế của số đo

- Case c23 và c27 kỳ vọng `submit_itinerary` trong khi lịch sử mới chỉ có `search_places`; model hợp lý sẽ gọi `get_weather` trước. Đây là lỗi case, ảnh hưởng đều cả ba model, nên pass^3 tuyệt đối bị đánh thấp. Giữ nguyên case có chủ đích để ba model còn so sánh được với nhau.
- c26 chập chờn (một lần sai trong ba ở hai model): dao động của model. c25 có một lần JSON hỏng ở riêng qwen35-35b-a3b.
- `score_case` không ghi tool thực sự được gọi; nên bổ sung ở lần sau để chẩn đoán dễ hơn.
- `llama-bench` chỉ chạy một lần mỗi độ sâu, chưa có độ lệch giữa các lần chạy.
- Lần chạy đầu của hai model 35B bị CUDA OOM do truyền `-ts 1,1` cho `llama-bench` (nó cần `1/1`); đã sửa ở commit 5648e40 và chạy lại.
- Chênh lệch pass^3 giữa các model (một case = 3,3 điểm) nằm trong nhiễu mẫu nhỏ (30 case).
