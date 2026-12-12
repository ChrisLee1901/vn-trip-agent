# Design system: Én (sổ tay hành trình)

Hướng: **Sổ tay hành trình**. Giấy kem ấm, mực xanh đen, dấu tem bưu chính đỏ son, mực bản đồ xanh biển. Người xem là nhà tuyển dụng, nên nhìn là thấy có chất liệu và có chủ đích, không giống template AI.

- Genre: editorial. Macrostructure gợi ý cho landing: Long Document (trang sổ tay cuộn dọc). Theme: custom (giấy / mực / tem).
- Motif: viền tem răng cưa (`--radius-stamp` 2px + viền chấm), dấu bưu điện tròn cho badge trạng thái, đường kẻ mảnh như giấy kẻ ô, đường đi đứt nét trên bản đồ.
- Mascot Én: bộ SVG phẳng trong `public/mascot/` (chim én chàm, khăn rằn ngọc), bảng màu riêng nằm ở `docs/MASCOT.md`. Mỗi trạng thái app ứng với một tư thế (`components/mascot/Swallow.tsx`). Mỗi file tự chuyển động và tự tắt khi `prefers-reduced-motion`.

## Palette

Contrast tính bằng script (WCAG 2.x, tỷ lệ độ sáng tương đối). Chữ thường cần >= 4.5, viền/biểu tượng UI cần >= 3.

| Token | Light | Dark | Dùng cho |
|---|---|---|---|
| `--paper` | `#F6EFE2` | `#15181B` | nền trang |
| `--card` | `#FFFAF0` | `#1E2327` | thẻ, ô nhập |
| `--ink` | `#1E2A32` | `#EFE8D8` | chữ chính |
| `--ink-muted` | `#58626A` | `#A9B0B4` | chữ phụ |
| `--stamp` | `#A8321E` | `#EE8A72` | CTA, dấu tem (= `primary` của shadcn) |
| `--stamp-fg` | `#FFFAF0` | `#15181B` | chữ trên stamp |
| `--surface` | `#EBE2D1` | `#252B30` | nền phụ (= `muted`/`accent` của shadcn) |
| `--sea` | `#1B6A72` | `#6FC1C8` | link, focus ring, bản đồ |
| `--line` | `#8A8378` | `#7C858B` | viền, kẻ |
| `--sun` | `#C98A2B` | `#E8B45A` | điểm nhấn trang trí (số thứ tự, ghim). Không dùng cho chữ cần đọc |
| `--success` | `#2F6B3A` | `#7CC48A` | trạng thái valid |
| `--danger` | `#B3261E` | `#F2877F` | lỗi, infeasible |

| Cặp | Light | Dark | Ngưỡng |
|---|---|---|---|
| ink / paper | 12.82 | 14.60 | 4.5 |
| ink / card | 14.09 | 12.99 | 4.5 |
| ink-muted / paper | 5.45 | 8.11 | 4.5 |
| ink-muted / card | 5.99 | 7.21 | 4.5 |
| stamp / paper | 5.85 | 7.23 | 4.5 |
| stamp / card | 6.43 | 6.43 | 4.5 |
| stamp-fg / stamp | 6.43 | 7.23 | 4.5 |
| sea / paper | 5.48 | 8.60 | 4.5 |
| success / paper | 5.59 | 8.59 | 4.5 |
| danger / paper | 5.72 | 7.25 | 4.5 |
| line / paper | 3.28 | 4.74 | 3 |
| line / card | 3.61 | 4.22 | 3 |

Thêm: ink-muted / surface 4.85 (light), 6.51 (dark); ink / surface 11.40 / 11.73; sea / surface 4.87 / 6.91. Tất cả cặp chữ đạt AA. Không dùng `--line` cho chữ. `--line` trên `--surface` chỉ 2.92 (light): viền cần đặt trên paper/card, không đặt trên surface khi viền là thông tin duy nhất.

Cầu nối shadcn (`app/globals.css`): `background=paper`, `foreground=ink`, `primary=stamp`, `secondary/muted/accent=surface`, `muted-foreground=ink-muted`, `destructive=danger`, `border/input=line`, `ring=sea`. Tên token Én và tên shadcn cùng tồn tại; component mới dùng tên shadcn (`bg-primary`) hoặc tên Én (`bg-stamp`).

