# ADR 0003: Notebook serve không giữ cell, tự tắt sau `DEMO_MINUTES`

- Trạng thái: chấp nhận
- Ngày: 2026-12-10
- Liên quan: CLAUDE.md luật 5 (Kaggle ToS), `kaggle/serve.ipynb` của Phase 1.
- Tên file giữ chữ `bounded-hold` để link cũ không gãy, dù quyết định là **không** giữ cell.

## Bối cảnh

`serve.ipynb` chạy `llama-server` và tunnel ngrok ngay trong kernel Kaggle. Notebook spike (đã xóa, còn trong lịch sử git ở `spikes/build_serve_spike.py`) giữ cell cuối chạy bằng vòng lặp có hạn: mỗi 60 s in trạng thái `/health`, tới `DEMO_MINUTES` thì đóng ngrok và kill server. Plan Phase 1 định làm tương tự (`hold_until`). Câu hỏi: vòng lặp như vậy có phải là "giữ notebook sống", điều luật 5 cấm, hay không.

Chưa kiểm được nguyên văn ToS. Trang `kaggle.com/terms` dựng bằng JavaScript, tải về chỉ có tiêu đề. Ngày 2026-12-10 cũng không đọc được phần quy định notebook hay compute. Vì vậy ADR chọn hướng thận trọng. Nhìn chung, điều Kaggle nhắm tới là dùng compute khi không có người: chống cơ chế tắt khi idle (giả lập input, in output định kỳ, ping giữ phiên), tự khởi động lại, chạy theo lịch, và dùng GPU cho việc không phải ML hay để phục vụ công khai lâu dài.

Điểm then chốt: process con tạo bằng `subprocess.Popen` (cả `llama-server` lẫn ngrok của `pyngrok`) vẫn chạy sau khi cell kết thúc, miễn kernel còn sống. Vậy để demo, ta không cần cell nào chạy mãi. Tác dụng thật sự duy nhất của vòng giữ cell là khiến phiên trông như đang bận. Đó chính là hiệu ứng chống idle mà ToS nhắm tới.

## Các phương án

| Phương án | Mô tả | Đánh giá |
|---|---|---|
| A | `while True` giữ cell, không hạn | Loại: đúng nghĩa "giữ notebook sống". |
| B | Vòng có hạn, in heartbeat `/health` mỗi 60 s (như spike) | Loại: output định kỳ là dạng tạo hoạt động giả quen thuộc, có thể qua mặt idle timeout. |
| C | Vòng có hạn nhưng im lặng (`hold_until`: chặn tới deadline hoặc tới khi server chết) | Gần như an toàn, nhưng cell bận suốt 2 giờ vẫn có thể chặn idle timeout. Lợi ích duy nhất (phiên không bị tắt vì idle) lại đúng là điều cần tránh. |
| D | Không giữ cell: chạy server và ngrok nền, hẹn giờ tắt bằng `threading.Timer(DEMO_MINUTES)`, cell kết thúc ngay sau `READY` | **Chọn.** Kernel rảnh, cơ chế idle và quota của Kaggle giữ nguyên tác dụng. Notebook chỉ thêm một mốc tắt cứng. |

## Quyết định

Chọn **D**. Chính chủ tự mở phiên tương tác và bấm Run All. Cell cuối bật server và tunnel, chạy smoke, in `READY`, hẹn `Timer` tắt tất cả sau `DEMO_MINUTES` (mặc định 120, trần 120), rồi kết thúc. Trong notebook không có vòng lặp nào sống lâu hơn bước chờ `/health` lúc khởi động (tối đa 900 s). Khi Kaggle tắt phiên vì idle hay vì quota, ta chấp nhận: app chuyển sang replay theo luật 2. Xong demo, chính chủ bấm Stop session.

## Hệ quả

- Nếu chính chủ để tab rảnh quá lâu, Kaggle có thể cắt demo trước `DEMO_MINUTES`. Khi đó chạy lại notebook bằng tay (cold start khoảng 2 phút theo ADR 0001); notebook không tự khởi động lại.
- `hold_until` và cell (8) "hold rồi teardown" trong plan Phase 1 được thay bằng hẹn giờ teardown cộng một cell "Stop now" để tắt tay. Spec thắng plan; đã sửa file phase cho khớp.
- Không dùng chạy batch (`kaggle kernels push`, Save & Run All hay commit) cho serve. Phiên batch chạy không người trông và giữ tunnel mở, nên ADR này không cho phép. Mục "thử batch" trong plan Phase 1 chỉ được dùng cho eval không mở tunnel; muốn dùng cho serve thì phải sửa ADR này.
- Nếu đo thực tế cho thấy Kaggle tắt kernel quá sớm dù chính chủ đang mở tab, hãy ghi số đo vào runbook rồi sửa ADR. Không lặng lẽ thêm vòng giữ cell.
- Nếu ADR sai theo hướng quá chặt, cái giá là demo có thể bị cắt giữa chừng và rơi về replay. Nếu sai theo hướng lỏng (chọn C), cái giá có thể là tài khoản Kaggle bị cảnh cáo hoặc mất quota GPU. Hướng chặt rẻ hơn.

## Checklist cho `serve.ipynb` (Phase 1, test trong `kaggle/tests` kiểm bằng chuỗi)

- [ ] Không có `while True`, `keep_alive`, `keepalive` hay vòng `sleep` nào chạy sau `READY`. Vòng duy nhất là `wait_health`, có timeout 900 s.
- [ ] Không in output định kỳ. Chỉ in một lần mỗi dòng: tiến độ khởi động, `READY`, `STOPPED`.
- [ ] `DEMO_MINUTES` mặc định 120 và có `assert 0 < DEMO_MINUTES <= 120`. Teardown dùng `threading.Timer(DEMO_MINUTES * 60, stop_all)` với `daemon=True`.
- [ ] `stop_all()` đóng ngrok (`ngrok.kill()`), rồi `terminate`, `wait(timeout)`, sau đó `kill` khi gặp `TimeoutExpired` (giống bench), cuối cùng in `STOPPED: now Stop session`. Gọi nhiều lần vẫn an toàn.
- [ ] Có cell "Stop now" gọi `stop_all()` để tắt tay trước hạn.
- [ ] Không tự khởi động lại: server chết thì thôi, không retry hay watchdog. Không lập lịch, không gọi `kaggle kernels push` cho serve.
- [ ] Không giả lập input: không JavaScript hay `IPython.display` để giữ trình duyệt, không ping từ ngoài (uptime monitor) vào tunnel để giữ phiên.
- [ ] Không in và không lưu URL tunnel ra output (`READY` không kèm domain). Domain chỉ nằm trong Kaggle Secrets và Vercel env. Notebook commit không có output.
- [ ] Markdown đầu notebook ghi: chỉ chính chủ chạy khi demo hoặc eval, chạy phiên tương tác, xong bấm Stop session.
- [x] Lần chạy thật đầu tiên ở Phase 1: tunnel còn sống sau khi cell kết thúc (smoke 4/4 PASS sau 2 đến 3 phút rảnh, stream 240 s không bị cắt). Thời gian sống khi tab rảnh lâu hơn: chính chủ chọn không đo; ghi vào runbook nếu sau này gặp bị cắt sớm.
