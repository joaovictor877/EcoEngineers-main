/*
  EcoEngineers - Esteira: ESP32 do MOTOR + sensor de presenca

  Placa: ESP32 DevKit (esp32:esp32:esp32)
  Perifericos:
    - Driver de motor tipo ponte H (L298N / L293D / BTS7960): ENA (PWM) + IN1 + IN2
      (ou, opcionalmente, um modulo de rele simples: veja USAR_RELE)
    - Sensor de presenca infravermelho (obstaculo), saida digital

  Fluxo:
    1. A esteira anda. Quando a caixa chega na balanca, o sensor detecta e esta
       placa PARA o motor NA HORA (localmente, sem esperar a rede).
    2. A placa avisa o servidor (caixa=1). O servidor pesa (ESP32 da balanca),
       tira a foto da camera e analisa.
    3. Se aprovado, o servidor manda "andar" com um seq NOVO e a esteira volta
       a andar sozinha. Se nao, fica parada ate alguem tirar a caixa e apertar
       "Retomar" na pagina Esteira (que tambem gera um seq novo).

  Protocolo (HTTP/HTTPS, polling a cada ~300 ms):
    GET {BASE_URL}/api/esteira/dispositivo/motor?rodando=0|1&sensor=0|1&caixa=0|1&seq=<ultimo seq aplicado>
    (seq=-1 enquanto nao chegou a primeira resposta)
    Header: x-api-key: <HARDWARE_API_KEY>
    Resposta: {"cmd":"andar"|"parar","seq":123,"ligada":true,"estado":"andando"}

  Regras de seguranca:
    - O motor so liga com cmd "andar" E um seq NOVO (diferente do ultimo).
    - Ao ligar a placa, a primeira resposta so guarda o seq (nao liga o motor):
      depois de uma queda de energia o operador precisa apertar "Retomar".
    - Sem resposta do servidor por FAILSAFE_MS, o motor para e so volta com
      um seq novo.

  Bibliotecas: "ArduinoJson" (Benoit Blanchon, v7). Pacote de placas "esp32" (Espressif).
*/

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>

// ── Rede e servidor ──
const char* WIFI_SSID        = "SUA_REDE";
const char* WIFI_PASSWORD    = "SUA_SENHA";
const char* BASE_URL         = "https://ecoengineers.azurewebsites.net";  // ou "http://192.168.0.10:4000"
const char* HARDWARE_API_KEY = "SUA_HARDWARE_API_KEY";

// ── Driver do motor (ponte H) ──
#define PIN_ENA 25            // PWM de velocidade (L298N: ENA, tire o jumper)
#define PIN_IN1 26
#define PIN_IN2 27
const int  VELOCIDADE      = 200;    // 0-255
const bool SENTIDO_DIRETO  = true;   // false inverte o sentido da esteira
const int  PWM_FREQ_HZ     = 5000;
const int  PWM_RESOLUCAO   = 8;      // bits (0-255)
const int  PWM_CANAL       = 0;      // so usado no core ESP32 2.x

// ── Rele simples no lugar da ponte H (montagem do projeto: motor de vidro 12 V) ──
// true = ignora ENA/IN1/IN2 e liga/desliga o motor por um unico pino de rele.
// Ligacao do modulo: VCC -> VIN (5 V do USB) | GND -> GND | IN -> GPIO33 (D33, lado do EN) com um LED vermelho em serie
// (perna curta no D33, longa no IN): sem ele o rele de 5 V nao solta com os 3,3 V do ESP32.
const bool USAR_RELE       = true;
#define PIN_RELE 33
const bool RELE_ATIVO_HIGH = false;  // a maioria dos modulos de rele "Arduino" liga com LOW
// Modulo de 5 V ativo em LOW: o ESP32 so chega a 3,3 V no HIGH, o que pode nao
// desligar o rele. Por isso, para DESLIGAR, o pino vira entrada (solto) e o
// proprio modulo puxa o IN para 5 V; para LIGAR, o pino vai a LOW.

// ── Sensor de presenca ──
#define PIN_SENSOR 32
const bool SENSOR_ATIVO_LOW      = true;   // sensores IR de obstaculo: LOW = objeto detectado
const bool SENSOR_PULLUP         = true;   // INPUT_PULLUP
const unsigned long DEBOUNCE_MS  = 50;     // leitura estavel por esse tempo
const unsigned long REARME_MS    = 400;    // sensor livre por esse tempo -> rearma

// ── Tempos ──
const unsigned long POLL_MS          = 300;
const unsigned long FAILSAFE_MS      = 3000;
const unsigned long HTTP_TIMEOUT_MS  = 2000;
const unsigned long WIFI_RETRY_MS    = 5000;

