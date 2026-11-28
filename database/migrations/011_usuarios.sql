-- ================================================================
-- EcoEngineers — Migration 011: gestão de usuários (aba Usuários do admin)
--   users.cargo / users.setor  -> já criadas pelo seed-users em alguns bancos
--   users.ativo                -> desativado não consegue entrar
--   users.ultimo_acesso        -> atualizado a cada login
--   users.criado_em            -> data de cadastro
--   users.role                 -> VARCHAR: admin | gestor | operador
-- Idempotente: seguro rodar mais de uma vez.
-- ================================================================

SET NAMES utf8mb4;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS cargo         VARCHAR(100) NULL,
  ADD COLUMN IF NOT EXISTS setor         VARCHAR(100) NULL,
  ADD COLUMN IF NOT EXISTS ativo         TINYINT(1) NOT NULL DEFAULT 1 COMMENT '0 = não consegue entrar',
  ADD COLUMN IF NOT EXISTS ultimo_acesso TIMESTAMP NULL,
  ADD COLUMN IF NOT EXISTS criado_em     TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE users
  MODIFY COLUMN role VARCHAR(20) NOT NULL DEFAULT 'operador';

UPDATE users SET role = 'operador' WHERE role NOT IN ('admin', 'gestor', 'operador');

SELECT 'Migration 011 aplicada com sucesso.' AS status;
