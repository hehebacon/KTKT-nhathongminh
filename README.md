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

## Chế độ hỗ trợ người lớn tuổi

Trong cửa sổ AI, bật **Chế độ dễ dùng** để tăng cỡ chữ, tăng khoảng cách, làm nút dễ chạm và giảm tốc độ giọng đọc. Có thể nhờ AI bật/tắt chế độ bằng lời nói hoặc tin nhắn. AI ưu tiên hướng dẫn ngắn, từng bước, từ ngữ đơn giản.

Đây là hỗ trợ sử dụng giao diện, không phải dịch vụ y tế hay hệ thống gọi cấp cứu. AI không tự gọi người thân/cấp cứu và không điều khiển khóa cửa, van gas hoặc thiết bị nguy hiểm.

## Cloudflare Pages

Deploy thư mục gốc. Cấu hình D1 binding `DB`, Workers AI binding `AI`, secrets `CONTROL_TOKEN` và `DEVICE_TOKEN` trong Cloudflare.