WiFiClient clientHttp;
WiFiClientSecure clientHttps;
HTTPClient http;
bool usarHttps = false;

// Estado compartilhado entre loop() (rede) e a tarefa do sensor.
SemaphoreHandle_t trava;
volatile bool motorRodando = false;
volatile bool armado = false;          // sensor pode parar o motor
volatile bool caixaParou = false;      // parou por caixa e ainda nao veio seq novo
volatile bool sensorDetectando = false;
volatile unsigned long sensorLivreDesde = 0;
volatile unsigned long ultimoSucesso = 0;

bool temSeq = false;                   // ja recebeu a primeira resposta
long ultimoSeq = 0;
String ultimoCmd = "";
unsigned long ultimoPoll = 0;
unsigned long ultimaTentativaWifi = 0;
bool wifiAvisado = false;

// ── Motor ──

void acionarRele(bool ligar) {
  if (RELE_ATIVO_HIGH) {
    pinMode(PIN_RELE, OUTPUT);
    digitalWrite(PIN_RELE, ligar ? HIGH : LOW);
  } else if (ligar) {
    digitalWrite(PIN_RELE, LOW);
    pinMode(PIN_RELE, OUTPUT);
    digitalWrite(PIN_RELE, LOW);
  } else {
    pinMode(PIN_RELE, INPUT);  // solto: o modulo desliga o rele sozinho
  }
}

void configurarMotor() {
  if (USAR_RELE) {
    acionarRele(false);
    return;
  }
  pinMode(PIN_IN1, OUTPUT);
  pinMode(PIN_IN2, OUTPUT);
  digitalWrite(PIN_IN1, LOW);
  digitalWrite(PIN_IN2, LOW);
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcAttach(PIN_ENA, PWM_FREQ_HZ, PWM_RESOLUCAO);
  ledcWrite(PIN_ENA, 0);
#else
  ledcSetup(PWM_CANAL, PWM_FREQ_HZ, PWM_RESOLUCAO);
  ledcAttachPin(PIN_ENA, PWM_CANAL);
  ledcWrite(PWM_CANAL, 0);
#endif
}

void escreverPwm(int duty) {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(PIN_ENA, duty);
#else
  ledcWrite(PWM_CANAL, duty);
#endif
}

void acionarSaidas(bool ligar) {
  if (USAR_RELE) {
    acionarRele(ligar);
    return;
  }
  if (ligar) {
    digitalWrite(PIN_IN1, SENTIDO_DIRETO ? HIGH : LOW);
    digitalWrite(PIN_IN2, SENTIDO_DIRETO ? LOW : HIGH);
    escreverPwm(constrain(VELOCIDADE, 0, 255));
  } else {
    escreverPwm(0);
    digitalWrite(PIN_IN1, LOW);
    digitalWrite(PIN_IN2, LOW);
  }
}

// Sempre chamar com a trava pega.
void pararMotorTravado(const char* motivo) {
  acionarSaidas(false);
  if (motorRodando) {
    motorRodando = false;
    Serial.printf("[motor] PARADO (%s)\n", motivo);
  }
}

void pararMotor(const char* motivo) {
  xSemaphoreTake(trava, portMAX_DELAY);
  pararMotorTravado(motivo);
  xSemaphoreGive(trava);
}

// ── Sensor (tarefa propria: para o motor mesmo com a rede travada) ──

bool lerSensorBruto() {
  int v = digitalRead(PIN_SENSOR);
  return SENSOR_ATIVO_LOW ? (v == LOW) : (v == HIGH);
}

