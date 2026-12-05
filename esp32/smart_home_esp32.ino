/*
  Smart Home ESP32 DevKit V1 - Cloudflare Pages bridge
  Libraries: ArduinoJson (Benoit Blanchon)
  Copy secrets.example.h to secrets.h and fill in local credentials.
  This starter firmware uses MOCK_MODE for API testing and only logs commands.
  It does NOT drive relays, locks, valves, fans, or mains-powered devices.
*/
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include "secrets.h"

static const char* TELEMETRY_PATH = "/api/telemetry";
static const char* COMMAND_PATH = "/api/command";
static const unsigned long TELEMETRY_INTERVAL_MS = 10000;
static const unsigned long COMMAND_INTERVAL_MS = 3000;
static const bool MOCK_MODE = true; // Set false only after implementing and testing readSensors().

unsigned long lastTelemetry = 0;
unsigned long lastCommandPoll = 0;

struct SensorData {
  int gas;
  int light;
  int motion;
  float humidity;
  int identity;
  float temperature;
};

// Replace this function only after confirming the exact sensor models and safe pin assignments.
// Values below are test data so you can verify ESP32 -> Cloudflare -> Dashboard first.
SensorData readSensors() {
  SensorData d{};
  if (MOCK_MODE) {
    d.gas = 0;
    d.light = 65;
    d.motion = 0;
    d.humidity = 58.0;
    d.identity = 1;
    d.temperature = 27.0;
    return d;
  }

  // TODO: Read the real sensors here.
  // Keep values in the API contract:
  // gas/motion/identity: 0 or 1
  // light: 0..100
  // humidity: 0..100
  // temperature: degrees Celsius
  d.gas = 0;
  d.light = 0;
  d.motion = 0;
  d.humidity = 0;
  d.identity = 0;
  d.temperature = 0;
  return d;
}

bool connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) return true;
  Serial.printf("Connecting to Wi-Fi: %s\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < 20000) {
    delay(400);
    Serial.print(".");
  }
  Serial.println();
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("Wi-Fi connected. IP: ");
    Serial.println(WiFi.localIP());
    return true;
  }
  Serial.println("Wi-Fi connection failed.");
  return false;
}

bool postTelemetry() {
  if (!connectWiFi()) return false;

  SensorData d = readSensors();
  WiFiClientSecure client;
  client.setCACert(CLOUDFLARE_ROOT_CA);

  HTTPClient http;
  String url = String(API_BASE_URL) + TELEMETRY_PATH;
  if (!http.begin(client, url)) {
    Serial.println("Cannot start HTTPS telemetry request.");
    return false;
  }

  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);

  JsonDocument body;
  body["gas"] = d.gas;
  body["light"] = d.light;
  body["motion"] = d.motion;
  body["humidity"] = d.humidity;
  body["identity"] = d.identity;
  body["temperature"] = d.temperature;
  String payload;
  serializeJson(body, payload);

  int status = http.POST(payload);
  String response = http.getString();
  Serial.printf("POST telemetry -> HTTP %d\n", status);
  if (response.length()) Serial.println(response);
  http.end();
  return status >= 200 && status < 300;
}

void pollCommands() {
  if (!connectWiFi()) return;

  WiFiClientSecure client;
  client.setCACert(CLOUDFLARE_ROOT_CA);

  HTTPClient http;
  String url = String(API_BASE_URL) + COMMAND_PATH;
  if (!http.begin(client, url)) {
    Serial.println("Cannot start HTTPS command request.");
    return;
  }
  http.addHeader("Authorization", String("Bearer ") + DEVICE_TOKEN);
  int status = http.GET();

  if (status == HTTP_CODE_OK) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, http.getString());
    if (err) {
      Serial.printf("Command JSON error: %s\n", err.c_str());
    } else {
      JsonArray commands = doc["commands"].as<JsonArray>();
      for (JsonObject command : commands) {
        const char* device = command["device"] | "unknown";
        int state = command["state"] | 0;
        long id = command["id"] | 0;
        Serial.printf("Received command #%ld: %s = %s (LOG ONLY)\n",
                      id, device, state ? "ON/OPEN" : "OFF/CLOSE");
        // Intentionally no actuator output here. Add a hardware-specific,
        // fail-safe handler only after the low-voltage circuit is reviewed.
      }
    }
  } else {
    Serial.printf("GET commands -> HTTP %d\n", status);
    if (status > 0) Serial.println(http.getString());
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("\n=== Smart Home ESP32 starting ===");
  Serial.println(MOCK_MODE ? "Telemetry mode: MOCK DATA" : "Telemetry mode: REAL SENSORS");
  connectWiFi();
}

void loop() {
  const unsigned long now = millis();
  if (now - lastTelemetry >= TELEMETRY_INTERVAL_MS) {
    lastTelemetry = now;
    postTelemetry();
  }
  if (now - lastCommandPoll >= COMMAND_INTERVAL_MS) {
    lastCommandPoll = now;
    pollCommands();
  }
  delay(20);
}
