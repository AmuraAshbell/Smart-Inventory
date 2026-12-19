import session from 'express-session';
import createStore from 'express-mysql-session';
import { env } from './env.js';
import { pool } from './db.js';

if (env.sessionSecret.length < 32) throw new Error('SESSION_SECRET wajib minimal 32 karakter');

const MySQLStore = createStore(session);
export const sessionStore = new MySQLStore({ createDatabaseTable: false, expiration: 30 * 24 * 60 * 60 * 1000 }, pool);

export const sessionMiddleware = session({
  name: 'si.sid',
  secret: env.sessionSecret,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: env.production, maxAge: 8 * 60 * 60 * 1000 },
});
