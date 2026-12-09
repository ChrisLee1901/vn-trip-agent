# Runbook Kaggle: bật LLM trước buổi demo hoặc eval

Notebook `kaggle/serve.ipynb` chạy `llama-server` (Qwen3.6-35B-A3B `UD-Q4_K_XL`, tách 2 GPU, `-c 65536`, thinking tắt, `--alias qwen`) ở cổng 8080 rồi đưa ra internet qua ngrok. Chọn model: `docs/adr/0001-model-choice.md`. Quyết định không giữ cell: `docs/adr/0003-kaggle-bounded-hold.md`.

Chỉ bật notebook khi chính chủ demo hoặc chạy eval, và tắt ngay sau đó. Không công khai URL tunnel (mục ToS cuối trang).

## Thiết lập một lần

1. Tạo Kaggle Notebook mới, **Import** file `kaggle/serve.ipynb`.
2. **Add Input**: chỉ gắn một Dataset private, `llamacpp-sm75-bin` (binary `llama-server` build sẵn cho T4, sm_75). Không có dataset GGUF: notebook tải GGUF từ Hugging Face vào `/kaggle/temp`.
3. **Add-ons > Secrets**, thêm 3 secret bắt buộc và 1 tùy chọn, bật "Attached" cho notebook này:

   | Secret | Giá trị |
   | --- | --- |
   | `NGROK_AUTHTOKEN` | authtoken ngrok |
   | `NGROK_DOMAIN` | domain tĩnh dạng `ten-cua-ban.ngrok-free.dev` (không kèm `https://`) |
   | `LLM_API_KEY` | chuỗi ngẫu nhiên dài, trùng với `LLM_API_KEY` trong `.env.local` và env Vercel |
   | `HF_TOKEN` (tùy chọn) | token Hugging Face; repo GGUF công khai nên không bắt buộc, nhưng có token thì ít bị giới hạn tốc độ |

4. **Settings**: **Accelerator = GPU T4 x2**, **Internet = On** (cần để tải GGUF từ Hugging Face), Persistence = không cần.
5. Trên máy bạn, tạo `.env.local` (không commit):

   ```
   LLM_BASE_URL=https://<NGROK_DOMAIN>
   LLM_API_KEY=<cùng giá trị với Kaggle secret>
   ```

   Không có dấu `/` ở cuối. Giá trị phải khớp allowlist `^https://[a-z0-9-]+\.ngrok-free\.(app|dev)$` (luật 3). Đặt cùng hai biến này trong Vercel env.

Sửa `kaggle/src/*.py` thì sinh lại notebook rồi import lại bản mới lên Kaggle (đừng sửa `serve.ipynb` tay, test sync sẽ fail):

```
uv run --project kaggle python kaggle/build_notebooks.py
```

## Trước demo 15 phút

- [ ] Mở notebook trên Kaggle, kiểm tra Accelerator là **GPU T4 x2**, Internet đang bật, đã gắn đủ secret.
- [ ] **Run All** trong phiên tương tác (chính chủ bấm). Hàng đợi GPU có thể mất vài phút nên bắt đầu sớm.
- [ ] Theo dõi output: `secrets ok`, `model: ...`, `server starting; auto stop in 120 min`, rồi `READY`. Cell chờ `/health` tối đa 900 s. Từ lúc bấm Run All tới `READY` đo được khoảng 5 đến 7 phút (ước lượng của chính chủ, lần chạy đầu); `llama.log` cho thấy nạp xong model sau khoảng 1 phút 34 giây kể từ lúc server khởi động.
- [ ] Sau `READY`, trên máy bạn chạy `pnpm smoke:llm`, cần 4/4 PASS (health, models, chat stream, tool call).
- [ ] Mở app (Vercel): badge trạng thái LLM chuyển **xanh**, hỏi thử một câu.

Không cell nào giữ phiên: server và ngrok chạy nền, một `threading.Timer` tự đóng ngrok và server sau `DEMO_MINUTES` (mặc định 120, trần 120) rồi in `STOPPED: now Stop session`. Notebook không tự khởi động lại; bị cắt giữa chừng thì chạy lại bằng tay.

