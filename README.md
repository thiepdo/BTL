# Smart Home IoT

Frontend dashboard vanilla JavaScript, backend Python Flask REST API, MySQL và MQTT cho firmware ESP8266 trong `firmware/iot1/iot1.ino`. Dashboard hiển thị bốn biểu đồ, bốn số đo gần nhất và bốn đèn điều khiển. Nhiệt độ/độ ẩm lấy từ DHT11, ánh sáng từ LDR; độ ẩm đất được mô phỏng ngẫu nhiên ở backend.

## Luồng hoạt động

```text
ESP8266 DHT11 + LDR -- MQTT sensor/data --> Backend (+ simulated soil moisture) -- MySQL
Dashboard -- HTTP REST --> Backend -- MQTT device/control --> ESP8266
ESP8266 -- MQTT device/status --> Backend -- MySQL
```

Các topic được dùng đúng theo firmware:

- `sensor/data`: ESP8266 gửi `{ "temperature": 25.1, "humidity": 60.0, "light": 700 }` mỗi 3 giây; backend tạo độ ẩm đất ngẫu nhiên và lưu cùng ba số đo thật.
- `device/control`: `1_ON`…`4_ON`, `1_OFF`…`4_OFF`, `ALL_ON`, `ALL_OFF`.
- `device/status`: JSON phản hồi trạng thái LED.

## Cài đặt

Yêu cầu Python 3.10+, MySQL 8+ và MQTT broker mà cả ESP8266 lẫn máy chạy backend cùng truy cập được.

1. Tạo database và bảng:

   ```sh
   mysql -u root -p < database/schema.sql
   ```

2. Sao chép `.env.example` thành `.env`. Điền thông tin MySQL và thông tin broker MQTT trùng với firmware. Không đưa `.env` hoặc mật khẩu vào frontend hay kho mã nguồn.

   ```env
   PORT=3000
   FRONTEND_ORIGIN=http://localhost:5500
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=mat_khau_mysql
   DB_NAME=smart_home_iot
   DB_TIME_ZONE=+07:00
   MQTT_HOST=DIA_CHI_BROKER
   MQTT_PORT=2005
   MQTT_USERNAME=ten_tai_khoan_mqtt
   MQTT_PASSWORD=mat_khau_mqtt
   ```

3. Cài Python 3.10+; tạo môi trường ảo, cài thư viện và chạy backend:

   ```sh
   python -m venv .venv
   # Windows PowerShell:
   .venv\Scripts\Activate.ps1
   # macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   python app.py
   ```

4. Mở frontend qua Live Server tại `http://localhost:5500` (hoặc một static web server khác). Mặc định frontend gọi API ở `http://localhost:3000/api`; sửa `API_BASE` ở đầu `app.js` nếu backend ở máy/port khác.

5. Kiểm tra `http://localhost:3000/api/health`. Dashboard hiện ESP8266 online khi backend nhận được mẫu cảm biến trong 15 giây gần nhất; MQTT hiển thị theo kết nối backend tới broker.

## API docs

- Đặc tả OpenAPI 3.0 đầy đủ: [`openapi.yaml`](openapi.yaml).
- Dashboard ở `http://localhost:5500` hiển thị dữ liệu và trạng thái; bật/tắt đèn không cần mật khẩu. Mở **`http://localhost:3000/api/console`** để xem bảng điều khiển gộp.
- Mở **`http://localhost:3000/api/docs`** để dùng Swagger UI kiểm thử API. Mở một endpoint, chọn **Try it out**, nhập tham số/body nếu cần, rồi bấm **Execute**. `POST /api/devices/{device_id}` sẽ gửi lệnh thật tới đèn khi MQTT đang kết nối.
- `http://localhost:3000/api/openapi.yaml` trả đặc tả OpenAPI thô.
- Có thể import `openapi.yaml` vào Swagger UI hoặc Postman để duyệt tài liệu và tạo request.
- Dashboard và các API điều khiển đều công khai, không yêu cầu đăng nhập hoặc mật khẩu. CORS vẫn được giới hạn theo `FRONTEND_ORIGIN` và các origin localhost mặc định.

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| GET | `/api` | Thông tin và danh sách endpoint |
| GET | `/api/docs` | Swagger UI để gọi thử các API |
| GET | `/api/console` | Bảng điều khiển tổng hợp cơ bản |
| GET | `/api/openapi.yaml` | Tải OpenAPI YAML |
| GET | `/api/health` | Kiểm tra MySQL, MQTT và độ mới của mẫu cảm biến |
| GET | `/api/sensors/latest` | Mẫu mới nhất `{ temp, hum, light, soil, time }` |
| GET | `/api/sensors?page=1&limit=50` | Lịch sử cảm biến dạng dòng bảng (công khai) |
| GET | `/api/history?page=1&limit=50` | Lịch sử điều khiển LED (công khai) |
| GET | `/api/devices` | Trạng thái LED1–LED4 |
| POST | `/api/devices/{device_id}` | Gửi lệnh bật/tắt không cần mật khẩu |

Danh sách cảm biến và lịch sử dùng phân trang `page` (bắt đầu từ 1) và `limit` (mặc định 50, tối đa 100). Lệnh điều khiển trả `202 PENDING` khi backend chấp nhận gửi lệnh MQTT; trạng thái thực tế được cập nhật sau phản hồi từ thiết bị trên topic `device/status`. Chi tiết schema, ví dụ thành công/lỗi và mã HTTP nằm trong `openapi.yaml`.

Mỗi mẫu MQTT lưu nhiệt độ, độ ẩm và ánh sáng nhận từ cảm biến, cùng độ ẩm đất mô phỏng (0–100%), vào `data_sensor`. Khi nhận `device/status`, backend cập nhật `device.status` và thêm một dòng `history`. Schema khởi tạo bốn LED và một gateway ESP8266. Bốn LED nối lần lượt vào chân D1, D2, D5, D6; DHT11 dùng D4 và LDR dùng A0.

## Cấu hình firmware

Địa chỉ Wi-Fi, broker, port, username và password cần khớp với cấu hình mạng thực tế. Thay các giá trị mẫu trong firmware và `.env` trước khi chạy. Không kết nối MQTT trực tiếp từ trình duyệt vì sẽ làm lộ thông tin xác thực.
