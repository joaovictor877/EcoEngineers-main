# Hardware de peso - Arduino UNO + HX711

Fluxo da balanca ate o site:

```text
Celula de carga -> HX711 -> Arduino UNO -> USB do notebook -> iniciar-balanca.bat -> site online
```

## Passo a passo rapido

| Passo | O que fazer | Quando |
|---|---|---|
| 1 | Montar e gravar o sketch no Arduino | uma vez |
| 2 | Clicar duas vezes em `scripts\calibrar-balanca.bat` | uma vez (e quando trocar/mexer na balanca) |
| 3 | Clicar duas vezes em `scripts\iniciar-balanca.bat` | sempre que for usar |

### 1. Montar e gravar o sketch (uma vez)

Ligacao:

```text
HX711 VCC -> Arduino 5V
HX711 GND -> Arduino GND
HX711 DT  -> Arduino D2
HX711 SCK -> Arduino D3

Celula de carga -> HX711:  vermelho E+ | preto E- | branco A- | verde A+
```

1. Arduino IDE > **Sketch > Include Library > Manage Libraries** > instale **HX711** (Bogdan Necula).
2. Abra `hardware/arduino_hx711_weight/arduino_hx711_weight.ino`.
3. **Tools > Board > Arduino Uno** e **Tools > Port** > a porta do Arduino.
4. Clique em **Upload** (seta). Feche o Arduino IDE depois (ele prende a porta COM).

### 2. Calibrar (uma vez)

Separe um objeto de **peso conhecido** (pacote de 1 kg de arroz/acucar, peso de academia,
garrafa de 1,5 L de agua ~ 1,5 kg). Quanto mais pesado (dentro do limite da celula), melhor.

Clique duas vezes em **`scripts\calibrar-balanca.bat`** e siga as perguntas:

1. Na primeira vez ele pede o **endereco do site**, a **chave do hardware** (`HARDWARE_API_KEY`
   do servidor) e o **numero do posto**. Fica salvo em `scripts/balanca.config.json`.
2. Balanca vazia -> ENTER (zera).
3. Digita o peso do objeto em kg (ex: `1` ou `0,5`).
4. Coloca o objeto no centro -> ENTER. O Arduino calcula o fator **sozinho** e grava na memoria.
5. O script confere a leitura e mostra o erro. Ate **1%** esta aprovado; acima disso ele oferece repetir.
6. Tira o objeto -> confere se volta a 0.
7. Registra a calibracao no sistema: o **Posto de Validacao** passa a mostrar "Balanca calibrada".

A calibracao fica salva no Arduino mesmo desligando. So refaca se mexer na celula de carga,
trocar o Arduino, ou se o sistema avisar que a calibracao venceu (padrao: 7 dias,
`CALIBRACAO_VALIDADE_DIAS`).

### 3. Ligar a balanca no sistema (sempre que for usar)

Clique duas vezes em **`scripts\iniciar-balanca.bat`** e deixe a janela aberta (pode minimizar).

- Ele acha o Arduino sozinho (nao precisa saber a porta COM).
- So envia o peso quando a leitura **estabiliza** (8 leituras com variacao de ate 0,05 kg).
- Se o cabo USB soltar ou a internet cair, ele **reconecta sozinho**.
- No site, abra **Posto de Validacao**: o card "Balanca" fica ativo e o peso aparece sozinho.

