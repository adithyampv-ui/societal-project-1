-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Plot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotCode" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "district" TEXT NOT NULL DEFAULT '',
    "village" TEXT NOT NULL,
    "taluk" TEXT NOT NULL,
    "surveyNumber" TEXT NOT NULL,
    "areaSqm" REAL NOT NULL,
    "areaAcres" REAL NOT NULL DEFAULT 0,
    "areaGuntas" INTEGER NOT NULL DEFAULT 0,
    "landType" TEXT NOT NULL,
    "acquisitionStage" TEXT NOT NULL DEFAULT 'IDENTIFIED',
    "statusLabel" TEXT NOT NULL DEFAULT 'Survey Pending',
    "annualCropRevenueInr" REAL NOT NULL DEFAULT 0,
    "documentsJson" JSONB,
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
INSERT INTO "new_Plot" ("acquisitionStage", "areaAcres", "areaGuntas", "areaSqm", "assignedSurveyorId", "compensationAmountInr", "compensationStatus", "createdAt", "geometryGeoJson", "id", "landType", "latitude", "longitude", "marketValueInr", "plotCode", "projectId", "statusLabel", "surveyNumber", "taluk", "updatedAt", "village") SELECT "acquisitionStage", "areaAcres", "areaGuntas", "areaSqm", "assignedSurveyorId", "compensationAmountInr", "compensationStatus", "createdAt", "geometryGeoJson", "id", "landType", "latitude", "longitude", "marketValueInr", "plotCode", "projectId", "statusLabel", "surveyNumber", "taluk", "updatedAt", "village" FROM "Plot";
DROP TABLE "Plot";
ALTER TABLE "new_Plot" RENAME TO "Plot";
CREATE UNIQUE INDEX "Plot_plotCode_key" ON "Plot"("plotCode");
CREATE INDEX "Plot_projectId_idx" ON "Plot"("projectId");
CREATE INDEX "Plot_acquisitionStage_idx" ON "Plot"("acquisitionStage");
CREATE INDEX "Plot_compensationStatus_idx" ON "Plot"("compensationStatus");
CREATE INDEX "Plot_assignedSurveyorId_idx" ON "Plot"("assignedSurveyorId");
CREATE INDEX "Plot_createdAt_idx" ON "Plot"("createdAt");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
