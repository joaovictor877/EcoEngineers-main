'use strict';

/**
 * Controle da esteira de conferência.
 *
 * Peças físicas:
 *   - ESP32 do MOTOR: liga/desliga a esteira pelo driver e tem o sensor de
 *     presença da balança ligado direto nele. Quando o sensor vê uma caixa, o
 *     próprio ESP32 para o motor na hora (sem esperar a rede) e avisa o servidor.
 *   - ESP32 da BALANÇA: manda o peso (e se está estável) e acende o LED que o
 *     servidor mandar: verde, laranja ou vermelho.
 *   - Câmera Mibo: foto da caixa parada (QR da tampa + peças para o ChatGPT).
 *
 * Os dois ESP32 consultam o servidor a cada ~300 ms (HTTP), e a resposta já
 * traz a ordem: assim não precisam de porta aberta nem de broker.
 *
 * Estados:
 *   desligada     -> máquina desligada (motor parado, sem turno)
 *   andando       -> esteira rodando, esperando a próxima caixa
 *   conferindo    -> caixa parada na balança: pesando, fotografando, analisando
 *   parada_alerta -> LED laranja/vermelho: espera alguém tirar a caixa e Retomar
 *   pausada       -> parada manual (ou motor parou sozinho): espera Retomar
 *
 * O motor só arranca quando recebe um `seq` NOVO junto com "andar": depois de
 * parar por uma caixa ou por queda de conexão, ele fica parado até o servidor
 * mandar uma nova ordem (verde, Retomar ou Ligar).
 */

const ESTADOS = ['desligada', 'andando', 'conferindo', 'parada_alerta', 'pausada'];

