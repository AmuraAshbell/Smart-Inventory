import * as users from '../services/user.service.js';
import { parse, schemas } from '../validators/index.js';
import { ok } from '../utils/index.js';

const id = (req) => parse(schemas.id, req.params.id);

export const list = async (req, res) => ok(res, await users.listUsers(parse(schemas.list, req.query)));

export const create = async (req, res) =>
  ok(res, await users.createStaff(parse(schemas.staff, req.body), req.user, req.ip), 'Akun dibuat', 201);

export const approve = async (req, res) =>
  ok(res, await users.decideRegistration(id(req), null, req.user, req.ip), 'Akun disetujui');

export const reject = async (req, res) => {
  const { reason } = parse(schemas.reject, req.body);
  ok(res, await users.decideRegistration(id(req), reason, req.user, req.ip), 'Akun ditolak');
};

export const status = async (req, res) => {
  const body = parse(schemas.status, req.body);
  ok(res, await users.setStatus(id(req), body.status, req.user, req.ip), 'Status diperbarui');
};
