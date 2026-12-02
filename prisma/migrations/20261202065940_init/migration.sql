-- CreateTable
CREATE TABLE "User" (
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "csrfToken" TEXT NOT NULL,
    "mfaVerified" BOOLEAN NOT NULL DEFAULT false,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "lastActivityAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "usedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "corridorType" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "totalTargetAreaSqm" REAL NOT NULL,
    "alignmentGeoJson" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Plot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotCode" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "village" TEXT NOT NULL,
    "taluk" TEXT NOT NULL,
    "surveyNumber" TEXT NOT NULL,
    "areaSqm" REAL NOT NULL,
    "landType" TEXT NOT NULL,
    "acquisitionStage" TEXT NOT NULL DEFAULT 'IDENTIFIED',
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

-- CreateTable
CREATE TABLE "PlotOwner" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "ownershipSharePct" REAL NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "khataReference" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PlotOwner_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PlotOwner_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WorkflowStageHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "fromStage" TEXT,
    "toStage" TEXT NOT NULL,
    "changedById" TEXT NOT NULL,
    "remarks" TEXT,
    "gazetteRef" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WorkflowStageHistory_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WorkflowStageHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CadastralSurvey" (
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CadastralSurvey_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CadastralSurvey_surveyorId_fkey" FOREIGN KEY ("surveyorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CadastralSurvey_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompensationPayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "beneficiaryUserId" TEXT NOT NULL,
    "amountInr" REAL NOT NULL,
    "pfmsRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "financialYear" TEXT NOT NULL,
    "disbursedAt" DATETIME,
    "remarks" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CompensationPayment_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompensationPayment_beneficiaryUserId_fkey" FOREIGN KEY ("beneficiaryUserId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Grievance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ticketNo" TEXT NOT NULL,
    "plotId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "assignedToId" TEXT,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolutionNotes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Grievance_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Grievance_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Grievance_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "IntegrationSource" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'mock',
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "baseUrl" TEXT,
    "lastStatus" TEXT NOT NULL DEFAULT 'HEALTHY',
    "lastSyncAt" DATETIME,
    "lastSuccessAt" DATETIME,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "circuitOpenUntil" DATETIME,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ExternalSyncLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "recordsSynced" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,
    "modeUsed" TEXT NOT NULL DEFAULT 'mock',
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ExternalLandRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "externalRef" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExternalLandRecord_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LandRevenueRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plotId" TEXT NOT NULL,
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
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LandRevenueRecord_plotId_fkey" FOREIGN KEY ("plotId") REFERENCES "Plot" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "actorEmail" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "beforeValue" JSONB,
    "afterValue" JSONB,
    "severity" TEXT NOT NULL DEFAULT 'INFO',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SecurityEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventType" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'WARNING',
    "userId" TEXT,
    "ipAddress" TEXT,
    "details" JSONB,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE INDEX "User_isActive_idx" ON "User"("isActive");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");

-- CreateIndex
CREATE INDEX "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Project_code_key" ON "Project"("code");

-- CreateIndex
CREATE INDEX "Project_status_idx" ON "Project"("status");

-- CreateIndex
CREATE INDEX "Project_createdAt_idx" ON "Project"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Plot_plotCode_key" ON "Plot"("plotCode");

-- CreateIndex
CREATE INDEX "Plot_projectId_idx" ON "Plot"("projectId");

-- CreateIndex
CREATE INDEX "Plot_acquisitionStage_idx" ON "Plot"("acquisitionStage");

-- CreateIndex
CREATE INDEX "Plot_compensationStatus_idx" ON "Plot"("compensationStatus");

-- CreateIndex
CREATE INDEX "Plot_assignedSurveyorId_idx" ON "Plot"("assignedSurveyorId");

-- CreateIndex
CREATE INDEX "Plot_createdAt_idx" ON "Plot"("createdAt");

-- CreateIndex
CREATE INDEX "PlotOwner_plotId_idx" ON "PlotOwner"("plotId");

-- CreateIndex
CREATE INDEX "PlotOwner_userId_idx" ON "PlotOwner"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PlotOwner_plotId_userId_key" ON "PlotOwner"("plotId", "userId");

-- CreateIndex
CREATE INDEX "WorkflowStageHistory_plotId_idx" ON "WorkflowStageHistory"("plotId");

-- CreateIndex
CREATE INDEX "WorkflowStageHistory_changedById_idx" ON "WorkflowStageHistory"("changedById");

-- CreateIndex
CREATE INDEX "WorkflowStageHistory_createdAt_idx" ON "WorkflowStageHistory"("createdAt");

-- CreateIndex
CREATE INDEX "CadastralSurvey_plotId_idx" ON "CadastralSurvey"("plotId");

-- CreateIndex
CREATE INDEX "CadastralSurvey_surveyorId_idx" ON "CadastralSurvey"("surveyorId");

-- CreateIndex
CREATE INDEX "CadastralSurvey_status_idx" ON "CadastralSurvey"("status");

-- CreateIndex
CREATE INDEX "CadastralSurvey_createdAt_idx" ON "CadastralSurvey"("createdAt");

-- CreateIndex
CREATE INDEX "CompensationPayment_plotId_idx" ON "CompensationPayment"("plotId");

-- CreateIndex
CREATE INDEX "CompensationPayment_beneficiaryUserId_idx" ON "CompensationPayment"("beneficiaryUserId");

-- CreateIndex
CREATE INDEX "CompensationPayment_status_idx" ON "CompensationPayment"("status");

-- CreateIndex
CREATE INDEX "CompensationPayment_financialYear_idx" ON "CompensationPayment"("financialYear");

-- CreateIndex
CREATE INDEX "CompensationPayment_createdAt_idx" ON "CompensationPayment"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Grievance_ticketNo_key" ON "Grievance"("ticketNo");

-- CreateIndex
CREATE INDEX "Grievance_plotId_idx" ON "Grievance"("plotId");

-- CreateIndex
CREATE INDEX "Grievance_submittedById_idx" ON "Grievance"("submittedById");

-- CreateIndex
CREATE INDEX "Grievance_assignedToId_idx" ON "Grievance"("assignedToId");

-- CreateIndex
CREATE INDEX "Grievance_status_idx" ON "Grievance"("status");

-- CreateIndex
CREATE INDEX "Grievance_createdAt_idx" ON "Grievance"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationSource_code_key" ON "IntegrationSource"("code");

-- CreateIndex
CREATE INDEX "ExternalSyncLog_source_idx" ON "ExternalSyncLog"("source");

-- CreateIndex
CREATE INDEX "ExternalSyncLog_status_idx" ON "ExternalSyncLog"("status");

-- CreateIndex
CREATE INDEX "ExternalSyncLog_createdAt_idx" ON "ExternalSyncLog"("createdAt");

-- CreateIndex
CREATE INDEX "ExternalLandRecord_plotId_idx" ON "ExternalLandRecord"("plotId");

-- CreateIndex
CREATE INDEX "ExternalLandRecord_source_idx" ON "ExternalLandRecord"("source");

-- CreateIndex
CREATE INDEX "ExternalLandRecord_fetchedAt_idx" ON "ExternalLandRecord"("fetchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalLandRecord_plotId_source_externalRef_key" ON "ExternalLandRecord"("plotId", "source", "externalRef");

-- CreateIndex
CREATE INDEX "LandRevenueRecord_plotId_idx" ON "LandRevenueRecord"("plotId");

-- CreateIndex
CREATE INDEX "LandRevenueRecord_financialYear_idx" ON "LandRevenueRecord"("financialYear");

-- CreateIndex
CREATE INDEX "LandRevenueRecord_khataNo_idx" ON "LandRevenueRecord"("khataNo");

-- CreateIndex
CREATE INDEX "LandRevenueRecord_createdAt_idx" ON "LandRevenueRecord"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LandRevenueRecord_plotId_financialYear_key" ON "LandRevenueRecord"("plotId", "financialYear");

-- CreateIndex
CREATE INDEX "AuditLog_userId_idx" ON "AuditLog"("userId");

-- CreateIndex
CREATE INDEX "AuditLog_action_idx" ON "AuditLog"("action");

-- CreateIndex
CREATE INDEX "AuditLog_severity_idx" ON "AuditLog"("severity");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "SecurityEvent_eventType_idx" ON "SecurityEvent"("eventType");

-- CreateIndex
CREATE INDEX "SecurityEvent_severity_idx" ON "SecurityEvent"("severity");

-- CreateIndex
CREATE INDEX "SecurityEvent_resolved_idx" ON "SecurityEvent"("resolved");

-- CreateIndex
CREATE INDEX "SecurityEvent_createdAt_idx" ON "SecurityEvent"("createdAt");
