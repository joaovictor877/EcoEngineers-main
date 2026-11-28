/*
  EcoEngineers - Esteira: ESP32 da BALANCA + LEDs de resultado

  Placa: ESP32 DevKit (esp32:esp32:esp32)
  Perifericos:
    - Celula de carga + HX711 (peso)
    - LED verde, LED laranja e LED vermelho (resultado devolvido pelo servidor)

  Ligacao padrao:
    HX711 VCC -> 3V3      HX711 GND -> GND
    HX711 DT  -> GPIO16   HX711 SCK -> GPIO4
    LED verde    -> GPIO25 -> resistor 220R -> GND
    LED laranja  -> GPIO26 -> resistor 220R -> GND
    LED vermelho -> GPIO27 -> resistor 220R -> GND

  Protocolo (HTTP/HTTPS, polling a cada ~400 ms):
    GET {BASE_URL}/api/esteira/dispositivo/balanca?peso=1.234&estavel=0|1
    Header: x-api-key: <HARDWARE_API_KEY>
    Resposta: {"led":"apagado"|"verde"|"laranja"|"vermelho","tarar_seq":5}
    - led: acende so o LED indicado ("apagado" = todos apagados)
    - tarar_seq: quando muda, a balanca faz a tara (pedido feito pelo site)
    Sem resposta do servidor por 3 s, o LED vermelho pisca devagar (~1 Hz).

  Calibracao (Serial Monitor, 115200 baud, uma linha por comando):
    t          tara (balanca vazia)
    k<kg>      calibra com um peso conhecido em kg (ex: k1, k0.500)
    c<fator>   define o fator manualmente (ex: c-108080)
    s          mostra fator, tara e se ha calibracao salva
    r          apaga a calibracao salva (volta ao fator padrao e faz a tara)
  A calibracao (fator + tara) fica gravada na memoria flash (NVS, Preferences).

  Bibliotecas: "HX711 Arduino Library" (Bogdan Necula), "ArduinoJson" (Benoit Blanchon, v7).
  ATENCAO: remova a biblioteca "HX711" do Rob Tillaart se estiver instalada (conflita).
*/

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Preferences.h>
#include "HX711.h"

// ── Rede e servidor ──
const char* WIFI_SSID        = "SUA_REDE";
const char* WIFI_PASSWORD    = "SUA_SENHA";
const char* BASE_URL         = "https://ecoengineers.azurewebsites.net";  // ou "http://192.168.0.10:4000"
const char* HARDWARE_API_KEY = "SUA_HARDWARE_API_KEY";

// ── Balanca ──
#define HX711_DOUT_PIN 16
#define HX711_SCK_PIN  4
// Fator medido em 04/11/2026 com massa padrao de 1 kg na celula do projeto
// (~108 mil contagens por kg). Usado so se nao houver calibracao salva.
const float DEFAULT_CALIBRATION_FACTOR = -108080.0;
const int   AMOSTRAS_POR_LEITURA = 5;       // media do get_units
const float ZONA_MORTA_KG        = 0.005;   // |kg| abaixo disso -> 0
const float VARIACAO_ESTAVEL_KG  = 0.010;   // oscilacao aceita para considerar estavel
const int   AMOSTRAS_ESTAVEIS    = 6;
const unsigned long LEITURA_MS   = 150;

// ── LEDs ──
#define LED_VERDE    25
#define LED_LARANJA  26
#define LED_VERMELHO 27

// ── Tempos ──
const unsigned long POLL_MS         = 400;
const unsigned long OFFLINE_MS      = 3000;
const unsigned long PISCA_MS        = 500;   // meio periodo (~1 Hz)
const unsigned long HTTP_TIMEOUT_MS = 1500;
const unsigned long WIFI_RETRY_MS   = 5000;

HX711 scale;
Preferences prefs;
WiFiClient clientHttp;
WiFiClientSecure clientHttps;
HTTPClient http;
bool usarHttps = false;

