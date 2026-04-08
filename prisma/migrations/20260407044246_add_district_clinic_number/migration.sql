/*
  Warnings:

  - A unique constraint covering the columns `[clinicNumber]` on the table `clinics` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "clinics" ADD COLUMN     "clinicNumber" TEXT,
ADD COLUMN     "district" TEXT,
ALTER COLUMN "timezone" SET DEFAULT 'Asia/Tashkent';

-- CreateIndex
CREATE UNIQUE INDEX "clinics_clinicNumber_key" ON "clinics"("clinicNumber");
