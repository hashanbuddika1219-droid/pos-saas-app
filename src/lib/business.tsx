import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { supabase } from './supabase';
import { useAuth } from './auth';
import type { Business, Branch, BusinessMember, Role, PermissionMap } from './types';

interface BusinessState {
  businesses: Business[];
  activeBusiness: Business | null;
  branches: Branch[];
  activeBranch: Branch | null;
  members: BusinessMember[];
  roles: Role[];
  permissions: PermissionMap;
  loading: boolean;
  setActiveBusiness: (id: string) => void;
  setActiveBranch: (id: string) => void;
  refresh: () => Promise<void>;
  hasPermission: (module: string) => boolean;
}

const BusinessContext = createContext<BusinessState>({
  businesses: [],
  activeBusiness: null,
  branches: [],
  activeBranch: null,
  members: [],
  roles: [],
  permissions: {},
  loading: true,
  setActiveBusiness: () => {},
  setActiveBranch: () => {},
  refresh: async () => {},
  hasPermission: () => true,
});

const STORAGE_KEY = 'billet.active_business';
const BRANCH_KEY = 'billet.active_branch';

export function BusinessProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeBusiness, setActiveBusinessState] = useState<Business | null>(null);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [activeBranch, setActiveBranchState] = useState<Branch | null>(null);
  const [members, setMembers] = useState<BusinessMember[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<PermissionMap>({});
  const [loading, setLoading] = useState(true);

  const loadBusinesses = useCallback(async () => {
    if (!user) {
      setBusinesses([]);
      setActiveBusinessState(null);
      setLoading(false);
      return;
    }
    // Get memberships then fetch businesses
    const { data: mships } = await supabase
      .from('business_members')
      .select('business_id')
      .eq('user_id', user.id)
      .eq('is_active', true);
    const ids = (mships ?? []).map((m) => m.business_id);
    if (ids.length === 0) {
      setBusinesses([]);
      setActiveBusinessState(null);
      setLoading(false);
      return;
    }
    const { data: bizs } = await supabase
      .from('businesses')
      .select('*')
      .in('id', ids)
      .order('created_at', { ascending: true });
    const list = bizs ?? [];
    setBusinesses(list);

    const stored = localStorage.getItem(STORAGE_KEY);
    const found = stored ? list.find((b) => b.id === stored) : null;
    const active = found ?? list[0] ?? null;
    setActiveBusinessState(active);
    if (active) localStorage.setItem(STORAGE_KEY, active.id);
    setLoading(false);
  }, [user]);

  const loadBusinessData = useCallback(async (businessId: string) => {
    if (!user) return;
    const [brRes, memRes, roleRes] = await Promise.all([
      supabase.from('branches').select('*').eq('business_id', businessId).order('is_headquarters', { ascending: false }),
      supabase
        .from('business_members')
        .select('*, role:roles(*), branch:branches(*)')
        .eq('business_id', businessId)
        .order('joined_at', { ascending: true }),
      supabase.from('roles').select('*').eq('business_id', businessId).order('name', { ascending: true }),
    ]);
    setBranches(brRes.data ?? []);
    setMembers(memRes.data ?? []);
    setRoles(roleRes.data ?? []);

    const myMember = (memRes.data ?? []).find((m) => m.user_id === user.id);
    setPermissions(myMember?.role?.permissions ?? {});

    const storedBranch = localStorage.getItem(BRANCH_KEY);
    const allBranches = brRes.data ?? [];
    const foundBranch = storedBranch ? allBranches.find((b) => b.id === storedBranch) : null;
    const hq = allBranches.find((b) => b.is_headquarters);
    const active = foundBranch ?? hq ?? allBranches[0] ?? null;
    setActiveBranchState(active);
    if (active) localStorage.setItem(BRANCH_KEY, active.id);
  }, [user]);

  useEffect(() => {
    loadBusinesses();
  }, [loadBusinesses]);

  useEffect(() => {
    if (activeBusiness) {
      loadBusinessData(activeBusiness.id);
    } else {
      setBranches([]);
      setActiveBranchState(null);
      setMembers([]);
      setRoles([]);
      setPermissions({});
    }
  }, [activeBusiness, loadBusinessData]);

  const setActiveBusiness = useCallback((id: string) => {
    const found = businesses.find((b) => b.id === id);
    if (found) {
      setActiveBusinessState(found);
      localStorage.setItem(STORAGE_KEY, id);
    }
  }, [businesses]);

  const setActiveBranch = useCallback((id: string) => {
    const found = branches.find((b) => b.id === id);
    if (found) {
      setActiveBranchState(found);
      localStorage.setItem(BRANCH_KEY, id);
    }
  }, [branches]);

  const refresh = useCallback(async () => {
    await loadBusinesses();
    if (activeBusiness) await loadBusinessData(activeBusiness.id);
  }, [loadBusinesses, loadBusinessData, activeBusiness]);

  const hasPermission = useCallback(
    (module: string) => {
      const val = permissions[module];
      if (val === undefined) return true; // undefined = allow (e.g. owner before role loads)
      return val === true;
    },
    [permissions],
  );

  return (
    <BusinessContext.Provider
      value={{
        businesses,
        activeBusiness,
        branches,
        activeBranch,
        members,
        roles,
        permissions,
        loading,
        setActiveBusiness,
        setActiveBranch,
        refresh,
        hasPermission,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness() {
  return useContext(BusinessContext);
}
