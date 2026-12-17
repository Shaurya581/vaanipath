import type { Express } from 'express';
import request from 'supertest';

export async function bearer(app: Express, role = 'student') {
  const login = await request(app).post('/api/auth/demo').send({ role }).expect(200);
  return 'Bearer ' + login.body.token;
}
