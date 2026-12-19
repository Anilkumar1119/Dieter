import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcryptjs'
import express from 'express'
import { createAuth } from '../dist/auth/routes.js'

test('admin login creates a session only for an active admin with a matching password', async (context) => {
  const passwordHash = await bcrypt.hash('test-password', 4)
  const admin = {
    id: randomUUID(), phone: '+919876543210', role: 'ADMIN', active: true,
    passwordHash, accountActivatedAt: new Date(),
  }
  let account = admin
  let sessions = 0
  let allowUpdate = true
  const database = {
    user: { findUnique: async () => account },
    $transaction: async (action) => action({
      user: { updateMany: async () => ({ count: allowUpdate ? 1 : 0 }) },
      session: { create: async ({ data }) => {
        sessions++
        return { id: randomUUID(), expiresAt: data.expiresAt }
      } },
    }),
  }
  const origin = 'http://localhost:5173'
  const app = express()
  app.use('/api/auth', createAuth(database, { secret: Buffer.alloc(32, 1), origin, secure: false }).router)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))
  const login = (password) => fetch('http://127.0.0.1:' + server.address().port + '/api/auth/admin/login', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: admin.phone, password }),
  })

  const success = await login('test-password')
  assert.equal(success.status, 200)
  assert.match(success.headers.get('set-cookie'), /gym_session=/)
  assert.match(success.headers.get('server-timing'), /account_lookup;dur=.*password_check;dur=.*session_create;dur=/)
  assert.equal((await success.json()).account.role, 'ADMIN')
  assert.equal(sessions, 1)

  assert.equal((await login('incorrect')).status, 401)
  account = { ...admin, active: false }
  assert.equal((await login('test-password')).status, 401)
  account = { ...admin, role: 'MEMBER' }
  assert.equal((await login('test-password')).status, 401)
  account = admin
  allowUpdate = false
  assert.equal((await login('test-password')).status, 401)
  assert.equal(sessions, 1)
})
