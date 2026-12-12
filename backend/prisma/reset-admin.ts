import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { createDatabaseClient } from '../src/db.js'

const { DATABASE_URL, ADMIN_RESET_PHONE, ADMIN_RESET_PASSWORD } = process.env
if (!DATABASE_URL || !ADMIN_RESET_PHONE || !/^\+[1-9]\d{7,14}$/.test(ADMIN_RESET_PHONE) ||
    !ADMIN_RESET_PASSWORD || ADMIN_RESET_PASSWORD.length < 12 ||
    Buffer.byteLength(ADMIN_RESET_PASSWORD) > 72) {
  throw new Error('Set DATABASE_URL, ADMIN_RESET_PHONE in international format, and ADMIN_RESET_PASSWORD (12–72 bytes).')
}

const database = createDatabaseClient(DATABASE_URL)
try {
  const admin = await database.user.findUnique({ where: { phone: ADMIN_RESET_PHONE }, select: { id: true, role: true, active: true } })
  if (!admin || admin.role !== 'ADMIN' || !admin.active) throw new Error('No active admin has that mobile number. No changes made.')
  const hash = await bcrypt.hash(ADMIN_RESET_PASSWORD, 12)
  await database.$transaction(async (transaction) => {
    await transaction.user.update({ where: { id: admin.id }, data: { passwordHash: hash, accountActivatedAt: new Date() } })
    await transaction.session.updateMany({ where: { userId: admin.id, revokedAt: null }, data: { revokedAt: new Date() } })
    await transaction.auditLog.create({ data: { actorId: admin.id, action: 'ADMIN_PASSWORD_RECOVERED', entityType: 'User', entityId: admin.id } })
  })
  console.log('Admin password changed and prior sessions revoked.')
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Admin recovery failed.')
  process.exitCode = 1
} finally {
  await database.$disconnect()
}
