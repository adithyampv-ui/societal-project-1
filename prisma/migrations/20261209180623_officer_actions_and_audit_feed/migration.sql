-- AlterTable
ALTER TABLE "CompensationPayment" ADD COLUMN "approved_at" DATETIME;
ALTER TABLE "CompensationPayment" ADD COLUMN "market_value_inr" REAL;
ALTER TABLE "CompensationPayment" ADD COLUMN "multiplier" REAL;
ALTER TABLE "CompensationPayment" ADD COLUMN "solatium_inr" REAL;
ALTER TABLE "CompensationPayment" ADD COLUMN "solatium_pct" REAL;

-- AlterTable
ALTER TABLE "Grievance" ADD COLUMN "escalated_at" DATETIME;
ALTER TABLE "Grievance" ADD COLUMN "resolved_at" DATETIME;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CadastralSurvey" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "surveyorId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ASSIGNED',
    "measuredAreaSqm" REAL,
    "boundaryMismatchPct" REAL,
    "area_verified" BOOLEAN NOT NULL DEFAULT false,
    "boundary_verified" BOOLEAN NOT NULL DEFAULT false,
    "encroachmentNotes" TEXT,
    "revisionNotes" TEXT,
    "submittedAt" DATETIME,
    "reviewedById" TEXT,
    "reviewedAt" DATETIME,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CadastralSurvey_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CadastralSurvey_surveyorId_fkey" FOREIGN KEY ("surveyorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CadastralSurvey_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_CadastralSurvey" ("boundaryMismatchPct", "createdAt", "encroachmentNotes", "id", "is_demo", "measuredAreaSqm", "plotId", "reviewedAt", "reviewedById", "revisionNotes", "status", "submittedAt", "surveyorId", "updatedAt") SELECT "boundaryMismatchPct", "createdAt", "encroachmentNotes", "id", "is_demo", "measuredAreaSqm", "plotId", "reviewedAt", "reviewedById", "revisionNotes", "status", "submittedAt", "surveyorId", "updatedAt" FROM "CadastralSurvey";
DROP TABLE "CadastralSurvey";
ALTER TABLE "new_CadastralSurvey" RENAME TO "CadastralSurvey";
CREATE INDEX "CadastralSurvey_plotId_idx" ON "CadastralSurvey"("plotId");
CREATE INDEX "CadastralSurvey_surveyorId_idx" ON "CadastralSurvey"("surveyorId");
CREATE INDEX "CadastralSurvey_status_idx" ON "CadastralSurvey"("status");
CREATE INDEX "CadastralSurvey_is_demo_idx" ON "CadastralSurvey"("is_demo");
CREATE INDEX "CadastralSurvey_createdAt_idx" ON "CadastralSurvey"("createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