## Typography

- Body: **Be Vietnam Pro** (400/500/600/700), subset `latin` + `vietnamese`.
- Display: **Fraunces** (biến thể variable), subset `latin` + `vietnamese`. Luôn roman, không italic ở heading.
- Nạp bằng `next/font/google` trong `app/[locale]/layout.tsx`, biến `--font-body`, `--font-display`.
- Thang: xs 12 / sm 14 / base 16 / lg 18 / xl 22 / 2xl 28 / 3xl 36 / 4xl 48 / 5xl 64 px (`--text-*`). Body line-height 1.6, heading 1.15. Độ rộng đoạn <= 68ch.
- Dấu tiếng Việt xếp chồng cao: không đặt line-height heading dưới 1.15.

## Spacing, radius

- Spacing thang 4 px (`--spacing: 0.25rem`): 4, 8, 12, 16, 24, 32, 48, 64, 96.
- Radius: `sm` 4, `md` 8, `lg` 14, `stamp` 2 (thẻ kiểu tem, kèm viền chấm).
- Bóng: gần như không dùng; ưu tiên viền 1px `--line` và nền giấy khác tông. Không glassmorphism.

## Motion

| Token | Giá trị |
|---|---|
| `--dur-fast` | 120ms (hover, focus) |
| `--dur-base` | 220ms (mở thẻ, chuyển trạng thái) |
| `--dur-slow` | 400ms (mascot, nét vẽ đường đi) |
| `--ease-out` | cubic-bezier(0.22, 1, 0.36, 1) |
| `--ease-in` | cubic-bezier(0.55, 0, 1, 0.45) |
| `--ease-in-out` | cubic-bezier(0.65, 0, 0.35, 1) |

Chỉ animate `transform` và `opacity`. Với `prefers-reduced-motion: reduce`, các `--dur-*` thu về 1ms và `globals.css` tắt animation/transition toàn cục. Component dùng `motion` bọc `MotionConfig reducedMotion="user"`. Focus ring hiện ngay, không animate.

## Animation

Khai báo trong `@theme inline` của `app/globals.css`, dùng qua class `animate-*`. Chỉ `transform`/`opacity` (ngoại lệ `ink-draw` dùng `stroke-dashoffset` trên SVG path, đặt `--path-length`).

| Class | Dùng cho | Reduced motion |
|---|---|---|
| `animate-blink` | con trỏ gõ, chỉ báo "đang nghe" | tắt (hiện đặc) |
| `animate-fade-in` / `animate-fade-out` | xuất hiện/biến mất thẻ, toast | thời lượng 1ms (đổi trạng thái tức thì) |
| `animate-shimmer` | skeleton, dòng tool đang chạy (quét `translateX` trên lớp phủ) | tắt |
| `animate-pulse-soft` | badge "đang chạy", mascot `thinking` | tắt |
| `animate-float` | mascot `idle`, mascot `sleeping` | tắt |
| `animate-stamp-in` | dấu tem khi lịch `valid`, badge trạng thái | thời lượng 1ms, hiện thẳng trạng thái cuối |
| `animate-ink-draw` | vẽ đường đi trên bản đồ, gạch chân | `stroke-dashoffset: 0` ngay (đã vẽ xong) |
| `animate-rise` | hero, thẻ gợi ý, chip chuyến mẫu xuất hiện lần lượt (`animation-delay` so le) | thời lượng 1ms |
| `animate-shake` | ô nhập sai passcode, lỗi gửi | tắt |

Cơ chế: các `--dur-*` thu về 1ms, các class lặp vô hạn bị `animation: none`, và khối `*` đặt `animation-duration: 1ms`. Tailwind chỉ phát keyframes của class `animate-*` thực sự được dùng, nên chưa class nào xuất hiện trong CSS build cho tới khi UI dùng chúng.

## Ba điều không làm

1. Không gradient tím/indigo, không glassmorphism (blur + nền trong suốt), không bóng đổ nhiều lớp.
2. Không copy kiểu "AI-powered", "thông minh", "trợ lý AI siêu việt" và không hero có số liệu bịa. Nói việc agent làm: lên lịch, tính giờ, kiểm lịch.
3. Không heading italic, không vẽ lại khung trình duyệt/điện thoại giả, không hard-code màu hay font ngoài token.
