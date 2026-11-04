-- ================================================================
-- EcoEngineers — Migration 009: clientes, lotes e satisfação
-- Visão por cliente (ex: Honda): cada envio é um LOTE de um produto,
-- de uma safra/lote de produção, com N caixas (uma etiqueta por caixa).
--   clientes             -> quem recebe (aparece como DESTINO na etiqueta)
--   lotes                -> envio: produto, safra, nº de caixas, status de
--                           expedição/entrega e a avaliação do cliente
--   etiquetas.lote_id    -> qual lote a caixa pertence ("Caixa 3 de 10")
--   ocorrencias_cliente  -> problemas que o cliente encontrou (escapes)
--   validacoes.tipo_resolucao -> reprovada foi corrigida ou descartada (perda)
--   produtos.valor_unitario   -> valor de cada caixa, para medir perdas em R$
-- Idempotente: seguro rodar mais de uma vez.
-- ================================================================

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS clientes (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nome        VARCHAR(120) NOT NULL,
  contato     VARCHAR(160) NULL COMMENT 'Pessoa/e-mail/telefone de contato no cliente',
  ativo       TINYINT(1) NOT NULL DEFAULT 1,
  criado_em   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_clientes_nome (nome)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lotes (
  id                     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  codigo                 VARCHAR(40)  NOT NULL,
  cliente_id             INT UNSIGNED NOT NULL,
  produto_id             INT UNSIGNED NOT NULL,
  safra                  VARCHAR(60)  NULL COMMENT 'Safra / lote de produção (ex: OP-2026-118)',
  data_producao          DATE         NULL,
  quantidade_caixas      INT          NOT NULL,
  pedido_referencia      VARCHAR(120) NULL,
  local_entrega          VARCHAR(160) NULL,
  status                 ENUM('em_preparo','expedido','entregue') NOT NULL DEFAULT 'em_preparo',
  expedido_em            TIMESTAMP NULL,
  entregue_em            TIMESTAMP NULL,
  satisfacao_nota        TINYINT      NULL COMMENT '1 a 5',
  satisfacao_comentario  TEXT         NULL,
  avaliado_em            TIMESTAMP NULL,
  criado_por             INT          NULL,
  criado_em              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_lotes_codigo (codigo),
  KEY idx_lotes_cliente (cliente_id, criado_em),
  CONSTRAINT fk_lote_cliente FOREIGN KEY (cliente_id) REFERENCES clientes(id),
  CONSTRAINT fk_lote_produto FOREIGN KEY (produto_id) REFERENCES produtos(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE etiquetas
  ADD COLUMN IF NOT EXISTS lote_id INT UNSIGNED NULL COMMENT 'Lote ao qual a caixa pertence',
  ADD COLUMN IF NOT EXISTS volume  INT NULL COMMENT 'Número da caixa dentro do lote';

ALTER TABLE etiquetas ADD INDEX idx_etiquetas_lote (lote_id);

ALTER TABLE produtos
  ADD COLUMN IF NOT EXISTS valor_unitario DECIMAL(12,2) NULL COMMENT 'Valor de cada caixa (R$), para medir perdas';

ALTER TABLE validacoes
  ADD COLUMN IF NOT EXISTS tipo_resolucao ENUM('corrigida','descartada') NULL COMMENT 'Como a reprovação foi tratada';

CREATE TABLE IF NOT EXISTS ocorrencias_cliente (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  lote_id         INT UNSIGNED NOT NULL,
  etiqueta_id     INT UNSIGNED NULL,
  tipo            ENUM('etiqueta_errada','item_errado','peso_divergente','avaria','atraso','outro') NOT NULL,
  quantidade      INT NOT NULL DEFAULT 1 COMMENT 'Caixas afetadas',
  descricao       TEXT NULL,
  registrado_por  INT NULL,
  criado_em       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ocorrencias_lote (lote_id),
  CONSTRAINT fk_ocorrencia_lote FOREIGN KEY (lote_id) REFERENCES lotes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SELECT 'Migration 009 aplicada com sucesso.' AS status;