float calibrationFactor = DEFAULT_CALIBRATION_FACTOR;
bool calibrationSaved = false;

float janela[AMOSTRAS_ESTAVEIS];
int idxJanela = 0;
int amostras = 0;
float pesoAtual = 0.0;
bool pesoEstavel = false;
unsigned long ultimaLeitura = 0;

String ledAtual = "apagado";
bool temTararSeq = false;
long ultimoTararSeq = 0;
unsigned long ultimoSucesso = 0;
unsigned long ultimoPoll = 0;
unsigned long ultimaTentativaWifi = 0;
bool wifiAvisado = false;
bool offlineAvisado = false;

String linhaSerial = "";

// ── Calibracao (NVS) ──

void loadCalibration() {
  prefs.begin("balanca", true);
  bool ok = prefs.getBool("ok", false);
  float factor = prefs.getFloat("fator", 0.0);
  long offset = prefs.getLong("offset", 0);
  prefs.end();
  if (!ok || isnan(factor) || factor == 0.0) return;

  calibrationFactor = factor;
  scale.set_offset(offset);
  calibrationSaved = true;
}

void saveCalibration() {
  prefs.begin("balanca", false);
  prefs.putFloat("fator", calibrationFactor);
  prefs.putLong("offset", (long)scale.get_offset());
  prefs.putBool("ok", true);
  prefs.end();
  calibrationSaved = true;
}

void eraseCalibration() {
  prefs.begin("balanca", false);
  prefs.clear();
  prefs.end();
  calibrationSaved = false;
}

void printStatus(const char* status) {
  Serial.print("{\"status\":\"");
  Serial.print(status);
  Serial.print("\",\"factor\":");
  Serial.print(calibrationFactor, 3);
  Serial.print(",\"offset\":");
  Serial.print(scale.get_offset());
  Serial.print(",\"calibrada\":");
  Serial.print(calibrationSaved ? "true" : "false");
  Serial.println("}");
}

void zerarJanela() {
  idxJanela = 0;
  amostras = 0;
  pesoEstavel = false;
}

// Tara: balanca vazia. Se ja houver calibracao salva, grava a nova tara.
bool tarar() {
  if (!scale.wait_ready_timeout(1000)) {
    Serial.println("{\"error\":\"hx711_not_ready\"}");
    return false;
  }
  scale.tare(20);
  if (calibrationSaved) saveCalibration();
  zerarJanela();
  return true;
}

// ── Comandos pela serial ──

void executarComando(String command) {
  command.trim();
  if (command.length() == 0) return;
  char cmd = command.charAt(0);

  if (cmd == 't') {
    if (tarar()) printStatus("tare_ok");
    return;
  }

  // Calibracao automatica com peso conhecido: k<kg>
  if (cmd == 'k') {
    float massaKg = command.substring(1).toFloat();
    if (massaKg <= 0.0) {
      Serial.println("{\"error\":\"informe o peso conhecido em kg, ex: k1.000\"}");
      return;
    }
    if (!scale.wait_ready_timeout(1000)) {
      Serial.println("{\"error\":\"hx711_not_ready\"}");
      return;
    }
    // get_value = leitura bruta - tara. O fator converte isso em kg.
    float bruto = scale.get_value(30);
    if (bruto > -100.0 && bruto < 100.0) {
      Serial.println("{\"error\":\"leitura muito baixa: o peso esta na balanca? a tara foi feita com ela vazia?\"}");
      return;
    }
    calibrationFactor = bruto / massaKg;
    scale.set_scale(calibrationFactor);
    saveCalibration();
    zerarJanela();
    printStatus("calibration_ok");
    return;
  }

  // Fator manual: c<fator>
  if (cmd == 'c') {
    float factor = command.substring(1).toFloat();
    if (factor != 0.0) {
      calibrationFactor = factor;
      scale.set_scale(calibrationFactor);
      saveCalibration();
      zerarJanela();
      printStatus("calibration_ok");
    } else {
      Serial.println("{\"error\":\"fator invalido, ex: c-108080\"}");
    }
    return;
  }

  if (cmd == 's') {
    printStatus("info");
    return;
  }

  // Apaga a calibracao salva
  if (cmd == 'r') {
    eraseCalibration();
    calibrationFactor = DEFAULT_CALIBRATION_FACTOR;
    scale.set_scale(calibrationFactor);
    tarar();
    printStatus("reset_ok");
    return;
  }

  Serial.println("{\"error\":\"comando desconhecido (use t, k<kg>, c<fator>, s, r)\"}");
}

