import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell.tsx';
import { MapView } from '../components/MapView.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import type { Project } from '../types/portal.ts';

export function MapPage() {
  const { eventTick } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    api
      .get('/projects')
      .then((res) => setProjects(res.data.projects || []))
      .catch(() => {});
  }, []);

  return (
    <AppShell title="GIS Corridor Map" onRefresh={() => setTick((t) => t + 1)}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">
          Interactive corridor alignment and parcel polygon map. Parcels are scoped automatically by your role and ownership permissions.
        </p>
        <MapView projects={projects} heightClass="h-[620px]" refreshTick={tick + eventTick} />
      </div>
    </AppShell>
  );
}
