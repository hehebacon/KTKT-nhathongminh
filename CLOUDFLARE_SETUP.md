# Cloudflare setup – Nhà Thông Minh

Website hiện dùng Cloudflare Pages Functions + D1. Dashboard đọc dữ liệu tại `GET /api/telemetry`; ESP32 gửi dữ liệu bằng `POST /api/telemetry`. Lệnh điều khiển được website xếp hàng tại `POST /api/command`, ESP32 lấy lệnh bằng `GET /api/command`.

## 1. Tạo D1 Database

Trong Cloudflare Dashboard → **Workers & Pages → D1 SQL Database**:
1. Tạo database tên `nha-thong-minh-db`.
2. Mở tab Console và chạy toàn bộ nội dung `schema.sql`.
3. Sao chép Database ID, thay `REPLACE_WITH_YOUR_D1_DATABASE_ID` trong `wrangler.toml`.

## 2. Cấu hình Pages

Tạo Cloudflare Pages project kết nối GitHub repository `hehebacon/KTKT-nhathongminh`.
- Framework preset: **None**
- Build command: để trống
- Build output directory: `/` (root)
- Root directory: `/`

Trong Pages → Settings → Variables and Secrets, thêm hai secret:
- `DEVICE_TOKEN`: chuỗi bí mật dài, dùng riêng cho ESP32.
- `CONTROL_TOKEN`: chuỗi bí mật dài khác, dùng khi thao tác điều khiển trên Dashboard.

D1 binding phải có tên chính xác `DB`. Có thể khai báo theo `wrangler.toml` hoặc vào Pages → Settings → Functions → D1 database bindings và gắn database với variable name `DB`.

Sau khi deploy, mở website và kiểm tra `/api/telemetry`. Nếu chưa gửi dữ liệu, API trả về `online: false` hoặc `latest: null`.

## 3. Giao thức dữ liệu ESP32

ESP32 gửi HTTP POST đến `https://TEN-MIEN-CLOUDFLARE/api/telemetry`:
- Header: `Authorization: Bearer DEVICE_TOKEN`
- Header: `Content-Type: application/json`
- Body mẫu:

```json
{
  "gas": 0,
  "light": 72,
  "motion": 1,
  "humidity": 64.5,
  "identity": 1,
  "temperature": 26.4
}
```

Quy ước: `gas=1` là cảnh báo gas; `motion=1` là có chuyển động; `identity=1` là ID hợp lệ. `light` có thể là phần trăm 0–100 hoặc boolean; `humidity` và `temperature` là số.

## 4. Lệnh điều khiển

Website cần nhập `CONTROL_TOKEN` bằng nút **Thiết lập mã điều khiển**. ESP32 lấy lệnh bằng:
- `GET /api/command`
- Header: `Authorization: Bearer DEVICE_TOKEN`

API trả về danh sách lệnh gồm `id`, `device`, `state` (1 bật/mở, 0 tắt/đóng). Firmware ESP32 cần kiểm tra lệnh hợp lệ và áp dụng các giới hạn an toàn độc lập trước khi điều khiển phần cứng.

## Lưu ý an toàn

- Không commit token thật vào GitHub.
- Không đưa `DEVICE_TOKEN` vào mã JavaScript của website.
- Dashboard điều khiển chỉ nên sử dụng trong môi trường được bảo vệ; bật Cloudflare Access cho website nếu triển khai ngoài mạng thử nghiệm.
- Không dùng lệnh website làm cơ chế an toàn duy nhất cho van gas hoặc khóa cửa. Thiết bị phải có fail-safe cục bộ.
