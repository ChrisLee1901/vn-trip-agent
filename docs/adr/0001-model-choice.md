# ADR 0001: Chọn model chính

- Trạng thái: chấp nhận
- Ngày: 2026-12-09
- Dữ liệu: `docs/adr/0001-bench-results.json` (9B lấy từ lần chạy đầu, hai model 35B lấy từ lần chạy lại với `-ts 1/1`), sinh bởi `kaggle/bench.ipynb`.

## Bối cảnh

Én cần một LLM open-weight tự host trên Kaggle (T4 x2, llama.cpp `llama-server`, GGUF, KV f16, thinking tắt, `-c 65536`). Ba ứng viên: Qwen3.6-35B-A3B (`UD-Q4_K_XL`, tách 2 GPU), Qwen3.5-35B-A3B (`UD-Q4_K_XL`, tách 2 GPU) và Qwen3.5-9B (`Q5_K_M`, 1 GPU). Luật chọn trong plan: lấy model có pass^3 cao nhất với tg ≥ 15 tok/s; nếu chênh ≤ 5 điểm thì chọn model nhanh hơn.

## Số đo

Tốc độ từ `llama-bench -fa 1 -p 512 -n 128 -d 0,32768,65536` (`avg_ts ± stddev_ts`, tok/s, 5 lần lặp mỗi độ sâu, mặc định `-r 5` của `llama-bench`). Binary llama.cpp trong dataset `llamacpp-sm75-bin` báo `build_commit` `f5e6915` (`build_number` 1, tức build ngoài checkout có tag).

| Model | pp512 @0 | pp512 @32k | pp512 @64k | tg128 @0 | tg128 @32k | tg128 @64k |
|---|---|---|---|---|---|---|
| qwen36-35b-a3b | 1261.7 ± 12.0 | 725.9 ± 3.3 | 518.5 ± 6.4 | 62.2 ± 0.1 | 53.0 ± 0.1 | 46.5 ± 0.1 |
| qwen35-35b-a3b | 1234.0 ± 6.2 | 696.1 ± 2.8 | 510.8 ± 13.6 | 61.4 ± 0.1 | 52.2 ± 0.1 | 45.9 ± 0.1 |
| qwen35-9b | 964.1 ± 3.1 | 675.3 ± 2.1 | 506.1 ± 0.8 | 19.7 ± 1.4 | 18.9 ± 0.9 | 16.6 ± 0.0 |

TTFT ước cho prompt dài, không có cache: `TTFT ≈ số_token / pp`. Prefill một prompt N token đi qua mọi độ sâu từ 0 tới N, và pp giảm khi độ sâu tăng, nên tốc độ trung bình nằm giữa pp@0 và pp@N. Vì vậy pp@0 cho cận dưới, pp@64k (chậm hơn mọi độ sâu ≤ 40k) cho cận trên, còn pp@32k là ước lượng thận trọng (chậm hơn phần lớn quãng prefill). Đây là ước lượng từ `llama-bench`, chưa đo TTFT thật qua `llama-server`.

| Model | Prompt | Cận dưới (pp@0) | Ước thận trọng (pp@32k) | Cận trên (pp@64k) |
|---|---|---|---|---|
| qwen36-35b-a3b | 40k | 40000/1261.7 = 32 s | 40000/725.9 = 55 s | 40000/518.5 = 77 s |
| qwen35-35b-a3b | 40k | 40000/1234.0 = 32 s | 40000/696.1 = 57 s | 40000/510.8 = 78 s |
| qwen35-9b | 32k (ngân sách của 9B) | 32000/964.1 = 33 s | 32000/675.3 = 47 s (cận trên thật, vì mọi độ sâu ≤ 32k) | 32000/506.1 = 63 s |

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

- **Số đo trên dùng bản cũ của c23 và c27.** Hai case này kỳ vọng `submit_itinerary` trong khi lịch sử mới chỉ có `search_places`. Cả ba model trượt cả 3 lần ở cả hai case (`right_tool` sai, JSON hợp lệ), tức là chúng gọi một tool khác. Giả định (chưa kiểm vì `score_case` không ghi tool được gọi): model gọi `get_weather` trước, là bước hợp lý. Lỗi này nằm ở case, ảnh hưởng đều cả ba model, nên pass^3 tuyệt đối bị đánh thấp 6,7 điểm nhưng so sánh giữa các model vẫn giữ được. Hệ quả: **`submit_itinerary` chưa được đo** ở lần bench này. Sau đó `kaggle/bench_cases.jsonl` đã sửa c23 và c27 (thêm lượt `get_weather` vào lịch sử, có test kiểm). Lần bench tới phải đo lại và cập nhật bảng chất lượng.
- c26 trượt 1 trong 3 lần ở cả ba model: hai model gọi sai tool, còn qwen35-35b-a3b trả JSON hỏng. c25 có một lần JSON hỏng ở riêng qwen35-35b-a3b.
- `score_case` không ghi tool thực sự được gọi; nên bổ sung ở lần sau để chẩn đoán dễ hơn.
- `llama-bench` chạy 5 lần mỗi độ sâu; độ lệch chuẩn ghi trong bảng tốc độ, nhỏ so với chênh lệch giữa 35B và 9B. Chỉ có một phiên Kaggle, chưa có độ lệch giữa các phiên.
- Lần chạy đầu của hai model 35B bị CUDA OOM do truyền `-ts 1,1` cho `llama-bench` (nó cần `1/1`); đã sửa ở commit 8ec9e94 và chạy lại.
- Plan và spec ghi llama.cpp tag `b12651`, còn binary đo được báo `build_commit` `f5e6915`. Chưa đối chiếu hai giá trị này là cùng một commit hay không. Phase 1 cần ghi `llama-server --version` vào runbook.
- Chênh lệch pass^3 giữa các model (một case = 3,3 điểm) nằm trong nhiễu mẫu nhỏ (30 case).
