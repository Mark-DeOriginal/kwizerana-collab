"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { useSession } from "next-auth/react";
import {
  Shield,
  ShieldCheck,
  User,
  Loader2,
  Crown,
  Clock,
  Check,
  X,
  Database,
  FileClock,
  Pencil,
  Search,
  Store,
  Scale,
  Trophy,
  DollarSign,
  Send,
  ChartNoAxesCombined
} from "lucide-react";
import { canAccessAdminReview } from "@/lib/admin-review-access";
import { friendlyError, readJson } from "@/lib/client-request";
import { hasPermission, normalizeAdminPermissions, type Permission } from "@/lib/roles";
import { RankingsTab } from "@/components/RankingsTab";
import { CurrencyRatesTab } from "@/components/CurrencyRatesTab";
import { EscrowAdminOverview } from "@/components/EscrowAdminOverview";
import { AdminTabSkeleton } from "@/components/AdminTabSkeleton";
import { PrivateSendAdminPanel } from "@/components/private-send/PrivateSendAdminPanel";
import { useAccount, useReadContract, useWriteContract } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { ESCROW_ABI, getEscrowAddress, isEscrowDeployed, tradeRefToBytes32 } from "@/lib/web3/escrow";
import { escrowChain } from "@/lib/web3/config";
import { useEscrowChainGuard } from "@/lib/web3/use-escrow-chain";
import { usePoll } from "@/lib/p2p/use-realtime";

const ALL_PERMISSIONS: { key: Permission; label: string; description: string }[] = [
  { key: "manage_admins", label: "Can manage admins", description: "Promote and demote other users" },
  { key: "remove_profiles", label: "Can remove profiles", description: "Delete profiles from the review page" },
  { key: "view_dashboard", label: "Can view admin dashboard", description: "Access this admin dashboard" },
  { key: "manage_disputes", label: "Can manage disputes", description: "Review and resolve P2P disputes" }
];

type DashboardUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
  role: "admin" | "member";
  permissions: Permission[];
  created_at: string;
  last_sign_in_at: string;
  isSuperAdmin: boolean;
};

type Stats = {
  totalUsers: number;
  totalAdmins: number;
  totalProfiles: number;
  pendingSubmissions: number;
  pendingVendorApps: number;
};

function relativeTime(dateStr: string) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
}

export default function AdminDashboardPage() {
  return <AdminDashboardContent />;
}