// Leitura sem travar o loop: junta caracteres ate o fim da linha.
void handleSerialCommands() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (linhaSerial.length() > 0) executarComando(linhaSerial);
      linhaSerial = "";
    } else if (linhaSerial.length() < 40) {
      linhaSerial += c;
    }
  }
}

// ── Peso ──

void lerPeso() {
  if (millis() - ultimaLeitura < LEITURA_MS) return;
  ultimaLeitura = millis();

  if (!scale.wait_ready_timeout(1000)) {
    Serial.println("{\"error\":\"hx711_not_ready\"}");
    pesoEstavel = false;
    return;
  }

  float kg = scale.get_units(AMOSTRAS_POR_LEITURA);
  if (kg < ZONA_MORTA_KG && kg > -ZONA_MORTA_KG) kg = 0.0;

  // Estavel = ultimas N leituras dentro de VARIACAO_ESTAVEL_KG
  janela[idxJanela] = kg;
  idxJanela = (idxJanela + 1) % AMOSTRAS_ESTAVEIS;
  if (amostras < AMOSTRAS_ESTAVEIS) amostras++;

  if (amostras < AMOSTRAS_ESTAVEIS) {
    pesoAtual = kg;
    pesoEstavel = false;
    return;
  }

  float minimo = janela[0], maximo = janela[0], soma = 0;
  for (int i = 0; i < AMOSTRAS_ESTAVEIS; i++) {
    minimo = min(minimo, janela[i]);
    maximo = max(maximo, janela[i]);
    soma += janela[i];
  }
  pesoEstavel = (maximo - minimo) <= VARIACAO_ESTAVEL_KG;
  float media = soma / AMOSTRAS_ESTAVEIS;
  if (media < ZONA_MORTA_KG && media > -ZONA_MORTA_KG) media = 0.0;
  // Estavel: manda a media da janela. Instavel: a leitura mais recente.
  pesoAtual = pesoEstavel ? media : kg;
}

// ── LEDs ──

void acenderLed(const String& led) {
  digitalWrite(LED_VERDE, led == "verde" ? HIGH : LOW);
  digitalWrite(LED_LARANJA, led == "laranja" ? HIGH : LOW);
  digitalWrite(LED_VERMELHO, led == "vermelho" ? HIGH : LOW);
}

void atualizarLeds() {
  bool offline = (ultimoSucesso == 0) || (millis() - ultimoSucesso > OFFLINE_MS);
  if (offline) {
    if (!offlineAvisado) {
      Serial.println("[servidor] sem contato - LED vermelho piscando");
      offlineAvisado = true;
    }
    bool aceso = (millis() / PISCA_MS) % 2 == 0;
    digitalWrite(LED_VERDE, LOW);
    digitalWrite(LED_LARANJA, LOW);
    digitalWrite(LED_VERMELHO, aceso ? HIGH : LOW);
    return;
  }
  if (offlineAvisado) {
    Serial.println("[servidor] contato restabelecido");
    offlineAvisado = false;
  }
  acenderLed(ledAtual);
}

// ── Rede ──

