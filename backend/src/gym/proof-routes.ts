import { randomUUID } from 'node:crypto'
import type { Router, RequestHandler } from 'express'
import { z } from 'zod'
import type { PrismaClient } from '../generated/prisma/client.js'
import { serializable } from './billing.js'

const id = z.uuid()
const settingsInput = z.object({
  payeeName: z.string().trim().min(2).max(120),
  upiId: z.string().trim().regex(/^[A-Za-z0-9.\-_]{2,}@[A-Za-z0-9.\-_]{2,}$/).max(120),
  paymentPhone: z.union([z.string().trim().regex(/^\+[1-9]\d{7,14}$/), z.literal('')]).transform((value) => value || null),
})
const proofInput = z.object({
  billId: id, amountPaise: z.number().int().positive(), reference: z.string().trim().min(6).max(120),
  screenshot: z.string().max(1_500_000).optional(),
})
function decodeImage(input: string | undefined) {
  if (!input) return null
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(input)
  if (!match) return null
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length > 1024 * 1024 || bytes.length === 0) return null
  const png = bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  const jpeg = bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
  return (match[1] === 'png' && png) || (match[1] === 'jpeg' && jpeg) ? { bytes, mime: 'image/' + match[1] } : null
}
export function mountProofRoutes(admin: Router, member: Router, db: PrismaClient) {
  member.get('/payment-settings', async (_request, response) => {
    const settings = await db.gymPaymentSettings.findUnique({ where: { id: 'primary' } })
    response.json({ settings })
  })
  admin.get('/payment-settings', async (_request, response) => {
    response.json({ settings: await db.gymPaymentSettings.findUnique({ where: { id: 'primary' } }) })
  })
  admin.put('/payment-settings', async (request, response) => {
    const input = settingsInput.safeParse(request.body)
    if (!input.success) { response.status(400).json({ error: 'Check the payee, UPI ID and optional phone.' }); return }
    const settings = await db.$transaction(async (tx) => {
      const saved = await tx.gymPaymentSettings.upsert({ where: { id: 'primary' }, create: input.data, update: input.data })
      await tx.auditLog.create({ data: { actorId: response.locals.account.id, entityType: 'GymPaymentSettings', entityId: saved.id, action: 'PAYMENT_SETTINGS_CHANGED' } })
      return saved
    })
    response.json({ settings })
  })
  member.post('/payment-submissions', async (request, response) => {
    const input = proofInput.safeParse(request.body)
    const image = input.success ? decodeImage(input.data.screenshot) : null
    if (!input.success || (input.data.screenshot && !image)) {
      response.status(400).json({ error: 'Enter an amount and reference; screenshots must be PNG or JPEG under 1 MB.' }); return
    }
    // Serialize with bill voiding and payment recording so a proof cannot be attached to a closed bill.
    const outcome = await serializable(db, async (tx) => {
      const memberRecord = await tx.member.findFirst({ where: { userId: response.locals.account.id, archivedAt: null }, select: { id: true } })
      if (!memberRecord) return { error: 'Open bill not found.' } as const
      const bill = await tx.bill.findFirst({ where: { id: input.data.billId, status: 'OPEN',
        membership: { memberId: memberRecord.id } }, select: { id: true, amountPaise: true } })
      if (!bill) return { error: 'Open bill not found.' } as const
      const paid = await tx.payment.aggregate({ where: { billId: bill.id }, _sum: { amountPaise: true } })
      if (input.data.amountPaise > bill.amountPaise - (paid._sum.amountPaise ?? 0)) {
        return { error: 'The submitted amount exceeds the bill balance.' } as const
      }
      const [existingProof, existingPayment] = await Promise.all([
        tx.paymentSubmission.findFirst({ where: { reference: input.data.reference, status: { in: ['PENDING', 'CONFIRMED'] } }, select: { id: true } }),
        tx.payment.findFirst({ where: { method: 'OFFLINE_UPI', reference: input.data.reference }, select: { id: true } }),
      ])
      if (existingProof || existingPayment) return { error: 'This UPI reference has already been submitted or recorded.' } as const
      const submission = await tx.paymentSubmission.create({ data: { billId: bill.id, memberId: memberRecord.id,
        amountPaise: input.data.amountPaise, reference: input.data.reference,
        ...(image ? { screenshot: image.bytes, screenshotMime: image.mime } : {}) }, select: { id: true, status: true } })
      return { submission } as const
    })
    if ('error' in outcome) { response.status(409).json({ error: outcome.error }); return }
    response.status(201).json(outcome)
  })
  member.get('/payment-submissions', async (_request, response) => {
    response.json({ submissions: await db.paymentSubmission.findMany({ where: { member: { userId: response.locals.account.id } },
      select: { id: true, billId: true, amountPaise: true, reference: true, status: true, rejectionReason: true, createdAt: true },
      orderBy: { createdAt: 'desc' }, take: 30 }) })
  })
  admin.get('/payment-submissions', async (_request, response) => {
    response.json({ submissions: await db.paymentSubmission.findMany({ where: { status: 'PENDING' },
      select: { id: true, billId: true, amountPaise: true, reference: true, createdAt: true, screenshotMime: true,
        member: { select: { fullName: true, user: { select: { phone: true } } } } },
      orderBy: { createdAt: 'asc' }, take: 50 }) })
  })
  admin.get('/payment-submissions/:id/screenshot', async (request, response) => {
    const parsed = id.safeParse(request.params.id)
    if (!parsed.success) { response.sendStatus(404); return }
    const proof = await db.paymentSubmission.findUnique({ where: { id: parsed.data }, select: { screenshot: true, screenshotMime: true } })
    if (!proof?.screenshot || !proof.screenshotMime) { response.sendStatus(404); return }
    response.set('Cache-Control', 'private, no-store').set('Content-Disposition', 'attachment; filename="payment-proof"')
      .type(proof.screenshotMime).send(Buffer.from(proof.screenshot))
  })
  admin.post('/payment-submissions/:id/reject', async (request, response) => {
    const parsed = id.safeParse(request.params.id)
    const input = z.object({ reason: z.string().trim().min(3).max(250) }).safeParse(request.body)
    if (!parsed.success || !input.success) { response.status(400).json({ error: 'Enter a reason for rejection.' }); return }
    const updated = await db.$transaction(async (tx) => {
      const result = await tx.paymentSubmission.updateMany({ where: { id: parsed.data, status: 'PENDING' },
        data: { status: 'REJECTED', reviewedAt: new Date(), reviewedById: response.locals.account.id, rejectionReason: input.data.reason } })
      if (result.count) await tx.auditLog.create({ data: { actorId: response.locals.account.id, action: 'PROOF_REJECTED', entityType: 'PaymentSubmission', entityId: parsed.data } })
      return result.count
    })
    if (!updated) { response.status(409).json({ error: 'This proof was already reviewed.' }); return }
    response.sendStatus(204)
  })
  admin.post('/payment-submissions/:id/confirm', async (request, response) => {
    const parsed = id.safeParse(request.params.id)
    if (!parsed.success) { response.sendStatus(404); return }
    try {
      const result = await serializable(db, async (tx) => {
        const proof = await tx.paymentSubmission.findUnique({ where: { id: parsed.data }, include: { bill: true } })
        if (!proof || proof.status !== 'PENDING' || proof.bill.status !== 'OPEN') return null
        const claimed = await tx.paymentSubmission.updateMany({ where: { id: proof.id, status: 'PENDING' }, data: { status: 'CONFIRMED', reviewedAt: new Date(), reviewedById: response.locals.account.id } })
        if (!claimed.count) return null
        const already = await tx.payment.findFirst({ where: { method: 'OFFLINE_UPI', reference: proof.reference }, select: { id: true } })
        if (already) throw new Error('That UPI reference has already been recorded.')
        const sum = await tx.payment.aggregate({ where: { billId: proof.billId }, _sum: { amountPaise: true } })
        const balance = proof.bill.amountPaise - (sum._sum.amountPaise ?? 0)
        if (proof.amountPaise > balance || balance <= 0) throw new Error('The confirmed amount exceeds the bill balance.')
        const paymentId = randomUUID()
        await tx.payment.create({ data: { id: paymentId, billId: proof.billId, amountPaise: proof.amountPaise,
          method: 'OFFLINE_UPI', reference: proof.reference, receivedAt: new Date(), recordedById: response.locals.account.id,
          receiptNumber: 'AIRFIT-' + paymentId.toUpperCase() } })
        await tx.paymentSubmission.update({ where: { id: proof.id }, data: { paymentId } })
        if (proof.amountPaise === balance) await tx.bill.update({ where: { id: proof.billId }, data: { status: 'PAID' } })
        await tx.auditLog.create({ data: { actorId: response.locals.account.id, action: 'PROOF_CONFIRMED', entityType: 'PaymentSubmission', entityId: proof.id } })
        return paymentId
      }, true)
      if (!result) { response.status(409).json({ error: 'This proof or bill is no longer available.' }); return }
      response.status(201).json({ paymentId: result })
    } catch (error) {
      if (error instanceof Error && (error.message.startsWith('That UPI') || error.message.startsWith('The confirmed'))) {
        response.status(409).json({ error: error.message }); return
      }
      throw error
    }
  })
}
