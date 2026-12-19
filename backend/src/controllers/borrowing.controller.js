import * as service from '../services/borrowing.service.js';
import { parse, schemas } from '../validators/index.js';
import { borrowing } from '../validators/borrowing.js';
import { extra } from '../validators/extra.js';
import { ok } from '../utils/index.js';

const id = (req) => parse(schemas.id, req.params.id);

export const list = async (req, res) => ok(res, await service.list(parse(borrowing.list, req.query), req.user));
export const detail = async (req, res) => ok(res, await service.detail(id(req), req.user));
export const create = async (req, res) =>
  ok(res, await service.create(parse(borrowing.create, req.body), req.user, req.ip), 'Permintaan dikirim', 201);
export const approve = async (req, res) => {
  const dates = parse(extra.approveDates, req.body ?? {});
  ok(res, await service.approve(id(req), dates, req.user, req.ip), 'Peminjaman disetujui');
};
export const reject = async (req, res) => {
  const { reason } = parse(schemas.reject, req.body);
  ok(res, await service.reject(id(req), reason, req.user, req.ip), 'Peminjaman ditolak');
};
export const cancel = async (req, res) =>
  ok(res, await service.cancel(id(req), req.user, req.ip), 'Peminjaman dibatalkan');
