CREATE TYPE "ProofStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');
CREATE TABLE "GymPaymentSettings" (
 "id" TEXT NOT NULL DEFAULT 'primary', "payeeName" VARCHAR(120) NOT NULL,
 "upiId" VARCHAR(120) NOT NULL, "paymentPhone" VARCHAR(16), "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "GymPaymentSettings_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "PaymentSubmission" (
 "id" UUID NOT NULL, "billId" UUID NOT NULL, "memberId" UUID NOT NULL,
 "amountPaise" INTEGER NOT NULL, "reference" VARCHAR(120) NOT NULL,
 "screenshot" BYTEA, "screenshotMime" VARCHAR(20),
 "status" "ProofStatus" NOT NULL DEFAULT 'PENDING', "reviewedById" UUID,
 "reviewedAt" TIMESTAMP(3), "rejectionReason" VARCHAR(250), "paymentId" UUID,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "PaymentSubmission_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PaymentSubmission_paymentId_key" ON "PaymentSubmission"("paymentId");
CREATE INDEX "PaymentSubmission_status_createdAt_idx" ON "PaymentSubmission"("status", "createdAt");
CREATE INDEX "PaymentSubmission_memberId_createdAt_idx" ON "PaymentSubmission"("memberId", "createdAt");
ALTER TABLE "PaymentSubmission" ADD CONSTRAINT "PaymentSubmission_billId_fkey" FOREIGN KEY ("billId") REFERENCES "Bill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentSubmission" ADD CONSTRAINT "PaymentSubmission_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "Member"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentSubmission" ADD CONSTRAINT "PaymentSubmission_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