Para abrir automaticamente quando o Windows ligar (rode uma vez num PowerShell, na pasta do projeto):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\iniciar-balanca.ps1 -InstalarInicializacao
```

(Para desfazer: `-RemoverInicializacao`. Para trocar endereco/chave/posto: `-Reconfigurar`.)

### Problemas comuns

| Sintoma | Causa provavel | O que fazer |
|---|---|---|
| "Arduino nao encontrado" | cabo so de carga / driver CH340 | troque o cabo; em clones instale o driver CH340 |
| "Nao consegui abrir COMx" | outro programa usando a porta | feche o Arduino IDE (Serial Monitor) e o iniciar-balanca |
| `hx711_not_ready` | fio DT/SCK trocado ou solto | confira D2 (DT) e D3 (SCK) e o 5V/GND |
| Peso negativo | fios A+/A- invertidos | inverta branco e verde no HX711, ou rode a calibracao de novo |
| Peso "anda" sozinho | celula solta ou mesa balancando | aperte os parafusos da celula, apoie em superficie firme |
| Erro de calibracao alto | objeto fora do centro | centralize o objeto e repita |
| Site nao recebe (401) | chave errada | rode com `-Reconfigurar` e confira `HARDWARE_API_KEY` no servidor |

### Comandos manuais (Serial Monitor, 57600 baud)

`t` zera · `k1.000` calibra com 1 kg · `c-108080` define o fator na mao (valor medido para a celula do projeto) · `s` mostra fator e tara · `r` apaga a calibracao.

A ponte antiga continua funcionando se quiser passar a porta e a chave na mao:

```powershell
.\scripts\bridge-hx711-online.ps1 -PortName COM18 -ApiUrl https://ecoengineers.azurewebsites.net/api/hardware/peso -ApiKey SUA_CHAVE
```

## 4. Posto conectado por Wi-Fi + MQTT (arquitetura da pre-banca)

```text
Posto (HX711 + leitor de QR + ESP32) --Wi-Fi/MQTT--> Broker --> Servidor --> App/site
```

- `posto_wifi_mqtt/posto_wifi_mqtt.ino` — le o QR da caixa e o peso estavel e publica em
  `linha-01/posto-03/validacao` `{"caixa":"<caixa>","peso":2.451}`. Assina
  `linha-01/posto-03/resultado` e acende LED verde (aprovada) ou vermelho (retida).

O broker MQTT ja vem embutido no servidor (sem `MQTT_BROKER_URL`): TCP na porta `MQTT_PORT`
(padrao 1883, rede local) e WebSocket em `wss://<servidor>/mqtt` (funciona no Azure).
Login do posto no broker: usuario `hardware`, senha = `HARDWARE_API_KEY`.
Com o servidor no Azure, a porta 1883 nao fica exposta: use um broker externo
(`MQTT_BROKER_URL`) ou um servidor na rede local para o ESP32 publicar.

| Topico | Quem publica | Conteudo |
|---|---|---|
| `<linha>/<posto>/validacao` | posto | `{ "caixa": "...", "peso": 2.45 }` -> servidor valida e grava |
| `<linha>/<posto>/peso` | posto | `{ "peso": 2.45 }` -> leitura ao vivo na tela |
| `<linha>/<posto>/resultado` | servidor | resultado de toda validacao |
| `alertas/<linha>/<posto>` | servidor | so reprovacoes (o app Android assina) |

A linha e o codigo do posto sao cadastrados em **Cadastros > Postos e Linhas**. Se o posto tiver
camera vinculada, o servidor captura a imagem dela quando a validacao chega por MQTT.

Sem a placa, simule o posto:

```powershell
node scripts/simular-posto-mqtt.js --url wss://ecoengineers.azurewebsites.net/mqtt --key SUA_HARDWARE_API_KEY --linha linha-01 --posto posto-01
```

O caminho por HTTP/USB (secoes 1 a 3) continua valido para testes.

## 5. Camera Intelbras Mibo (RTSP) quando o servidor esta na nuvem (Azure/VPS)

O servidor no Azure nao esta na mesma rede da sua camera Mibo (que fica no seu Wi-Fi
local), entao ele nao consegue acessar o IP local dela diretamente. A solucao e a mesma
usada para o sensor de peso: uma ponte local.

```text
Camera Mibo (RTSP) -> notebook na mesma rede -> bridge-camera-online.ps1 -> servidor online -> Socket.IO -> tela do site
```