function criarEsteira(deps) {
  const {
    dbQuery,
    io,
    executarValidacao,          // (input) => Promise<validação com .severidade>
    capturarFoto,               // (desdeMs) => Promise<arquivo|null>
    emitirAlerta = () => {},
    resolverPostoId = async () => null,
    agora = () => Date.now(),
    config = {},
  } = deps;

  const cfg = {
    assentarMs: 1200,        // espera a caixa assentar antes de aceitar o peso
    esperaPesoMs: 8000,      // tempo máximo esperando peso estável
    pausaVerdeMs: 1500,      // LED verde aceso antes da esteira voltar a andar
    offlineMs: 3000,         // sem contato há mais que isso = dispositivo offline
    motorParadoMs: 6000,     // motor parado sem caixa por mais que isso = pausa
    ...config,
  };

  let estado = {
    ligada: false, estado: 'desligada', turno_id: null, motor_cmd: 'parar', motor_seq: 0,
    led: 'apagado', tarar_seq: 0, alerta_severidade: null, alerta_texto: null, ultima_validacao_id: null,
  };
  const dispositivos = {
    motor: { visto: 0, rodando: false, sensor: false, paradoDesde: 0 },
    balanca: { visto: 0, peso: null, estavel: false },
  };
  const leituras = [];           // [{ ts, peso, estavel }] — últimos segundos
  let ultimaOrdemAndar = 0;
  let conferencia = null;        // { inicio, etapa }
  let ultimoPesoEmitido = 0;
  let carregado = null;

  // Simulação da balança (apresentação / balança com defeito). Fica só na
  // memória: reiniciar o servidor desliga. Ligada, o peso de cada caixa é o
  // peso cadastrado do produto da etiqueta (com uma variação pequena), ou um
  // peso fora da tolerância quando "divergir" estiver armado.
  const simulacao = { ativa: false, divergir: false, ignorarImagem: false, peso: 0 };

  function setSimulacao(campos = {}) {
    if (typeof campos.ativa === "boolean") { simulacao.ativa = campos.ativa; if (!campos.ativa) simulacao.divergir = false; }
    if (typeof campos.divergir === "boolean") simulacao.divergir = campos.divergir;
    if (typeof campos.ignorarImagem === "boolean") simulacao.ignorarImagem = campos.ignorarImagem;
    if (simulacao.divergir) simulacao.ativa = true;
    io.emit("esteira_estado", publico());
    return publico();
  }

  function pesoSimulado(produto) {
    const esperado = produto && produto.peso_esperado_kg != null ? Number(produto.peso_esperado_kg) : 0.25;
    const tol = produto && produto.tolerancia_kg != null ? Number(produto.tolerancia_kg) : 0.02;
    let p;
    if (simulacao.divergir) {
      p = esperado + Math.max(tol * 3, esperado * 0.3, 0.05);
      simulacao.divergir = false;
    } else {
      const amplitude = Math.min(tol * 0.4, 0.006);
      p = esperado + (Math.random() * 2 - 1) * amplitude;
    }
    p = Math.max(0, Math.round(p * 1000) / 1000);
    simulacao.peso = p;
    io.emit("peso_atualizado", { peso: p, dispositivo: "Balança da esteira", origem: "esteira", timestamp: new Date().toISOString() });
    io.emit("esteira_estado", publico());
    return p;
  }

  // ── Persistência ──────────────────────────────────────────

  async function carregar() {
    if (!carregado) {
      carregado = (async () => {
        const r = await dbQuery('SELECT * FROM esteira_estado WHERE id = 1');
        const row = r.rows[0];
        if (row) {
          estado = {
            ligada: !!Number(row.ligada),
            estado: ESTADOS.includes(row.estado) ? row.estado : 'desligada',
            turno_id: row.turno_id || null,
            motor_cmd: row.motor_cmd === 'andar' ? 'andar' : 'parar',
            motor_seq: Number(row.motor_seq) || 0,
            led: row.led || 'apagado',
            tarar_seq: Number(row.tarar_seq) || 0,
            alerta_severidade: row.alerta_severidade || null,
            alerta_texto: row.alerta_texto || null,
            ultima_validacao_id: row.ultima_validacao_id || null,
          };
        }
        // O servidor reiniciou no meio de uma conferência: não dá para saber
        // como ela terminou, então a esteira fica parada esperando o operador.
        if (estado.estado === 'conferindo') {
          await mudar({
            estado: 'parada_alerta', motor_cmd: 'parar', led: 'laranja', alerta_severidade: 'laranja',
            alerta_texto: 'O servidor reiniciou durante a conferência de uma caixa. Retire a caixa da balança e aperte Retomar.',
          });
        }
      })().catch((e) => { carregado = null; throw e; });
    }
    return carregado;
  }

  async function salvar() {
    await dbQuery(
      `UPDATE esteira_estado SET ligada = $1, estado = $2, turno_id = $3, motor_cmd = $4, motor_seq = $5,
              led = $6, tarar_seq = $7, alerta_severidade = $8, alerta_texto = $9, ultima_validacao_id = $10
       WHERE id = 1`,
      [estado.ligada ? 1 : 0, estado.estado, estado.turno_id, estado.motor_cmd, estado.motor_seq,
        estado.led, estado.tarar_seq, estado.alerta_severidade, estado.alerta_texto, estado.ultima_validacao_id]
    );
  }

  // Toda ordem de "andar" passa por ordemAndar(), que sobe o seq.
  async function mudar(campos) {
    estado = { ...estado, ...campos };
    await salvar();
    io.emit('esteira_estado', publico());
  }

  function ordemAndar() {
    ultimaOrdemAndar = agora();
    simulacao.peso = 0; // caixa saiu da balança
    return { motor_cmd: 'andar', motor_seq: estado.motor_seq + 1 };
  }

  function semAlerta() {
    return { alerta_severidade: null, alerta_texto: null };
  }

  // ── Comandos do operador (site / app) ─────────────────────

  async function ligar(usuarioId) {
    await carregar();
    if (estado.ligada) return publico();
    const ins = await dbQuery('INSERT INTO esteira_turnos (iniciado_por) VALUES ($1)', [usuarioId || null]);
    await mudar({ ligada: true, estado: 'andando', turno_id: ins.raw.insertId, led: 'apagado', ...semAlerta(), ...ordemAndar() });
    emitirAlerta({ nivel: 'info', tipo: 'esteira', titulo: 'Esteira ligada', mensagem: 'Novo turno iniciado. A esteira está trazendo as caixas.' });
    return publico();
  }

  async function desligar(usuarioId) {
    await carregar();
    if (!estado.ligada) return publico();
    if (estado.turno_id) {
      await dbQuery('UPDATE esteira_turnos SET encerrado_em = NOW(), encerrado_por = $1 WHERE id = $2', [usuarioId || null, estado.turno_id]);
    }
    await mudar({ ligada: false, estado: 'desligada', turno_id: null, motor_cmd: 'parar', led: 'apagado', ...semAlerta() });
    emitirAlerta({ nivel: 'info', tipo: 'esteira', titulo: 'Esteira desligada', mensagem: 'Turno encerrado. Ao ligar de novo começa um novo turno.' });
    return publico();
  }

  async function pausar() {
    await carregar();
    if (estado.estado !== 'andando') throw erroUso('Só dá para pausar com a esteira andando');
    await mudar({ estado: 'pausada', motor_cmd: 'parar', alerta_severidade: null, alerta_texto: 'Pausada pelo operador.' });
    return publico();
  }

  async function retomar() {
    await carregar();
    const podeRetomar = estado.estado === 'parada_alerta' || estado.estado === 'pausada'
      || (estado.estado === 'conferindo' && !conferencia);
    if (!estado.ligada) throw erroUso('A esteira está desligada: use Ligar');
    if (!podeRetomar) throw erroUso('A esteira não está parada');
    await mudar({ estado: 'andando', led: 'apagado', ...semAlerta(), ...ordemAndar() });
    return publico();
  }

  async function zerarBalanca() {
    await carregar();
    if (estado.estado === 'conferindo') throw erroUso('Espere terminar a conferência da caixa');
    await mudar({ tarar_seq: estado.tarar_seq + 1 });
    return publico();
  }

  function erroUso(msg) {
    const e = new Error(msg);
    e.status = 409;
    return e;
  }

  // ── Dispositivos ──────────────────────────────────────────

  /**
   * Consulta do ESP32 do motor (a cada ~300 ms).
   *   rodando: motor girando agora | sensor: tem caixa no sensor
   *   caixa:   o ESP32 parou o motor por causa de uma caixa e ainda não
   *            recebeu ordem nova (repete até o servidor tratar)
   *   seq:     a última ordem de "andar" que o ESP32 aplicou. O aviso de
   *            caixa só vale se for da ordem ATUAL: logo depois de liberar uma
   *            caixa verde, o ESP32 ainda manda "caixa=1" da caixa anterior
   *            até receber a ordem nova — sem isso viraria uma caixa fantasma.
   */
  async function consultaMotor({ rodando, sensor, caixa, seq }) {
    await carregar();
    const t = agora();
    const m = dispositivos.motor;
    if (rodando) m.paradoDesde = 0;
    else if (!m.paradoDesde || m.rodando) m.paradoDesde = t;
    Object.assign(m, { visto: t, rodando: !!rodando, sensor: !!sensor });

    const avisoDaOrdemAtual = seq === undefined || seq === null || Number(seq) === estado.motor_seq;
    if (caixa && avisoDaOrdemAtual && estado.estado === 'andando' && !conferencia) {
      await caixaDetectada();
    } else if (
      estado.estado === 'andando' && !rodando && !sensor && !caixa
      && t - ultimaOrdemAndar > cfg.motorParadoMs && m.paradoDesde && t - m.paradoDesde > cfg.motorParadoMs
    ) {
      // Mandamos andar, mas o motor está parado sem caixa há um tempo:
      // ele perdeu a conexão (e parou por segurança) ou travou.
      await mudar({
        estado: 'pausada', motor_cmd: 'parar', alerta_severidade: 'laranja',
        alerta_texto: 'O motor parou sem caixa no sensor (queda de conexão ou travamento). Confira a esteira e aperte Retomar.',
      });
      emitirAlerta({ nivel: 'alerta', tipo: 'esteira', titulo: 'Esteira parou sozinha', mensagem: estado.alerta_texto });
    }
    return { cmd: estado.motor_cmd, seq: estado.motor_seq, ligada: estado.ligada, estado: estado.estado };
  }

  /** Consulta do ESP32 da balança (a cada ~300-500 ms). */
  async function consultaBalanca({ peso, estavel }) {
    await carregar();
    const t = agora();
    const p = Number(peso);
    Object.assign(dispositivos.balanca, { visto: t, peso: Number.isFinite(p) ? p : null, estavel: !!estavel });
    if (Number.isFinite(p)) {
      leituras.push({ ts: t, peso: p, estavel: !!estavel });
      while (leituras.length && t - leituras[0].ts > 30000) leituras.shift();
      if (!simulacao.ativa && t - ultimoPesoEmitido > 1000) {
        ultimoPesoEmitido = t;
        io.emit('peso_atualizado', { peso: p, dispositivo: 'Balança da esteira', origem: 'esteira', timestamp: new Date(t).toISOString() });
      }
    }
    return { led: estado.led, tarar_seq: estado.tarar_seq, peso_exibir: simulacao.ativa ? simulacao.peso : null };
  }

  // ── Conferência de uma caixa ──────────────────────────────

  async function caixaDetectada() {
    const inicio = agora();
    conferencia = { inicio, etapa: 'pesando' };
    await mudar({ estado: 'conferindo', motor_cmd: 'parar', led: 'apagado', ...semAlerta() });
    conferencia.promessa = conferir(inicio)
      .catch(async (e) => {
        console.error('[Esteira] Falha na conferência:', e.message);
        await pararComAlerta('vermelho', `Falha ao conferir a caixa: ${e.message}`, null);
      })
      .finally(() => { conferencia = null; });
  }

  function esperarPesoEstavel(aPartirDe) {
    return new Promise((resolve) => {
      const limite = agora() + cfg.esperaPesoMs + Math.max(0, aPartirDe - agora());
      const tick = () => {
        const estaveis = leituras.filter((l) => l.ts >= aPartirDe && l.estavel);
        if (estaveis.length) return resolve(estaveis[estaveis.length - 1].peso);
        if (agora() >= limite) return resolve(null);
        setTimeout(tick, 100);
      };
      tick();
    });
  }

  async function conferir(inicio) {
    const simulando = simulacao.ativa;
    let peso;
    if (simulando) {
      await new Promise((r) => setTimeout(r, cfg.assentarMs));
      peso = pesoSimulado; // calculado quando o produto da etiqueta for conhecido
    } else {
      peso = await esperarPesoEstavel(inicio + cfg.assentarMs);
    }
    if (estado.estado !== 'conferindo') return; // desligada/pausada no meio
    if (peso === null) {
      await pararComAlerta('vermelho', 'A balança não mandou um peso estável. Confira a balança e a caixa e aperte Retomar.', null);
      return;
    }

    conferencia.etapa = 'fotografando';
    io.emit('esteira_estado', publico());
    const foto = await capturarFoto(inicio);
    if (estado.estado !== 'conferindo') return;

    conferencia.etapa = 'analisando';
    io.emit('esteira_estado', publico());
    const postoId = await resolverPostoId();
    const v = await executarValidacao({
      file: foto, pesoMedido: peso, origemPeso: 'balanca', origem: 'esteira',
      postoId, usuarioId: null, turnoId: estado.turno_id,
      ignorarImagem: simulando && simulacao.ignorarImagem,
    });
    // Tempo da caixa: do sensor (início) até a decisão. Só informativo —
    // se falhar, a conferência segue normalmente.
    if (v && v.id) {
      dbQuery('UPDATE validacoes SET duracao_ms = $1 WHERE id = $2', [Math.round(agora() - inicio), v.id])
        .catch((e) => console.warn('[Esteira] Não gravou o tempo da caixa:', e.message));
    }
    if (estado.estado !== 'conferindo') return;

    if (v.severidade === 'verde') {
      await mudar({ led: 'verde', ultima_validacao_id: v.id });
      await new Promise((r) => setTimeout(r, cfg.pausaVerdeMs));
      if (estado.estado !== 'conferindo') return;
      await mudar({ estado: 'andando', ...ordemAndar() });
      return;
    }

    const texto = (foto ? '' : 'Câmera sem imagem. ') + (v.motivo_divergencia || 'Divergência na conferência.');
    await pararComAlerta(v.severidade, texto, v);
  }

  async function pararComAlerta(severidade, texto, v) {
    await mudar({
      estado: 'parada_alerta', motor_cmd: 'parar', led: severidade,
      alerta_severidade: severidade, alerta_texto: texto,
      ultima_validacao_id: v ? v.id : estado.ultima_validacao_id,
    });
    const caixa = v && v.cliente_nome
      ? `caixa ${v.volume}/${v.volumes_total} do lote ${v.lote_codigo} (${v.cliente_nome})`
      : v && v.qrcode_lido ? `caixa ${v.qrcode_lido}` : 'caixa';
    emitirAlerta({
      nivel: 'alerta',
      tipo: 'esteira',
      severidade,
      titulo: severidade === 'vermelho' ? `ERRO GRAVE na esteira — ${caixa}` : `Divergência na esteira — ${caixa}`,
      mensagem: `${texto} Retire a caixa e aperte Retomar.`,
    });
  }

  // ── Leitura do estado ─────────────────────────────────────

  function publico() {
    const t = agora();
    const online = (d) => d.visto > 0 && t - d.visto <= cfg.offlineMs;
    return {
      ...estado,
      etapa: conferencia ? conferencia.etapa : null,
      dispositivos: {
        motor: { online: online(dispositivos.motor), rodando: dispositivos.motor.rodando, sensor: dispositivos.motor.sensor, visto_em: dispositivos.motor.visto || null },
        balanca: {
          online: online(dispositivos.balanca),
          peso: simulacao.ativa ? simulacao.peso : dispositivos.balanca.peso,
          estavel: simulacao.ativa ? true : dispositivos.balanca.estavel,
          visto_em: dispositivos.balanca.visto || null,
        },
      },
      simulacao: { ativa: simulacao.ativa, divergir: simulacao.divergir, ignorarImagem: simulacao.ignorarImagem },
    };
  }

  async function status() {
    await carregar();
    return publico();
  }

  return {
    carregar, status, ligar, desligar, pausar, retomar, zerarBalanca, setSimulacao,
    consultaMotor, consultaBalanca,
    // para testes
    _aguardarConferencia: () => (conferencia && conferencia.promessa) || Promise.resolve(),
  };
}

module.exports = { criarEsteira, ESTADOS };
