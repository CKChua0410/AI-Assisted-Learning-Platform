/*
  Warnings:

  - The values [ESSAY,ASSIGNMENT] on the enum `ExerciseType` will be removed. If these variants are still used in the database, this will fail.
  - You are about to drop the column `deadline` on the `Exercise` table. All the data in the column will be lost.

*/
-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('UPCOMING', 'LIVE', 'DONE');

-- CreateEnum
CREATE TYPE "ExerciseStatus" AS ENUM ('LOCKED', 'ACTIVE', 'COMPLETE');

-- CreateEnum
CREATE TYPE "StudentStatus" AS ENUM ('ON_TRACK', 'STRUGGLING', 'AHEAD');

-- AlterEnum
BEGIN;
CREATE TYPE "ExerciseType_new" AS ENUM ('QUIZ', 'CODING', 'MCQ');
ALTER TABLE "Exercise" ALTER COLUMN "exerciseType" TYPE "ExerciseType_new" USING ("exerciseType"::text::"ExerciseType_new");
ALTER TYPE "ExerciseType" RENAME TO "ExerciseType_old";
ALTER TYPE "ExerciseType_new" RENAME TO "ExerciseType";
DROP TYPE "public"."ExerciseType_old";
COMMIT;

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "durationMins" INTEGER NOT NULL DEFAULT 120,
ADD COLUMN     "sessionDate" TIMESTAMP(3),
ADD COLUMN     "sessionNumber" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "status" "SessionStatus" NOT NULL DEFAULT 'UPCOMING',
ADD COLUMN     "topics" TEXT;

-- AlterTable
ALTER TABLE "Exercise" DROP COLUMN "deadline",
ADD COLUMN     "expectedOutput" TEXT,
ADD COLUMN     "orderIndex" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "sampleSolution" TEXT,
ADD COLUMN     "starterCode" TEXT,
ADD COLUMN     "status" "ExerciseStatus" NOT NULL DEFAULT 'LOCKED';

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "seatNumber" TEXT;

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN     "attemptCount" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "errorMessage" TEXT,
ADD COLUMN     "feedback" TEXT,
ADD COLUMN     "score" DOUBLE PRECISION,
ADD COLUMN     "timeSpentMins" INTEGER;

-- CreateTable
CREATE TABLE "HintLog" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "exerciseId" INTEGER NOT NULL,
    "hintNumber" INTEGER NOT NULL,
    "hintText" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HintLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SessionProgress" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "courseId" INTEGER NOT NULL,
    "status" "StudentStatus" NOT NULL DEFAULT 'ON_TRACK',
    "overallScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idleMins" INTEGER NOT NULL DEFAULT 0,
    "helpRequested" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SessionProgress_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SessionProgress_studentId_courseId_key" ON "SessionProgress"("studentId", "courseId");

-- AddForeignKey
ALTER TABLE "HintLog" ADD CONSTRAINT "HintLog_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HintLog" ADD CONSTRAINT "HintLog_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionProgress" ADD CONSTRAINT "SessionProgress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SessionProgress" ADD CONSTRAINT "SessionProgress_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
