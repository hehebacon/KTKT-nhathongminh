# ESP32 DevKit V1 ↔ Cloudflare Pages

## Data flow

- ESP32 → `POST /api/telemetry` every 10 seconds.
- Dashboard → `GET /api/telemetry` every 5 seconds.
- Dashboard → `POST /api/command` when a control is pressed.
- ESP32 → `GET /api/command` every 3 seconds.

## First test (no sensors or actuators required)

1. Install Arduino IDE and the ESP32 board package.
2. Install the **ArduinoJson** library (Benoit Blanchon).
3. Copy `secrets.example.h` to `secrets.h`.
4. Fill in Wi-Fi name/password, your Cloudflare Pages base URL, DEVICE_TOKEN, and the root CA PEM for the deployed domain.
5. Open `smart_home_esp32.ino`, select the ESP32 Dev Module / ESP32 DevKit V1 board and the correct serial port, then upload.
6. Open Serial Monitor at 115200 baud.
7. Confirm that POST telemetry returns HTTP 200. The dashboard should show the mock values.

## Security and hardware notes

- Keep `secrets.h` local. It is ignored by Git.
- In Cloudflare Pages → Settings → Variables and Secrets, configure `DEVICE_TOKEN` and `CONTROL_TOKEN`; the device token must match the local firmware value.
- The firmware validates HTTPS with a root CA. Do not replace this with `setInsecure()` for a device using bearer tokens.
- `MOCK_MODE` is true initially. Do not switch it off until the exact sensor models and pin assignments are known and `readSensors()` is implemented.
- Command polling currently logs commands only. It does not energize relays or operate a door lock, gas valve, pump, or mains appliance. Hardware control needs separately reviewed low-voltage interfaces, fail-safe behavior, and manual override.
- The current API marks commands as sent when polled; for a robust installation, add acknowledgement/retry semantics before relying on remote control.

## API payload

```json
{
  "gas": 0,
  "light": 65,
  "motion": 0,
  "humidity": 58.0,
  "identity": 1,
  "temperature": 27.0
}
```

See `../CLOUDFLARE_SETUP.md` for the Cloudflare D1 and Pages setup.
