import PDFDocument from 'pdfkit'
import type { Response } from 'express'

const inr = (value: number) => 'INR ' + (value / 100).toFixed(2)
const day = (value: Date) => new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' }).format(value)

export function sendPdf(response: Response, title: string, filename: string, rows: [string, string][]) {
  response.set('Cache-Control', 'private, no-store')
  response.set('Content-Disposition', `attachment; filename="${filename}"`)
  response.type('application/pdf')
  const document = new PDFDocument({ margin: 50, size: 'A4' })
  document.pipe(response)
  document.fontSize(22).fillColor('#14532d').text('Airfit')
  document.moveDown(0.4).fontSize(16).fillColor('#111827').text(title)
  document.moveDown(1)
  for (const [label, value] of rows) {
    document.fontSize(10).fillColor('#475569').text(label)
    document.fontSize(12).fillColor('#111827').text(value)
    document.moveDown(0.6)
  }
  document.end()
}
export const pdfMoney = inr
export const pdfDay = day
