# Ponte da balanca da ESTEIRA: Arduino UNO (USB) <-> servidor.
#
# O UNO nao tem Wi-Fi, entao este script (no notebook ao lado da esteira) faz
# o papel do "ESP32 da balanca":
#   - le o peso que o UNO manda pela USB e calcula se esta estavel;
#   - a cada ~0,4 s consulta o servidor:
#       GET /api/esteira/dispositivo/balanca?peso=0.812&estavel=1
#     e recebe { led, tarar_seq };
#   - repassa o LED para o UNO (comando Lg / Ll / Lr / L0) e, se pedirem
#     "Zerar balanca" no site/app, manda a tara (t).
#   - com a SIMULACAO de peso ligada no site, o servidor devolve peso_exibir e
#     o script manda esse peso para a telinha (P0.300); desligada, manda Px.
#     Consulta o servidor mesmo sem leitura da balanca (HX711 sem sinal).
# Se o script parar ou a internet cair, o UNO pisca o LED vermelho.
#
# Uso: clique duas vezes em scripts\ponte-balanca-esteira.bat
#   ou: powershell -ExecutionPolicy Bypass -File scripts\ponte-balanca-esteira.ps1 [-PortName COM10]
# Feche o Serial Monitor e o iniciar-balanca antes (a porta so aceita um programa).

param(
  [string]$PortName,
  [switch]$Reconfigurar,
  [string]$ApiBase,      # opcional: usa este endereco em vez do salvo (ex: http://localhost:4000)
  [string]$ApiKey,       # opcional: usa esta chave em vez da salva
  [int]$IntervaloMs = 400,
  [int]$JanelaEstavel = 4,
  [double]$VariacaoEstavelKg = 0.010
)

. "$PSScriptRoot\balanca-comum.ps1"
# No Windows PowerShell 5.1 o SerialPort ja vem no .NET; no PowerShell 7 precisa do Add-Type.
try { Add-Type -AssemblyName System.IO.Ports -ErrorAction Stop } catch { }

if ($ApiBase -and $ApiKey) {
  $config = [pscustomobject]@{ ApiBase = $ApiBase.TrimEnd("/"); ApiKey = $ApiKey }
} else {
  $config = Get-BalancaConfig -Reconfigurar:$Reconfigurar
}
$url = "$($config.ApiBase)/api/esteira/dispositivo/balanca"
$headers = @{ "x-api-key" = $config.ApiKey }
$inv = [System.Globalization.CultureInfo]::InvariantCulture
$codigoLed = @{ verde = "g"; laranja = "l"; vermelho = "r"; apagado = "0" }

Write-Host ""
Write-Host "=== PONTE DA BALANCA DA ESTEIRA ===" -ForegroundColor Cyan
Write-Host "Servidor: $url"
Write-Host "Deixe esta janela aberta (pode minimizar). Ctrl+C para parar."

while ($true) {
  $porta = $PortName
  if (-not $porta) {
    $achado = Find-ArduinoPort
    if ($achado) { $porta = $achado.Porta; Write-Host "Arduino encontrado: $($achado.Nome)" -ForegroundColor Green }
  }
  if (-not $porta) {
    Write-Host "Arduino nao encontrado. Conecte o cabo USB... (tentando de novo em 5s)" -ForegroundColor Yellow
    Start-Sleep -Seconds 5
    continue
  }

  $sp = [System.IO.Ports.SerialPort]::new($porta, 57600)
  $sp.ReadTimeout = 100
  $sp.NewLine = "`n"
  try {
    try { $sp.Open() } catch { throw "Nao consegui abrir $porta (feche o Serial Monitor ou outro programa usando a porta)." }
    Start-Sleep -Milliseconds 2500   # abrir a porta reinicia o UNO

    $janela = @()
    $ultimoPeso = $null
    $tararSeq = $null
    $ledAtual = $null
    $proximaConsulta = Get-Date
    $falhasSeguidas = 0
    $pesoTela = $null

    while ($true) {
      # 1) le tudo que o UNO mandou
      try {
        $linha = $sp.ReadLine().Trim()
        if ($linha.StartsWith('{"peso"')) {
          $peso = [double](($linha | ConvertFrom-Json).peso)
          $ultimoPeso = $peso
          $janela = @(@($janela) + $peso | Select-Object -Last $JanelaEstavel)
        } elseif ($linha -match '"error"') {
          Write-Warning "Arduino: $linha"
        }
      } catch [System.TimeoutException] {
        if ([System.IO.Ports.SerialPort]::GetPortNames() -notcontains $porta) { throw "Arduino desconectado ($porta)" }
      }

      # 2) consulta o servidor no intervalo
      if ((Get-Date) -lt $proximaConsulta) { continue }
      $proximaConsulta = (Get-Date).AddMilliseconds($IntervaloMs)

      $estavel = 0
      if ($janela.Count -ge $JanelaEstavel) {
        $variacao = (($janela | Measure-Object -Maximum).Maximum) - (($janela | Measure-Object -Minimum).Minimum)
        if ($variacao -le $VariacaoEstavelKg) { $estavel = 1 }
      }
      $pesoTxt = if ($null -ne $ultimoPeso) { $ultimoPeso.ToString("0.000", $inv) } else { "" }

      try {
        $r = Invoke-RestMethod -Uri "$url`?peso=$pesoTxt&estavel=$estavel" -Headers $headers -TimeoutSec 3

        # Peso simulado (apresentacao): mostra na telinha o peso que o servidor mandar
        $novoPesoTela = if ($null -ne $r.peso_exibir) { "P" + ([double]$r.peso_exibir).ToString("0.000", $inv) } else { "Px" }
        if ($novoPesoTela -ne $pesoTela) {
          $sp.WriteLine($novoPesoTela)
          if ($novoPesoTela -eq "Px") { Write-Host "Simulacao desligada: telinha volta para a balanca." }
          else { Write-Host ("Peso simulado na telinha: {0} kg" -f $novoPesoTela.Substring(1)) -ForegroundColor Magenta }
          $pesoTela = $novoPesoTela
        }
        $falhasSeguidas = 0
        $cor = if ($codigoLed.ContainsKey([string]$r.led)) { $codigoLed[[string]$r.led] } else { "0" }
        $sp.WriteLine("L$cor")   # repete sempre: mantem o UNO sabendo que ha conexao
        if ($r.led -ne $ledAtual) { Write-Host ("LED: {0}  (peso {1} kg)" -f $r.led, $pesoTxt); $ledAtual = $r.led }

        # Zerar balanca pedido no site/app (a primeira resposta so registra o numero)
        if ($null -ne $tararSeq -and [int]$r.tarar_seq -ne $tararSeq) {
          $sp.WriteLine("t")
          Write-Host "Balanca zerada a pedido do site/app." -ForegroundColor Green
          $janela = @()
        }
        $tararSeq = [int]$r.tarar_seq
      } catch {
        $falhasSeguidas++
        if ($falhasSeguidas -eq 1 -or $falhasSeguidas % 10 -eq 0) {
          Write-Warning "Sem resposta do servidor ($($_.Exception.Message)). O LED vermelho do UNO vai piscar."
        }
      }
    }
  } catch {
    Write-Host "Conexao interrompida: $($_.Exception.Message)" -ForegroundColor Yellow
  } finally {
    if ($sp.IsOpen) { $sp.Close() }
  }
  Write-Host "Reconectando em 3s..." -ForegroundColor Yellow
  Start-Sleep -Seconds 3
}
