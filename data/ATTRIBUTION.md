# Nguồn dữ liệu và giấy phép

Mọi file `data/*.json` được sinh bằng `pnpm bake` từ `data/curated/*.yaml` và các nguồn dưới đây. Các nguồn mở chỉ được gọi trong `scripts/bake/*` (không bao giờ lúc runtime), tối đa 1 req/s (MediaWiki ≤ 200 req/phút), User-Agent `en-trip-agent-bake/0.1 (+https://github.com/ChrisLee1901/vn-trip-agent)`, có cache trong `scripts/bake/.cache/`.

## Dữ liệu mở

| Nguồn                                                                                                                 | Dùng cho                                                                                                                                                                                                                                                                                         | Giấy phép                                                       |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) © OpenStreetMap contributors                                 | Toạ độ điểm đến (Nominatim; Huế, Nha Trang, Đà Lạt ghi tay theo mốc trung tâm trên OSM), ứng viên POI (`data/curated/pois/*.raw.json`, Overpass mirror `ovp.dresel.systems/api-as`), toạ độ POI (raw hoặc Nominatim lookup theo `osm` ref), tag `opening_hours` dùng làm giờ mở cửa ở một số POI | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)      |
| [Wikidata](https://www.wikidata.org/)                                                                                 | Toạ độ P625 (khi POI không có ref OSM, và để đối chiếu), sitelink Wikivoyage                                                                                                                                                                                                                     | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)   |
| [Wikivoyage](https://en.wikivoyage.org/) (tiếng Anh)                                                                  | `wikivoyageUrl`; giá và giờ của một số POI (listing của trang điểm đến)                                                                                                                                                                                                                          | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| [Open-Meteo](https://open-meteo.com/) Historical Weather API (dữ liệu tái phân tích ERA5 của Copernicus/ECMWF)        | `data/climate.json`: trung bình tháng 2016–2025; `rainProb` = % ngày mưa ≥ 3 mm (ngưỡng nâng từ 1 mm vì ERA5 thừa ngày mưa phùn)                                                                                                                                                                 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)       |
| [OSRM](https://project-osrm.org/) demo server `router.project-osrm.org` (dữ liệu OSM)                                 | Khoảng cách và thời gian lái xe giữa các điểm đến trong `data/travel.json`                                                                                                                                                                                                                       | Phần mềm BSD-2-Clause; dữ liệu đường ODbL 1.0                   |
| [Wikimedia Commons](https://commons.wikimedia.org/) (tìm file qua ảnh đại diện Wikipedia tiếng Anh hoặc Wikidata P18) | `data/images.json`: ảnh **hotlink** (không lưu trong repo), mỗi ảnh ghi tác giả, giấy phép và `sourceUrl` trang file                                                                                                                                                                             | Theo từng file (CC BY, CC BY-SA, CC0, public domain…)           |
| [fawazahmed0/exchange-api](https://github.com/fawazahmed0/exchange-api)                                               | `data/fx-fallback.json`: snapshot tỷ giá USD ngày 2026-12-08, chỉ dùng khi `open.er-api.com` lỗi                                                                                                                                                                                                 | CC0 1.0                                                         |

Overture Maps chưa được dùng (ứng viên POI lấy từ Overpass mirror).

## Dữ kiện giá vé và giờ mở cửa

Giá vé và giờ mở cửa là dữ kiện (fact), được trích từ trang ghi trong `provenance.url` của từng POI, kiểm tra tháng 2026-12. Văn bản của các trang này thuộc bản quyền nhà xuất bản; repo chỉ lưu con số và URL. POI có số liệu ước lượng được đánh dấu `# estimated: <căn cứ>` kèm `estimatedHours: true` / `estimatedPrice: true` trong `data/curated/pois/<destId>.yaml` (sang JSON thành `Poi.estimated {hours, price}`): con số lấy từ điểm/quán tương đương (cùng loại, cùng vùng) hoặc theo chuẩn của loại điểm, không phải số chính thức của chính POI đó. Khi đó `provenance.url` là trang tham khảo tốt nhất đã đọc. Dòng `# verified: <báo, ngày>` = con số đã đối chiếu với bài báo hoặc cổng du lịch tỉnh (đã đọc toàn trang) ghi chính giá/giờ của POI đó; phần còn lại vẫn ước lượng thì có thêm dòng `# estimated:`.

- vietnamtourism.com, junglebosstours.com, goodmorning-hoian.com, mia.vn, sunparadiseland.com, vietnambooking.com, vietnamairlines.com, guide.michelin.com, vinwonders.com, localvietnam.com, momo.vn, wanderlog.com
- Báo Văn Hóa (baovanhoa.vn), Tiền Phong (tienphong.vn), Giáo dục Việt Nam (giaoduc.net.vn), VTC News (vtcnews.vn), Báo Lâm Đồng (baolamdong.vn), VietNamNet (vietnamnet.vn), Tuổi Trẻ (tuoitre.vn)
- Sở Du lịch Ninh Bình (dulichninhbinh.com.vn), Trung tâm Bảo tồn Di tích Cố đô Huế (bthcm.hue.gov.vn), Trung tâm Quản lý Bảo tồn Di sản Văn hóa Hội An (hoianheritage.danang.gov.vn), cổng du lịch Đà Nẵng (danangfantasticity.com)
- Trang chính thức Dinh Độc Lập (dinhdoclap.gov.vn)

## Ngày lễ

`data/curated/holidays.yaml`: Bộ luật Lao động 2019 Điều 112 (bản phổ biến pháp luật pbgdpl.cantho.gov.vn), Nghị quyết 28/2026/QH16 (24/11), luật sửa đổi Bộ luật Lao động hiệu lực 01/3/2027 (27/7), các thông báo lịch nghỉ của Bộ Nội vụ và Văn phòng Chính phủ (đưa tin qua hatinh.gov.vn, moj.gov.vn, vneconomy.vn, vtcnews.vn, vietnamplus.vn, cafef.vn). URL nguồn ghi cạnh từng dòng. Các kỳ nghỉ 2027 chưa có thông báo chính thức (1/1, Giỗ Tổ, 30/4–1/5) ghi tạm theo ngày luật định và nghỉ bù, đánh dấu `# provisional:` kèm `provisional: true` (sang JSON thành `Holiday.provisional`). Chưa có dữ liệu 2028: spec ghi 2026–2028, nhưng chủ dự án quyết định bỏ 2028 cho tới khi Bộ Nội vụ công bố lịch nghỉ (kể cả Tết 2028, mùng 1 = 26/01/2028). Runtime đọc `lastHolidayYear` (hiện 2027) để nhận ra chuyến đi ngoài vùng có dữ liệu.

## Ước tính của dự án

- `data/curated/travel.yaml`: hệ số thời gian và giá theo km cho xe khách, xe giường nằm, ô tô, tàu, máy bay là **ước tính tròn số** của dự án, chưa đối chiếu nhà xe, DSVN hay hãng bay. Giá thật chỉ đặt link sang vexere và dsvn.
- `durationMin`, `indoor`, `closedTet` của POI là đánh giá của người tuyển.

## Font

`assets/fonts/BeVietnamPro-SemiBold.ttf`: Be Vietnam Pro (The Be Vietnam Pro Project Authors), SIL Open Font License 1.1, bản quyền kèm theo ở `assets/fonts/BeVietnamPro-OFL.txt`. Chỉ dùng để vẽ ảnh OG của trang chia sẻ, đóng gói sẵn để runtime không tải font từ máy chủ ngoài.

## Web digest

Nội dung trong `data/web-digests` là quote ngắn (tối đa 300 ký tự) trích từ `vietnam.travel`, Wikivoyage, `vnexpress.net`, `tuoitre.vn`, `lonelyplanet.com`, kèm link về bài gốc; bản quyền thuộc chủ từng trang. Quote từ Wikivoyage (`en.`/`vi.wikivoyage.org`) dùng theo giấy phép CC BY-SA 4.0, tác giả là những người đóng góp Wikivoyage. Tìm kiếm và trích xuất bởi Tavily. Rà soát ToS và quyết định giữ domain: `docs/adr/0002-web-digest.md`.
