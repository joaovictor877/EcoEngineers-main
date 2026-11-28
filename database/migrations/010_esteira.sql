-- ================================================================
-- EcoEngineers — Migration 010: controle da esteira
--   esteira_turnos  -> cada vez que a máquina é ligada abre um turno; ao
--                      desligar ele é encerrado (no dia seguinte, ao ligar,
--                      começa outro e o histórico continua)
--   esteira_estado  -> uma linha só (id = 1) com o estado atual: ligada,
--                      o que a esteira está fazendo, o comando do motor e
--                      o LED aceso. Fica no banco para sobreviver a reinícios.
--   validacoes.severidade -> verde / laranja (divergência) / vermelho (erro grave)
--   validacoes.turno_id   -> em qual turno a caixa foi conferida
-- Idempotente: seguro rodar mais de uma vez.
-- ================================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS esteira_turnos (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  iniciado_em    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  encerrado_em   TIMESTAMP NULL,
  iniciado_por   INT NULL,
  encerrado_por  INT NULL,
  PRIMARY KEY (id),
  KEY idx_turnos_inicio (iniciado_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS esteira_estado (
  id                   TINYINT UNSIGNED NOT NULL,
  ligada               TINYINT(1)  NOT NULL DEFAULT 0,
  estado               VARCHAR(20) NOT NULL DEFAULT 'desligada' COMMENT 'desligada | andando | conferindo | parada_alerta | pausada',
  turno_id             INT UNSIGNED NULL,
  motor_cmd            VARCHAR(10) NOT NULL DEFAULT 'parar' COMMENT 'andar | parar',
  motor_seq            INT NOT NULL DEFAULT 0 COMMENT 'Sobe a cada ordem de andar: o motor só arranca com um número novo',
  led                  VARCHAR(10) NOT NULL DEFAULT 'apagado' COMMENT 'apagado | verde | laranja | vermelho',
  tarar_seq            INT NOT NULL DEFAULT 0 COMMENT 'Sobe quando alguém pede para zerar a balança',
  alerta_severidade    VARCHAR(10) NULL,
  alerta_texto         TEXT NULL,
  ultima_validacao_id  INT NULL,
  atualizado_em        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO esteira_estado (id) SELECT 1 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM esteira_estado WHERE id = 1);

ALTER TABLE validacoes
  ADD COLUMN IF NOT EXISTS severidade ENUM('verde','laranja','vermelho') NULL COMMENT 'Cor do LED que a conferência acendeu',
  ADD COLUMN IF NOT EXISTS turno_id   INT UNSIGNED NULL COMMENT 'Turno da esteira em que a caixa foi conferida';

ALTER TABLE validacoes
  MODIFY COLUMN origem ENUM('web','mqtt','esteira') NOT NULL DEFAULT 'web';

ALTER TABLE validacoes ADD INDEX idx_validacoes_turno (turno_id);

SELECT 'Migration 010 aplicada com sucesso.' AS status;
