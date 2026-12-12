# Én — mascot kit / Bộ nhận diện mascot Én

Én is a small swallow (chim én) wearing a *khăn rằn* scarf, flying along a dotted trip route.
*Én là chú chim én nhỏ quàng khăn rằn, bay dọc theo tuyến đường chấm chấm của chuyến đi.*

## 1. Why this design / Vì sao thiết kế thế này

| Choice / Lựa chọn | Reason / Lý do |
|---|---|
| Real swallow colours: blue back, rust throat, cream belly, forked tail | Reads as *én* at a glance / Nhìn là biết chim én |
| *Khăn rằn* checked scarf (jade) | Vietnam identity without clichés like a conical hat / Nét Việt Nam, tránh hình ảnh sáo mòn |
| Dotted route + pin in banners | Matches the product: a day-by-day itinerary / Khớp sản phẩm: lịch trình theo ngày |
| Flat vector, ≤ 6 colours, no outlines | Stays sharp at 16 px and 4 000 px / Rõ nét từ 16 px đến rất lớn |

## 2. Palette / Bảng màu

| Name | Hex | Use / Dùng cho |
|---|---|---|
| Chàm (indigo) | `#2B4BA0` | body / thân |
| Chàm đậm | `#1A2D68` | tail, far wing, shade / đuôi, cánh xa |
| Cam đất (rust) | `#E8572B` | throat, map pin / họng, ghim bản đồ |
| Kem (cream) | `#FFF2D8` | belly, bubbles / bụng, bong bóng thoại |
| Vàng mỏ (beak) | `#F8B934` | beak / mỏ |
| Ngọc (jade) | `#1FA58A` | scarf, route, "valid" badge / khăn, tuyến đường |
| Mực (ink) | `#101B3A` | eyes, text on light / mắt, chữ nền sáng |

## 3. Poses → app states / Tư thế → trạng thái app

| File | Pose | Use it when / Dùng khi | Loop |
|---|---|---|---|
| `en-fly.svg` | flying / bay | idle, `best_effort`, default | 0.8 s flap |
| `en-hello.svg` | waving + "Xin chào!" | empty chat, first screen / màn hình đầu | 4.8 s |
| `en-think.svg` | thought bubble | agent planning, tools running / đang lập kế hoạch | 1.2 s dots |
| `en-sleep.svg` | asleep, Z z z | Kaggle/llama-server off → replay mode / server tắt | 3 s breath |
| `en-happy.svg` | sparkles + check | `valid` itinerary / lịch trình hợp lệ | 0.75 s hover |
| `en-oops.svg` | sweat drop | `infeasible`, honest refusal / từ chối trung thực | 4 s |
| `en-static.svg` | no motion | logo, print, places that block animation | — |

Every animated file is a **single self-contained SVG** (CSS animation inside). It works in GitHub README via `<img>`, in browsers, and in Next.js via `<img>`.
It stops automatically when the viewer has *Reduce motion* turned on.
*Mỗi file là một SVG độc lập, tự chạy animation; tự tắt khi người xem bật "Giảm chuyển động".*

### Animation timing / Thông số chuyển động (`en-fly`)

| Part | Motion | Duration | Easing |
|---|---|---|---|
| Wings (2, far one lags 70 ms) | rotate +30° ↔ −24° about the shoulder | 0.8 s | ease-in-out |
| Body | up 12 px + tilt −2.5° (peaks just after wings go down) | 0.8 s | ease-in-out |
| Tail | rotate +5° ↔ −7° (offset 200 ms) | 0.8 s | ease-in-out |
| Scarf end | rotate +9° ↔ −6° + skew (offset 100 ms) | 0.8 s | ease-in-out |
| Eyes | blink (scaleY 1 → .08 → 1) | every 4 s | — |
| Speed lines | slide left + fade | 0.8 s | linear |

Rule of thumb: *the body follows the wings, the tail and scarf follow the body* (overlapping action). Change the numbers in `tools/mascot/poses.py → anim_css()`.

## 4. Add to the README / Thêm vào README

```html
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)"  srcset="assets/mascot/banner-dark-en.svg">
    <img alt="Én — Vietnam trip-planning agent" src="assets/mascot/banner-light-en.svg" width="100%">
  </picture>
</p>
```

Use `banner-*-vi.svg` in `README.vi.md`. GitHub shows `<picture>` correctly in light and dark mode.

Other places / Chỗ khác:
- **Social preview**: Settings → General → *Social preview* → upload `social-preview.png` (1280×640).
- **Avatar / org logo**: `avatar-512.png`.
- **Favicon (Next.js 16)**: copy `favicon.ico` to `app/favicon.ico`, `favicon.svg` to `app/icon.svg`, `favicon-180.png` to `app/apple-icon.png`.
- **GIF fallback** (Slack, Notion, npm, places that block SVG animation): `assets/mascot/gif/`.

## 5. Use in the Next.js app / Dùng trong app

1. Copy `assets/mascot/en-*.svg` → `public/mascot/`
2. Copy `components/en-mascot/` → your `components/` and import the CSS once in the root layout.
3. Use it:

```tsx
import { EnMascot, poseFor } from "@/components/en-mascot/EnMascot";

<EnMascot pose={poseFor({ loading, offline, status })} size={140} locale="vi" enter key={pose} />
```

`poseFor()` is the single place that maps app state → pose (see table in §3). Pass `decorative` when the text next to it already says the same thing.

## 6. Rules / Quy tắc

- Min size: 24 px for the full bird, use `favicon.svg` below that. *Tối thiểu 24 px; nhỏ hơn dùng favicon.*
- Clear space: at least the width of the eye (≈ 1/8 of the mascot width) on all sides.
- Keep the colours; don't recolour the scarf or flip the bird to face left (it faces its destination → right).
- One animated Én per screen. Don't loop the `oops` or `sleep` pose as decoration.
- Not a photo of a real person; no third-party characters/logos used. *Mascot tự thiết kế, không dùng nhân vật/logo bên thứ ba.*

## 7. Regenerate / Tạo lại

`tools/mascot/` holds the generator (Python 3, `fonttools`, `rsvg-convert`, ImageMagick; Playwright + Chromium for GIFs). Edit colours in `bird.py → PAL`, shapes in `bird.py`, motion in `poses.py`, then:

```bash
cd tools/mascot && EN_OUT=../.. python3 build.py        # SVG + PNG + favicon
EN_OUT=../.. bash gifs.sh                                # optional GIFs
```