function AdminDashboardContent() {
  const { data: session, status, update } = useSession();
  const [users, setUsers] = useState<DashboardUser[]>([]);
  const [stats, setStats] = useState<Stats>({ totalUsers: 0, totalAdmins: 0, totalProfiles: 0, pendingSubmissions: 0, pendingVendorApps: 0 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [serverDenied, setServerDenied] = useState(false);
  const [accessStatus, setAccessStatus] = useState<"checking" | "granted" | "denied" | "error">("checking");
  const [accessError, setAccessError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [activeTab, setActiveTab] = useState<"p2p" | "users" | "rankings" | "vendors" | "disputes" | "verifications" | "rates" | "privateSend">("p2p");

  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [selectedPermissions, setSelectedPermissions] = useState<Permission[]>([]);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [usersPage, setUsersPage] = useState(1);
  const usersPageSize = 20;
  const [totalUsers, setTotalUsers] = useState(0);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [, setTick] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(interval);
  }, []);

  const canManage = hasPermission(session?.user?.role ?? "member", session?.user?.permissions ?? [], "manage_admins");
  const canManageDisputes = hasPermission(session?.user?.role ?? "member", session?.user?.permissions ?? [], "manage_disputes");

  const canViewDashboard = canAccessAdminReview(session?.user?.role, session?.user?.permissions);

  const checkAccess = useCallback(async () => {
    setAccessStatus("checking");
    setAccessError("");
    try {
      const res = await fetch("/api/admin/access", { cache: "no-store" });
      if (res.status === 403) {
        setServerDenied(true);
        setAccessStatus("denied");
        return;
      }
      const payload = (await readJson<{ allowed?: boolean }>(res)) ?? {};
      if (!res.ok || !payload.allowed) {
        throw new Error("Unable to confirm access to the admin dashboard.");
      }
      setServerDenied(false);
      setAccessStatus("granted");
    } catch (err: unknown) {
      setAccessError(friendlyError(err, "Unable to confirm access to the admin dashboard."));
      setAccessStatus("error");
    }
  }, []);

  const loadUsers = useCallback(async (showLoading = false, silent = false) => {
    if (showLoading) setIsLoading(true);
    if (!silent) setError("");
    try {
      const params = new URLSearchParams();
      params.set("page", String(usersPage));
      params.set("limit", String(usersPageSize));
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

      const res = await fetch(`/api/admin/users?${params.toString()}`);
      if (res.status === 403) {
        setServerDenied(true);
        setAccessStatus("denied");
        return;
      }
      const payload = (await readJson<{
        users?: DashboardUser[];
        total?: number;
        error?: string;
        stats?: { totalUsers?: number; totalAdmins?: number; totalProfiles?: number; pendingSubmissions?: number; pendingVendorApps?: number };
      }>(res)) ?? {};
      if (!res.ok) throw new Error(payload.error ?? "Failed to load users.");
      setServerDenied(false);
      setUsers(payload.users ?? []);
      setTotalUsers(payload.total ?? (payload.users ?? []).length);
      setStats({
        totalUsers: payload.stats?.totalUsers ?? payload.total ?? 0,
        totalAdmins: payload.stats?.totalAdmins ?? 0,
        totalProfiles: payload.stats?.totalProfiles ?? 0,
        pendingSubmissions: payload.stats?.pendingSubmissions ?? 0,
        pendingVendorApps: payload.stats?.pendingVendorApps ?? 0
      });
    } catch (err: unknown) {
      if (!silent) setError(friendlyError(err, "Something went wrong."));
    } finally {
      if (showLoading) setIsLoading(false);
    }
  }, [debouncedSearch, usersPage]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 400);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    if (status === "authenticated" && session?.user?.id) {
      checkAccess();
    }
  }, [status, session?.user?.id, checkAccess]);

  useEffect(() => {
    if (accessStatus === "granted") {
      loadUsers(true);
    }
  }, [accessStatus, loadUsers]);

  const usersTotalPages = Math.max(1, Math.ceil(totalUsers / usersPageSize));
  const safeUsersPage = Math.min(usersPage, usersTotalPages);
  const usersStart = (safeUsersPage - 1) * usersPageSize;
  const pageUsers = users;

  useEffect(() => {
    setUsersPage(1);
  }, [searchQuery]);

  usePoll(
    () => fetch("/api/user/heartbeat", { method: "POST" }).then(() => undefined).catch(() => undefined),
    { intervalMs: 60000, enabled: status === "authenticated" && accessStatus === "granted", immediate: true }
  );

  usePoll(
    () => loadUsers(false, true),
    { intervalMs: 120000, enabled: status === "authenticated" && accessStatus === "granted" }
  );

  if (status === "loading") {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted" />
      </div>
    );
  }

  if (!session?.user) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <p className="text-muted">Sign in to access the admin dashboard.</p>
      </div>
    );
  }

  if (!canViewDashboard || serverDenied || accessStatus === "denied") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
        <ShieldCheck className="h-10 w-10 text-muted" />
        <h1 className="text-xl font-semibold">Admin dashboard access required</h1>
        <p className="max-w-md text-sm leading-6 text-muted">You do not have permission to access this page.</p>
      </div>
    );
  }

  if (accessStatus === "checking") {
    return (
      <div className="flex min-h-[60vh] items-center justify-center" aria-live="polite" aria-label="Checking admin dashboard access">
        <Loader2 className="h-6 w-6 animate-spin text-muted" />
      </div>
    );
  }

  if (accessStatus === "error") {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
        <p className="max-w-md text-sm leading-6 text-muted">{accessError || "Unable to confirm access to the admin dashboard."}</p>
        <button
          type="button"
          onClick={checkAccess}
          className="h-10 border border-ink bg-ink px-4 text-sm font-semibold text-white transition-colors hover:bg-ink/90"
        >
          Try again
        </button>
      </div>
    );
  }

  function startPromote(userId: string, currentPermissions: Permission[]) {
    setPromotingId(userId);
    setSelectedPermissions(normalizeAdminPermissions(currentPermissions));
  }

  function cancelPromote() {
    setPromotingId(null);
    setSelectedPermissions([]);
  }

  function togglePermission(perm: Permission) {
    setSelectedPermissions((prev) => {
      if (perm !== "view_dashboard" && !prev.includes("view_dashboard") && (perm === "manage_admins" || perm === "manage_disputes")) {
        return prev;
      }
      const next = prev.includes(perm) ? prev.filter((permission) => permission !== perm) : [...prev, perm];
      return normalizeAdminPermissions(next);
    });
  }

  async function confirmPromote(userId: string) {
    setActionLoadingId(userId);
    try {
      const wasMember = users.find((u) => u.id === userId)?.role === "member";
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "promote", permissions: selectedPermissions })
      });
      const payload = (await readJson<{ error?: string }>(res)) ?? {};
      if (!res.ok) throw new Error(payload.error ?? "Failed to promote user.");
      setUsers((prev) => prev.map((u) =>
        u.id === userId ? { ...u, role: "admin" as const, permissions: selectedPermissions } : u
      ));
      setPromotingId(null);
      setSelectedPermissions([]);
      if (wasMember) {
        setStats((prev) => ({ ...prev, totalAdmins: prev.totalAdmins + 1 }));
        if (userId === session?.user?.id) {
          await update();
        } else {
          setSuccessMessage("User promoted. They need to sign out and sign back in for the changes to take effect.");
          setTimeout(() => setSuccessMessage(""), 8000);
        }
      }
    } catch (err: unknown) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setActionLoadingId(null);
    }
  }

  async function demoteUser(userId: string) {
    setActionLoadingId(userId);
    try {
      const res = await fetch(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "demote" })
      });
      const payload = (await readJson<{ error?: string }>(res)) ?? {};
      if (!res.ok) throw new Error(payload.error ?? "Failed to demote user.");
      setUsers((prev) => prev.map((u) =>
        u.id === userId ? { ...u, role: "member" as const, permissions: [] } : u
      ));
      setStats((prev) => ({ ...prev, totalAdmins: Math.max(0, prev.totalAdmins - 1) }));
    } catch (err: unknown) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setActionLoadingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-8">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-7 w-7 text-ocean" />
          <h1 className="text-2xl font-bold">Admin Dashboard</h1>
        </div>
        <p className="mt-1 text-sm text-muted">Manage users, roles, and permissions.</p>
      </div>

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-5" aria-busy={isLoading}>
        <div className="border border-line bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <User className="h-3.5 w-3.5" />
            Total users
          </div>
          {isLoading ? <div className="mt-2 h-8 w-12 animate-pulse bg-panel" /> : <p className="mt-2 text-2xl font-bold">{stats.totalUsers}</p>}
        </div>
        <div className="border border-line bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <Shield className="h-3.5 w-3.5" />
            Admins
          </div>
          {isLoading ? <div className="mt-2 h-8 w-12 animate-pulse bg-panel" /> : <p className="mt-2 text-2xl font-bold">{stats.totalAdmins}</p>}
        </div>
        <div className="border border-line bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <Database className="h-3.5 w-3.5" />
            Active profiles
          </div>
          {isLoading ? <div className="mt-2 h-8 w-12 animate-pulse bg-panel" /> : <p className="mt-2 text-2xl font-bold">{stats.totalProfiles}</p>}
        </div>
        <div className="border border-line bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <FileClock className="h-3.5 w-3.5" />
            Pending submissions
          </div>
          {isLoading ? <div className="mt-2 h-8 w-12 animate-pulse bg-panel" /> : <p className="mt-2 text-2xl font-bold">{stats.pendingSubmissions}</p>}
        </div>
        <div className="border border-line bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted">
            <Store className="h-3.5 w-3.5" />
            Pending vendor apps
          </div>
          {isLoading ? <div className="mt-2 h-8 w-12 animate-pulse bg-panel" /> : <p className="mt-2 text-2xl font-bold">{stats.pendingVendorApps}</p>}
        </div>
      </div>

      {error && (
        <div className="mb-6 border border-coral/30 bg-coral/5 px-4 py-3 text-sm text-coral" role="alert">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="mb-6 border border-moss/30 bg-moss/5 px-4 py-3 text-sm text-moss" role="status">
          {successMessage}
        </div>
      )}

      <div className="mb-6 flex overflow-x-auto border-b border-line" role="tablist" aria-label="Admin workspaces">
        <button
          onClick={() => setActiveTab("p2p")}
          role="tab"
          aria-selected={activeTab === "p2p"}
          className={`flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-bold transition-colors ${
            activeTab === "p2p"
              ? "border-ocean text-ink"
              : "border-transparent text-muted hover:border-line hover:text-ink"
          }`}
        >
          <ChartNoAxesCombined className="h-4 w-4" />
          P2P overview
        </button>
        <button
          onClick={() => setActiveTab("users")}
          role="tab"
          aria-selected={activeTab === "users"}
          className={`flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-bold transition-colors ${
            activeTab === "users"
              ? "border-ocean text-ink"
              : "border-transparent text-muted hover:border-line hover:text-ink"
          }`}
        >
          <User className="h-4 w-4" />
          Users
        </button>
        <button
          onClick={() => setActiveTab("vendors")}
          role="tab"
          aria-selected={activeTab === "vendors"}
          className={`flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-bold transition-colors ${
            activeTab === "vendors"
              ? "border-ocean text-ink"
              : "border-transparent text-muted hover:border-line hover:text-ink"
          }`}
        >
          <Store className="h-4 w-4" />
          Vendor Applications
        </button>
        <button
          onClick={() => setActiveTab("rankings")}
          role="tab"
          aria-selected={activeTab === "rankings"}
          className={`flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-bold transition-colors ${
            activeTab === "rankings"
              ? "border-ocean text-ink"
              : "border-transparent text-muted hover:border-line hover:text-ink"
          }`}
        >
          <Trophy className="h-4 w-4" />
          Rankings
        </button>
        {canManageDisputes && (
          <button
            onClick={() => setActiveTab("disputes")}
            role="tab"
            aria-selected={activeTab === "disputes"}
            className={`flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-bold transition-colors ${
              activeTab === "disputes"
                ? "border-ocean text-ink"
                : "border-transparent text-muted hover:border-line hover:text-ink"
            }`}
          >
            <Scale className="h-4 w-4" />
            Disputes
          </button>
        )}
        <button
          onClick={() => setActiveTab("verifications")}
          role="tab"
          aria-selected={activeTab === "verifications"}
          className={`flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-bold transition-colors ${
            activeTab === "verifications"
              ? "border-ocean text-ink"
              : "border-transparent text-muted hover:border-line hover:text-ink"
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          Vendor verification
        </button>
        <button
          onClick={() => setActiveTab("rates")}
          role="tab"
          aria-selected={activeTab === "rates"}
          className={`flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-bold transition-colors ${
            activeTab === "rates"
              ? "border-ocean text-ink"
              : "border-transparent text-muted hover:border-line hover:text-ink"
          }`}
        >
          <DollarSign className="h-4 w-4" />
          Rates
        </button>
        <button
          onClick={() => setActiveTab("privateSend")}
          role="tab"
          aria-selected={activeTab === "privateSend"}
          className={`flex h-11 items-center gap-2 border-b-2 px-4 text-sm font-bold transition-colors ${
            activeTab === "privateSend"
              ? "border-ocean text-ink"
              : "border-transparent text-muted hover:border-line hover:text-ink"
          }`}
        >
          <Send className="h-4 w-4" />
          Private Send
        </button>
      </div>

      {activeTab === "p2p" ? (
        <EscrowAdminOverview />
      ) : activeTab === "rankings" ? (
        <RankingsTab />
      ) : activeTab === "vendors" ? (
        <VendorApplicationsTab />
      ) : activeTab === "disputes" ? (
        <DisputesTab />
      ) : activeTab === "verifications" ? (
        <VerificationsTab />
      ) : activeTab === "rates" ? (
        <CurrencyRatesTab />
      ) : activeTab === "privateSend" ? (
        <PrivateSendAdminPanel />
      ) : (
        <>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-bold tracking-tight">Users</h2>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name or email..."
              className="h-9 w-full border border-line bg-white pl-9 pr-3 text-xs outline-none transition-colors focus:border-ocean sm:w-64"
            />
          </div>
          <button
            onClick={() => loadUsers(true)}
            disabled={isLoading}
            className="flex h-9 items-center gap-2 border border-line bg-white px-3 text-xs font-semibold text-muted transition-colors hover:border-ocean hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.97]"
          >
            {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clock className="h-3.5 w-3.5" />}
            Refresh
          </button>
        </div>
      </div>

      {isLoading ? (
        <AdminTabSkeleton variant="cards" count={6} />
      ) : (
        <>
          {pageUsers.length === 0 ? (
            <div className="py-20 text-center text-sm text-muted">
              {totalUsers === 0 ? "No users found." : "No users match your search."}
            </div>
          ) : (
            <>
              <div className="mb-3 text-xs text-muted">
                Showing {totalUsers > 0 ? usersStart + 1 : 0}–{Math.min(usersStart + usersPageSize, totalUsers)} of {totalUsers}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {pageUsers.map((user) => {
                  const isYou = user.email.toLowerCase() === session?.user?.email?.toLowerCase();
                  const isPromoting = promotingId === user.id;
                  const isLoadingAction = actionLoadingId === user.id;

                  return (
                    <div key={user.id} className="border border-line bg-white p-5">
                      <div className="flex items-start gap-4">
                        {user.image && !failedImages.has(user.id) ? (
                          <Image
                            src={user.image}
                            alt={user.name ?? user.email}
                            width={48}
                            height={48}
                            className="h-12 w-12 shrink-0 rounded-full object-cover"
                            onError={() => setFailedImages((prev) => new Set(prev).add(user.id))}
                          />
                        ) : (
                          <div className="h-12 w-12 shrink-0 rounded-full bg-line" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <h3 className="truncate text-sm font-bold">{user.name ?? "Unnamed"}</h3>
                            {user.role === "admin" && (
                              <span className="shrink-0 rounded bg-ocean/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ocean">
                                Admin
                              </span>
                            )}
                            {isYou && (
                              <span className="shrink-0 rounded bg-moss/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-moss">
                                You
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-muted">{user.email}</p>
                        </div>
                      </div>

                      {user.role === "admin" && user.permissions.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1">
                          {user.permissions.map((perm) => (
                            <span key={perm} className="rounded bg-panel px-1.5 py-0.5 text-[10px] font-medium text-muted">
                              {ALL_PERMISSIONS.find((p) => p.key === perm)?.label ?? perm}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 flex items-center gap-4 text-[11px] text-muted">
                        <span>Joined {relativeTime(user.created_at)}</span>
                        <span>Active {relativeTime(user.last_sign_in_at)}</span>
                      </div>

                      {isPromoting ? (
                        <div className="mt-4 border-t border-line pt-3">
                          <p className="mb-2 text-xs font-bold">Assign permissions:</p>
                          <div className="flex flex-col gap-2">
                            {ALL_PERMISSIONS.map((perm) => (
                              <label key={perm.key} className={`flex items-center gap-2 text-xs ${
                                (perm.key === "manage_admins" || perm.key === "manage_disputes") && !selectedPermissions.includes("view_dashboard")
                                  ? "cursor-not-allowed text-muted/60"
                                  : "cursor-pointer"
                              }`}>
                                <input
                                  type="checkbox"
                                  checked={selectedPermissions.includes(perm.key)}
                                  onChange={() => togglePermission(perm.key)}
                                  disabled={(perm.key === "manage_admins" || perm.key === "manage_disputes") && !selectedPermissions.includes("view_dashboard")}
                                  className="h-3.5 w-3.5 accent-ocean"
                                />
                                <span className="font-medium">{perm.label}</span>
                              </label>
                            ))}
                          </div>
                          <div className="mt-3 flex gap-2">
                            <button
                              onClick={() => confirmPromote(user.id)}
                              disabled={isLoadingAction || selectedPermissions.length === 0}
                              className="flex h-8 items-center gap-1.5 bg-ocean px-3 text-xs font-bold text-white transition-colors hover:bg-ocean/90 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.97]"
                            >
                              {isLoadingAction ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                              Confirm
                            </button>
                            <button
                              onClick={cancelPromote}
                              disabled={isLoadingAction}
                              className="flex h-8 items-center gap-1.5 border border-line bg-white px-3 text-xs font-bold text-muted transition-colors hover:border-ocean hover:text-ink disabled:opacity-50 active:scale-[0.97]"
                            >
                              <X className="h-3 w-3" />
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4 flex gap-2 border-t border-line pt-3">
                          {canManage && !isYou && !user.isSuperAdmin && (
                            <>
                              {user.role === "member" ? (
                                <button
                                  onClick={() => startPromote(user.id, user.permissions)}
                                  disabled={isLoadingAction}
                                  className="flex h-8 items-center gap-1.5 bg-ocean px-3 text-xs font-bold text-white transition-colors hover:bg-ocean/90 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.97]"
                                >
                                  <Crown className="h-3 w-3" />
                                  Make admin
                                </button>
                              ) : (
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => startPromote(user.id, user.permissions)}
                                    disabled={isLoadingAction}
                                    className="flex h-8 items-center gap-1.5 border border-line bg-white px-3 text-xs font-bold text-ink transition-colors hover:border-ocean disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.97]"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    Edit permissions
                                  </button>
                                  <button
                                    onClick={() => demoteUser(user.id)}
                                    disabled={isLoadingAction}
                                    className="flex h-8 items-center gap-1.5 border border-coral/30 bg-white px-3 text-xs font-bold text-coral transition-colors hover:bg-coral/5 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.97]"
                                  >
                                    {isLoadingAction ? <Loader2 className="h-3 w-3 animate-spin" /> : <Shield className="h-3 w-3" />}
                                    Remove admin
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {totalUsers > usersPageSize && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-4">
                  <button
                    onClick={() => setUsersPage(Math.max(1, safeUsersPage - 1))}
                    disabled={safeUsersPage <= 1}
                    className="h-9 border border-line bg-white px-3 text-sm font-semibold transition-colors hover:border-ocean disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Previous
                  </button>
                  {Array.from({ length: usersTotalPages }, (_, i) => i + 1).slice(0, 5).map((page) => (
                    <button
                      key={page}
                      onClick={() => setUsersPage(page)}
                      className={`h-9 min-w-9 border px-3 text-sm font-semibold transition-colors ${
                        safeUsersPage === page ? "border-ink bg-ink text-white" : "border-line bg-white text-muted hover:border-ocean hover:text-ink"
                      }`}
                    >
                      {page}
                    </button>
                  ))}
                  <button
                    onClick={() => setUsersPage(Math.min(usersTotalPages, safeUsersPage + 1))}
                    disabled={safeUsersPage >= usersTotalPages}
                    className="h-9 border border-line bg-white px-3 text-sm font-semibold transition-colors hover:border-ocean disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
        </>
      )}
    </div>
  );
}

type VendorApplication = {
  id: string;
  userId: string;
  userEmail: string;
  userName: string | null;
  userImage: string | null;
  applicationType: string;
  requestedLevel: string;
  status: string;
  details: {
    cryptoCurrencies?: string[];
    fiatCurrencies?: string[];
    paymentMethodIds?: string[];
    bio?: string;
  };
  reviewedAt: string | null;
  createdAt: string;
};

function VendorApplicationsTab() {
  const [applications, setApplications] = useState<VendorApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"pending" | "approved" | "rejected">("pending");
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async (status: string) => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/vendor-applications?status=${status}`);
      const data = await readJson<{ applications?: VendorApplication[]; error?: string }>(res);
      if (!res.ok) throw new Error(data?.error ?? "Failed to load applications.");
      setApplications(data?.applications ?? []);
    } catch (err: unknown) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(filter);
  }, [filter, load]);

  async function reviewApplication(appId: string, action: "approve" | "reject") {
    setActionId(appId);
    setError("");
    try {
      const res = await fetch(`/api/admin/vendor-applications/${appId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action })
      });
      const data = await readJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data?.error ?? "Action failed.");
      setApplications((prev) => prev.filter((a) => a.id !== appId));
    } catch (err: unknown) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setActionId(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-tight">Vendor Applications</h2>
        <div className="flex gap-1.5">
          {(["pending", "approved", "rejected"] as const).map((s) => (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={`h-8 px-3 text-xs font-bold capitalize transition-colors ${
                filter === s ? "bg-ink text-white" : "border border-line bg-white text-muted hover:text-ink"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-4 border border-coral/30 bg-coral/5 px-4 py-3 text-sm text-coral">{error}</div>
      )}

      {loading ? (
        <AdminTabSkeleton variant="cards" count={3} />
      ) : applications.length === 0 ? (
        <div className="py-20 text-center text-sm text-muted">
          No {filter} applications.
        </div>
      ) : (
        <div className="space-y-3">
          {applications.map((app) => (
            <div key={app.id} className="border border-line bg-white p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold">{app.userName ?? app.userEmail}</p>
                    <span className="text-xs text-muted">{app.userEmail}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted">Applied {relativeTime(app.createdAt)}</p>
                  {app.details.cryptoCurrencies && (
                    <p className="mt-1.5 text-xs text-muted">
                      Wants to trade: <span className="font-semibold text-ink">{app.details.cryptoCurrencies.join(", ")}</span>
                      {" "}in <span className="font-semibold text-ink">{app.details.fiatCurrencies?.join(", ") ?? "—"}</span>
                    </p>
                  )}
                  {app.details.bio && (
                    <p className="mt-1 text-xs text-muted">&quot;{app.details.bio}&quot;</p>
                  )}
                </div>
                {filter === "pending" && (
                  <div className="flex shrink-0 gap-2">
                    <button
                      onClick={() => void reviewApplication(app.id, "approve")}
                      disabled={actionId === app.id}
                      className="flex h-8 items-center gap-1 bg-moss px-3 text-xs font-bold text-white transition-colors hover:bg-moss/90 disabled:opacity-60"
                    >
                      {actionId === app.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                      Approve
                    </button>
                    <button
                      onClick={() => void reviewApplication(app.id, "reject")}
                      disabled={actionId === app.id}
                      className="flex h-8 items-center gap-1 border border-coral/30 bg-white px-3 text-xs font-bold text-coral transition-colors hover:bg-coral/5 disabled:opacity-60"
                    >
                      <X className="h-3 w-3" />
                      Reject
                    </button>
                  </div>
                )}
                {filter !== "pending" && (
                  <span className={`shrink-0 text-xs font-bold uppercase ${filter === "approved" ? "text-moss" : "text-coral"}`}>
                    {app.status}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type AdminDispute = {
  id: string;
  trade_id: string;
  trade_ref: string;
  reason: string;
  status: string;
  resolution: string | null;
  raised_by: string;
  buyer_name: string;
  seller_name: string;
  created_at: string;
  resolved_at: string | null;
  receipt_image: string | null;
  evidence_buyer: Array<{ id: string; description: string; image_url?: string; created_at: string }>;
  evidence_seller: Array<{ id: string; description: string; image_url?: string; created_at: string }>;
};

function DisputesTab() {
  const [disputes, setDisputes] = useState<AdminDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionKey, setActionKey] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [pendingHashes, setPendingHashes] = useState<Record<string, string>>({});
  const [connectPrompt, setConnectPrompt] = useState<{ disputeId: string; resolution: "release_buyer" | "refund_seller" } | null>(null);
  const [imagePreview, setImagePreview] = useState<{ src: string; alt: string } | null>(null);
  const { address } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { writeContractAsync } = useWriteContract();
  const ensureEscrowChain = useEscrowChainGuard();
  const escrow = getEscrowAddress();
  const realEscrow = isEscrowDeployed();
  const { data: arbitrator } = useReadContract({ address: escrow, abi: ESCROW_ABI, functionName: "arbitrator", chainId: escrowChain.id, query: { enabled: realEscrow } });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/disputes");
      const data = await readJson<{ disputes?: AdminDispute[]; error?: string }>(res);
      if (!res.ok) throw new Error(data?.error ?? "Failed to load disputes.");
      setDisputes(data?.disputes ?? []);
    } catch (err: unknown) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (address) setConnectPrompt(null);
  }, [address]);

  useEffect(() => {
    if (!imagePreview) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setImagePreview(null);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [imagePreview]);

  async function resolve(dispute: AdminDispute, resolution: "release_buyer" | "refund_seller") {
    const id = dispute.id;
    const currentActionKey = `${id}:${resolution}`;
    if (realEscrow && !address) {
      if (connectPrompt?.disputeId === id && connectPrompt.resolution === resolution) {
        openConnectModal?.();
      } else {
        setConnectPrompt({ disputeId: id, resolution });
      }
      return;
    }
    setActionKey(currentActionKey);
    setError("");
    try {
      let txHash = pendingHashes[`${id}:${resolution}`];
      if (realEscrow && !txHash) {
        if (!arbitrator || address!.toLowerCase() !== arbitrator.toLowerCase()) {
          throw new Error("The connected wallet is not authorized to resolve escrow disputes.");
        }
        await ensureEscrowChain();
        txHash = await writeContractAsync({
          address: escrow,
          abi: ESCROW_ABI,
          functionName: resolution === "release_buyer" ? "resolveToBuyer" : "resolveToSeller",
          args: [tradeRefToBytes32(dispute.trade_ref)]
        });
        setPendingHashes((current) => ({ ...current, [`${id}:${resolution}`]: txHash }));
      }
      const res = await fetch(`/api/admin/disputes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resolution, tx_hash: txHash })
      });
      const data = await readJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data?.error ?? "Action failed.");
      setPendingHashes((current) => {
        const next = { ...current };
        delete next[`${id}:${resolution}`];
        return next;
      });
      await load();
    } catch (err: unknown) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setActionKey((current) => current === currentActionKey ? null : current);
    }
  }

  return (
    <div>
      <h2 className="mb-4 text-2xl font-bold tracking-tight">Disputes</h2>
      {error && <div className="mb-4 border border-coral/30 bg-coral/5 px-4 py-3 text-sm text-coral">{error}</div>}

      {loading ? (
        <AdminTabSkeleton variant="list" />
      ) : disputes.length === 0 ? (
        <div className="py-20 text-center text-sm text-muted">No disputes.</div>
      ) : (
        <div className="space-y-3">
          {disputes.map((d) => (
            <div key={d.id} className="border border-line bg-white p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-muted">{d.trade_ref}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${d.status === "open" ? "bg-coral/15 text-coral" : "bg-mint text-moss"}`}>{d.status}</span>
                  </div>
                  <p className="mt-1 text-sm font-semibold">Buyer: {d.buyer_name} · Seller: {d.seller_name}</p>
                  <p className="mt-1 text-sm text-muted">{d.reason}</p>
                  {d.receipt_image && (
                    <button type="button" onClick={() => setImagePreview({ src: d.receipt_image!, alt: `Payment receipt for ${d.trade_ref}` })} className="mt-3 block border border-line bg-panel p-2 text-left transition-colors hover:border-ocean">
                      <img src={d.receipt_image} alt={`Payment receipt for ${d.trade_ref}`} className="max-h-40 max-w-64 object-contain" />
                      <span className="mt-1 block text-xs font-semibold text-ocean">View payment receipt</span>
                    </button>
                  )}
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {([
                      ["Buyer evidence", d.evidence_buyer],
                      ["Seller evidence", d.evidence_seller]
                    ] as const).map(([label, evidence]) => (
                      <div key={label} className="border border-line bg-panel p-2.5">
                        <p className="text-xs font-bold uppercase tracking-wide text-muted">{label}</p>
                        {evidence.length === 0 ? (
                          <p className="mt-1 text-xs text-muted">Nothing submitted.</p>
                        ) : (
                          <div className="mt-2 space-y-2">
                            {evidence.map((item) => (
                              <div key={item.id} className="bg-white p-2 text-xs">
                                {item.description && <p className="whitespace-pre-wrap leading-5">{item.description}</p>}
                                {item.image_url && (
                                  <button type="button" onClick={() => setImagePreview({ src: item.image_url!, alt: `${label} attachment` })} className="mt-2 block">
                                    <img src={item.image_url} alt={`${label} attachment`} className="max-h-32 max-w-56 object-contain" />
                                  </button>
                                )}
                                <p className="mt-1 text-[11px] text-muted">{relativeTime(item.created_at)}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted">Raised {relativeTime(d.created_at)}</p>
                </div>
                {d.status === "open" ? (
                  <div className="flex shrink-0 flex-col gap-1.5">
                    <button onClick={() => void resolve(d, "release_buyer")} disabled={actionKey?.startsWith(`${d.id}:`) ?? false} className="flex h-8 items-center justify-center gap-1 border border-ink bg-ink px-3 text-xs font-bold text-white transition-colors hover:bg-black disabled:opacity-60">
                      {actionKey === `${d.id}:release_buyer` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                      {connectPrompt?.disputeId === d.id && connectPrompt.resolution === "release_buyer" && !address ? "Connect wallet" : "Release to buyer"}
                    </button>
                    <button onClick={() => void resolve(d, "refund_seller")} disabled={actionKey?.startsWith(`${d.id}:`) ?? false} className="flex h-8 items-center justify-center gap-1 border border-ink bg-transparent px-3 text-xs font-bold text-ink transition-colors hover:bg-panel disabled:opacity-60">
                      {actionKey === `${d.id}:refund_seller` && <Loader2 className="h-3 w-3 animate-spin" />}
                      {connectPrompt?.disputeId === d.id && connectPrompt.resolution === "refund_seller" && !address ? "Connect wallet" : "Refund seller"}
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {imagePreview && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4 sm:p-8"
          role="dialog"
          aria-modal="true"
          aria-label="Evidence image preview"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setImagePreview(null);
          }}
        >
          <button
            type="button"
            onClick={() => setImagePreview(null)}
            className="absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white backdrop-blur-sm transition-colors hover:bg-white hover:text-ink sm:right-6 sm:top-6"
            aria-label="Close image preview"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={imagePreview.src}
            alt={imagePreview.alt}
            className="max-h-[88vh] max-w-[94vw] object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}

type VerificationReq = {
  id: string;
  user_id: string;
  name: string;
  email: string;
  note: string;
  status: string;
  created_at: string;
};

function VerificationsTab() {
  const [requests, setRequests] = useState<VerificationReq[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/verifications");
      const data = await readJson<{ requests?: VerificationReq[]; error?: string }>(res);
      if (!res.ok) throw new Error(data?.error ?? "Failed to load requests.");
      setRequests(data?.requests ?? []);
    } catch (err: unknown) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function review(id: string, action: "approve" | "reject") {
    setActionId(id);
    setError("");
    try {
      const res = await fetch(`/api/admin/verifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action })
      });
      const data = await readJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(data?.error ?? "Action failed.");
      await load();
    } catch (err: unknown) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setActionId(null);
    }
  }

  return (
    <div>
      <h2 className="mb-4 text-2xl font-bold tracking-tight">Vendor verification</h2>
      {error && <div className="mb-4 border border-coral/30 bg-coral/5 px-4 py-3 text-sm text-coral">{error}</div>}

      {loading ? (
        <AdminTabSkeleton variant="list" />
      ) : requests.length === 0 ? (
        <div className="py-20 text-center text-sm text-muted">No verification requests.</div>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <div key={r.id} className="border border-line bg-white p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold">{r.name ?? r.email}</p>
                    <span className="text-xs text-muted">{r.email}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${r.status === "pending" ? "bg-coral/15 text-coral" : r.status === "approved" ? "bg-mint text-moss" : "bg-panel text-muted"}`}>{r.status}</span>
                  </div>
                  {r.note && <p className="mt-1 text-sm text-muted">&quot;{r.note}&quot;</p>}
                  <p className="mt-1 text-xs text-muted">Requested {relativeTime(r.created_at)}</p>
                </div>
                {r.status === "pending" && (
                  <div className="flex shrink-0 gap-2">
                    <button onClick={() => void review(r.id, "approve")} disabled={actionId === r.id} className="flex h-8 items-center gap-1 bg-moss px-3 text-xs font-bold text-white transition-colors hover:bg-moss/90 disabled:opacity-60">
                      {actionId === r.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                      Approve
                    </button>
                    <button onClick={() => void review(r.id, "reject")} disabled={actionId === r.id} className="flex h-8 items-center gap-1 border border-coral/30 bg-white px-3 text-xs font-bold text-coral transition-colors hover:bg-coral/5 disabled:opacity-60">
                      <X className="h-3 w-3" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
