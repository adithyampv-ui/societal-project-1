-- AlterTable
ALTER TABLE "User" ADD COLUMN "district" TEXT;
ALTER TABLE "User" ADD COLUMN "taluk" TEXT;
ALTER TABLE "User" ADD COLUMN "village" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CompensationPayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "beneficiaryUserId" TEXT NOT NULL,
    "amountInr" REAL NOT NULL,
    "pfmsRef" TEXT,
    "paymentMode" TEXT NOT NULL DEFAULT 'PFMS_DBT',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "statusLabel" TEXT NOT NULL DEFAULT 'Pending',
    "financialYear" TEXT NOT NULL,
    "disbursedAt" DATETIME,
    "remarks" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CompensationPayment_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompensationPayment_beneficiaryUserId_fkey" FOREIGN KEY ("beneficiaryUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_CompensationPayment" ("amountInr", "beneficiaryUserId", "createdAt", "disbursedAt", "financialYear", "id", "pfmsRef", "plotId", "remarks", "status", "updatedAt") SELECT "amountInr", "beneficiaryUserId", "createdAt", "disbursedAt", "financialYear", "id", "pfmsRef", "plotId", "remarks", "status", "updatedAt" FROM "CompensationPayment";
DROP TABLE "CompensationPayment";
ALTER TABLE "new_CompensationPayment" RENAME TO "CompensationPayment";
CREATE INDEX "CompensationPayment_plotId_idx" ON "CompensationPayment"("plotId");
CREATE INDEX "CompensationPayment_beneficiaryUserId_idx" ON "CompensationPayment"("beneficiaryUserId");
CREATE INDEX "CompensationPayment_status_idx" ON "CompensationPayment"("status");
CREATE INDEX "CompensationPayment_financialYear_idx" ON "CompensationPayment"("financialYear");
CREATE INDEX "CompensationPayment_createdAt_idx" ON "CompensationPayment"("createdAt");
CREATE TABLE "new_Grievance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketNo" TEXT NOT NULL,
    "plotId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "assignedToId" TEXT,
    "category" TEXT NOT NULL,
    "subCategory" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolutionDays" INTEGER,
    "resolutionNotes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Grievance_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Grievance_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Grievance_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Grievance" ("assignedToId", "category", "createdAt", "description", "id", "plotId", "resolutionNotes", "status", "subject", "submittedById", "ticketNo", "updatedAt") SELECT "assignedToId", "category", "createdAt", "description", "id", "plotId", "resolutionNotes", "status", "subject", "submittedById", "ticketNo", "updatedAt" FROM "Grievance";
DROP TABLE "Grievance";
ALTER TABLE "new_Grievance" RENAME TO "Grievance";
CREATE UNIQUE INDEX "Grievance_ticketNo_key" ON "Grievance"("ticketNo");
CREATE INDEX "Grievance_plotId_idx" ON "Grievance"("plotId");
CREATE INDEX "Grievance_submittedById_idx" ON "Grievance"("submittedById");
CREATE INDEX "Grievance_assignedToId_idx" ON "Grievance"("assignedToId");
CREATE INDEX "Grievance_status_idx" ON "Grievance"("status");
CREATE INDEX "Grievance_createdAt_idx" ON "Grievance"("createdAt");
CREATE TABLE "new_Plot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotCode" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "village" TEXT NOT NULL,
    "taluk" TEXT NOT NULL,
    "surveyNumber" TEXT NOT NULL,
    "areaSqm" REAL NOT NULL,
    "areaAcres" REAL NOT NULL DEFAULT 0,
    "areaGuntas" INTEGER NOT NULL DEFAULT 0,
    "landType" TEXT NOT NULL,
    "acquisitionStage" TEXT NOT NULL DEFAULT 'IDENTIFIED',
    "statusLabel" TEXT NOT NULL DEFAULT 'Survey Pending',
    "marketValueInr" REAL NOT NULL DEFAULT 0,
    "compensationAmountInr" REAL NOT NULL DEFAULT 0,
    "compensationStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "geometryGeoJson" JSONB NOT NULL,
    "assignedSurveyorId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Plot_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Plot_assignedSurveyorId_fkey" FOREIGN KEY ("assignedSurveyorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Plot" ("acquisitionStage", "areaSqm", "assignedSurveyorId", "compensationAmountInr", "compensationStatus", "createdAt", "geometryGeoJson", "id", "landType", "latitude", "longitude", "plotCode", "projectId", "surveyNumber", "taluk", "updatedAt", "village") SELECT "acquisitionStage", "areaSqm", "assignedSurveyorId", "compensationAmountInr", "compensationStatus", "createdAt", "geometryGeoJson", "id", "landType", "latitude", "longitude", "plotCode", "projectId", "surveyNumber", "taluk", "updatedAt", "village" FROM "Plot";
DROP TABLE "Plot";
ALTER TABLE "new_Plot" RENAME TO "Plot";
CREATE UNIQUE INDEX "Plot_plotCode_key" ON "Plot"("plotCode");
CREATE INDEX "Plot_projectId_idx" ON "Plot"("projectId");
CREATE INDEX "Plot_acquisitionStage_idx" ON "Plot"("acquisitionStage");
CREATE INDEX "Plot_compensationStatus_idx" ON "Plot"("compensationStatus");
CREATE INDEX "Plot_assignedSurveyorId_idx" ON "Plot"("assignedSurveyorId");
CREATE INDEX "Plot_createdAt_idx" ON "Plot"("createdAt");
CREATE TABLE "new_Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "corridorType" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "totalTargetAreaSqm" REAL NOT NULL,
    "targetLandAcres" REAL NOT NULL DEFAULT 0,
    "budgetInr" REAL NOT NULL DEFAULT 0,
    "alignmentGeoJson" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Project" ("alignmentGeoJson", "code", "corridorType", "createdAt", "district", "id", "name", "state", "status", "totalTargetAreaSqm", "updatedAt") SELECT "alignmentGeoJson", "code", "corridorType", "createdAt", "district", "id", "name", "state", "status", "totalTargetAreaSqm", "updatedAt" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE UNIQUE INDEX "Project_code_key" ON "Project"("code");
CREATE INDEX "Project_status_idx" ON "Project"("status");
CREATE INDEX "Project_createdAt_idx" ON "Project"("createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
