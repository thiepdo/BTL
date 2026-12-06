#include <ESP8266WiFi.h>
#include <PubSubClient.h>
#include "DHT.h"

// Replace these values with the Wi-Fi and MQTT settings for your network.
const char* ssid        = "1";
const char* password    = "12345678";
const char* mqtt_server = "192.168.113.118";
const int   mqtt_port   = 1883;
const char* mqtt_user   = "thiep";
const char* mqtt_pass   = "B23DCCN787";

// ESP8266 NodeMCU pins: D1=GPIO5, D2=GPIO4, D5=GPIO14, D6=GPIO12.
const uint8_t LED_PINS[] = { D1, D2, D5, D6 };
const uint8_t LED_COUNT = sizeof(LED_PINS) / sizeof(LED_PINS[0]);
#define DHTPIN D4
#define DHTTYPE DHT11
#define LDRPIN A0

DHT dht(DHTPIN, DHTTYPE);
WiFiClient espClient;
PubSubClient client(espClient);
unsigned long lastHeartbeat = 0;

void publishStatus(uint8_t deviceId, bool on) {
  char payload[80];
  snprintf(payload, sizeof(payload),
           "{\"deviceId\":%u,\"status\":\"SUCCESS\",\"state\":\"%s\"}",
           deviceId, on ? "ON" : "OFF");
  client.publish("device/status", payload);
}

void setLed(uint8_t deviceId, bool on) {
  if (deviceId < 1 || deviceId > LED_COUNT) return;
  digitalWrite(LED_PINS[deviceId - 1], on ? HIGH : LOW);
  publishStatus(deviceId, on);
}

void callback(char* topic, byte* payload, unsigned int length) {
  if (String(topic) != "device/control" || length == 0 || length > 24) return;

  String message;
  for (unsigned int i = 0; i < length; i++) message += static_cast<char>(payload[i]);
  Serial.printf("MQTT command: %s\n", message.c_str());

  if (message == "ALL_ON" || message == "ALL_OFF") {
    const bool on = message == "ALL_ON";
    for (uint8_t id = 1; id <= LED_COUNT; id++) setLed(id, on);
    return;
  }

  const int separator = message.indexOf('_');
  if (separator < 1) return;
  const int deviceId = message.substring(0, separator).toInt();
  const String state = message.substring(separator + 1);
  if (deviceId < 1 || deviceId > LED_COUNT) return;
  if (state == "ON") setLed(static_cast<uint8_t>(deviceId), true);
  else if (state == "OFF") setLed(static_cast<uint8_t>(deviceId), false);
}

void reconnect() {
  while (!client.connected()) {
    Serial.print("Connecting to MQTT...");
    const String clientId = "ESP8266Client-" + String(ESP.getChipId(), HEX);
    if (client.connect(clientId.c_str(), mqtt_user, mqtt_pass)) {
      Serial.println(" connected");
      client.subscribe("device/control");
    } else {
      Serial.printf(" failed (%d); retry in 2s\n", client.state());
      delay(2000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  for (uint8_t i = 0; i < LED_COUNT; i++) {
    pinMode(LED_PINS[i], OUTPUT);
    digitalWrite(LED_PINS[i], LOW);
  }
  dht.begin();

  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print('.');
  }
  Serial.printf("\nWi-Fi connected, IP: %s\n", WiFi.localIP().toString().c_str());
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(callback);
}

void loop() {
  if (!client.connected()) reconnect();
  client.loop();

  // Send DHT11 temperature/humidity and LDR light. The backend simulates soil moisture.
  if (millis() - lastHeartbeat >= 3000) {
    lastHeartbeat = millis();
    const float humidity = dht.readHumidity();
    const float temperature = dht.readTemperature();
    const int light = map(analogRead(LDRPIN), 0, 1023, 1023, 0);
    if (!isnan(humidity) && !isnan(temperature)) {
      char payload[128];
      snprintf(payload, sizeof(payload),
               "{\"temperature\":%.1f,\"humidity\":%.1f,\"light\":%d}",
               temperature, humidity, light);
      client.publish("sensor/data", payload);
      Serial.printf("Sensor data: %s\n", payload);
    } else {
      Serial.println("DHT11 read failed; skipping sensor sample");
    }
  }
}
