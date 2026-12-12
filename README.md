# Én: vn-trip-agent

Trợ lý lịch trình du lịch Việt Nam (README đầy đủ sẽ bổ sung ở Task 8.2).

## Lighthouse

Đo ngày 2026-12-12, device = mobile (mặc định Lighthouse, throttling mô phỏng), bản production chạy local (`pnpm build && pnpm start`), Chromium headless. Lệnh:

```bash
npx lighthouse http://localhost:3000/<path> --form-factor=mobile --chrome-flags="--headless=new" --only-categories=performance,accessibility
```

| Trang           | Performance (3 lần chạy) | Accessibility |
| --------------- | ------------------------ | ------------- |
| `/vi`           | 92, 88, 88               | 100           |
| `/en/trip/<id>` | 92, 89, 95               | 100           |
| `/vi/runs`      | 100, 100, 100            | 100           |

Số đo với map mount trễ 1,5 s (`DayTabs`); biên Performance của `/vi` mỏng (88-92 so với mục tiêu 85).

Mục tiêu: Performance ≥ 85, Accessibility ≥ 95.