### Số đo lần chạy thật đầu tiên

| Mục | Kết quả |
| --- | --- |
| Run All tới `READY` | khoảng 5 đến 7 phút (ước lượng của chính chủ) |
| Nạp model (`llama.log`) | Qwen3.6-35B-A3B `UD-Q4_K_XL`, `n_ctx_slot` 65536, `n_slots` 1, xong sau khoảng 1 phút 34 giây kể từ lúc server khởi động |
| `pnpm smoke:llm` | 4/4 PASS, chạy sau khi cell đã kết thúc và tab rảnh 2 đến 3 phút: health 200, models `qwen`, chat TTFT 0,57 s ở 32,2 chunk/s, tool `get_weather` đúng |
| Log server | prompt eval 321 tok/s, generation 44 tok/s (prompt ngắn, khác `llama-bench` của ADR 0001) |
| `pnpm smoke:llm --long` | PASS: stream 240 s, 35271 ký tự, không bị cắt (spike trước chỉ thử 119 s) |
| Cell "Stop now" | tắt được cả ngrok và server (chính chủ xác nhận) |
| Sống sót khi tab rảnh quá 3 phút | **chưa đo** (ADR 0003 vẫn đúng; chỉ biết sống tới 2 đến 3 phút) |
| `llama-server --version` | **chưa đo** |

Để đo `--version`, thêm một cell tạm trên Kaggle (không commit vào notebook) rồi đối chiếu với `b12651` (plan, spec) và `build_commit` `f5e6915` (ADR 0001):

```
import glob, os, subprocess
exe = sorted(glob.glob("/kaggle/working/**/llama-server", recursive=True))[0]
env = {**os.environ, "LD_LIBRARY_PATH": os.path.dirname(exe) + ":" + os.environ.get("LD_LIBRARY_PATH", "")}
print(subprocess.run([exe, "--version"], capture_output=True, text=True, env=env))
```

Lưu ý `pnpm smoke:llm --long`: đừng chạy ngay trước demo. Nó dùng `ignore_eos` và `max_tokens` 60000 trên một slot duy nhất; nếu server không nhận ra client đã ngắt, nó có thể sinh tiếp vài phút. Kiểm tra `/health` hoặc chờ xong rồi mới demo.

Ghi chú: chưa đo thời gian phiên sống khi tab mở nhưng rảnh quá 3 phút. Nếu sau này đo thấy Kaggle cắt sớm, ghi số đo vào đây rồi sửa ADR 0003; không thêm vòng giữ cell hay keep-alive.

## Sau demo

- [ ] Chạy cell **Stop now** (đóng ngrok và server, in `STOPPED: now Stop session`).
- [ ] Kaggle: **Session options > Stop session**. Chỉ ngắt kernel là chưa đủ, phải dừng phiên để trả GPU.
- [ ] Badge trên app chuyển đỏ hoặc `sleeping` (offline, replay) là đúng.

## Sự cố thường gặp