1. Cadastre a camera no site (menu **Cameras** > **Nova Camera** > RTSP > modo "Rede
   diferente do servidor"). Ao salvar, o site mostra o comando pronto pra copiar.
2. Cole o comando num PowerShell aberto num PC/notebook que esteja na mesma rede da
   camera, trocando `SUA_HARDWARE_API_KEY` pela mesma chave configurada no backend
   (`HARDWARE_API_KEY`). Exemplo:

```powershell
.\scripts\bridge-camera-online.ps1 -RtspUrl "rtsp://admin:CHAVE@192.168.1.50:554/cam/realmonitor?channel=1&subtype=0" -CameraId 3 -ApiUrl "https://ecoengineers.azurewebsites.net" -ApiKey "eco-hw-key-2026"
```

3. Deixe a janela aberta. O script tira uma foto a cada poucos segundos (`-IntervalSeconds`,
   padrao 2s) e manda pro servidor, que repassa em tempo real pra tela do site.
4. Se a camera estiver na **mesma rede do servidor** (ex: testando local, ou uma VPS na
   mesma rede), escolha o modo "Mesma rede do servidor" ao cadastrar — nesse caso o
   proprio backend acessa o RTSP direto, sem precisar da ponte.

## 6. Esteira: ESP32 do motor + ESP32 da balanca

A esteira de inspeção usa **duas placas ESP32** que conversam com o servidor por HTTP(S)
(polling), sem MQTT:

```text
Sensor de presença + motor -> ESP32 do motor   --Wi-Fi/HTTP--> Servidor <--Wi-Fi/HTTP-- ESP32 da balança <- HX711 + LEDs
                                                                  |
                                                       câmera (foto) + ChatGPT
```

| Placa | Sketch | O que faz |
|---|---|---|
| ESP32 do motor | `esteira_motor_esp32/esteira_motor_esp32.ino` | liga/para o motor da esteira; o sensor de presença para a esteira **na hora** quando a caixa chega na balança |
| ESP32 da balança | `esteira_balanca_esp32/esteira_balanca_esp32.ino` | lê o peso (HX711), avisa se está estável e acende o LED verde, laranja ou vermelho que o servidor mandar |

### Fluxo

1. A esteira anda. A caixa chega na balança e o **sensor de presença para o motor localmente**
   (não espera a rede).
2. O ESP32 do motor avisa o servidor (`caixa=1`). O servidor espera o peso **estável** do ESP32 da
   balança, tira a **foto** pela câmera e manda para o **ChatGPT** analisar.
3. Resultado:
   - **LED verde**: caixa aprovada, a esteira **volta a andar sozinha** (o servidor manda um `seq` novo).
   - **LED laranja / vermelho**: a esteira **fica parada** até alguém tirar a caixa da balança e
     apertar **Retomar** na página **Esteira** do site/app.
4. Depois de voltar a andar, o sensor só "rearma" quando fica livre por ~400 ms (a caixa saiu da
   balança), para a mesma caixa não parar a esteira de novo.

### Ligação - ESP32 do motor

Ponte H (L298N / L293D / BTS7960). Alimente o motor por fonte própria e **una o GND** da fonte,
do driver e do ESP32.

| Driver | ESP32 | Observação |
|---|---|---|
| ENA (PWM) | GPIO25 | L298N: tire o jumper do ENA. BTS7960: ligue em R_EN e L_EN |
| IN1 | GPIO26 | BTS7960: RPWM |
| IN2 | GPIO27 | BTS7960: LPWM |
| GND | GND | GND comum |
| OUT1 / OUT2 | motor | |

| Sensor IR de obstáculo | ESP32 |
|---|---|
| VCC | 3V3 |
| GND | GND |
| OUT | GPIO32 (ativo em LOW, `INPUT_PULLUP`) |

Constantes no topo do sketch: `VELOCIDADE` (0-255), `SENTIDO_DIRETO`, `PWM_FREQ_HZ`,
`SENSOR_ATIVO_LOW`, `DEBOUNCE_MS` (50), `REARME_MS` (400), `FAILSAFE_MS` (3000).
Para usar um **módulo de relé** simples no lugar da ponte H: `USAR_RELE = true`, relé no `PIN_RELE`
(GPIO33) e `RELE_ATIVO_HIGH = false` se o módulo for ativo em LOW (a maioria é).

### Ligação - ESP32 da balança

| De | Para | Observação |
|---|---|---|
| HX711 VCC | 3V3 | |
| HX711 GND | GND | |
| HX711 DT | GPIO16 | |
| HX711 SCK | GPIO4 | |
| LED verde (+) | GPIO25 | resistor de 220 Ω em série, (-) no GND |
| LED laranja (+) | GPIO26 | resistor de 220 Ω em série, (-) no GND |
| LED vermelho (+) | GPIO27 | resistor de 220 Ω em série, (-) no GND |

Célula de carga -> HX711: vermelho E+ | preto E- | branco A- | verde A+.

### O que editar nos dois sketches

```cpp
const char* WIFI_SSID        = "SUA_REDE";
const char* WIFI_PASSWORD    = "SUA_SENHA";
const char* BASE_URL         = "https://ecoengineers.azurewebsites.net";  // ou "http://192.168.0.10:4000" em teste local
const char* HARDWARE_API_KEY = "SUA_HARDWARE_API_KEY";                    // a mesma do backend
```

Com `https://` a placa usa TLS sem conferir o certificado (`setInsecure`); com `http://` usa conexão simples.

### Protocolo (referência)

| Placa | Requisição (header `x-api-key`) | Resposta |
|---|---|---|
| Motor (~300 ms) | `GET /api/esteira/dispositivo/motor?rodando=0\|1&sensor=0\|1&caixa=0\|1&seq=<último seq aplicado>` | `{"cmd":"andar"\|"parar","seq":123,"ligada":true,"estado":"andando"}` |
| Balança (~400 ms) | `GET /api/esteira/dispositivo/balanca?peso=1.234&estavel=0\|1` | `{"led":"apagado"\|"verde"\|"laranja"\|"vermelho","tarar_seq":5}` |

- `caixa=1` enquanto a placa parou por causa de uma caixa e ainda não recebeu um `seq` novo.
- `seq` é o último seq que a placa aplicou (`-1` logo depois de ligar, antes da primeira resposta).
  O servidor só considera `caixa=1` se o `seq` bater com a ordem atual dele.
- O motor só liga com `cmd="andar"` **e um `seq` novo**. `tarar_seq` diferente do anterior faz a
  balança tarar (botão de tara no site).

### Segurança (failsafe)

- **Ao ligar a placa do motor**, a primeira resposta só guarda o `seq`: o motor **não** liga sozinho
  depois de uma queda de energia. O site mostra a esteira parada e o operador aperta **Retomar**.
- **Sem resposta do servidor por 3 s** (ou sem Wi-Fi), o motor para e só volta com um `seq` novo
  (Retomar).
- O sensor é lido numa tarefa própria, então para o motor mesmo que a requisição HTTP esteja demorando.
- **ESP32 da balança sem contato com o servidor por 3 s**: o LED vermelho pisca devagar (~1 Hz)
  até a conexão voltar.

### Calibrar a balança da esteira (Serial Monitor, 115200 baud)

1. Abra o Serial Monitor em **115200 baud**, final de linha "Nova linha".
2. Balança vazia -> envie `t` (tara).
3. Coloque um peso conhecido de **1 kg** no centro -> envie `k1`.
   A placa calcula o fator e **grava na memória** (NVS), junto com a tara.
4. Confira a leitura e tire o peso.

Outros comandos: `c-108080` define o fator na mão · `s` mostra fator, tara e se há calibração
salva · `r` apaga a calibração (volta ao fator padrão -108080 e faz a tara). Sem calibração salva,
a placa usa o fator padrão e faz a tara ao ligar (ligue com a balança vazia).

### Bibliotecas e placa

1. **File > Preferences > Additional boards manager URLs**:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`, depois
   **Tools > Board > Boards Manager** > instale **esp32** (Espressif). Placa: **ESP32 Dev Module**.
2. **Library Manager**: instale **HX711 Arduino Library** (Bogdan Necula) e **ArduinoJson**
   (Benoit Blanchon, v7).
3. Se também estiver instalada a biblioteca **HX711** do **Rob Tillaart**, **remova** no Library
   Manager: ela tem o mesmo `HX711.h` e conflita com a do Bogdan Necula (erro de compilação).

### 6.1 Opção: balança no Arduino UNO (sem ESP32 da balança)

Se a balança já está no **Arduino UNO com HX711 calibrado**, dá para usá-lo no lugar do ESP32 da
balança. O UNO não tem Wi-Fi, então ele fica ligado por USB no **notebook ao lado da esteira** (o
mesmo que faz a ponte da câmera Mibo) e um script faz o papel do ESP32:

```text
Célula de carga -> HX711 -> Arduino UNO --USB--> ponte-balanca-esteira.bat (notebook) --Wi-Fi/internet--> servidor
                                  ^-- LEDs verde/laranja/vermelho comandados pela ponte (Lg / Ll / Lr / L0)
```

1. Ligue os LEDs no UNO, cada um com resistor de 220 Ω para o GND: **verde → D5**, **laranja → D6**,
   **vermelho → D7** (a balança continua em DT → D2 e SCK → D3).
2. Grave `hardware/arduino_hx711_weight` no UNO. **A calibração não se perde**: o upload não apaga a
   EEPROM. Confira no Serial Monitor (57600) com `s` → `"calibrada":true`.
3. Feche o Serial Monitor e dê dois cliques em **`scripts\ponte-balanca-esteira.bat`** (na primeira vez
   ele pede o endereço do site e a `HARDWARE_API_KEY`, igual ao `iniciar-balanca.bat`).
4. Na página **Esteira**, o card da balança fica "online" e mostra o peso.

O script manda o peso ~2,5 vezes por segundo, calcula se está estável (4 leituras dentro de 10 g),
repassa o LED que o servidor mandar e faz a tara quando alguém aperta "Zerar balança". Se o notebook
ou a internet cair, o UNO **pisca o LED vermelho**. Não rode o `iniciar-balanca.bat` ao mesmo tempo
(a porta USB só aceita um programa).

### 6.2 Montagem do projeto (material que temos)

É a montagem usada na banca: **um ESP32** para o motor e o **UNO** para a balança, os LEDs e o display.

```text
                 ┌──────────── LADO DE FORÇA (12 V, fio grosso) ─────────────┐
Bateria 12V (+) ─┤ fusível 10 A ─ Botão liga/desliga ─ COM do relé           │
                 │                                       NO do relé ─ motor (vermelho)
Bateria 12V (−) ─┴──────────────────────────────────────────────── motor (azul)
                   (luz do botão: terceiro pino no (−) da bateria)

ESP32 (USB no notebook) ── relé:  VIN→VCC | GND→GND | D33 ─[LED vermelho]─ IN
                           (perna curta do LED no D33, perna longa no IN)
                        ── sensor de presença: 3V3→VCC | GND→GND | GPIO32→OUT

UNO (USB no notebook) ── HX711: D2 DT | D3 SCK | 5V | GND
                      ── LEDs (cada um com resistor de 220 Ω até o GND):
                         verde D5 | amarelo D6 (divergência) | vermelho D7
                      ── display LCD I2C: 5V | GND | SDA A4 | SCL A5
```

**Por que o LED no fio do IN.** O módulo de relé é de 5 V e o ESP32 só manda 3,3 V. Ligado direto,
o relé liga mas não solta (o LED verde do módulo fica fraco e o relé continua preso). O LED em série
"segura" uns 2 V: quando o ESP32 desliga, não passa corrente e o relé solta. De brinde, ele acende
junto com o motor. Não precisa de resistor nesse LED. Testado e funcionando. Alternativa: o conversor
de nível lógico (LV no 3V3, HV no VIN, D33→LV1, HV1→IN), que precisa soldar os pinos.

**Botão liga/desliga (redondo, com luz, 3 pinos).** Fica no (+) da bateria, antes do relé.
É a chave geral física do motor: desligado, a esteira não anda de jeito nenhum, mesmo que o
site mande. Serve de parada de emergência.

| Pino do botão | Liga em |
|---|---|
| Entrada (geralmente marcado com `+` ou o de cor diferente) | (+) da bateria, depois do fusível |
| Saída (carga) | COM do relé |
| Terceiro pino (luz) | (−) da bateria |

Se a luz não acender com 12 V, o botão é de lâmpada 220 V. Nesse caso deixe o terceiro pino
solto: o botão funciona normal, só não acende.

**Motor de vidro elétrico (Mabuchi 12 V).** Puxa vários amperes e um pico alto na partida. Use a
**bateria**; a fonte colmeia de 3 A pode desarmar. Nunca ligue fonte e bateria juntas. Andou ao
contrário: inverta vermelho e azul. Se tiver um diodo 1N4007/1N5408, ligue nos fios do motor, ao
contrário (faixa no +), para proteger o relé.

**Relé.** Os módulos "Arduino" de 5 V ligam com LOW. O sketch já vem com `USAR_RELE = true` e
`RELE_ATIVO_HIGH = false`; para desligar, ele solta o pino (vira entrada) e o próprio módulo
desliga o relé, porque os 3,3 V do ESP32 podem não bastar.

**LEDs.** A perna **maior** é o (+), que vai no pino; a menor vai no resistor de 220 Ω e
depois no GND. O amarelo faz o papel do "laranja" (divergência).
