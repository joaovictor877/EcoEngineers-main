/*
  EcoEngineers - Arduino UNO + HX711 + celula de carga

  Ligacao recomendada:
  HX711 VCC  -> Arduino 5V
  HX711 GND  -> Arduino GND
  HX711 DT   -> Arduino D2
  HX711 SCK  -> Arduino D3

  LEDs da esteira (cada um com resistor de 220 ohm para o GND):
  LED verde    -> Arduino D5
  LED laranja  -> Arduino D6
  LED vermelho -> Arduino D7

  Display LCD 16x2 com modulo I2C (opcional; sem ele o resto funciona igual):
  LCD GND -> GND | LCD VCC -> 5V | LCD SDA -> A4 | LCD SCL -> A5
  O endereco (0x27 ou 0x3F) e descoberto sozinho ao ligar.
  Se aparecerem so quadradinhos ou nada, gire o potenciometro azul (contraste).
  Mostra o peso na 1a linha e o resultado da caixa na 2a:
    OK - LIBERADA / DIVERGENCIA / ERRO GRAVE / SEM CONEXAO / AGUARDANDO CAIXA

  Bibliotecas (Sketch > Include Library > Manage Libraries):
    "HX711" (Bogdan Necula) e "LiquidCrystal I2C" (Frank de Brabander).

  Calibracao (o jeito facil e rodar scripts/calibrar-balanca.ps1, que faz
  estes passos por voce):
  1. Balanca vazia  -> envie:  t           (zera / tara)
  2. Coloque um peso conhecido, ex: 1 kg -> envie:  k1.000
     O Arduino calcula o fator sozinho e GRAVA na memoria (EEPROM):
     depois de desligar e ligar, a calibracao continua valendo.
  3. Confira: o Serial deve mostrar ~1.000 kg.

  Comandos pela serial (57600 baud, uma linha por comando):
    t          tara (balanca vazia)
    k<kg>      calibra com um peso conhecido em kg (ex: k0.500, k1, k2.25)
    c<fator>   define o fator manualmente (ex: c-108080)
    s          mostra fator, tara e se ha calibracao salva
    r          apaga a calibracao salva (volta ao fator padrao)
    Lg Ll Lr L0  acende o LED verde / laranja / vermelho / apaga todos
    P<kg>      mostra este peso na telinha (simulacao; ex: P0.300)
    Px         volta a mostrar o peso da balanca

  Na esteira, o script scripts/ponte-balanca-esteira.ps1 (notebook ao lado da
  maquina) le o peso daqui, manda para o servidor e devolve o LED com "L".
  Se ele parar de mandar "L" por 3 s, o LED vermelho pisca (sem conexao).
  O script scripts/bridge-hx711-online.ps1 tambem le as linhas JSON geradas aqui.
*/

#include "HX711.h"
#include <EEPROM.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

const byte HX711_DOUT_PIN = 2;
const byte HX711_SCK_PIN = 3;

// Fator padrao, usado so enquanto nao houver calibracao salva na EEPROM.
// Fator medido em 04/11/2026 com massa padrao de 1 kg na celula do projeto
// (~108 mil contagens por kg). Usado so se a EEPROM nao tiver calibracao salva.
const float DEFAULT_CALIBRATION_FACTOR = -108080.0;

// Layout da EEPROM: marcador + fator + offset da tara
const int EEPROM_ADDR_MAGIC = 0;
const int EEPROM_ADDR_FACTOR = 4;
const int EEPROM_ADDR_OFFSET = 8;
const unsigned long EEPROM_MAGIC = 0xEC0BA1A5UL;

float calibrationFactor = DEFAULT_CALIBRATION_FACTOR;
bool calibrationSaved = false;

HX711 scale;

unsigned long lastReadMs = 0;
const unsigned long READ_INTERVAL_MS = 100;

// LEDs da esteira
const byte LED_VERDE = 5;
const byte LED_LARANJA = 6;
const byte LED_VERMELHO = 7;
const unsigned long LED_SEM_COMANDO_MS = 3000;
char ledAtual = '0';                 // 'g' verde, 'l' laranja, 'r' vermelho, '0' apagado
unsigned long ultimoComandoLed = 0;  // 0 = nunca recebeu (uso sem esteira: nao pisca)
bool piscaAceso = false;

