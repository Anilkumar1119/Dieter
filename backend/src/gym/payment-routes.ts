import type { Router, RequestHandler } from 'express'
import { z } from 'zod'
import type { PrismaClient } from '../generated/prisma/client.js'
import { billingRenewal, gymToday } from './billing-dates.js'
import { issueDueBills, serializable } from './billing.js'
import { sendReceipt } from './receipt.js'
import { sendPdf, pdfDay, pdfMoney } from './pdf.js'

const packet = z.object({
  paymentId: z.uuid(),
  method: z.enum(['CASH', 'BANK_TRANSFER', 'OFFLINE_UPI']),
  amountPaise: z.number().int().positive(),
  receivedOn: z.iso.date(),
  reference: z.string().trim().max(120).transform((value) => value || null),
})
class PaymentConflict extends Error {}

export function mountBillingRoutes(admin: Router, member: Router, database: PrismaClient) {
  admin.get('/members/:id/bills/preview', async (request, response) => {
    const id = z.uuid().safeParse(request.params.id)
    if (!id.success) { response.status(400).json({ error: 'Choose a valid member.' }); return }
    const membership = await database.membership.findFirst({ where: { memberId: id.data, endsOn: null, member: { archivedAt: null } },
      include: { member: { include: { user: { select: { phone: true } } } }, currentPlan: true, pendingPlan: true } })
    if (!membership) { response.status(404).json({ error: 'Active membership not found.' }); return }
    const start = membership.nextBillingDate
    if (start > gymToday()) { response.status(409).json({ error: 'No bill is due yet.' }); return }
    const existing = await database.bill.findUnique({ where: { membershipId_periodStart: { membershipId: membership.id, periodStart: start } }, select: { id: true } })
    const plan = membership.pendingPlan ?? membership.currentPlan
    response.json({ member: membership.member.fullName, mobile: membership.member.user.phone,
      plan: plan.name, amountPaise: plan.amountPaise, periodStart: start, periodEnd: billingRenewal(start, plan.intervalMonths, membership.cycleAnchorDate.getUTCDate()),
      dueDate: start, existingBillId: existing?.id ?? null })
  })
  admin.post('/billing/run', async (_request, response) => {
    response.json(await issueDueBills(database))
  })

  admin.post('/members/:id/bills/generate', async (request, response) => {
    const id = z.uuid().safeParse(request.params.id)
    if (!id.success) { response.status(400).json({ error: 'Choose a valid member.' }); return }
    const member = await database.member.findFirst({ where: { id: id.data, archivedAt: null }, select: { id: true } })
    if (!member) { response.status(404).json({ error: 'Member not found.' }); return }
    const result = await issueDueBills(database, new Date(), member.id)
    response.json({ bills: result.bills })
  })

  admin.post('/bills/:id/void', async (request, response) => {
    const id = z.uuid().safeParse(request.params.id)
    const input = z.object({ reason: z.string().trim().min(10).max(500) }).safeParse(request.body)
    if (!id.success || !input.success) { response.status(400).json({ error: 'Enter a reason of at least 10 characters.' }); return }
    const result = await serializable(database, async (tx) => {
      const bill = await tx.bill.findUnique({ where: { id: id.data }, select: { status: true,
        _count: { select: { payments: true, submissions: true } } } })
      if (!bill) return 'missing'
      if (bill.status !== 'OPEN' || bill._count.payments || bill._count.submissions) return 'conflict'
      const changed = await tx.bill.updateMany({ where: { id: id.data, status: 'OPEN' }, data: { status: 'VOID' } })
      if (!changed.count) return 'conflict'
      await tx.auditLog.create({ data: { actorId: response.locals.account.id, action: 'BILL_VOIDED',
        entityType: 'Bill', entityId: id.data, details: { reason: input.data.reason } } })
      return 'ok'
    }, true)
    if (result === 'missing') { response.status(404).json({ error: 'Bill not found.' }); return }
    if (result === 'conflict') { response.status(409).json({ error: 'Only unpaid bills without payment submissions can be voided.' }); return }
    response.json({ message: 'Bill voided.' })
  })

  admin.post('/bills/:id/payments', async (request, response) => {
    const billId = z.uuid().safeParse(request.params.id)
    const payment = packet.safeParse(request.body)
    if (!billId.success || !payment.success) {
      response.status(400).json({ error: 'Check the payment method, date and reference.' })
      return
    }
    const data = payment.data
    const day = new Date(data.receivedOn)
    const now = new Date()
    const today = gymToday(now)
    if (day > today) {
      response.status(400).json({ error: 'The payment date cannot be in the future.' })
      return
    }
    const date = day.getTime() === today.getTime() ? now : day
    const adminId: string = response.locals.account.id
    try {
      const result = await serializable(database, async (transaction) => {
        const previous = await transaction.payment.findUnique({ where: { id: data.paymentId } })
        if (previous) {
          if (previous.billId !== billId.data || previous.method !== data.method || previous.amountPaise !== data.amountPaise ||
              previous.reference !== data.reference || gymToday(previous.receivedAt).getTime() !== day.getTime()) {
            throw new PaymentConflict('This payment request was already used with other details.')
          }
          return { payment: previous, created: false }
        }
        const bill = await transaction.bill.findUnique({
          where: { id: billId.data },
          select: { id: true, periodStart: true, status: true, amountPaise: true },
        })
        if (!bill) return null
        if (bill.status !== 'OPEN') throw new PaymentConflict('This bill is no longer open.')
        if (day < bill.periodStart) throw new PaymentConflict('The payment date cannot be earlier than the billing period.')
        const { _sum } = await transaction.payment.aggregate({
          where: { billId: bill.id }, _sum: { amountPaise: true },
        })
        const remaining = bill.amountPaise - (_sum.amountPaise ?? 0)
        if (remaining <= 0) throw new PaymentConflict('This bill has no remaining balance.')
        if (data.amountPaise > remaining) throw new PaymentConflict('The payment exceeds the remaining balance.')
        if (data.method !== 'CASH' && !data.reference) throw new PaymentConflict('Enter the bank or UPI transaction reference.')
        if (data.reference && data.method !== 'CASH' && await transaction.payment.findFirst({ where: { reference: data.reference, method: data.method }, select: { id: true } })) throw new PaymentConflict('This transaction reference has already been recorded.')
        const receiptNumber = 'AIRFIT-' + data.paymentId.toUpperCase()
        const created = await transaction.payment.create({
          data: {
            id: data.paymentId, billId: bill.id, amountPaise: data.amountPaise, method: data.method,
            reference: data.reference, receivedAt: date, recordedById: adminId, receiptNumber,
          },
        })
        if (data.amountPaise === remaining) await transaction.bill.update({ where: { id: bill.id }, data: { status: 'PAID' } })
        await transaction.auditLog.create({
          data: { actorId: adminId, action: 'PAYMENT_RECORDED', entityType: 'Payment', entityId: created.id, details: { billId: bill.id } },
        })
        return { payment: created, created: true }
      }, true)
      if (!result) { response.status(404).json({ error: 'Bill not found.' }); return }
      response.status(result.created ? 201 : 200).json({
        payment: { id: result.payment.id, receiptNumber: result.payment.receiptNumber, amountPaise: result.payment.amountPaise },
      })
    } catch (error) {
      if (error instanceof PaymentConflict) {
        response.status(409).json({ error: error.message })
        return
      }
      throw error
    }
  })

  function receipt(memberOnly: boolean): RequestHandler {
    return async (request, response) => {
      const id = z.uuid().safeParse(request.params.id)
      if (!id.success) { response.status(404).json({ error: 'Receipt not found.' }); return }
      const payment = await database.payment.findFirst({
        where: {
          id: id.data,
          ...(memberOnly ? { bill: { membership: { member: { userId: response.locals.account.id } } } } : {}),
        },
        include: { bill: { include: { membership: { include: { member: { select: { fullName: true } } } } } } },
      })
      if (!payment) { response.status(404).json({ error: 'Receipt not found.' }); return }
      sendReceipt(response, payment, request.query.download === '1')
    }
  }

  function billPdf(memberOnly: boolean): RequestHandler {
    return async (request, response) => {
      const id = z.uuid().safeParse(request.params.id)
      if (!id.success) { response.status(404).json({ error: 'Bill not found.' }); return }
      const bill = await database.bill.findFirst({ where: { id: id.data,
        ...(memberOnly ? { membership: { member: { userId: response.locals.account.id } } } : {}) },
        include: { payments: true, membership: { include: { member: { include: { user: true } } } } } })
      if (!bill) { response.status(404).json({ error: 'Bill not found.' }); return }
      const paid = bill.payments.reduce((sum, payment) => sum + payment.amountPaise, 0)
      sendPdf(response, 'Membership bill', `airfit-bill-${bill.id}.pdf`, [
        ['Bill ID', bill.id], ['Member', bill.membership.member.fullName],
        ['Mobile', bill.membership.member.user.phone], ['Plan', bill.planName],
        ['Billing period', pdfDay(bill.periodStart) + ' to ' + pdfDay(new Date(bill.periodEnd.getTime() - 86400000))],
        ['Due date', pdfDay(bill.dueDate)], ['Plan fee', pdfMoney(bill.amountPaise)],
        ['Confirmed payments', pdfMoney(paid)], ['Balance due', pdfMoney(Math.max(0, bill.amountPaise - paid))],
        ['Status', bill.status === 'VOID' ? 'Void' : paid === bill.amountPaise ? 'Paid' : paid > 0 ? 'Partially paid' : 'Unpaid'],
      ])
    }
  }
  function receiptPdf(memberOnly: boolean): RequestHandler {
    return async (request, response) => {
      const id = z.uuid().safeParse(request.params.id)
      if (!id.success) { response.status(404).json({ error: 'Receipt not found.' }); return }
      const payment = await database.payment.findFirst({ where: { id: id.data,
        ...(memberOnly ? { bill: { membership: { member: { userId: response.locals.account.id } } } } : {}) },
        include: { bill: { include: { membership: { include: { member: true } } } } } })
      if (!payment) { response.status(404).json({ error: 'Receipt not found.' }); return }
      sendPdf(response, 'Payment receipt', `airfit-receipt-${payment.id}.pdf`, [
        ['Receipt number', payment.receiptNumber], ['Bill ID', payment.billId],
        ['Member', payment.bill.membership.member.fullName], ['Plan', payment.bill.planName],
        ['Amount received', pdfMoney(payment.amountPaise)], ['Payment date', pdfDay(payment.receivedAt)],
        ['Method', payment.method.replaceAll('_', ' ')],
        ...(payment.reference ? [['Transaction reference', payment.reference] as [string, string]] : []),
      ])
    }
  }
  admin.get('/bills/:id/pdf', billPdf(false))
  member.get('/bills/:id/pdf', billPdf(true))
  admin.get('/payments/:id/receipt.pdf', receiptPdf(false))
  member.get('/payments/:id/receipt.pdf', receiptPdf(true))

  admin.get('/payments/:id/receipt', receipt(false))
  member.get('/payments/:id/receipt', receipt(true))
}
