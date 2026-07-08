/*
  Warnings:

  - You are about to drop the column `checkInAt` on the `SessionProgress` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "SessionProgress" DROP COLUMN "checkInAt",
ADD COLUMN     "checkedInAt" TIMESTAMP(3);
