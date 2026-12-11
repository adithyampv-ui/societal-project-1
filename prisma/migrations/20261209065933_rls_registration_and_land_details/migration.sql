-- CreateTable
CREATE TABLE "VerificationOtp" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "consumedAt" DATETIME,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "PlotDocument" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_path" TEXT NOT NULL,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlotDocument_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlotDocument_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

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
INSERT INTO "new_CadastralSurvey" ("boundaryMismatchPct", "createdAt", "encroachmentNotes", "id", "measuredAreaSqm", "plotId", "reviewedAt", "reviewedById", "revisionNotes", "status", "submittedAt", "surveyorId", "updatedAt") SELECT "boundaryMismatchPct", "createdAt", "encroachmentNotes", "id", "measuredAreaSqm", "plotId", "reviewedAt", "reviewedById", "revisionNotes", "status", "submittedAt", "surveyorId", "updatedAt" FROM "CadastralSurvey";
DROP TABLE "CadastralSurvey";
ALTER TABLE "new_CadastralSurvey" RENAME TO "CadastralSurvey";
CREATE INDEX "CadastralSurvey_plotId_idx" ON "CadastralSurvey"("plotId");
CREATE INDEX "CadastralSurvey_surveyorId_idx" ON "CadastralSurvey"("surveyorId");
CREATE INDEX "CadastralSurvey_status_idx" ON "CadastralSurvey"("status");
CREATE INDEX "CadastralSurvey_is_demo_idx" ON "CadastralSurvey"("is_demo");
CREATE INDEX "CadastralSurvey_createdAt_idx" ON "CadastralSurvey"("createdAt");
CREATE TABLE "new_CompensationPayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "beneficiaryUserId" TEXT NOT NULL,
    "owner_id" TEXT,
    "amountInr" REAL NOT NULL,
    "pfmsRef" TEXT,
    "paymentMode" TEXT NOT NULL DEFAULT 'PFMS_DBT',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "statusLabel" TEXT NOT NULL DEFAULT 'Pending',
    "financialYear" TEXT NOT NULL,
    "disbursedAt" DATETIME,
    "remarks" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CompensationPayment_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompensationPayment_beneficiaryUserId_fkey" FOREIGN KEY ("beneficiaryUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_CompensationPayment" ("amountInr", "beneficiaryUserId", "createdAt", "disbursedAt", "financialYear", "id", "paymentMode", "pfmsRef", "plotId", "remarks", "status", "statusLabel", "updatedAt") SELECT "amountInr", "beneficiaryUserId", "createdAt", "disbursedAt", "financialYear", "id", "paymentMode", "pfmsRef", "plotId", "remarks", "status", "statusLabel", "updatedAt" FROM "CompensationPayment";
DROP TABLE "CompensationPayment";
ALTER TABLE "new_CompensationPayment" RENAME TO "CompensationPayment";
CREATE INDEX "CompensationPayment_plotId_idx" ON "CompensationPayment"("plotId");
CREATE INDEX "CompensationPayment_beneficiaryUserId_idx" ON "CompensationPayment"("beneficiaryUserId");
CREATE INDEX "CompensationPayment_owner_id_idx" ON "CompensationPayment"("owner_id");
CREATE INDEX "CompensationPayment_status_idx" ON "CompensationPayment"("status");
CREATE INDEX "CompensationPayment_is_demo_idx" ON "CompensationPayment"("is_demo");
CREATE INDEX "CompensationPayment_financialYear_idx" ON "CompensationPayment"("financialYear");
CREATE INDEX "CompensationPayment_createdAt_idx" ON "CompensationPayment"("createdAt");
CREATE TABLE "new_Grievance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketNo" TEXT NOT NULL,
    "plotId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "owner_id" TEXT,
    "assignedToId" TEXT,
    "category" TEXT NOT NULL,
    "subCategory" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolutionDays" INTEGER,
    "resolutionNotes" TEXT,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Grievance_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Grievance_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Grievance_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Grievance" ("assignedToId", "category", "createdAt", "description", "id", "plotId", "priority", "resolutionDays", "resolutionNotes", "status", "subCategory", "subject", "submittedById", "ticketNo", "updatedAt") SELECT "assignedToId", "category", "createdAt", "description", "id", "plotId", "priority", "resolutionDays", "resolutionNotes", "status", "subCategory", "subject", "submittedById", "ticketNo", "updatedAt" FROM "Grievance";