// Display LCD 16x2 I2C
LiquidCrystal_I2C* lcd = nullptr;     // nullptr = display nao encontrado
char lcdLinha1[17] = "";
char lcdLinha2[17] = "";
unsigned long lcdUltimaAtualizacao = 0;
const unsigned long LCD_INTERVALO_MS = 250;
float pesoAtual = 0.0;
bool pesoOk = false;                  // false = HX711 sem resposta
bool pesoForcado = false;            // simulacao: telinha mostra pesoForcadoKg
float pesoForcadoKg = 0.0;
const char* avisoTemporario = nullptr; // ex.: "Balanca zerada" por alguns segundos
unsigned long avisoAte = 0;

void setup() {
  Serial.begin(57600);
  pinMode(LED_VERDE, OUTPUT);
  pinMode(LED_LARANJA, OUTPUT);
  pinMode(LED_VERMELHO, OUTPUT);
  aplicarLed('0');
  iniciarDisplay();
  scale.begin(HX711_DOUT_PIN, HX711_SCK_PIN);

  loadCalibration();
  scale.set_scale(calibrationFactor);

  delay(800);
  // Sem calibracao salva, zera ao ligar (balanca deve estar vazia).
  // Com calibracao salva, usa a tara gravada junto dela.
  if (!calibrationSaved && scale.wait_ready_timeout(1000)) {
    scale.tare(20);
  }

  Serial.print("{\"status\":\"ready\",\"device\":\"Arduino UNO HX711\",\"calibrada\":");
  Serial.print(calibrationSaved ? "true" : "false");
  Serial.print(",\"factor\":");
  Serial.print(calibrationFactor, 3);
  Serial.println("}");
}

void loop() {
  handleSerialCommands();
  atualizarLedSemConexao();
  atualizarDisplay();
  if (pesoForcado) return;  // simulacao: nao trava esperando o HX711

  if (millis() - lastReadMs < READ_INTERVAL_MS) return;
  lastReadMs = millis();

  // O HX711 entrega ~10 leituras por segundo: espera a proxima em vez de
  // desistir no instante em que ela ainda nao esta pronta.
  if (!scale.wait_ready_timeout(1000)) {
    pesoOk = false;
    Serial.println("{\"error\":\"hx711_not_ready\"}");
    return;
  }

  float kg = scale.get_units(4);
  if (kg < 0.005 && kg > -0.005) kg = 0.0;
  pesoAtual = kg;
  pesoOk = true;

  Serial.print("{\"peso\":");
  Serial.print(kg, 3);
  Serial.println(",\"unidade\":\"kg\",\"dispositivo\":\"Arduino UNO HX711\"}");
}

void aplicarLed(char cor) {
  ledAtual = cor;
  digitalWrite(LED_VERDE, cor == 'g' ? HIGH : LOW);
  digitalWrite(LED_LARANJA, cor == 'l' ? HIGH : LOW);
  digitalWrite(LED_VERMELHO, cor == 'r' ? HIGH : LOW);
}

// A ponte manda o LED a cada ~0,4 s. Se parar (notebook ou internet caiu),
// pisca o vermelho para avisar quem esta na esteira.
void atualizarLedSemConexao() {
  if (ultimoComandoLed == 0 || millis() - ultimoComandoLed < LED_SEM_COMANDO_MS) return;
  static unsigned long ultimoPisca = 0;
  if (millis() - ultimoPisca < 500) return;
  ultimoPisca = millis();
  piscaAceso = !piscaAceso;
  digitalWrite(LED_VERDE, LOW);
  digitalWrite(LED_LARANJA, LOW);
  digitalWrite(LED_VERMELHO, piscaAceso ? HIGH : LOW);
}

// ── Display LCD ─────────────────────────────────────────────

bool existeNoI2C(byte endereco) {
  Wire.beginTransmission(endereco);
  return Wire.endTransmission() == 0;
}

void iniciarDisplay() {
  Wire.begin();
  byte endereco = 0;
  if (existeNoI2C(0x27)) endereco = 0x27;
  else if (existeNoI2C(0x3F)) endereco = 0x3F;
  else {
    for (byte a = 0x20; a <= 0x3F && !endereco; a++) if (existeNoI2C(a)) endereco = a;
  }
  if (!endereco) return;  // sem display: segue normal
  lcd = new LiquidCrystal_I2C(endereco, 16, 2);
  lcd->init();
  lcd->backlight();
  lcd->setCursor(0, 0);
  lcd->print("SmartIA");
  lcd->setCursor(0, 1);
  lcd->print("Ligando balanca");
}

void mostrarAviso(const char* texto) {
  avisoTemporario = texto;
  avisoAte = millis() + 2000;
  lcdUltimaAtualizacao = 0;  // atualiza ja
}

