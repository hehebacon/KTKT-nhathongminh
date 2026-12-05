# Nhà Thông Minh

Website điều khiển nhà thông minh dùng Cloudflare Pages Functions, D1 và Workers AI.

## Chạy thử trên localhost

Yêu cầu Node.js LTS và npm.

```bash
npm install --global wrangler
wrangler login
```

Tạo file `.dev.vars` ở thư mục gốc (không commit file này):

```dotenv
CONTROL_TOKEN=thay-bang-chuoi-bi-mat
DEVICE_TOKEN=thay-bang-token-thiet-bi
```

Chạy local:

```bash
wrangler pages dev . --ip 127.0.0.1 --port 8788
```

Mở http://127.0.0.1:8788. Để thử trên điện thoại cùng Wi-Fi, có thể dùng `--ip 0.0.0.0`, nhưng chỉ dùng trong mạng tin cậy và không mở cổng router ra Internet.

Lưu ý: Dự án cần D1 binding tên `DB`, Workers AI binding tên `AI`, schema D1 phù hợp và secrets. Chạy giao diện local không có nghĩa dữ liệu cảm biến thật sẽ tự xuất hiện. Không đưa token vào GitHub hoặc hội thoại.

## Hẹn giờ quạt và đèn

- AI Quản Gia hiểu yêu cầu tự nhiên như “tắt đèn sau 15 phút”, “bật quạt lúc 6 giờ sáng mai” hoặc “lặp lại mỗi ngày”.
- Trang **Hẹn giờ** cho phép tạo và hủy lịch bằng biểu mẫu dễ dùng.
- Lịch được lưu trong D1; một Cloudflare Worker riêng chạy Cron mỗi phút để đưa lệnh đến hàng đợi ESP32.
- Chỉ hỗ trợ quạt và đèn. Thời điểm phải nằm trong 30 ngày tới; lịch lặp hiện hỗ trợ hằng ngày.
- Khi tới giờ, Cron chỉ xác nhận đã đưa lệnh vào hàng đợi. Cần ESP32 lấy lệnh và có phản hồi phần cứng riêng mới xác nhận thiết bị thực sự hoạt động.

### Cập nhật cơ sở dữ liệu

Sau khi kéo mã nguồn mới, áp dụng migration trên D1 production:

```bash
wrangler d1 migrations apply nha-thong-minh-db --remote
```

### Triển khai bộ lập lịch Cron

Bộ lập lịch là Worker riêng (Cloudflare Pages Functions không tự chạy Cron Trigger). Triển khai từ thư mục gốc của repo:

```bash
wrangler deploy --config scheduler/wrangler.toml
```

Sau khi deploy, mở Cloudflare Dashboard → Workers & Pages → `nha-thong-minh-scheduler` → Triggers để kiểm tra Cron Trigger `* * * * *`. Worker dùng cùng D1 database ID với website.

## Cloudflare Pages

Deploy thư mục gốc. Cấu hình D1 binding `DB`, Workers AI binding `AI`, secrets `CONTROL_TOKEN` và `DEVICE_TOKEN` trong Cloudflare.

## Hỗ trợ người lớn tuổi và an toàn

Giao diện luôn dùng cỡ chữ và vùng chạm lớn, AI đọc câu trả lời bằng giọng nói nếu trình duyệt hỗ trợ. AI không chẩn đoán bệnh, không tự gọi người thân/cấp cứu và không điều khiển khóa cửa, van gas hoặc thiết bị nguy hiểm.
