import React, { useState } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  Factory,
  Package,
  GitBranch,
  AlertTriangle,
  IndianRupee,
  ShieldCheck,
  FileText,
  Settings,
  Search,
  Bell,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  LogIn,
  LogOut,
  Building2,
  Calendar,
  Menu,
  X,
  Sun,
  Moon,
  KeyRound,
} from 'lucide-react';
import type { NavigationTab } from '../../types/index.ts';
import { useTheme } from '../../context/ThemeContext.tsx';
import { LoginModal } from '../auth/LoginModal.tsx';

interface AppShellProps {
  activeTab: NavigationTab;
  onSelectTab: (tab: NavigationTab) => void;
  user: {
    email: string;
    fullName: string;
    role: string;
    isDemoSession: boolean;
  } | null;
  organization: {
    name: string;
    currency: string;
    isSyntheticDemo: boolean;
  } | null;
  activeDisruptionsCount: number;
  lowStockCount: number;
  globalSearchQuery: string;
  onGlobalSearchChange: (q: string) => void;
  searchResults: Array<{
    type: string;
    label: string;
    sublabel: string;
    targetTab: NavigationTab;
  }>;
  onResetDemoData: () => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavigationTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'suppliers', label: 'Suppliers', icon: Factory },
  { id: 'materials', label: 'Materials & Inventory', icon: Package },
  { id: 'distribution', label: 'Material Distribution', icon: GitBranch },
  { id: 'impact', label: 'Order Impact', icon: AlertTriangle },
  { id: 'finance', label: 'Financial Intelligence', icon: IndianRupee },
  { id: 'recovery', label: 'Recovery Scenarios', icon: ShieldCheck },
  { id: 'documents', label: 'Documents & AI', icon: FileText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  user,
  organization,
  activeDisruptionsCount,
  lowStockCount,
  globalSearchQuery,
  onGlobalSearchChange,
  searchResults,
  onResetDemoData,
  onGoogleSignIn,
  onSignOut,
  children,
}) => {
  const { theme, toggleTheme, isDark } = useTheme();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [dateWindow, setDateWindow] = useState('Dec 2026 — Q4 Production Cycle');

  const activeNavObj = NAV_ITEMS.find((n) => n.id === activeTab) || NAV_ITEMS[0];

  const handleConfirmReset = async () => {
    setIsResetting(true);
    try {
      await onResetDemoData();
      setShowResetConfirm(false);
    } finally {
      setIsResetting(false);
    }
  };

  const themeTooltip = isDark
    ? 'Switch to Light Mode (currently Dark Mode)'
    : 'Switch to Dark Mode (currently Light Mode)';

  return (
    <div className="min-h-screen flex bg-[#F5F7FA] dark:bg-[#0B1220] text-[#172B4D] dark:text-[#F1F5F9] transition-colors duration-150">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Collapsible Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col bg-[#FFFFFF] dark:bg-[#101827] border-r border-[#E2E8F0] dark:border-[#293548] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } ${sidebarCollapsed ? 'w-20' : 'w-64'} shrink-0`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#293548]">
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] dark:focus-visible:ring-[#2DD4BF] rounded-lg"
          >
            <div className="w-9 h-9 rounded-lg bg-[#0F766E] dark:bg-[#172235] border border-transparent dark:border-[#2DD4BF]/40 text-white dark:text-[#2DD4BF] flex items-center justify-center font-display font-bold text-sm shrink-0 shadow-xs">
              OM
            </div>
            {!sidebarCollapsed && (
              <div>
                <span className="font-display font-bold text-base tracking-tight text-[#172B4D] dark:text-[#F1F5F9] block leading-none">
                  ORDERMIND
                </span>
                <span className="text-[11px] text-[#64748B] dark:text-[#A7B4C7] block mt-0.5">
                  Manufacturing Intelligence
                </span>
              </div>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex p-1.5 rounded-md text-[#64748B] dark:text-[#A7B4C7] hover:text-[#172B4D] dark:hover:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-[#1E293B]"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-md text-[#64748B] dark:text-[#A7B4C7] hover:text-[#172B4D] dark:hover:text-[#F1F5F9]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 py-4 px-2.5 space-y-1 overflow-y-auto" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] dark:focus-visible:ring-[#2DD4BF] ${
                  isActive
                    ? 'bg-[#0F766E] dark:bg-[#172235] text-white dark:text-[#F1F5F9] dark:border dark:border-[#2DD4BF]/40 shadow-xs'
                    : 'text-[#172B4D] dark:text-[#A7B4C7] hover:bg-slate-100 dark:hover:bg-[#172235] hover:text-[#172B4D] dark:hover:text-[#F1F5F9]'
                }`}
                title={sidebarCollapsed ? item.label : undefined}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive
                        ? 'text-teal-200 dark:text-[#2DD4BF]'
                        : 'text-[#64748B] dark:text-[#A7B4C7]'
                    }`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </div>
                {!sidebarCollapsed && item.id === 'impact' && activeDisruptionsCount > 0 && (
                  <span
                    className={`text-xs font-mono-tabular ${
                      isActive
                        ? 'text-amber-200 dark:text-[#FBBF24] font-semibold'
                        : 'text-[#DC2626] dark:text-[#F87171] font-semibold'
                    }`}
                  >
                    {activeDisruptionsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Synthetic Demo Workspace Footer */}
        <div className="p-3 border-t border-[#E2E8F0] dark:border-[#293548] bg-[#F5F7FA] dark:bg-[#111827]">
          {!sidebarCollapsed ? (
            <div className="space-y-2">
              <div className="text-xs text-[#64748B] dark:text-[#A7B4C7]">
                <span className="font-semibold text-[#172B4D] dark:text-[#F1F5F9] block truncate">
                  {organization?.name || 'Synthetic Demo Workspace'}
                </span>
                <span className="text-[#64748B] dark:text-[#A7B4C7]">
                  Currency: {organization?.currency || 'INR'} · Synthetic Data
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#172B4D] dark:text-[#F1F5F9] bg-white dark:bg-[#172235] border border-[#E2E8F0] dark:border-[#293548] rounded-md hover:bg-slate-100 dark:hover:bg-[#1E293B] transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo Data
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowResetConfirm(true)}
              title="Reset Demo Data"
              aria-label="Reset Demo Data"
              className="w-full flex items-center justify-center p-2 text-[#64748B] dark:text-[#A7B4C7] hover:text-[#172B4D] dark:hover:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-[#1E293B] rounded-md"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="h-16 bg-[#FFFFFF] dark:bg-[#101827] border-b border-[#E2E8F0] dark:border-[#293548] px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 transition-colors duration-150">
          {/* Left: Mobile Menu Trigger + Breadcrumb Navigation */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-md text-[#64748B] dark:text-[#A7B4C7] hover:text-[#172B4D] dark:hover:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-[#1E293B]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm truncate">
              <span className="text-[#64748B] dark:text-[#A7B4C7] hidden sm:inline">ORDERMIND</span>
              <span className="text-slate-300 dark:text-[#293548] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#172B4D] dark:text-[#F1F5F9] truncate">
                {activeNavObj.label}
              </span>
            </nav>
          </div>

          {/* Center: Global Search + Date Filter + Workspace Selector */}
          <div className="flex items-center gap-3 flex-1 max-w-2xl justify-end">
            {/* Global Search */}
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-[#64748B] dark:text-[#A7B4C7] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearchQuery}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="Search orders, batches, suppliers..."
                aria-label="Global search across orders, batches, suppliers, and materials"
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#F5F7FA] dark:bg-[#172235] border border-[#E2E8F0] dark:border-[#293548] rounded-lg text-[#172B4D] dark:text-[#F1F5F9] placeholder:text-[#64748B] dark:placeholder:text-[#A7B4C7] focus:outline-none focus:bg-white dark:focus:bg-[#172235] focus:border-[#0F766E] dark:focus:border-[#2DD4BF]"
              />
              {globalSearchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-white dark:bg-[#172235] border border-[#E2E8F0] dark:border-[#293548] rounded-lg shadow-lg z-50 max-h-64 overflow-y-auto">
                  {searchResults.length === 0 ? (
                    <div className="p-3 text-xs text-[#64748B] dark:text-[#A7B4C7]">
                      No matching records for "{globalSearchQuery}"
                    </div>
                  ) : (
                    searchResults.map((res, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          onSelectTab(res.targetTab);
                          onGlobalSearchChange('');
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-[#1E293B] border-b border-slate-100 dark:border-[#293548] last:border-0 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#172B4D] dark:text-[#F1F5F9] truncate">
                            {res.label}
                          </div>
                          <div className="text-[11px] text-[#64748B] dark:text-[#A7B4C7] truncate">
                            {res.sublabel}
                          </div>
                        </div>
                        <span className="text-[11px] text-[#0F766E] dark:text-[#2DD4BF] font-medium shrink-0">
                          {res.type}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Date Filter */}
            <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 bg-[#F5F7FA] dark:bg-[#172235] border border-[#E2E8F0] dark:border-[#293548] rounded-lg text-xs text-[#172B4D] dark:text-[#F1F5F9]">
              <Calendar className="w-3.5 h-3.5 text-[#64748B] dark:text-[#A7B4C7] shrink-0" />
              <select
                value={dateWindow}
                onChange={(e) => setDateWindow(e.target.value)}
                aria-label="Production schedule date filter"
                className="bg-transparent font-medium focus:outline-none cursor-pointer"
              >
                <option value="Dec 2026 — Q4 Production Cycle">Dec 2026 — Q4 Cycle</option>
                <option value="Next 14 Days — Critical Window">Next 14 Days Window</option>
                <option value="Next 30 Days — Full Horizon">Next 30 Days Horizon</option>
              </select>
            </div>

            {/* Workspace Selector */}
            <button
              type="button"
              onClick={() => setShowLoginModal(true)}
              title="Open Workspace Authentication & Portal"
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 bg-[#F5F7FA] dark:bg-[#172235] border border-[#E2E8F0] dark:border-[#293548] rounded-lg text-xs text-[#172B4D] dark:text-[#F1F5F9] hover:border-[#0F766E] dark:hover:border-[#2DD4BF] transition-colors cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5 text-[#0F766E] dark:text-[#2DD4BF] shrink-0" />
              <span className="font-medium truncate max-w-[160px]">
                Apex Apparel (Synthetic Demo)
              </span>
            </button>
          </div>

          {/* Right: Theme Toggle, Notifications & User Profile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Light / Dark Theme Switcher Button */}
            <button
              type="button"
              onClick={toggleTheme}
              title={themeTooltip}
              aria-label={themeTooltip}
              data-testid="theme-toggle-button"
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#293548] bg-[#F5F7FA] dark:bg-[#172235] text-[#172B4D] dark:text-[#F1F5F9] hover:bg-slate-200/70 dark:hover:bg-[#1E293B] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] dark:focus-visible:ring-[#2DD4BF]"
            >
              {theme === 'light' ? (
                <>
                  <Sun className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
                  <span className="hidden sm:inline text-xs font-semibold">Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-[#2DD4BF]" aria-hidden="true" />
                  <span className="hidden sm:inline text-xs font-semibold">Dark</span>
                </>
              )}
            </button>

            {/* Notifications Button */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications((v) => !v);
                  setShowProfileMenu(false);
                }}
                aria-label="Open notifications"
                className="relative p-2 rounded-lg text-[#64748B] dark:text-[#A7B4C7] hover:text-[#172B4D] dark:hover:text-[#F1F5F9] hover:bg-slate-100 dark:hover:bg-[#172235] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] dark:focus-visible:ring-[#2DD4BF]"
              >
                <Bell className="w-4 h-4" />
                {(activeDisruptionsCount > 0 || lowStockCount > 0) && (
                  <span className="absolute -top-0.5 -right-0.5 px-1 text-[10px] font-mono-tabular font-bold bg-[#DC2626] text-white rounded">
                    {activeDisruptionsCount + lowStockCount}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-[#172235] border border-[#E2E8F0] dark:border-[#293548] rounded-lg shadow-lg z-50 p-3 space-y-2">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#293548] pb-2">
                    <span className="text-xs font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                      Operational Alerts ({activeDisruptionsCount + lowStockCount})
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowNotifications(false)}
                      className="text-xs text-[#64748B] dark:text-[#A7B4C7] hover:text-[#172B4D] dark:hover:text-[#F1F5F9]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="space-y-2 text-xs">
                    {activeDisruptionsCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTab('impact');
                          setShowNotifications(false);
                        }}
                        className="w-full text-left p-2 rounded bg-red-50/70 dark:bg-[#2A161B] hover:bg-red-50 dark:hover:bg-[#3A1B23] border border-red-200 dark:border-[#F87171]/40"
                      >
                        <div className="font-semibold text-red-900 dark:text-[#F87171]">
                          6-Day Supplier Delay: Batch BCH-FAB-001
                        </div>
                        <div className="text-red-700 dark:text-[#F1F5F9] mt-0.5">
                          Impacts ORD-2026-101 (5,000 shirts) & 2 shared orders. Click to inspect
                          dependency graph.
                        </div>
                      </button>
                    )}
                    {lowStockCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTab('materials');
                          setShowNotifications(false);
                        }}
                        className="w-full text-left p-2 rounded bg-amber-50/70 dark:bg-[#2A2115] hover:bg-amber-50 border border-amber-200 dark:border-[#FBBF24]/40"
                      >
                        <div className="font-semibold text-amber-900 dark:text-[#FBBF24]">
                          {lowStockCount} Materials Below Reorder Threshold
                        </div>
                        <div className="text-amber-700 dark:text-[#F1F5F9] mt-0.5">
                          Mother-of-Pearl Buttons & Master Cartons require replenishment.
                        </div>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Profile Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowProfileMenu((v) => !v);
                  setShowNotifications(false);
                }}
                aria-label="User profile menu"
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[#E2E8F0] dark:border-[#293548] bg-white dark:bg-[#172235] hover:bg-slate-50 dark:hover:bg-[#1E293B] text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] dark:focus-visible:ring-[#2DD4BF]"
              >
                <div className="w-6 h-6 rounded bg-[#0F766E] text-white font-semibold flex items-center justify-center text-[11px]">
                  {user?.fullName ? user.fullName.charAt(0).toUpperCase() : 'E'}
                </div>
                <span className="hidden sm:inline font-medium text-[#172B4D] dark:text-[#F1F5F9] max-w-[130px] truncate">
                  {user?.fullName || 'Evaluator'}
                </span>
              </button>

              {showProfileMenu && (
                <div className="absolute right-0 mt-2 w-64 bg-white dark:bg-[#172235] border border-[#E2E8F0] dark:border-[#293548] rounded-lg shadow-lg z-50 p-3 space-y-2 text-xs">
                  <div className="border-b border-slate-100 dark:border-[#293548] pb-2">
                    <div className="font-semibold text-[#172B4D] dark:text-[#F1F5F9]">
                      {user?.fullName}
                    </div>
                    <div className="text-[#64748B] dark:text-[#A7B4C7] truncate">{user?.email}</div>
                    <div className="text-[#0F766E] dark:text-[#2DD4BF] mt-1">
                      Role: {user?.role || 'admin'} ·{' '}
                      {user?.isDemoSession ? 'Synthetic Demo Session' : 'Firebase Auth'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowLoginModal(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-md border border-[#E2E8F0] dark:border-[#293548] text-[#172B4D] dark:text-[#F1F5F9] hover:bg-slate-50 dark:hover:bg-[#1E293B] font-medium"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#0F766E] dark:text-[#2DD4BF]" />
                    Open Textile Auth Portal
                  </button>
                  {user?.isDemoSession ? (
                    <button
                      type="button"
                      onClick={async () => {
                        setShowProfileMenu(false);
                        await onGoogleSignIn();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-md bg-[#0F766E] text-white hover:bg-[#0d655e] font-medium"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      Sign in with Google (Firebase)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        setShowProfileMenu(false);
                        await onSignOut();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-md border border-[#E2E8F0] dark:border-[#293548] text-[#172B4D] dark:text-[#F1F5F9] hover:bg-slate-50 dark:hover:bg-[#1E293B] font-medium"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Switch to Evaluator Demo Session
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main View Canvas */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>

      {/* Split-Layout Textile Login Screen Modal */}
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        user={user}
        onGoogleSignIn={onGoogleSignIn}
        onSwitchToDemo={onSignOut}
      />

      {/* Confirmation Dialog for Reset Demo Data */}
      {showResetConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="bg-white dark:bg-[#172235] border border-[#E2E8F0] dark:border-[#293548] rounded-xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 id="reset-dialog-title" className="text-base font-bold text-[#172B4D] dark:text-[#F1F5F9]">
              Reset Synthetic Demonstration Data?
            </h3>
            <p className="text-sm text-[#64748B] dark:text-[#A7B4C7] leading-relaxed">
              This will restore the synthetic demonstration workspace in PostgreSQL to its clean
              initial state: 3 suppliers, 5 materials, 5 supplier batches, 3 customer orders
              (including the 5,000 shirts order ORD-2026-101), shared allocations, and the 6-day
              supplier delay disruption on BCH-FAB-001.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isResetting}
                onClick={() => setShowResetConfirm(false)}
                className="px-4 py-2 text-xs font-medium text-[#172B4D] dark:text-[#F1F5F9] bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#293548] rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isResetting}
                onClick={handleConfirmReset}
                className="px-4 py-2 text-xs font-medium text-white bg-[#0F766E] rounded-lg hover:bg-[#0d655e] disabled:opacity-50"
              >
                {isResetting ? 'Resetting PostgreSQL Records...' : 'Confirm Reset Demo Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
