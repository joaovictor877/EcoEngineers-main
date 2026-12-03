-- ================================================================
-- SmartIA — Migration 012: tempo de conferência + limpeza de exemplos
--   validacoes.duracao_ms -> tempo da caixa na esteira, do sensor até a
--                            decisão (medido pelo servidor; não muda nada
--                            nos componentes)
--   Remove os produtos, etiquetas e a câmera de EXEMPLO que as primeiras
--   migrations criavam, mas só se nada real estiver usando cada um.
--   Os dados de exemplo agora ficam só no modo Demonstração do site.
-- Idempotente: seguro rodar mais de uma vez.
-- ================================================================

SET NAMES utf8mb4;

ALTER TABLE validacoes
  ADD COLUMN IF NOT EXISTS duracao_ms INT NULL COMMENT 'Sensor até a decisão, em milissegundos (esteira)';

-- Etiquetas de exemplo que nunca foram lidas numa validação
DELETE FROM etiquetas
WHERE codigo_qr IN ('ECO-QR-SKU-1001-0001', 'ECO-QR-SKU-1002-0001', 'ECO-QR-SKU-1003-0001')
  AND lote_id IS NULL
  AND id NOT IN (SELECT etiqueta_id FROM validacoes WHERE etiqueta_id IS NOT NULL);

-- Produtos de exemplo sem etiqueta, lote ou validação
DELETE FROM produtos
WHERE sku IN ('SKU-1001', 'SKU-1002', 'SKU-1003')
  AND id NOT IN (SELECT produto_id FROM etiquetas WHERE produto_id IS NOT NULL)
  AND id NOT IN (SELECT produto_id FROM lotes WHERE produto_id IS NOT NULL)
  AND id NOT IN (SELECT produto_esperado_id FROM validacoes WHERE produto_esperado_id IS NOT NULL);

-- Câmera de exemplo do schema inicial, se continua com o endereço fictício
-- e nenhum posto usa
DELETE FROM cameras
WHERE nome = 'Câmera IP 01'
  AND url_stream = 'http://192.168.1.120:8080'
  AND id NOT IN (SELECT camera_id FROM postos_validacao WHERE camera_id IS NOT NULL);