void tarefaSensor(void* param) {
  bool bruto = lerSensorBruto();
  unsigned long mudouEm = millis();
  sensorDetectando = bruto;
  sensorLivreDesde = millis();

  for (;;) {
    unsigned long agora = millis();
    bool leitura = lerSensorBruto();
    if (leitura != bruto) {
      bruto = leitura;
      mudouEm = agora;
    }

    xSemaphoreTake(trava, portMAX_DELAY);

    // Debounce: so aceita a mudanca depois de DEBOUNCE_MS estavel
    if (bruto != sensorDetectando && agora - mudouEm >= DEBOUNCE_MS) {
      sensorDetectando = bruto;
      if (!sensorDetectando) sensorLivreDesde = agora;
      Serial.println(sensorDetectando ? "[sensor] caixa detectada" : "[sensor] livre");
    }

    // Caixa chegou na balanca: para na hora
    if (sensorDetectando && motorRodando && armado) {
      pararMotorTravado("caixa no sensor");
      armado = false;
      caixaParou = true;
    }

    // Rearma so depois de o sensor ficar livre por REARME_MS (caixa saiu)
    if (!armado && !sensorDetectando && agora - sensorLivreDesde >= REARME_MS) {
      armado = true;
      Serial.println("[sensor] armado");
    }

    // Failsafe: sem contato com o servidor -> para
    if (motorRodando && agora - ultimoSucesso > FAILSAFE_MS) {
      pararMotorTravado("failsafe: sem resposta do servidor");
    }

    xSemaphoreGive(trava);
    vTaskDelay(pdMS_TO_TICKS(5));
  }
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
    Serial.println("[wifi] caiu - motor fica parado ate voltar");
    wifiAvisado = false;
  }
  pararMotor("sem Wi-Fi");
  if (millis() - ultimaTentativaWifi >= WIFI_RETRY_MS || ultimaTentativaWifi == 0) {
    ultimaTentativaWifi = millis();
    Serial.println("[wifi] conectando...");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

void processarResposta(JsonDocument& doc) {
  String cmd = doc["cmd"] | "";
  long seq = doc["seq"] | 0L;

  xSemaphoreTake(trava, portMAX_DELAY);
  ultimoSucesso = millis();

  if (!temSeq) {
    // Primeira resposta apos ligar: so guarda o seq, nunca liga o motor.
    temSeq = true;
    ultimoSeq = seq;
    Serial.printf("[servidor] primeiro contato: seq=%ld cmd=%s (motor so liga com seq novo)\n",
                  seq, cmd.c_str());
    if (cmd == "parar") pararMotorTravado("servidor mandou parar");
  } else if (cmd == "parar") {
    pararMotorTravado("servidor mandou parar");
  } else if (cmd == "andar" && seq != ultimoSeq) {
    ultimoSeq = seq;
    caixaParou = false;
    // A caixa que estava na balanca nao pode disparar de novo: rearma so
    // depois de o sensor ficar livre por REARME_MS a partir de agora.
    armado = false;
    sensorLivreDesde = millis();
    acionarSaidas(true);
    if (!motorRodando) {
      motorRodando = true;
      Serial.printf("[motor] ANDANDO (seq=%ld)\n", seq);
    }
  }
  xSemaphoreGive(trava);

  if (cmd != ultimoCmd) {
    Serial.printf("[servidor] cmd=%s seq=%ld estado=%s\n", cmd.c_str(), seq,
                  (const char*)(doc["estado"] | "?"));
    ultimoCmd = cmd;
  }
}

void consultarServidor() {
  bool rodando, sensor, caixa;
  long seqAplicado;
  xSemaphoreTake(trava, portMAX_DELAY);
  rodando = motorRodando;
  sensor = sensorDetectando;
  caixa = caixaParou;
  seqAplicado = temSeq ? ultimoSeq : -1;   // -1 = ainda sem primeira resposta
  xSemaphoreGive(trava);

  // seq = ultimo seq aplicado pela placa: o servidor so considera caixa=1
  // se ele bater com a ordem atual (evita um caixa=1 "velho" logo apos um seq novo).
  String url = String(BASE_URL) + "/api/esteira/dispositivo/motor?rodando=" + (rodando ? "1" : "0") +
               "&sensor=" + (sensor ? "1" : "0") + "&caixa=" + (caixa ? "1" : "0") +
               "&seq=" + String(seqAplicado);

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

  trava = xSemaphoreCreateMutex();
  configurarMotor();
  acionarSaidas(false);
  pinMode(PIN_SENSOR, SENSOR_PULLUP ? INPUT_PULLUP : INPUT);

  usarHttps = String(BASE_URL).startsWith("https");
  if (usarHttps) clientHttps.setInsecure();
  http.setReuse(true);
  http.setTimeout(HTTP_TIMEOUT_MS);
  http.setConnectTimeout(HTTP_TIMEOUT_MS);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);

  // Prioridade acima do loop(): o sensor continua sendo lido durante o HTTP.
  xTaskCreatePinnedToCore(tarefaSensor, "sensor", 4096, NULL, 3, NULL, 1);

  Serial.printf("Esteira - ESP32 do motor pronto (%s, servidor %s)\n",
                USAR_RELE ? "rele" : "ponte H", BASE_URL);
}

void loop() {
  cuidarWifi();
  if (WiFi.status() != WL_CONNECTED) {
    delay(50);
    return;
  }
  if (millis() - ultimoPoll >= POLL_MS) {
    ultimoPoll = millis();
    consultarServidor();
  }
  delay(5);
}