// Escreve so as linhas que mudaram (evita piscar).
void escreverLinha(byte linha, const char* texto, char* anterior) {
  char buf[17];
  snprintf(buf, sizeof(buf), "%-16s", texto);
  if (strcmp(buf, anterior) == 0) return;
  strcpy(anterior, buf);
  lcd->setCursor(0, linha);
  lcd->print(buf);
}

void atualizarDisplay() {
  if (!lcd) return;
  if (millis() - lcdUltimaAtualizacao < LCD_INTERVALO_MS) return;
  lcdUltimaAtualizacao = millis();

  char l1[17];
  if (pesoOk || pesoForcado) {
    char num[10];
    dtostrf(pesoForcado ? pesoForcadoKg : pesoAtual, 7, 3, num);
    for (char* c = num; *c; c++) if (*c == '.') *c = ',';
    snprintf(l1, sizeof(l1), "Peso:%s kg", num);
  } else {
    snprintf(l1, sizeof(l1), "Balanca s/ sinal");
  }

  const char* l2;
  bool semConexao = ultimoComandoLed != 0 && millis() - ultimoComandoLed >= LED_SEM_COMANDO_MS;
  if (avisoTemporario && millis() < avisoAte) l2 = avisoTemporario;
  else if (ultimoComandoLed == 0) l2 = calibrationSaved ? "Balanca pronta" : "Sem calibracao";
  else if (semConexao) l2 = "SEM CONEXAO";
  else if (ledAtual == 'g') l2 = "OK - LIBERADA";
  else if (ledAtual == 'l') l2 = "DIVERGENCIA";
  else if (ledAtual == 'r') l2 = "ERRO GRAVE";
  else l2 = "Aguardando caixa";

  escreverLinha(0, l1, lcdLinha1);
  escreverLinha(1, l2, lcdLinha2);
}

void loadCalibration() {
  unsigned long magic;
  EEPROM.get(EEPROM_ADDR_MAGIC, magic);
  if (magic != EEPROM_MAGIC) return;

  float factor;
  long offset;
  EEPROM.get(EEPROM_ADDR_FACTOR, factor);
  EEPROM.get(EEPROM_ADDR_OFFSET, offset);
  if (isnan(factor) || factor == 0.0) return;

  calibrationFactor = factor;
  scale.set_offset(offset);
  calibrationSaved = true;
}

void saveCalibration() {
  EEPROM.put(EEPROM_ADDR_MAGIC, EEPROM_MAGIC);
  EEPROM.put(EEPROM_ADDR_FACTOR, calibrationFactor);
  EEPROM.put(EEPROM_ADDR_OFFSET, (long)scale.get_offset());
  calibrationSaved = true;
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

void handleSerialCommands() {
  if (!Serial.available()) return;

  String command = Serial.readStringUntil('\n');
  command.trim();
  if (command.length() == 0) return;

  char cmd = command.charAt(0);

  // LED da esteira: Lg / Ll / Lr / L0 (responde so quando muda)
  if (cmd == 'L' && command.length() >= 2) {
    char cor = command.charAt(1);
    if (cor != 'g' && cor != 'l' && cor != 'r') cor = '0';
    bool mudou = cor != ledAtual || (millis() - ultimoComandoLed >= LED_SEM_COMANDO_MS);
    ultimoComandoLed = millis();
    aplicarLed(cor);
    if (mudou) {
      Serial.print("{\"status\":\"led_ok\",\"led\":\"");
      Serial.print(cor);
      Serial.println("\"}");
    }
    return;
  }

  // Peso simulado na telinha: P0.300 liga, Px desliga
  if (cmd == 'P') {
    if (command.length() < 2 || command.charAt(1) == 'x') {
      pesoForcado = false;
    } else {
      pesoForcadoKg = command.substring(1).toFloat();
      pesoForcado = true;
    }
    lcdUltimaAtualizacao = 0;
    return;
  }

  // Tara: balanca vazia. Se ja houver calibracao salva, grava a nova tara.
  if (cmd == 't') {
    scale.tare(20);
    if (calibrationSaved) saveCalibration();
    mostrarAviso("Balanca zerada");
    printStatus("tare_ok");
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
    mostrarAviso("Calibrada!");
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
      printStatus("calibration_ok");
    }
    return;
  }

  if (cmd == 's') {
    printStatus("info");
    return;
  }

  // Apaga a calibracao salva
  if (cmd == 'r') {
    EEPROM.put(EEPROM_ADDR_MAGIC, 0UL);
    calibrationSaved = false;
    calibrationFactor = DEFAULT_CALIBRATION_FACTOR;
    scale.set_scale(calibrationFactor);
    scale.tare(20);
    printStatus("reset_ok");
  }
}
