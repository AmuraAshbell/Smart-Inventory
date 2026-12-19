import { pool } from '../config/db.js';
import * as crud from '../services/crud.js';
import * as masters from '../services/master.service.js';
import * as items from '../services/item.service.js';
import { parse, schemas } from '../validators/index.js';
import { master } from '../validators/master.js';
import { AppError, ok } from '../utils/index.js';

const searchColumns = {
  categories: ['name'],
  locations: ['name', 'room_code'],
  items: ['name', 'item_code'],
};

export function controller(table) {
  const service = table === 'items'
    ? { create: items.create, update: items.update }
    : {
        create: (...args) => masters.create(table, ...args),
        update: (...args) => masters.update(table, ...args),
      };
  const id = (req) => parse(schemas.id, req.params.id);

  return {
    async list(req, res) {
      const query = parse(table === 'items' ? master.itemList : master.list, req.query);
      if (req.user.role === 'PEMINJAM') query.status = 'ACTIVE';
      ok(res, await crud.list(table, query, searchColumns[table]));
    },
    async detail(req, res) {
      const row = await crud.find(pool, table, id(req));
      if (req.user.role === 'PEMINJAM' && row.status !== 'ACTIVE') {
        throw new AppError(404, 'Data tidak ditemukan');
      }
      ok(res, row);
    },
    async create(req, res) {
      const data = parse(master[table].create, req.body);
      ok(res, await service.create(data, req.user, req.ip), 'Data dibuat', 201);
    },
    async update(req, res) {
      const data = parse(master[table].update, req.body);
      ok(res, await service.update(id(req), data, req.user, req.ip), 'Data diperbarui');
    },
    async archive(req, res) {
      ok(res, await service.update(id(req), { status: 'ARCHIVED' }, req.user, req.ip), 'Data diarsipkan');
    },
  };
}
