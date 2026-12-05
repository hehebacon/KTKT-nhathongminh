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


## 5. AI Chat with Cloudflare Workers AI

The website includes a Smart Home Agent backed by `POST /api/chat` and Cloudflare Workers AI function calling. The agent can autonomously choose and chain read-only tools over multiple reasoning rounds (up to 4 rounds / 6 tool calls per user turn):
- `get_home_status()`: read the latest telemetry, data freshness, and recent commands.
- `get_sensor_history(limit)`: inspect recent sensor readings for trends (up to 20 rows).
- `get_command_status()`: inspect queued/recent commands.
- `set_device(device, state)`: switch only the demo fan or light. The backend can auto-queue these low-risk actions when `AUTO_CONTROL_ENABLED` is true and the model determines the user intent is clear. Ambiguous requests should be clarified. Other devices remain excluded.

The agent distinguishes sensor readings from device feedback. The current schema does not receive confirmed relay/device state, so a queued or ESP32-fetched command must never be described as proof that a physical device changed state. Read-only tools can run automatically; write actions always stop for user confirmation.

AI chat uses the existing `CONTROL_TOKEN` authentication. The token stays in the browser session and is sent to the same-origin Pages Function; it is never sent to the model. Do not paste secrets into chat.

### Enable the Workers AI binding

1. Open Cloudflare Dashboard → **Workers & Pages** → your Pages project.
2. Open **Settings** → **Bindings** for the Production environment.
3. Select **Add** → **Workers AI**.
4. Set the variable name to exactly `AI`.
5. Save and redeploy the Pages project.

The endpoint returns `WORKERS_AI_NOT_CONFIGURED` until this binding is active. Workers AI inference may incur usage charges; check your account's current limits and pricing.

### AI safety boundary

The AI write-tool allowlist deliberately includes only fan and light for this demo. It cannot operate doors/locks, gas valves, pumps, heaters, high-power appliances, or arbitrary GPIO. The backend independently validates the device and state. Fan/light can be auto-queued under the explicit `AUTO_CONTROL_ENABLED` policy; keep the allowlist narrow. Commands are queued, not proof of physical actuation. Read tools are limited to fixed, parameterized SELECT queries. This is a prototype, not a safety-rated home-control system.
