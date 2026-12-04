import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { User } from './models.js';
import { HttpError } from './validation.js';
export const publicUser = (u) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
});
export function createAuth(secret) {
  if (typeof secret !== 'string' || secret.length < 32)
    throw new Error('Configure a unique JWT_SECRET of at least 32 characters.');
  return {
    issue(user) {
      return {
        token: jwt.sign({}, secret, {
          algorithm: 'HS256',
          subject: String(user._id),
          issuer: 'papertrail-inventory',
          audience: 'papertrail-client',
          expiresIn: '1h',
          jwtid: randomUUID(),
        }),
        expiresIn: 3600,
        user: publicUser(user),
      };
    },
    async required(req, res, next) {
      const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
      let payload;
      try {
        payload = jwt.verify(token || '', secret, {
          algorithms: ['HS256'],
          issuer: 'papertrail-inventory',
          audience: 'papertrail-client',
        });
        if (!/^[a-f\d]{24}$/i.test(payload.sub)) throw new Error('Invalid subject');
      } catch {
        throw new HttpError(401, 'Your session ended. Sign in to continue.');
      }
      const user = await User.findById(payload.sub);
      if (!user) throw new HttpError(401, 'Your session ended. Sign in to continue.');
      req.user = user;
      next();
    },
    admin(req, res, next) {
      if (req.user.role !== 'admin')
        throw new HttpError(403, 'Administrator access is required to manage books.');
      next();
    },
  };
}
