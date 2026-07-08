-- DropIndex
DROP INDEX "Course_courseCode_key";

-- CreateIndex
CREATE UNIQUE INDEX "Course_courseCode_sessionNumber_key" ON "Course"("courseCode", "sessionNumber");