import * as returnService from '../services/return.service.js';
import * as conditionService from '../services/condition.service.js';
import { parse, schemas } from '../validators/index.js';
import { returns, condition } from '../validators/return.js';
import { ok } from '../utils/index.js';
import { idempotent } from '../utils/idempotency.js';

export const list = async (req, res) =>
  ok(res, await returnService.list(parse(returns.list, req.query), req.user));

export const create = async (req, res) => {
  const body = parse(returns.create, req.body);
  await idempotent(req, res, body, 201, 'Pengembalian dicatat', (db) =>
    returnService.create(db, body, req.user, req.ip));
};

export const record = (kind) => async (req, res) => {
  const id = parse(schemas.id, req.params.id);
  const body = parse(condition[kind], req.body);
  const lost = kind === 'lost';
  await idempotent(req, res, body, lost ? 201 : 200, lost ? 'Laporan kehilangan dikirim, menunggu persetujuan Admin' : 'Stok diperbarui', (db) =>
    conditionService.record(db, kind, id, body, req.user, req.ip));
};
