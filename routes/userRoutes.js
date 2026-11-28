'use strict';

// Gestão de usuários — só o administrador acessa (aba "Usuários").
// GET    /api/usuarios            lista com último acesso e validações feitas
// POST   /api/usuarios            cria (nome, email, senha, perfil, cargo, setor)
// PUT    /api/usuarios/:id        edita dados, perfil e ativo
// PUT    /api/usuarios/:id/senha  redefine a senha
// DELETE /api/usuarios/:id        remove (se tiver histórico, sugere desativar)
//
// Proteções: o admin não se desativa, não se rebaixa e não se apaga, e o
// sistema nunca fica sem nenhum administrador ativo.

const express = require('express');
const bcrypt = require('bcrypt');

const PERFIS = ['admin', 'gestor', 'operador'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SENHA_MIN = 6;

module.exports = function (dbQuery, dbClient, io, authMiddleware) {
  const router = express.Router();

  function somenteAdmin(req, res, next) {
    if (!req.user || req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Só o administrador pode gerenciar usuários.' });
    }
    next();
  }
  router.use(authMiddleware, somenteAdmin);

  const texto = (v, max = 100) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));

  async function buscar(id) {
    const r = await dbQuery(
      'SELECT id, name, email, role, cargo, setor, ativo, ultimo_acesso, criado_em FROM users WHERE id = $1',
      [id]
    );
    return r.rows[0] || null;
  }

  async function adminsAtivos(excetoId) {
    const r = await dbQuery(
      "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND ativo = 1 AND id <> $1",
      [excetoId]
    );
    return Number(r.rows[0].n) || 0;
  }

  function formatar(u, validacoes = 0) {
    return {
      id: u.id,
      nome: u.name,
      email: u.email,
      perfil: PERFIS.includes(u.role) ? u.role : 'operador',
      cargo: u.cargo || '',
      setor: u.setor || '',
      ativo: u.ativo === undefined || u.ativo === null ? true : !!Number(u.ativo),
      ultimo_acesso: u.ultimo_acesso || null,
      criado_em: u.criado_em || null,
      validacoes: Number(validacoes) || 0,
    };
  }

  router.get('/', async (req, res) => {
    try {
      const r = await dbQuery(
        'SELECT id, name, email, role, cargo, setor, ativo, ultimo_acesso, criado_em FROM users ORDER BY ativo DESC, name'
      );
      let porUsuario = {};
      try {
        const v = await dbQuery('SELECT usuario_id, COUNT(*) AS n FROM validacoes WHERE usuario_id IS NOT NULL GROUP BY usuario_id');
        porUsuario = Object.fromEntries(v.rows.map((x) => [x.usuario_id, x.n]));
      } catch (_) { /* sem tabela de validações: conta zero */ }
      res.json(r.rows.map((u) => formatar(u, porUsuario[u.id])));
    } catch (err) {
      console.error('[Usuarios] Erro ao listar:', err.message);
      res.status(500).json({ error: 'Falha ao listar usuários' });
    }
  });

  router.post('/', async (req, res) => {
    const nome = texto(req.body.nome);
    const email = texto(req.body.email, 150).toLowerCase();
    const senha = String(req.body.senha || '');
    const perfil = req.body.perfil;
    if (!nome) return res.status(400).json({ error: 'Informe o nome.' });
    if (!EMAIL.test(email)) return res.status(400).json({ error: 'E-mail inválido.' });
    if (senha.length < SENHA_MIN) return res.status(400).json({ error: `A senha precisa de pelo menos ${SENHA_MIN} caracteres.` });
    if (!PERFIS.includes(perfil)) return res.status(400).json({ error: 'Escolha o perfil de acesso.' });
    try {
      const dup = await dbQuery('SELECT id FROM users WHERE email = $1', [email]);
      if (dup.rows[0]) return res.status(409).json({ error: 'Já existe um usuário com esse e-mail.' });
      const hash = await bcrypt.hash(senha, 10);
      const ins = await dbQuery(
        'INSERT INTO users (name, email, password_hash, role, cargo, setor, ativo) VALUES ($1,$2,$3,$4,$5,$6,1)',
        [nome, email, hash, perfil, texto(req.body.cargo) || null, texto(req.body.setor) || null]
      );
      res.status(201).json(formatar(await buscar(ins.raw.insertId)));
    } catch (err) {
      console.error('[Usuarios] Erro ao criar:', err.message);
      res.status(500).json({ error: 'Falha ao criar usuário' });
    }
  });

  router.put('/:id', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido' });
    try {
      const atual = await buscar(id);
      if (!atual) return res.status(404).json({ error: 'Usuário não encontrado' });

      const nome = req.body.nome !== undefined ? texto(req.body.nome) : atual.name;
      const email = req.body.email !== undefined ? texto(req.body.email, 150).toLowerCase() : atual.email;
      const perfil = req.body.perfil !== undefined ? req.body.perfil : atual.role;
      const ativo = req.body.ativo !== undefined ? !!req.body.ativo : !!Number(atual.ativo ?? 1);
      const cargo = req.body.cargo !== undefined ? texto(req.body.cargo) : (atual.cargo || '');
      const setor = req.body.setor !== undefined ? texto(req.body.setor) : (atual.setor || '');

      if (!nome) return res.status(400).json({ error: 'Informe o nome.' });
      if (!EMAIL.test(email)) return res.status(400).json({ error: 'E-mail inválido.' });
      if (!PERFIS.includes(perfil)) return res.status(400).json({ error: 'Perfil inválido.' });

      const eleMesmo = id === Number(req.user.id);
      if (eleMesmo && (!ativo || perfil !== 'admin')) {
        return res.status(400).json({ error: 'Você não pode desativar nem tirar o seu próprio acesso de administrador.' });
      }
      const deixaDeSerAdminAtivo = atual.role === 'admin' && Number(atual.ativo ?? 1) === 1 && (perfil !== 'admin' || !ativo);
      if (deixaDeSerAdminAtivo && (await adminsAtivos(id)) === 0) {
        return res.status(400).json({ error: 'O sistema precisa de pelo menos um administrador ativo.' });
      }
      if (email !== atual.email) {
        const dup = await dbQuery('SELECT id FROM users WHERE email = $1 AND id <> $2', [email, id]);
        if (dup.rows[0]) return res.status(409).json({ error: 'Já existe um usuário com esse e-mail.' });
      }

      await dbQuery(
        'UPDATE users SET name=$1, email=$2, role=$3, cargo=$4, setor=$5, ativo=$6 WHERE id=$7',
        [nome, email, perfil, cargo || null, setor || null, ativo ? 1 : 0, id]
      );
      res.json(formatar(await buscar(id)));
    } catch (err) {
      console.error('[Usuarios] Erro ao editar:', err.message);
      res.status(500).json({ error: 'Falha ao salvar usuário' });
    }
  });

  router.put('/:id/senha', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    const senha = String(req.body.senha || '');
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido' });
    if (senha.length < SENHA_MIN) return res.status(400).json({ error: `A senha precisa de pelo menos ${SENHA_MIN} caracteres.` });
    try {
      if (!(await buscar(id))) return res.status(404).json({ error: 'Usuário não encontrado' });
      const hash = await bcrypt.hash(senha, 10);
      await dbQuery('UPDATE users SET password_hash = $1 WHERE id = $2', [hash, id]);
      res.json({ ok: true });
    } catch (err) {
      console.error('[Usuarios] Erro ao redefinir senha:', err.message);
      res.status(500).json({ error: 'Falha ao redefinir a senha' });
    }
  });

  router.delete('/:id', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido' });
    if (id === Number(req.user.id)) return res.status(400).json({ error: 'Você não pode remover o seu próprio usuário.' });
    try {
      const atual = await buscar(id);
      if (!atual) return res.status(404).json({ error: 'Usuário não encontrado' });
      if (atual.role === 'admin' && Number(atual.ativo ?? 1) === 1 && (await adminsAtivos(id)) === 0) {
        return res.status(400).json({ error: 'O sistema precisa de pelo menos um administrador ativo.' });
      }
      await dbQuery('DELETE FROM users WHERE id = $1', [id]);
      res.json({ ok: true });
    } catch (err) {
      console.error('[Usuarios] Erro ao remover:', err.message);
      res.status(409).json({ error: 'Esse usuário tem histórico no sistema e não pode ser apagado. Desative-o em vez disso.' });
    }
  });

  return router;
};