| Triệu chứng | Nguyên nhân | Cách xử lý |
| --- | --- | --- |
| Run All đứng ở "Waiting for GPU" lâu | Hàng đợi GPU T4 x2 của Kaggle | Bắt đầu sớm hơn, thử lại vài phút sau; kiểm tra quota GPU hằng tuần. |
| Output in `ngrok 334` / `ERR_NGROK_334` | Domain đang online ở nơi khác (phiên cũ chưa dừng) | Stop session ở phiên cũ, hoặc đóng endpoint ở dashboard ngrok (Endpoints), rồi chạy lại. Notebook đã tự tắt server khi lỗi. |
| `ERR_NGROK_3200` khi gọi URL | Tunnel không online: notebook chưa `READY`, đã hết `DEMO_MINUTES`, hoặc phiên bị Kaggle cắt | Xem notebook còn chạy không; chạy lại bằng tay. Không có tự khởi động lại. |
| 401 / `unauthorized` | `LLM_API_KEY` trên Kaggle khác với `.env.local` hoặc Vercel | Đặt lại ba nơi giống nhau, redeploy Vercel, chạy lại notebook. `pnpm smoke:llm` sẽ FAIL, thường ở bước chat/tool với HTTP 401; health/models vẫn có thể PASS vì llama-server có thể để hai endpoint này công khai. |
| Cell [5] lỗi `llama-server exited`, `llama.log` có CUDA OOM | Hết VRAM (35B cần khoảng 11,8 + 11,3 GiB trên hai GPU) | Kiểm tra accelerator là T4 x2 chứ không phải T4 đơn, và không còn tiến trình cũ (cell [4] đã `pkill`). Dự phòng: đặt `MODEL_KEY = "qwen35-9b"` ở cell [1] (một GPU, khoảng 8 GiB), ngân sách context của 9B là 32k. |
| `wait_health` hết 900 s, `llm: false` hoặc `/health` không 200 | `llama-server` chết (thiếu `.so`, hết VRAM, GGUF tải lỗi) hoặc nạp model quá lâu | Đọc `/kaggle/temp/llama.log`. Kiểm tra dataset `llamacpp-sm75-bin` có đủ file `.so`. (`llm: false` hiển thị ở badge trạng thái và API của app, notebook không in dòng này.) |
| `FileNotFoundError: dataset llamacpp-sm75-bin not attached` | Chưa Add Input | Gắn dataset rồi chạy lại. |
| Tải GGUF từ Hugging Face chậm hoặc lỗi | Internet Off, hoặc HF giới hạn tốc độ | Bật Internet; thêm secret `HF_TOKEN`. Đo ở ADR 0001: tải khoảng 107 s. |
| `llama.log`: `Setting 'enable_thinking' via --chat-template-kwargs is deprecated. Use --reasoning on / --reasoning off` | Cờ cũ để tắt thinking | Vô hại hiện tại. Khi nâng llama.cpp thì đổi sang `--reasoning off`. |
| `llama.log`: `Wrong type supplied for parameter 'tool_choice', using default value: type must be string, but is object` | Request gửi `tool_choice` dạng object (smoke tool call trong notebook, `smoke_tool_call` ở `kaggle/src/serve.py`, dùng dạng này; `scripts/smoke-llm.ts` gửi `"auto"`), server bỏ qua và dùng mặc định | **Rủi ro cho Phase 3, chưa xử lý ở đây:** agent ép `toolChoice` về `submit_itinerary` từ step 12 có thể bị server bỏ qua. Phase 3 phải kiểm bằng request thật rồi quyết định (ví dụ dùng dạng chuỗi `required`). |
| Chat trả lời có `<think>...</think>` | Cờ tắt thinking không được build chấp nhận | Xem `llama.log` và cờ `--reasoning-budget 0` / `--chat-template-kwargs`; `pnpm smoke:llm` bước chat sẽ FAIL. |
| `kaggle_secrets` báo thiếu secret | Secret chưa bật "Attached" | Add-ons > Secrets, tick các secret. |

## Chạy batch

ADR 0003 **cấm** dùng chạy batch (`kaggle kernels push`, Save & Run All, commit) cho serve: phiên batch chạy không người trông và giữ tunnel mở. Chưa thử và không có số đo nào cho batch. Chỉ có thể cân nhắc batch cho eval không mở tunnel; nếu thử, ghi lại ở đây secrets có hoạt động trong batch run không. Muốn dùng batch cho serve thì phải sửa ADR 0003 trước.

## ToS Kaggle

- Chỉ chính chủ bật notebook, chỉ để demo hoặc chạy eval, trong phiên tương tác (CLAUDE.md luật 5).
- Không viết code hay cell giữ notebook sống: không vòng lặp giữ cell, không in output định kỳ, không giả lập input, không ping từ ngoài vào tunnel, không tự khởi động lại, không lập lịch.
- Không công khai URL tunnel: domain chỉ nằm trong Kaggle Secrets và env Vercel; `READY` không in domain; notebook commit không có output. Không lưu hay publish phiên bản notebook kèm output (log pyngrok có thể chứa domain). `/api/chat` nằm sau live gate (`LIVE_PASSCODE`).
- Xong là dừng: cell "Stop now" rồi Stop session. Nguyên văn ToS chưa kiểm được (xem ADR 0003), nên giữ hướng thận trọng.