DROP TABLE "Grievance";
ALTER TABLE "new_Grievance" RENAME TO "Grievance";
CREATE UNIQUE INDEX "Grievance_ticketNo_key" ON "Grievance"("ticketNo");
CREATE INDEX "Grievance_plotId_idx" ON "Grievance"("plotId");
CREATE INDEX "Grievance_submittedById_idx" ON "Grievance"("submittedById");
CREATE INDEX "Grievance_owner_id_idx" ON "Grievance"("owner_id");
CREATE INDEX "Grievance_assignedToId_idx" ON "Grievance"("assignedToId");
CREATE INDEX "Grievance_status_idx" ON "Grievance"("status");
CREATE INDEX "Grievance_is_demo_idx" ON "Grievance"("is_demo");
CREATE INDEX "Grievance_createdAt_idx" ON "Grievance"("createdAt");
CREATE TABLE "new_LandRevenueRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "owner_id" TEXT,
    "khataNo" TEXT NOT NULL,
    "khasraNo" TEXT NOT NULL,
    "surveyNo" TEXT NOT NULL,
    "rorRef" TEXT,
    "landUse" TEXT NOT NULL,
    "revenueAssessment" REAL NOT NULL,
    "cessAmount" REAL NOT NULL,
    "lastPaymentDate" DATETIME,
    "paymentHistory" JSONB,
    "arrears" REAL NOT NULL DEFAULT 0,
    "financialYear" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'STATE_LAND_RECORDS',
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LandRevenueRecord_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_LandRevenueRecord" ("arrears", "cessAmount", "createdAt", "financialYear", "id", "isSimulated", "khasraNo", "khataNo", "landUse", "lastPaymentDate", "paymentHistory", "plotId", "revenueAssessment", "rorRef", "source", "surveyNo", "updatedAt") SELECT "arrears", "cessAmount", "createdAt", "financialYear", "id", "isSimulated", "khasraNo", "khataNo", "landUse", "lastPaymentDate", "paymentHistory", "plotId", "revenueAssessment", "rorRef", "source", "surveyNo", "updatedAt" FROM "LandRevenueRecord";
DROP TABLE "LandRevenueRecord";
ALTER TABLE "new_LandRevenueRecord" RENAME TO "LandRevenueRecord";
CREATE INDEX "LandRevenueRecord_plotId_idx" ON "LandRevenueRecord"("plotId");
CREATE INDEX "LandRevenueRecord_owner_id_idx" ON "LandRevenueRecord"("owner_id");
CREATE INDEX "LandRevenueRecord_financialYear_idx" ON "LandRevenueRecord"("financialYear");
CREATE INDEX "LandRevenueRecord_khataNo_idx" ON "LandRevenueRecord"("khataNo");
CREATE INDEX "LandRevenueRecord_is_demo_idx" ON "LandRevenueRecord"("is_demo");
CREATE INDEX "LandRevenueRecord_createdAt_idx" ON "LandRevenueRecord"("createdAt");
CREATE UNIQUE INDEX "LandRevenueRecord_plotId_financialYear_key" ON "LandRevenueRecord"("plotId", "financialYear");
CREATE TABLE "new_Plot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotCode" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "owner_id" TEXT,
    "district" TEXT NOT NULL DEFAULT '',
    "village" TEXT NOT NULL,
    "taluk" TEXT NOT NULL,
    "surveyNumber" TEXT NOT NULL,
    "sub_division" TEXT NOT NULL DEFAULT '',
    "areaSqm" REAL NOT NULL,
    "areaAcres" REAL NOT NULL DEFAULT 0,
    "areaGuntas" INTEGER NOT NULL DEFAULT 0,
    "area_input_unit" TEXT NOT NULL DEFAULT 'ACRES',
    "landType" TEXT NOT NULL,
    "soil_type" TEXT NOT NULL DEFAULT '',
    "irrigation_source" TEXT NOT NULL DEFAULT '',
    "current_crop" TEXT NOT NULL DEFAULT '',
    "has_loan" BOOLEAN NOT NULL DEFAULT false,
    "loan_bank" TEXT NOT NULL DEFAULT '',
    "loan_amount_inr" REAL NOT NULL DEFAULT 0,
    "encumbrance_notes" TEXT NOT NULL DEFAULT '',
    "is_draft" BOOLEAN NOT NULL DEFAULT false,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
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
    CONSTRAINT "Plot_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Plot_assignedSurveyorId_fkey" FOREIGN KEY ("assignedSurveyorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Plot" ("acquisitionStage", "annualCropRevenueInr", "areaAcres", "areaGuntas", "areaSqm", "assignedSurveyorId", "compensationAmountInr", "compensationStatus", "createdAt", "district", "documentsJson", "geometryGeoJson", "id", "landType", "latitude", "longitude", "marketValueInr", "plotCode", "projectId", "statusLabel", "surveyNumber", "taluk", "updatedAt", "village") SELECT "acquisitionStage", "annualCropRevenueInr", "areaAcres", "areaGuntas", "areaSqm", "assignedSurveyorId", "compensationAmountInr", "compensationStatus", "createdAt", "district", "documentsJson", "geometryGeoJson", "id", "landType", "latitude", "longitude", "marketValueInr", "plotCode", "projectId", "statusLabel", "surveyNumber", "taluk", "updatedAt", "village" FROM "Plot";
DROP TABLE "Plot";
ALTER TABLE "new_Plot" RENAME TO "Plot";
CREATE UNIQUE INDEX "Plot_plotCode_key" ON "Plot"("plotCode");
CREATE INDEX "Plot_projectId_idx" ON "Plot"("projectId");
CREATE INDEX "Plot_owner_id_idx" ON "Plot"("owner_id");
CREATE INDEX "Plot_is_demo_idx" ON "Plot"("is_demo");
CREATE INDEX "Plot_district_idx" ON "Plot"("district");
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
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Project" ("alignmentGeoJson", "budgetInr", "code", "corridorType", "createdAt", "district", "id", "name", "state", "status", "targetLandAcres", "totalTargetAreaSqm", "updatedAt") SELECT "alignmentGeoJson", "budgetInr", "code", "corridorType", "createdAt", "district", "id", "name", "state", "status", "targetLandAcres", "totalTargetAreaSqm", "updatedAt" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE UNIQUE INDEX "Project_code_key" ON "Project"("code");
CREATE INDEX "Project_status_idx" ON "Project"("status");
CREATE INDEX "Project_createdAt_idx" ON "Project"("createdAt");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "phoneEnc" TEXT,
    "phoneLast4" TEXT,
    "aadhaarEnc" TEXT,
    "aadhaarLast4" TEXT,
    "bankAccountEnc" TEXT,
    "bankAccountLast4" TEXT,
    "ifscCode" TEXT,
    "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
    "mfaSecretEnc" TEXT,
    "mfaRecoveryHashes" JSONB,
    "failedLoginAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" DATETIME,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "phone_verified" BOOLEAN NOT NULL DEFAULT false,
    "consent_accepted_at" DATETIME,
    "consent_version" TEXT,
    "village" TEXT,
    "taluk" TEXT,
    "district" TEXT,
    "district_scope" TEXT NOT NULL DEFAULT 'ALL',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("aadhaarEnc", "aadhaarLast4", "bankAccountEnc", "bankAccountLast4", "createdAt", "district", "email", "failedLoginAttempts", "id", "ifscCode", "isActive", "lockedUntil", "mfaEnabled", "mfaRecoveryHashes", "mfaSecretEnc", "name", "passwordHash", "phoneEnc", "phoneLast4", "role", "taluk", "updatedAt", "village") SELECT "aadhaarEnc", "aadhaarLast4", "bankAccountEnc", "bankAccountLast4", "createdAt", "district", "email", "failedLoginAttempts", "id", "ifscCode", "isActive", "lockedUntil", "mfaEnabled", "mfaRecoveryHashes", "mfaSecretEnc", "name", "passwordHash", "phoneEnc", "phoneLast4", "role", "taluk", "updatedAt", "village" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_role_idx" ON "User"("role");
CREATE INDEX "User_isActive_idx" ON "User"("isActive");
CREATE INDEX "User_is_demo_idx" ON "User"("is_demo");
CREATE INDEX "User_district_idx" ON "User"("district");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "VerificationOtp_email_idx" ON "VerificationOtp"("email");

-- CreateIndex
CREATE INDEX "VerificationOtp_target_idx" ON "VerificationOtp"("target");

-- CreateIndex
CREATE INDEX "VerificationOtp_expiresAt_idx" ON "VerificationOtp"("expiresAt");

-- CreateIndex
CREATE INDEX "PlotDocument_plotId_idx" ON "PlotDocument"("plotId");

-- CreateIndex
CREATE INDEX "PlotDocument_owner_id_idx" ON "PlotDocument"("owner_id");

-- CreateIndex
CREATE INDEX "PlotDocument_is_demo_idx" ON "PlotDocument"("is_demo");
