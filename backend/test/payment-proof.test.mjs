import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import express from 'express'
import { mountProofRoutes } from '../dist/gym/proof-routes.js'

test('payment proofs require an open owned bill with sufficient balance and a new reference', async (context) => {
  const billId = randomUUID()
  const memberId = randomUUID()
  let open = true
  let duplicate = false
  let paid = 0
  let created = 0
  const tx = {
    member: { findFirst: async () => ({ id: memberId }) },
    bill: { findFirst: async ({ where }) => open && where.membership.memberId === memberId
      ? { id: billId, amountPaise: 100000 } : null },
    payment: { aggregate: async () => ({ _sum: { amountPaise: paid } }), findFirst: async () => null },
    paymentSubmission: {
      findFirst: async () => duplicate ? { id: randomUUID() } : null,
      create: async () => { created++; return { id: randomUUID(), status: 'PENDING' } },
    },
  }
  const db = { $transaction: async (action, options) => {
    assert.equal(options.isolationLevel, 'Serializable')
    return action(tx)
  } }
  const app = express()
  app.use(express.json(), (_request, response, next) => {
    response.locals.account = { id: randomUUID() }
    next()
  })
  const admin = express.Router()
  const member = express.Router()
  mountProofRoutes(admin, member, db)
  app.use('/member', member)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  context.after(() => new Promise((resolve) => server.close(resolve)))
  const submit = () => fetch('http://127.0.0.1:' + server.address().port + '/member/payment-submissions', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ billId, amountPaise: 50000, reference: 'UPI123456' }),
  })
  assert.equal((await submit()).status, 201)
  open = false
  assert.equal((await submit()).status, 409)
  open = true
  paid = 60000
  assert.equal((await submit()).status, 409)
  paid = 0
  duplicate = true
  assert.equal((await submit()).status, 409)
  assert.equal(created, 1)
})
