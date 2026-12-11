import type { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.ts';
import { parseBbox, validatePolygonGeoJson } from '../utils/geojson.ts';
import { canUserAccessPlot, ROLES, type Role } from '../utils/rbac.ts';
import { recordAudit } from './auditService.ts';
import { DomainError } from './acquisitionService.ts';

export async function getGeoPlotsCollection(
  auth: { userId: string; role: Role; districtScope?: string; isDemo?: boolean },
  filters: { projectId?: string; status?: string; surveyStatus?: string; bbox?: string },
) {
  const where: Prisma.PlotWhereInput = {};
  if (auth.isDemo !== undefined) {
    where.isDemo = auth.isDemo;
  }
  if (filters.projectId) where.projectId = filters.projectId;
  if (filters.status) where.acquisitionStage = filters.status;
  if (filters.surveyStatus) {
    where.surveys = { some: { status: filters.surveyStatus } };
  }

  // BR-16, draft visibility & jurisdiction scoping
  if (auth.role === ROLES.LANDOWNER) {
    where.AND = [
      {
        OR: [{ ownerId: auth.userId }, { owners: { some: { userId: auth.userId } } }],
      },
    ];
  } else {
    where.isDraft = false;
    if (auth.role !== ROLES.SUPER_ADMIN && auth.districtScope && auth.districtScope !== 'ALL') {
      where.AND = [
        {
          OR: [{ district: auth.districtScope }, { project: { district: auth.districtScope } }],
        },
      ];
    } else if (auth.role === ROLES.SURVEY_OFFICER) {
      where.assignedSurveyorId = auth.userId;
    }
  }

  const parsedBbox = parseBbox(filters.bbox);
  if (filters.bbox && !parsedBbox) {
    throw new DomainError(400, 'Invalid bbox query parameter; expected minLng,minLat,maxLng,maxLat');
  }

  if (parsedBbox) {
    const [minLng, minLat, maxLng, maxLat] = parsedBbox;
    where.longitude = { gte: minLng, lte: maxLng };
    where.latitude = { gte: minLat, lte: maxLat };
  }

  const [plots, projects, integrationSources] = await Promise.all([
    prisma.plot.findMany({
      where,
      include: {
        project: { select: { id: true, code: true, name: true, alignmentGeoJson: true } },
        surveys: { orderBy: { createdAt: 'desc' }, take: 1 },
        externalRecords: { select: { source: true, isSimulated: true } },
        _count: { select: { owners: true } },
      },
      orderBy: { plotCode: 'asc' },
    }),
    prisma.project.findMany({
      where: filters.projectId ? { id: filters.projectId } : undefined,
      select: { id: true, code: true, name: true, corridorType: true, alignmentGeoJson: true },
    }),
    prisma.integrationSource.findMany({
      select: { code: true, mode: true },
      orderBy: { code: 'asc' },
    }),
  ]);

  const anyMockSource = integrationSources.some((src) => src.mode === 'mock');

  const features = plots.map((p) => {
    const plotIsSimulated =
      p.externalRecords.length > 0
        ? p.externalRecords.some((er) => er.isSimulated)
        : anyMockSource;
    return {
      type: 'Feature' as const,
      id: p.id,
      geometry: p.geometryGeoJson,
      properties: {
        id: p.id,
        plotCode: p.plotCode,
        projectId: p.projectId,
        projectCode: p.project.code,
        projectName: p.project.name,
        village: p.village,
        taluk: p.taluk,
        surveyNumber: p.surveyNumber,
        areaSqm: p.areaSqm,
        landType: p.landType,
        acquisitionStage: p.acquisitionStage,
        compensationAmountInr: p.compensationAmountInr,
        compensationStatus: p.compensationStatus,
        surveyStatus: p.surveys[0]?.status ?? 'ASSIGNED',
        ownerCount: p._count.owners,
        isSimulated: plotIsSimulated,
        latitude: p.latitude,
        longitude: p.longitude,
      },
    };
  });

  const alignments = projects.map((proj) => ({
    type: 'Feature' as const,
    id: proj.id,
    geometry: proj.alignmentGeoJson,
    properties: {
      projectId: proj.id,
      code: proj.code,
      name: proj.name,
      corridorType: proj.corridorType,
    },
  }));

  return {
    type: 'FeatureCollection' as const,
    features,
    alignments,
    metadata: {
      isSimulated: anyMockSource || features.some((f) => f.properties.isSimulated),
      sources: integrationSources,
    },
  };
}

export async function updatePlotGeometry(
  plotId: string,
  input: { latitude: number; longitude: number; geometryGeoJson: unknown },
  actor: {
    userId: string;
    email: string;
    role: Role;
    districtScope?: string;
    isDemo?: boolean;
    ipAddress?: string;
  },
) {
  const validation = validatePolygonGeoJson(input.geometryGeoJson);
  if (!validation.valid) {
    throw new DomainError(400, validation.error ?? 'Invalid GeoJSON Polygon');
  }

  const existing = await prisma.plot.findUnique({
    where: { id: plotId },
    include: {
      project: { select: { district: true } },
      owners: { select: { userId: true } },
    },
  });
  if (!existing) throw new DomainError(404, 'Plot not found');

  if (
    !canUserAccessPlot({
      userId: actor.userId,
      role: actor.role,
      districtScope: actor.districtScope,
      isDemo: actor.isDemo,
      plot: existing,
    })
  ) {
    throw new DomainError(403, 'Forbidden: plot is outside your authorized jurisdiction');
  }

  const updated = await prisma.plot.update({
    where: { id: plotId },
    data: {
      latitude: input.latitude,
      longitude: input.longitude,
      geometryGeoJson: input.geometryGeoJson as Prisma.InputJsonValue,
    },
  });

  await recordAudit({
    userId: actor.userId,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'PLOT_GEOMETRY_UPDATED',
    resourceType: 'Plot',
    resourceId: plotId,
    ipAddress: actor.ipAddress,
    afterValue: { latitude: input.latitude, longitude: input.longitude },
  });

  return updated;
}
