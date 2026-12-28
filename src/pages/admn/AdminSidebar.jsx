import { forwardRef, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import * as Dialog from "@radix-ui/react-dialog";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  BarChart3,
  Bot,
  Briefcase,
  CalendarDays,
  ChevronRight,
  CreditCard,
  Database,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Megaphone,
  PanelLeftClose,
  PanelLeftOpen,
  Trophy,
  Users,
  X
} from "lucide-react";

/* ── Evolve admin navigation ───────────────────────────────────────────────
   To add a page: put { id, label } in ADMIN_NAV and render its panel for the
   same id in AdminDashboard.jsx. The id is also the URL: ?tab=<id>.
   An entry with `children` is a group; groups can sit inside groups.

   batch-payments, batches, waitlist, m-portfolios, m-profiles, sessions and
   accelerator are hidden for now: their panels still exist in
   AdminDashboard.jsx, add an entry here to bring one back. ── */
export const ADMIN_NAV = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  {
    key: "analytics",
    label: "Analytics",
    icon: BarChart3,
    children: [
      { id: "success-metrics", label: "Success metrics" },
      { id: "platform-report", label: "Platform report" },
      { id: "user-analytics", label: "User analytics" }
    ]
  },
  {
    key: "users",
    label: "Users",
    icon: Users,
    children: [
      { id: "profiles", label: "Profiles" },
      { id: "verification", label: "Verification" }
    ]
  },
  {
    key: "ai",
    label: "AI profiles",
    icon: Bot,
    children: [
      { id: "ai-profiles", label: "Made by the team" },
      { id: "user-ai-profiles", label: "Made by users" },
      { id: "profile-facts", label: "Profile facts" }
    ]
  },
  {
    key: "mentorship",
    label: "Mentorship & reviews",
    icon: GraduationCap,
    children: [
      { id: "mentorship-v2", label: "Individual mentorship" },
      { id: "evolve-reviews", label: "Portfolio reviews" },
      { id: "reviews", label: "Reviews (old form)" }
    ]
  },
  { id: "events", label: "Events", icon: CalendarDays },
  {
    key: "challenges-group",
    label: "Challenges",
    icon: Trophy,
    children: [
      { id: "challenges", label: "All challenges" },
      {
        key: "typetober",
        label: "Typetober",
        children: [
          { id: "typetober-report", label: "Typetober report" },
          { id: "typetober-coupons", label: "Typetober coupons" }
        ]
      }
    ]
  },
  {
    key: "talent",
    label: "Talent & hiring",
    icon: Briefcase,
    children: [
      { id: "talent-pool", label: "Talent pool & platform" },
      { id: "companies", label: "Companies" },
      { id: "earn", label: "Earn with evolve" }
    ]
  },
  {
    key: "money",
    label: "Payments & access",
    icon: CreditCard,
    children: [
      { id: "payments", label: "Payments" },
      { id: "grant-access", label: "Grant access" }
    ]
  },
  { id: "product-updates", label: "Product updates", icon: Megaphone },
  { id: "tables", label: "All tables", icon: Database }
];

/** The page and the groups above it, outermost first; null if there is none. */
export function findNavPath(id, items = ADMIN_NAV) {
  for (const item of items) {
    if (item.id === id) return [item];
    const inner = item.children && findNavPath(id, item.children);
    if (inner) return [item, ...inner];
  }
  return null;
}

const COLLAPSED_KEY = "evolve_admin_nav_collapsed";

/** Collapsed / expanded, remembered on this device. */
export function useNavCollapsed() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === "true";
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setCollapsed(!collapsed);
    try {
      localStorage.setItem(COLLAPSED_KEY, String(!collapsed));
    } catch {
      // storage blocked: the choice just lasts until reload
    }
  };
  return [collapsed, toggle];
}

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-[#FFD007]";
const IDLE = "text-[#a3a3a3] hover:text-white hover:bg-[#191919]";
const ACTIVE = "text-[#FFD007] bg-[#FFD007]/10";
const POPUP = "z-[60] rounded-xl border border-[#2a2a2a] bg-[#141414] shadow-2xl";

const Count = ({ value }) =>
  value ? <span className="ml-auto pl-2 text-[11px] tabular-nums text-[#808080]">{value}</span> : null;

// forwardRef: the tooltip and the flyout menu need the real element
const PageLink = forwardRef(function PageLink(
  { item, activeId, counts, onNavigate, className = "", children, ...rest },
  ref
) {
  const active = item.id === activeId;
  return (
    <Link
      {...rest}
      ref={ref}
      to={{ search: `?tab=${item.id}` }}
      onClick={(e) => {
        rest.onClick?.(e);
        // cmd/ctrl/shift click opens another browser tab: this one stays put
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey) onNavigate(item.id);
      }}
      aria-current={active ? "page" : undefined}
      className={`${className} ${FOCUS} ${active ? ACTIVE : IDLE}`}
    >
      {children || (
        <>
          <span className="truncate">{item.label}</span>
          <Count value={counts[item.id]} />
        </>
      )}
    </Link>
  );
});

