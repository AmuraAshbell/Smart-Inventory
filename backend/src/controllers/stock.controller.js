import * as service from '../services/stock.service.js';
import { parse, schemas } from '../validators/index.js';
import { stock } from '../validators/stock.js';
import { ok } from '../utils/index.js';
import { idempotent } from '../utils/idempotency.js';

export const receipts = async (req, res) => ok(res, await service.receipts(parse(stock.list, req.query)));

export const history = async (req, res) =>
  ok(res, await service.history(parse(schemas.id, req.params.id), parse(stock.list, req.query)));

export const receive = async (req, res) => {
  const body = parse(stock.receipt, req.body);
  await idempotent(req, res, body, 201, 'Stok diterima', (db) => service.receive(db, body, req.user, req.ip));
};

export const adjust = async (req, res) => {
  const body = parse(stock.adjustment, req.body);
  await idempotent(req, res, body, 201, 'Stok disesuaikan', (db) => service.adjust(db, body, req.user, req.ip));
};