void cuidarWifi() {
  if (WiFi.status() == WL_CONNECTED) {
    if (!wifiAvisado) {
      Serial.println("[wifi] conectado: " + WiFi.localIP().toString());
      wifiAvisado = true;
    }
    return;
  }
  if (wifiAvisado) {
    Serial.println("[wifi] caiu - tentando reconectar");
    wifiAvisado = false;
  }
  if (millis() - ultimaTentativaWifi >= WIFI_RETRY_MS || ultimaTentativaWifi == 0) {
    ultimaTentativaWifi = millis();
    Serial.println("[wifi] conectando...");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

void processarResposta(JsonDocument& doc) {
  ultimoSucesso = millis();

  String led = doc["led"] | "apagado";
  if (led != ledAtual) {
    Serial.printf("[servidor] LED: %s\n", led.c_str());
    ledAtual = led;
  }

  if (!doc["tarar_seq"].isNull()) {
    long seq = doc["tarar_seq"].as<long>();
    if (!temTararSeq) {
      // Primeira resposta: so guarda (nao tara)
      temTararSeq = true;
      ultimoTararSeq = seq;
    } else if (seq != ultimoTararSeq) {
      Serial.printf("[servidor] pedido de tara (tarar_seq=%ld)\n", seq);
      if (tarar()) printStatus("tare_ok");
      ultimoTararSeq = seq;
    }
  }
}

void consultarServidor() {
  String url = String(BASE_URL) + "/api/esteira/dispositivo/balanca?peso=" + String(pesoAtual, 3) +
               "&estavel=" + (pesoEstavel ? "1" : "0");

  bool ok = usarHttps ? http.begin(clientHttps, url) : http.begin(clientHttp, url);
  if (!ok) {
    Serial.println("[servidor] URL invalida");
    return;
  }
  http.addHeader("x-api-key", HARDWARE_API_KEY);
  int status = http.GET();
  if (status == 200) {
    JsonDocument doc;
    DeserializationError erro = deserializeJson(doc, http.getString());
    if (erro) {
      Serial.printf("[servidor] JSON invalido: %s\n", erro.c_str());
    } else {
      processarResposta(doc);
    }
  } else if (status > 0) {
    Serial.printf("[servidor] HTTP %d%s\n", status, status == 401 ? " (confira HARDWARE_API_KEY)" : "");
  } else {
    Serial.printf("[servidor] falha: %s\n", http.errorToString(status).c_str());
  }
  http.end();
}

void setup() {
  Serial.begin(115200);
  delay(200);

  pinMode(LED_VERDE, OUTPUT);
  pinMode(LED_LARANJA, OUTPUT);
  pinMode(LED_VERMELHO, OUTPUT);
  acenderLed("apagado");

  scale.begin(HX711_DOUT_PIN, HX711_SCK_PIN);
  loadCalibration();
  scale.set_scale(calibrationFactor);

  delay(800);
  // Sem calibracao salva, zera ao ligar (balanca deve estar vazia).
  // Com calibracao salva, usa a tara gravada junto dela.
  if (!calibrationSaved && scale.wait_ready_timeout(1000)) {
    scale.tare(20);
  }

  usarHttps = String(BASE_URL).startsWith("https");
  if (usarHttps) clientHttps.setInsecure();
  http.setReuse(true);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.setConnectTimeout(HTTP_TIMEOUT_MS);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);

  Serial.print("{\"status\":\"ready\",\"device\":\"ESP32 HX711 esteira\",\"calibrada\":");
  Serial.print(calibrationSaved ? "true" : "false");
  Serial.print(",\"factor\":");
  Serial.print(calibrationFactor, 3);
  Serial.println("}");
}

void loop() {
  handleSerialCommands();
  lerPeso();
  cuidarWifi();
  if (WiFi.status() == WL_CONNECTED && millis() - ultimoPoll >= POLL_MS) {
    ultimoPoll = millis();
    consultarServidor();
  }
  atualizarLeds();
  delay(2);
}