/* ── expanded list: one group open at a time, so it stays short.
   openPath = the open group, then the open group inside it, … ── */
function NavItems({ items, depth = 0, openPath, setOpenPath, ...link }) {
  return (
    <ul className={depth ? "ml-[21px] mt-0.5 mb-1.5 border-l border-[#262626] pl-2 space-y-0.5" : "space-y-0.5"}>
      {items.map((item) => {
        const Icon = item.icon;
        const row = `w-full flex items-center gap-3 rounded-lg px-3 text-left text-[13px] transition-colors ${
          depth ? "min-h-8 py-1.5" : "min-h-10 py-2 font-semibold"
        }`;
        if (!item.children) {
          return (
            <li key={item.id}>
              <PageLink item={item} className={row} {...link}>
                {Icon && <Icon size={18} className="shrink-0" aria-hidden />}
                <span className="truncate">{item.label}</span>
                <Count value={link.counts[item.id]} />
              </PageLink>
            </li>
          );
        }
        const open = openPath[depth] === item.key;
        const holdsActive = !!findNavPath(link.activeId, item.children);
        return (
          <li key={item.key}>
            <button
              type="button"
              onClick={() => setOpenPath([...openPath.slice(0, depth), ...(open ? [] : [item.key])])}
              aria-expanded={open}
              className={`${row} ${FOCUS} ${holdsActive ? "text-white hover:bg-[#191919]" : IDLE}`}
            >
              {Icon && (
                <Icon size={18} className={`shrink-0 ${holdsActive ? "text-[#FFD007]" : ""}`} aria-hidden />
              )}
              <span className="truncate">{item.label}</span>
              <ChevronRight
                size={15}
                aria-hidden
                className={`ml-auto shrink-0 text-[#808080] transition-transform motion-reduce:transition-none ${
                  open ? "rotate-90" : ""
                }`}
              />
            </button>
            {open && (
              <NavItems
                items={item.children}
                depth={depth + 1}
                openPath={openPath}
                setOpenPath={setOpenPath}
                {...link}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ── collapsed icon rail: hover for the name, click a group for its pages ── */
function Tip({ label, children }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="right"
          sideOffset={10}
          className={`${POPUP} px-2.5 py-1.5 text-xs font-semibold text-white`}
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

const RAIL_BTN = "w-10 h-10 mx-auto flex items-center justify-center rounded-lg transition-colors";

function FlyoutItems({ items, ...link }) {
  return items.map((item) =>
    item.children ? (
      <Menu.Group key={item.key} className="mt-1 border-t border-[#262626] pt-1">
        <Menu.Label className="px-3 py-1.5 text-[11px] font-semibold text-[#808080]">{item.label}</Menu.Label>
        <FlyoutItems items={item.children} {...link} />
      </Menu.Group>
    ) : (
      <Menu.Item key={item.id} asChild>
        <PageLink
          item={item}
          className="flex items-center rounded-lg px-3 py-2 text-[13px] data-[highlighted]:bg-[#222] data-[highlighted]:text-white"
          {...link}
        />
      </Menu.Item>
    )
  );
}

function Rail(link) {
  return (
    <ul className="space-y-1">
      {ADMIN_NAV.map((item) => {
        const Icon = item.icon;
        if (!item.children) {
          return (
            <li key={item.id}>
              <Tip label={item.label}>
                <PageLink item={item} className={RAIL_BTN} aria-label={item.label} {...link}>
                  <Icon size={18} aria-hidden />
                </PageLink>
              </Tip>
            </li>
          );
        }
        const holdsActive = !!findNavPath(link.activeId, item.children);
        return (
          <li key={item.key}>
            <Menu.Root modal={false}>
              <Tip label={item.label}>
                <Menu.Trigger
                  aria-label={item.label}
                  className={`${RAIL_BTN} ${FOCUS} ${holdsActive ? ACTIVE : IDLE} data-[state=open]:bg-[#222]`}
                >
                  <Icon size={18} aria-hidden />
                </Menu.Trigger>
              </Tip>
              <Menu.Portal>
                <Menu.Content
                  side="right"
                  align="start"
                  sideOffset={10}
                  collisionPadding={12}
                  className={`${POPUP} min-w-[210px] p-1.5`}
                >
                  <Menu.Label className="px-3 py-1.5 text-xs font-bold text-white">{item.label}</Menu.Label>
                  <FlyoutItems items={item.children} {...link} />
                </Menu.Content>
              </Menu.Portal>
            </Menu.Root>
          </li>
        );
      })}
    </ul>
  );
}

const Brand = () => (
  <span className="flex items-baseline gap-2">
    <span className="text-xl font-black text-[#FFD007]">evolve</span>
    <span className="text-xs font-semibold text-[#808080]">admin</span>
  </span>
);

const ICON_BTN = `w-9 h-9 shrink-0 flex items-center justify-center rounded-lg transition-colors ${FOCUS} ${IDLE}`;

export default function AdminSidebar({
  activeId,
  counts = {},
  collapsed,
  onToggleCollapsed,
  mobileOpen,
  onMobileOpenChange,
  onNavigate,
  onLogout
}) {
  const [openPath, setOpenPath] = useState([]);
  const scrollRef = useRef(null);

  // The page you are on is always visible in the list, however you got there
  useEffect(() => {
    setOpenPath((findNavPath(activeId) || []).filter((n) => n.children).map((n) => n.key));
  }, [activeId]);

  // On short screens the current page can sit below the fold of the list
  useEffect(() => {
    const box = scrollRef.current;
    const el = box?.querySelector('[aria-current="page"]');
    if (!el) return;
    const b = box.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 12;
    else if (r.top < b.top) box.scrollTop -= b.top - r.top + 12;
  }, [activeId, collapsed, openPath]);

  const link = { activeId, counts, onNavigate };
  const list = (
    <NavItems items={ADMIN_NAV} openPath={openPath} setOpenPath={setOpenPath} {...link} />
  );
  const logout = (
    <button
      type="button"
      onClick={onLogout}
      className={`w-full min-h-10 flex items-center gap-3 rounded-lg px-3 text-[13px] font-semibold transition-colors ${FOCUS} ${IDLE}`}
    >
      <LogOut size={18} aria-hidden />
      Log out
    </button>
  );

  return (
    <Tooltip.Provider delayDuration={150}>
      <aside
        className={`hidden lg:flex sticky top-0 h-screen shrink-0 flex-col border-r border-[#1f1f1f] bg-[#0f0f0f] transition-[width] duration-200 motion-reduce:transition-none ${
          collapsed ? "w-16" : "w-[248px]"
        }`}
      >
        <div
          className={`h-16 shrink-0 flex items-center border-b border-[#1f1f1f] ${
            collapsed ? "justify-center" : "justify-between pl-5 pr-3"
          }`}
        >
          {!collapsed && <Brand />}
          <Tip label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={ICON_BTN}
            >
              {collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
            </button>
          </Tip>
        </div>
        <nav
          ref={scrollRef}
          aria-label="Admin"
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3 [scrollbar-width:thin] [scrollbar-color:#333_transparent]"
        >
          {collapsed ? <Rail {...link} /> : list}
        </nav>
        <div className="shrink-0 border-t border-[#1f1f1f] p-3">
          {collapsed ? (
            <Tip label="Log out">
              <button type="button" onClick={onLogout} aria-label="Log out" className={`${RAIL_BTN} ${FOCUS} ${IDLE}`}>
                <LogOut size={18} aria-hidden />
              </button>
            </Tip>
          ) : (
            logout
          )}
        </div>
      </aside>

      {/* phones and small windows: the same list in a drawer */}
      <Dialog.Root open={mobileOpen} onOpenChange={onMobileOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[55] bg-black/70 lg:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-[56] flex w-[280px] max-w-[85vw] flex-col border-r border-[#1f1f1f] bg-[#0f0f0f] outline-none lg:hidden"
            style={{ fontFamily: "system-ui, sans-serif" }}
          >
            <div className="h-16 shrink-0 flex items-center justify-between border-b border-[#1f1f1f] pl-5 pr-3">
              <Dialog.Title asChild>
                <div>
                  <Brand />
                </div>
              </Dialog.Title>
              <Dialog.Close aria-label="Close menu" className={ICON_BTN}>
                <X size={18} aria-hidden />
              </Dialog.Close>
            </div>
            <nav aria-label="Admin" className="flex-1 min-h-0 overflow-y-auto p-3">
              {list}
            </nav>
            <div className="shrink-0 border-t border-[#1f1f1f] p-3">{logout}</div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </Tooltip.Provider>
  );
}
