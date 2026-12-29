import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

const STORAGE_KEY = "custom_tailor_shop_v1";
const DEVICE_ID_KEY = "tailor_device_id_v1";
const MAX_DEVICES = 4;
const USERNAME_DOMAIN = "tailorshop.app";

const DEFAULT_SETTINGS = {
  shopName: "Tailor Shop",
  phone: "",
  address: "",
  currency: "SAR",
  countryCode: "966",
  managerEmail: "",
  securityEmail: "",
  managerName: "Compound Manager / Security Team",
  shopTimings: "10:00 AM - 9:00 PM",
  emailSignature: "",
};

const DEFAULT_INVENTORY = [
  { id: "inv-thread-cream", name: "Cream Thread", qty: 30, unit: "Pieces" },
  { id: "inv-thread-black", name: "Black Thread", qty: 30, unit: "Pieces" },
  { id: "inv-thread-white", name: "White Thread", qty: 25, unit: "Pieces" },
  { id: "inv-btn-shirt", name: "Shirt Buttons", qty: 120, unit: "Pieces" },
  { id: "inv-hook-pant", name: "Pant Hook / Button", qty: 60, unit: "Pieces" },
  { id: "inv-zip-pant", name: "Trouser Zipper", qty: 40, unit: "Pieces" },
  { id: "inv-lining", name: "Lining Fabric", qty: 20, unit: "Meters" },
  { id: "inv-buckram", name: "Buckram / Collar Fuse", qty: 15, unit: "Meters" },
];

const GARMENTS = [
  { id: "pant", name: "Pant / Trouser", category: "Gents", defaultPrice: 500, parts: ["Length", "Waist", "Hip", "Thigh", "Knee", "Bottom / Hem", "Inseam", "Front Pocket", "Back Pocket"] },
  { id: "shirt", name: "Shirt", category: "Gents", defaultPrice: 450, parts: ["Length", "Chest", "Waist", "Shoulder", "Sleeve", "Collar", "Cuff"] },
  { id: "coat", name: "Coat / Blazer", category: "Gents", defaultPrice: 2500, parts: ["Length", "Chest", "Waist", "Shoulder", "Sleeve", "Back Width", "Hip"] },
  { id: "kurta", name: "Kurta / Thobe", category: "Gents", defaultPrice: 650, parts: ["Full Length", "Chest", "Shoulder", "Sleeve", "Collar / Neck", "Waist", "Hip", "Hem Width"] },
  { id: "suit", name: "Suit / Kurti", category: "Ladies", defaultPrice: 900, parts: ["Length", "Chest / Bust", "Waist", "Hip", "Shoulder", "Sleeve", "Neck Deep", "Bottom"] },
  { id: "dress", name: "Dress / Skirt", category: "Ladies", defaultPrice: 1200, parts: ["Length", "Bust", "Waist", "Hip", "Shoulder", "Sleeve", "Bottom"] },
];

const CATALOG_CATEGORIES = ["Pant / Trouser", "Shirt", "Coat / Blazer", "Formal Wear", "Kurta / Thobe", "Suit / Kurti", "Dress / Skirt"];
const UNIT_OPTIONS = ["Pieces", "Meters", "Yards", "Spools", "Sets", "Packs"];
const STATUS_OPTIONS = ["Pending", "In Progress", "Ready", "Delivered"];
const VISITOR_STATUS_OPTIONS = ["Pending", "Mail Sent", "Approved", "Entered", "Cancelled"];
const VISITOR_PURPOSES = ["Order Fitting", "Order Pickup", "New Measurement", "Fabric Selection", "Delivery / Supplier", "Guest / Meeting"];

const round2 = (v) => Math.round(((Number(v) || 0) + Number.EPSILON) * 100) / 100;
const money = (v, c) => `${c} ${round2(v).toFixed(2)}`;
const todayISO = () => new Date().toISOString().slice(0, 10);
const addDaysISO = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
const makeId = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const statusBadgeClass = (s) => s === "Ready" ? "badge badge-ready" : s === "In Progress" ? "badge badge-progress" : s === "Delivered" ? "badge badge-delivered" : "badge badge-pending";
const visitorBadgeClass = (s) => s === "Approved" ? "badge badge-approved" : s === "Entered" ? "badge badge-entered" : s === "Mail Sent" ? "badge badge-sent" : s === "Cancelled" ? "badge badge-cancelled" : "badge badge-pending";

function usernameToEmail(input) {
  const clean = String(input || "").trim().toLowerCase();
  if (!clean) return "";
  if (clean.includes("@")) return clean;
  return `${clean}@${USERNAME_DOMAIN}`;
}

function formatAccountName(email) {
  const clean = String(email || "").trim();
  if (!clean) return "";
  const lower = clean.toLowerCase();
  if (lower.endsWith(`@${USERNAME_DOMAIN}`)) {
    return clean.slice(0, -(USERNAME_DOMAIN.length + 1)).toUpperCase();
  }
  return clean;
}

function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) { id = makeId("dev"); localStorage.setItem(DEVICE_ID_KEY, id); }
    return id;
  } catch { return makeId("dev"); }
}

function detectDeviceName() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const os = /iPhone/i.test(ua) ? "iPhone" : /iPad/i.test(ua) ? "iPad" : /Android/i.test(ua) ? "Android" : /Windows/i.test(ua) ? "Windows PC" : /Mac/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "Device";
  const br = /Edg\//i.test(ua) ? "Edge" : /Chrome\//i.test(ua) ? "Chrome" : /Safari\//i.test(ua) ? "Safari" : /Firefox\//i.test(ua) ? "Firefox" : "Browser";
  return `${os} · ${br}`;
}

function formatDateTime(iso) {
  if (!iso) return "-";
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

function formatTime12(time24) {
  if (!time24 || !time24.includes(":")) return "";
  const [hStr, mStr] = time24.split(":");
  const h = Number(hStr);
  if (Number.isNaN(h)) return time24;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 || 12;
  return `${h12}:${mStr} ${ampm}`;
}

function buildBarcodePattern(code) {
  const str = String(code || "0001");
  const bars = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    bars.push(1 + (ch % 3), 1 + ((ch >> 1) % 2), 1 + ((ch >> 2) % 3), 1);
  }
  return bars.slice(0, 42);
}

function getItemParts(it) {
  if (it?.parts && typeof it.parts === "object") {
    return Object.entries(it.parts).filter(([, v]) => String(v || "").trim() !== "");
  }
  return [];
}

function itemSummaryText(it) {
  const pairs = getItemParts(it);
  if (pairs.length > 0) return pairs.map(([k, v]) => `${k}: ${v}`).join(", ");
  return it.measurement ? `${it.part}: ${it.measurement}` : (it.part || "-");
}

const getOrderPhotos = (o) => (o?.items || []).filter((it) => Boolean(it?.photo));

function buildMailtoHref(to, subject, body, cc = "") {
  const params = [];
  if (cc && cc.trim()) params.push(`cc=${encodeURIComponent(cc.trim())}`);
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body.replace(/\r?\n/g, "\r\n"))}`);
  return `mailto:${encodeURIComponent((to || "").trim())}${params.length ? `?${params.join("&")}` : ""}`;
}

function buildGmailWebHref(to, subject, body, cc = "") {
  const params = ["view=cm", "fs=1"];
  if (to && to.trim()) params.push(`to=${encodeURIComponent(to.trim())}`);
  if (cc && cc.trim()) params.push(`cc=${encodeURIComponent(cc.trim())}`);
  if (subject) params.push(`su=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body)}`);
  return `https://mail.google.com/mail/?${params.join("&")}`;
}

function composeVisitorEmail(v, settings) {
  const shop = settings.shopName || "Tailor Shop";
  const timeTxt = formatTime12(v.visitTime);
  const whenTxt = `${v.visitDate || todayISO()}${timeTxt ? ` at ${timeTxt}` : ""}`;
  const subject = `Gate Entry Approval Request - ${v.name || "Visitor"} (${whenTxt})`;
  const detailLines = [
    `- Visitor Name: ${v.name || "-"}`,
    `- Visit Date: ${v.visitDate || "-"}`,
    timeTxt ? `- Expected Arrival Time: ${timeTxt}` : "",
    `- Number of Visitors: ${v.count || "1"}`,
    `- Purpose of Visit: ${v.purpose || "Shop Visit"}`,
    v.phone ? `- Contact Number: ${v.phone}` : "",
    v.idRef ? `- ID / Iqama Ref: ${v.idRef}` : "",
    v.vehicle ? `- Vehicle Plate No.: ${v.vehicle}` : "",
    v.orderNo ? `- Order Reference: #${String(v.orderNo).replace(/^#/, "")}` : "",
    v.note ? `- Notes: ${v.note}` : "",
  ].filter(Boolean);

  const footerLines = [
    settings.emailSignature || shop,
    settings.address || "",
    settings.phone ? `Phone: ${settings.phone}` : "",
  ].filter(Boolean);

  const body = [
    `Dear ${settings.managerName || "Compound Manager / Security Team"},`,
    "",
    `I kindly request gate entry approval for the following visitor coming to ${shop}:`,
    "",
    ...detailLines,
    "",
    "Please approve the gate pass at your earliest convenience. Let us know if any further details are required.",
    "",
    "Thank you and best regards,",
    ...footerLines,
  ].join("\n");

  return { subject, body };
}

function composeOrderReadyEmail(order, cust, paidAmount, balanceDue, settings) {
  const shop = settings.shopName || "Tailor Shop";
  const subject = `Your Order #${order.orderNo} is Ready for Pickup - ${shop}`;
  const itemLines = (order.items || []).map((it) => {
    const color = it.color ? ` (${it.color})` : "";
    const fabric = it.fabricNote ? ` | Fabric: ${it.fabricNote}` : "";
    return `- ${it.garment}${color} x${it.qty} = ${money(it.lineTotal, settings.currency)}${fabric}`;
  });
  const infoLines = [
    settings.shopTimings ? `Shop Hours: ${settings.shopTimings}` : "",
    settings.address ? `Location: ${settings.address}` : "",
    settings.phone ? `Phone / WhatsApp: ${settings.phone}` : "",
  ].filter(Boolean);

  const footerLines = [
    settings.emailSignature || shop,
    settings.phone ? `Phone: ${settings.phone}` : "",
  ].filter(Boolean);

  const body = [
    `Dear ${cust?.name || "Valued Customer"},`,
    "",
    `Your tailoring Order #${order.orderNo} is now complete and ready for pickup at ${shop}.`,
    "",
    "Order Summary:",
    ...itemLines,
    "",
    `Total Amount: ${money(order.total, settings.currency)}`,
    `Amount Paid: ${money(paidAmount, settings.currency)}`,
    `Balance Due: ${money(balanceDue, settings.currency)}`,
    "",
    ...infoLines,
    "",
    "If you are visiting from outside the compound, please reply with your full name and expected arrival time so we can submit a gate entry approval request for you.",
    "",
    "Thank you for choosing us!",
    "Best regards,",
    ...footerLines,
  ].join("\n");

  return { subject, body };
}

function makeBlankGarmentCard(garmentId = GARMENTS[0].id) {
  const g = GARMENTS.find((x) => x.id === garmentId) || GARMENTS[0];
  return {
    id: makeId("item"),
    garmentId: g.id,
    qty: "1",
    price: String(g.defaultPrice || 0),
    color: "",
    parts: {},
    materials: [],
    photo: "",
    fabricNote: "",
  };
}

const normalizeSnapshot = (p) => ({
  settings: { ...DEFAULT_SETTINGS, ...(p?.settings || {}) },
  customers: Array.isArray(p?.customers) ? p.customers : [],
  orders: Array.isArray(p?.orders) ? p.orders : [],
  payments: Array.isArray(p?.payments) ? p.payments : [],
  catalog: Array.isArray(p?.catalog) ? p.catalog : [],
  inventory: Array.isArray(p?.inventory) ? p.inventory : DEFAULT_INVENTORY,
  visitorRequests: Array.isArray(p?.visitorRequests) ? p.visitorRequests : [],
  nextOrderNo: Number(p?.nextOrderNo) || 1001,
});

function readLocalSnapshot() {
  try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? normalizeSnapshot(JSON.parse(raw)) : null; } catch { return null; }
}

const hasRecords = (s) => Boolean(s && (s.customers.length || s.orders.length || s.payments.length || s.catalog.length || s.visitorRequests.length));
const serializeShopData = (s) => JSON.stringify({
  settings: s.settings,
  customers: s.customers,
  orders: s.orders,
  payments: s.payments,
  catalog: s.catalog,
  inventory: s.inventory,
  visitorRequests: s.visitorRequests,
  nextOrderNo: s.nextOrderNo,
});
const emptyShopState = () => normalizeSnapshot({});

function App() {
  const myDeviceId = useMemo(() => getDeviceId(), []);

  // Auth & Cloud Sync
  const [session, setSession] = useState(undefined);
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");

  const [cloudReady, setCloudReady] = useState(false);
  const [syncState, setSyncState] = useState("idle");
  const [lastSyncedAt, setLastSyncedAt] = useState("");
  const [devices, setDevices] = useState([]);
  const [deviceBlocked, setDeviceBlocked] = useState(null);
  const [deviceLabelInput, setDeviceLabelInput] = useState("");
  const [replacingId, setReplacingId] = useState("");
  const [localCandidate, setLocalCandidate] = useState(null);

  const [newPwd, setNewPwd] = useState("");
  const [confirmNewPwd, setConfirmNewPwd] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);

  // Shop Data
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [customers, setCustomers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [inventory, setInventory] = useState(DEFAULT_INVENTORY);
  const [visitorRequests, setVisitorRequests] = useState([]);
  const [nextOrderNo, setNextOrderNo] = useState(1001);

  const [tab, setTab] = useState("dashboard");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [detailTab, setDetailTab] = useState("orders");
  const [receiptOrderId, setReceiptOrderId] = useState(null);
  const [previewDesign, setPreviewDesign] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [brokenImgIds, setBrokenImgIds] = useState({});
  const [toast, setToast] = useState("");

  const fileInputRef = useRef(null);
  const catalogFileRef = useRef(null);
  const itemCameraRef = useRef(null);
  const itemGalleryRef = useRef(null);
  const photoTargetCardRef = useRef(null);

  // Customer Form
  const [editingCustomerId, setEditingCustomerId] = useState(null);
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cEmail, setCEmail] = useState("");
  const [cAddress, setCAddress] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [cSearch, setCSearch] = useState("");

  // Gate Entry / Visitor Email Form
  const [editingVisitorId, setEditingVisitorId] = useState(null);
  const [vCustomerId, setVCustomerId] = useState("");
  const [vName, setVName] = useState("");
  const [vPhone, setVPhone] = useState("");
  const [vDate, setVDate] = useState(todayISO());
  const [vTime, setVTime] = useState("16:00");
  const [vCount, setVCount] = useState("1");
  const [vPurpose, setVPurpose] = useState(VISITOR_PURPOSES[0]);
  const [vIdRef, setVIdRef] = useState("");
  const [vVehicle, setVVehicle] = useState("");
  const [vOrderNo, setVOrderNo] = useState("");
  const [vNote, setVNote] = useState("");
  const [vToEmail, setVToEmail] = useState("");
  const [vSearch, setVSearch] = useState("");

  // Catalog Form
  const [showCatForm, setShowCatForm] = useState(false);
  const [editingCatalogId, setEditingCatalogId] = useState(null);
  const [catTitle, setCatTitle] = useState("");
  const [catCategory, setCatCategory] = useState(CATALOG_CATEGORIES[0]);
  const [catGender, setCatGender] = useState("Gents");
  const [catPrice, setCatPrice] = useState("");
  const [catImage, setCatImage] = useState("");
  const [catNote, setCatNote] = useState("");
  const [catSearch, setCatSearch] = useState("");
  const [catGenderFilter, setCatGenderFilter] = useState("All");
  const [catCategoryFilter, setCatCategoryFilter] = useState("All");

  // Inventory Form
  const [invEditingId, setInvEditingId] = useState(null);
  const [invName, setInvName] = useState("");
  const [invQty, setInvQty] = useState("");
  const [invUnit, setInvUnit] = useState("Pieces");

  // Multi-Garment Place an Order State
  const [obCustomerId, setObCustomerId] = useState("");
  const [obReceived, setObReceived] = useState(todayISO());
  const [obCollected, setObCollected] = useState(addDaysISO(5));
  const [obNotes, setObNotes] = useState("");
  const [obDiscount, setObDiscount] = useState("0");
  const [obAdvance, setObAdvance] = useState("0");
  const [orderCards, setOrderCards] = useState(() => [makeBlankGarmentCard(GARMENTS[0].id)]);

  // Orders & Payments Filters
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("All");
  const [dateFilterType, setDateFilterType] = useState("delivery");
  const [dateFilterValue, setDateFilterValue] = useState(todayISO());
  const [payOrderId, setPayOrderId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Cash");
  const [payDate, setPayDate] = useState(todayISO());
  const [payNote, setPayNote] = useState("");

  // Refs
  const userIdRef = useRef(null);
  const cloudReadyRef = useRef(false);
  const lastSavedJsonRef = useRef("");
  const devicesRef = useRef([]);
  const saveTimerRef = useRef(null);
  const latestShopRef = useRef(emptyShopState());

  useEffect(() => { cloudReadyRef.current = cloudReady; }, [cloudReady]);
  useEffect(() => { devicesRef.current = devices; }, [devices]);
  useEffect(() => {
    latestShopRef.current = { settings, customers, orders, payments, catalog, inventory, visitorRequests, nextOrderNo };
  }, [settings, customers, orders, payments, catalog, inventory, visitorRequests, nextOrderNo]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3200); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    const onKeyDown = (e) => { if (e.key === "Escape") { setReceiptOrderId(null); setPreviewDesign(null); setPhotoPreview(null); setMobileNavOpen(false); } };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showToast = (msg) => setToast(msg);

  const navigateTo = (nextTab) => {
    if (nextTab === "newOrder" && !obCustomerId && customers[0]?.id) {
      setObCustomerId(customers[0].id);
    }
    setTab(nextTab);
    setMobileNavOpen(false);
  };

  // Email Launch Helpers
  const openMailto = (to, subject, body, cc = "") => {
    const href = buildMailtoHref(to, subject, body, cc);
    const a = document.createElement("a");
    a.href = href;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const openGmailWeb = (to, subject, body, cc = "") => {
    const href = buildGmailWebHref(to, subject, body, cc);
    window.open(href, "_blank", "noopener,noreferrer");
  };

  const copyTextToClipboard = async (text, msg = "Email text copied!") => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(msg);
        return;
      }
    } catch {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      showToast(msg);
    } catch {
      showToast("Copy failed — please select and copy the text manually.");
    }
  };

  const resetInMemoryShop = useCallback(() => {
    const empty = emptyShopState();
    lastSavedJsonRef.current = serializeShopData(empty);
    setSettings(empty.settings); setCustomers(empty.customers); setOrders(empty.orders); setPayments(empty.payments);
    setCatalog(empty.catalog); setInventory(empty.inventory); setVisitorRequests(empty.visitorRequests); setNextOrderNo(empty.nextOrderNo);
    setDevices([]); setDeviceBlocked(null); setLocalCandidate(null); setCloudReady(false); cloudReadyRef.current = false;
    setSyncState("idle"); setSelectedCustomerId(null); setReceiptOrderId(null); setPreviewDesign(null); setPhotoPreview(null);
    setTab("dashboard"); setMobileNavOpen(false); setOrderCards([makeBlankGarmentCard(GARMENTS[0].id)]); setBrokenImgIds({});
  }, []);

  const applyShopSnapshot = useCallback((snap) => {
    const clean = normalizeSnapshot(snap);
    lastSavedJsonRef.current = serializeShopData(clean);
    setSettings(clean.settings); setCustomers(clean.customers); setOrders(clean.orders); setPayments(clean.payments);
    setCatalog(clean.catalog); setInventory(clean.inventory); setVisitorRequests(clean.visitorRequests); setNextOrderNo(clean.nextOrderNo); setBrokenImgIds({});
  }, []);

  const upsertCloudRow = useCallback(async (uid, snap, deviceList) => {
    const payload = { ...normalizeSnapshot(snap), devices: Array.isArray(deviceList) ? deviceList : [] };
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from("shop_data").upsert({ user_id: uid, data: payload, updated_at: nowIso }, { onConflict: "user_id" });
    if (error) throw error;
    lastSavedJsonRef.current = serializeShopData(payload);
    setLastSyncedAt(nowIso);
    return nowIso;
  }, []);

  const loadCloudData = useCallback(async (user, { isInitial = false } = {}) => {
    if (!supabase || !user) return;
    setSyncState(isInitial ? "loading" : "saving");
    try {
      const { data: row, error } = await supabase.from("shop_data").select("data, updated_at").eq("user_id", user.id).maybeSingle();
      if (error) throw error;
      const nowIso = new Date().toISOString();
      const rawData = row?.data || {};
      const cloudSnap = normalizeSnapshot(rawData);
      const existingDevices = Array.isArray(rawData.devices) ? rawData.devices : [];
      const myExisting = existingDevices.find((d) => d.id === myDeviceId);

      if (!isInitial && cloudReadyRef.current && !myExisting) {
        showToast("This device has been removed from another device.");
        await supabase.auth.signOut();
        resetInMemoryShop();
        return;
      }
      if (isInitial && !myExisting && existingDevices.length >= MAX_DEVICES) {
        setDeviceBlocked({ list: existingDevices, cloudSnap });
        setCloudReady(false); cloudReadyRef.current = false; setSyncState("idle");
        return;
      }

      const myDeviceEntry = { id: myDeviceId, name: myExisting?.name || detectDeviceName(), lastSeen: nowIso };
      const updatedDevices = myExisting ? existingDevices.map((d) => (d.id === myDeviceId ? myDeviceEntry : d)) : [...existingDevices, myDeviceEntry];

      setDeviceBlocked(null); setDevices(updatedDevices); setDeviceLabelInput(myDeviceEntry.name);
      applyShopSnapshot(cloudSnap); setLastSyncedAt(row?.updated_at || nowIso);

      if (isInitial && !hasRecords(cloudSnap)) {
        const localSnap = readLocalSnapshot();
        setLocalCandidate(hasRecords(localSnap) ? localSnap : null);
      } else if (isInitial) {
        setLocalCandidate(null);
      }
      if (!row || !myExisting) await upsertCloudRow(user.id, cloudSnap, updatedDevices);
      setCloudReady(true); cloudReadyRef.current = true; setSyncState("saved");
    } catch (err) {
      setSyncState("error");
      showToast(err?.message || "Failed to load cloud data.");
    }
  }, [applyShopSnapshot, myDeviceId, resetInMemoryShop, upsertCloudRow]);

  useEffect(() => {
    if (!supabase) { setSession(null); return; }
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const s = data?.session || null;
      setSession(s); userIdRef.current = s?.user?.id || null;
      if (s?.user) loadCloudData(s.user, { isInitial: true });
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!mounted) return;
      if (event === "SIGNED_OUT") { userIdRef.current = null; setSession(null); resetInMemoryShop(); return; }
      const prevUid = userIdRef.current;
      const nextUid = newSession?.user?.id || null;
      setSession(newSession); userIdRef.current = nextUid;
      if (nextUid && nextUid !== prevUid) loadCloudData(newSession.user, { isInitial: true });
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, [loadCloudData, resetInMemoryShop]);

  useEffect(() => {
    if (!supabase || !session?.user || !cloudReady || deviceBlocked) return;
    const snap = { settings, customers, orders, payments, catalog, inventory, visitorRequests, nextOrderNo };
    if (serializeShopData(snap) === lastSavedJsonRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSyncState("saving");
    saveTimerRef.current = setTimeout(async () => {
      try { await upsertCloudRow(session.user.id, snap, devicesRef.current); setSyncState("saved"); }
      catch (err) { setSyncState("error"); showToast(err?.message || "Cloud sync failed — please check your internet connection."); }
    }, 650);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [settings, customers, orders, payments, catalog, inventory, visitorRequests, nextOrderNo, session, cloudReady, deviceBlocked, upsertCloudRow]);

  useEffect(() => {
    if (!supabase || !session?.user || !cloudReady || deviceBlocked) return;
    const handleFocus = () => {
      if (serializeShopData(latestShopRef.current) !== lastSavedJsonRef.current) return;
      loadCloudData(session.user, { isInitial: false });
    };
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [session, cloudReady, deviceBlocked, loadCloudData]);

  // Auth & Cloud Actions
  const handleLogin = async (e) => {
    e.preventDefault();
    setAuthError("");
    const cleaned = authUsername.trim();
    if (!cleaned) {
      setAuthError("Please enter your username.");
      return;
    }
    if (!cleaned.includes("@") && !/^[a-zA-Z0-9._-]{3,}$/.test(cleaned)) {
      setAuthError("Username can only use letters, numbers, dots, underscores, or hyphens (min 3 characters).");
      return;
    }
    setAuthBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: usernameToEmail(cleaned),
        password: authPassword,
      });
      if (error) throw error;
      setAuthPassword("");
    } catch (err) {
      const msg = String(err?.message || "");
      setAuthError(msg.toLowerCase().includes("invalid login credentials") ? "Invalid username or password." : (msg || "Invalid username or password."));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleChangePasswordInSettings = async (e) => {
    e.preventDefault();
    if (newPwd.length < 6) { showToast("Password must be at least 6 characters long."); return; }
    if (newPwd !== confirmNewPwd) { showToast("Passwords do not match."); return; }
    setPwdBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPwd });
      if (error) throw error;
      setNewPwd(""); setConfirmNewPwd(""); showToast("Password updated successfully.");
    } catch (err) { showToast(err?.message || "Failed to update password."); }
    finally { setPwdBusy(false); }
  };

  const handleReplaceBlockedDevice = async (oldDeviceId) => {
    if (!deviceBlocked || !session?.user) return;
    setReplacingId(oldDeviceId);
    try {
      const myEntry = { id: myDeviceId, name: detectDeviceName(), lastSeen: new Date().toISOString() };
      const updatedDevices = [...deviceBlocked.list.filter((d) => d.id !== oldDeviceId), myEntry];
      await upsertCloudRow(session.user.id, deviceBlocked.cloudSnap, updatedDevices);
      setDevices(updatedDevices); setDeviceLabelInput(myEntry.name); applyShopSnapshot(deviceBlocked.cloudSnap);
      setDeviceBlocked(null); setCloudReady(true); cloudReadyRef.current = true; setSyncState("saved");
      showToast("Old device removed and this device is now connected.");
    } catch (err) { showToast(err?.message || "Failed to replace device."); }
    finally { setReplacingId(""); }
  };

  const handleRenameCurrentDevice = async () => {
    if (!session?.user || !deviceLabelInput.trim()) return;
    const updated = devices.map((d) => (d.id === myDeviceId ? { ...d, name: deviceLabelInput.trim() } : d));
    setSyncState("saving");
    try { await upsertCloudRow(session.user.id, latestShopRef.current, updated); setDevices(updated); setSyncState("saved"); showToast("Device name saved."); }
    catch (err) { setSyncState("error"); showToast(err?.message || "Failed to rename device."); }
  };

  const handleRemoveDevice = async (targetDeviceId) => {
    if (!session?.user || targetDeviceId === myDeviceId) return;
    if (!window.confirm("Remove this device from this account? It will be signed out on the next sync.")) return;
    const updated = devices.filter((d) => d.id !== targetDeviceId);
    setSyncState("saving");
    try { await upsertCloudRow(session.user.id, latestShopRef.current, updated); setDevices(updated); setSyncState("saved"); showToast("Device removed."); }
    catch (err) { setSyncState("error"); showToast(err?.message || "Failed to remove device."); }
  };

  const handleUploadLocalData = async () => {
    if (!localCandidate || !session?.user) return;
    const snap = normalizeSnapshot(localCandidate);
    setSyncState("saving");
    try {
      await upsertCloudRow(session.user.id, snap, devicesRef.current);
      applyShopSnapshot(snap); setLocalCandidate(null); setSyncState("saved");
      showToast("Local data uploaded to the cloud!");
    } catch (err) { setSyncState("error"); showToast(err?.message || "Upload failed."); }
  };

  const handleManualSync = async () => {
    if (!session?.user || !cloudReady) return;
    if (serializeShopData(latestShopRef.current) !== lastSavedJsonRef.current) {
      setSyncState("saving");
      try { await upsertCloudRow(session.user.id, latestShopRef.current, devicesRef.current); setSyncState("saved"); showToast("Saved to cloud."); }
      catch (err) { setSyncState("error"); showToast(err?.message || "Save failed."); }
      return;
    }
    await loadCloudData(session.user, { isInitial: false });
    showToast("Synced with cloud.");
  };

  const handleLogout = async () => {
    if (!supabase) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    if (session?.user && cloudReadyRef.current) {
      try { await upsertCloudRow(session.user.id, latestShopRef.current, devicesRef.current.filter((d) => d.id !== myDeviceId)); } catch {}
    }
    await supabase.auth.signOut();
    resetInMemoryShop();
  };

  // Derived Maps & Metrics
  const customerMap = useMemo(() => { const m = {}; customers.forEach((c) => { m[c.id] = c; }); return m; }, [customers]);
  const paidByOrder = useMemo(() => { const m = {}; payments.forEach((p) => { m[p.orderId] = round2((m[p.orderId] || 0) + Number(p.amount || 0)); }); return m; }, [payments]);
  const getOrderBalance = (o) => round2(Math.max(0, Number(o.total || 0) - (paidByOrder[o.id] || 0)));
  const getCustomerDue = (id) => round2(orders.filter((o) => o.customerId === id).reduce((s, o) => s + getOrderBalance(o), 0));

  const totalRevenue = useMemo(() => round2(orders.reduce((s, o) => s + Number(o.total || 0), 0)), [orders]);
  const totalCollected = useMemo(() => round2(payments.reduce((s, p) => s + Number(p.amount || 0), 0)), [payments]);
  const totalDue = useMemo(() => round2(orders.reduce((s, o) => s + getOrderBalance(o), 0)), [orders, paidByOrder]);
  const activeOrders = useMemo(() => [...orders].filter((o) => o.status !== "Delivered").sort((a, b) => (b.orderNo || 0) - (a.orderNo || 0)), [orders]);
  const activeVisitorsCount = useMemo(() => visitorRequests.filter((v) => v.status === "Pending" || v.status === "Mail Sent").length, [visitorRequests]);

  const statusCounts = useMemo(() => {
    const c = { All: orders.length, Pending: 0, "In Progress": 0, Ready: 0, Delivered: 0 };
    orders.forEach((o) => { if (c[o.status] !== undefined) c[o.status] += 1; });
    return c;
  }, [orders]);

  const filteredCustomers = useMemo(() => {
    const q = cSearch.trim().toLowerCase();
    return q ? customers.filter((c) => c.name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q) || (c.email || "").toLowerCase().includes(q) || (c.address || "").toLowerCase().includes(q)) : customers;
  }, [customers, cSearch]);

  const filteredCatalog = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return catalog.filter((item) => {
      if (catGenderFilter !== "All" && item.gender !== catGenderFilter) return false;
      if (catCategoryFilter !== "All" && item.category !== catCategoryFilter) return false;
      return !q || item.title.toLowerCase().includes(q) || (item.category || "").toLowerCase().includes(q) || (item.note || "").toLowerCase().includes(q);
    });
  }, [catalog, catSearch, catGenderFilter, catCategoryFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return [...orders].sort((a, b) => (b.orderNo || 0) - (a.orderNo || 0)).filter((o) => {
      if (orderStatusFilter !== "All" && o.status !== orderStatusFilter) return false;
      return !q || String(o.orderNo).includes(q) || (customerMap[o.customerId]?.name || "").toLowerCase().includes(q) || (o.notes || "").toLowerCase().includes(q);
    });
  }, [orders, orderSearch, orderStatusFilter, customerMap]);

  const ordersByDateList = useMemo(() => {
    const sorted = [...orders].sort((a, b) => (b.orderNo || 0) - (a.orderNo || 0));
    if (!dateFilterValue) return sorted;
    return sorted.filter((o) => (dateFilterType === "received" ? o.dateReceived : o.dateCollected) === dateFilterValue);
  }, [orders, dateFilterType, dateFilterValue]);

  const filteredVisitors = useMemo(() => {
    const q = vSearch.trim().toLowerCase();
    return visitorRequests.filter((v) => !q || (v.name || "").toLowerCase().includes(q) || (v.phone || "").toLowerCase().includes(q) || (v.purpose || "").toLowerCase().includes(q) || (v.vehicle || "").toLowerCase().includes(q) || (v.visitDate || "").includes(q));
  }, [visitorRequests, vSearch]);

  // Customer CRUD
  const resetCustomerForm = () => { setEditingCustomerId(null); setCName(""); setCPhone(""); setCEmail(""); setCAddress(""); setCNotes(""); };
  const handleSaveCustomer = (e) => {
    e.preventDefault();
    if (!cName.trim()) return;
    if (editingCustomerId) {
      setCustomers((prev) => prev.map((c) => (c.id === editingCustomerId ? { ...c, name: cName.trim(), phone: cPhone.trim(), email: cEmail.trim(), address: cAddress.trim(), notes: cNotes.trim() } : c)));
      showToast("Customer updated.");
    } else {
      const newCustomer = { id: makeId("cust"), name: cName.trim(), phone: cPhone.trim(), email: cEmail.trim(), address: cAddress.trim(), notes: cNotes.trim(), createdAt: todayISO() };
      setCustomers((prev) => [newCustomer, ...prev]);
      setObCustomerId(newCustomer.id);
      showToast("Customer added.");
    }
    setCSearch("");
    resetCustomerForm();
  };
  const handleEditCustomer = (cust) => {
    setEditingCustomerId(cust.id); setCName(cust.name || ""); setCPhone(cust.phone || ""); setCEmail(cust.email || ""); setCAddress(cust.address || ""); setCNotes(cust.notes || "");
    navigateTo("customers");
  };
  const handleDeleteCustomer = (cust) => {
    if (!window.confirm(`Delete ${cust.name}? All related orders and payments will also be deleted.`)) return;
    const orderIds = new Set(orders.filter((o) => o.customerId === cust.id).map((o) => o.id));
    setCustomers((prev) => prev.filter((c) => c.id !== cust.id));
    setOrders((prev) => prev.filter((o) => o.customerId !== cust.id));
    setPayments((prev) => prev.filter((p) => !orderIds.has(p.orderId)));
    if (selectedCustomerId === cust.id) { setSelectedCustomerId(null); navigateTo("customers"); }
    showToast("Customer deleted.");
  };
  const openCustomerProfile = (id) => { setSelectedCustomerId(id); setDetailTab("orders"); navigateTo("customerDetail"); };
  const openNewOrderFor = (id = "") => { setObCustomerId(id || customers[0]?.id || ""); navigateTo("newOrder"); };

  // Gate Entry / Visitor Email Handlers
  const effectiveVisitorTo = (vToEmail.trim() || settings.managerEmail || "").trim();
  const liveVisitorDraft = useMemo(() => composeVisitorEmail({
    name: vName.trim() || "[Visitor Name]",
    visitDate: vDate,
    visitTime: vTime,
    count: vCount,
    purpose: vPurpose,
    phone: vPhone.trim(),
    idRef: vIdRef.trim(),
    vehicle: vVehicle.trim(),
    orderNo: vOrderNo.trim(),
    note: vNote.trim(),
  }, settings), [vName, vDate, vTime, vCount, vPurpose, vPhone, vIdRef, vVehicle, vOrderNo, vNote, settings]);

  const resetVisitorForm = () => {
    setEditingVisitorId(null); setVCustomerId(""); setVName(""); setVPhone(""); setVIdRef(""); setVVehicle(""); setVOrderNo(""); setVNote(""); setVCount("1"); setVToEmail("");
  };

  const handlePickVisitorCustomer = (custId) => {
    setVCustomerId(custId);
    const cust = customerMap[custId];
    if (!cust) return;
    setVName(cust.name || "");
    setVPhone(cust.phone || "");
    const latestOrd = orders.filter((o) => o.customerId === cust.id).sort((a, b) => (b.orderNo || 0) - (a.orderNo || 0))[0];
    if (latestOrd) setVOrderNo(String(latestOrd.orderNo));
  };

  const openGateEntryForCustomer = (cust) => {
    resetVisitorForm();
    setVCustomerId(cust.id);
    setVName(cust.name || "");
    setVPhone(cust.phone || "");
    const latestOrd = orders.filter((o) => o.customerId === cust.id).sort((a, b) => (b.orderNo || 0) - (a.orderNo || 0))[0];
    if (latestOrd) {
      setVOrderNo(String(latestOrd.orderNo));
      setVPurpose(latestOrd.status === "Ready" ? "Order Pickup" : "Order Fitting");
    }
    navigateTo("visitorMail");
  };

  const handleVisitorAction = async (mode) => {
    if (!vName.trim()) { showToast("Please enter the visitor's name first."); return; }
    const nowIso = new Date().toISOString();
    const record = {
      id: editingVisitorId || makeId("vis"),
      name: vName.trim(),
      phone: vPhone.trim(),
      visitDate: vDate || todayISO(),
      visitTime: vTime || "",
      count: String(Math.max(1, Number(vCount) || 1)),
      purpose: vPurpose,
      idRef: vIdRef.trim(),
      vehicle: vVehicle.trim(),
      orderNo: vOrderNo.trim(),
      note: vNote.trim(),
      toEmail: effectiveVisitorTo,
      status: mode === "save" ? "Pending" : "Mail Sent",
      mailSentAt: mode === "save" ? "" : nowIso,
      createdAt: todayISO(),
    };

    if (editingVisitorId) {
      setVisitorRequests((prev) => prev.map((it) => (it.id === editingVisitorId ? record : it)));
    } else {
      setVisitorRequests((prev) => [record, ...prev]);
    }

    const { subject, body } = composeVisitorEmail(record, settings);
    if (mode === "mailto") {
      openMailto(effectiveVisitorTo, subject, body, settings.securityEmail);
      showToast(effectiveVisitorTo ? "Approval email draft opened!" : "Request saved! Add the Manager Email in Settings.");
    } else if (mode === "gmail") {
      openGmailWeb(effectiveVisitorTo, subject, body, settings.securityEmail);
      showToast("Gmail compose opened!");
    } else if (mode === "copy") {
      await copyTextToClipboard(`To: ${effectiveVisitorTo || "-"}\nSubject: ${subject}\n\n${body}`, "Approval email copied!");
    } else {
      showToast("Gate entry request saved.");
    }
    resetVisitorForm();
  };

  const handleResendVisitorMail = async (v, mode) => {
    const to = (v.toEmail || settings.managerEmail || "").trim();
    const { subject, body } = composeVisitorEmail(v, settings);
    if (mode === "mailto") {
      openMailto(to, subject, body, settings.securityEmail);
      setVisitorRequests((prev) => prev.map((it) => (it.id === v.id ? { ...it, status: it.status === "Pending" ? "Mail Sent" : it.status, mailSentAt: new Date().toISOString() } : it)));
      showToast(to ? "Email app opened." : "Manager email is empty — please enter the recipient in your email app.");
    } else if (mode === "gmail") {
      openGmailWeb(to, subject, body, settings.securityEmail);
      setVisitorRequests((prev) => prev.map((it) => (it.id === v.id ? { ...it, status: it.status === "Pending" ? "Mail Sent" : it.status, mailSentAt: new Date().toISOString() } : it)));
    } else {
      await copyTextToClipboard(`To: ${to || "-"}\nSubject: ${subject}\n\n${body}`, "Email text copied!");
    }
  };

  const handleEditVisitor = (v) => {
    setEditingVisitorId(v.id); setVCustomerId(""); setVName(v.name || ""); setVPhone(v.phone || "");
    setVDate(v.visitDate || todayISO()); setVTime(v.visitTime || "16:00"); setVCount(v.count || "1");
    setVPurpose(v.purpose || VISITOR_PURPOSES[0]); setVIdRef(v.idRef || ""); setVVehicle(v.vehicle || "");
    setVOrderNo(v.orderNo || ""); setVNote(v.note || ""); setVToEmail(v.toEmail || "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleVisitorStatusChange = (id, status) => {
    setVisitorRequests((prev) => prev.map((v) => (v.id === id ? { ...v, status } : v)));
    showToast("Visitor status updated.");
  };

  const handleDeleteVisitor = (v) => {
    if (!window.confirm(`Delete gate entry request for "${v.name}"?`)) return;
    setVisitorRequests((prev) => prev.filter((it) => it.id !== v.id));
    if (editingVisitorId === v.id) resetVisitorForm();
    showToast("Visitor request deleted.");
  };

  // Order Ready / Bill Email Helper
  const handleSendOrderReadyMail = async (order, mode = "mailto") => {
    const cust = customerMap[order.customerId];
    const to = (cust?.email || "").trim();
    const { subject, body } = composeOrderReadyEmail(order, cust, paidByOrder[order.id] || 0, getOrderBalance(order), settings);
    if (mode === "copy") {
      await copyTextToClipboard(`To: ${to || "-"}\nSubject: ${subject}\n\n${body}`, "Order Ready email copied!");
      return;
    }
    if (mode === "gmail") {
      openGmailWeb(to, subject, body);
    } else {
      openMailto(to, subject, body);
    }
    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, lastReadyMailAt: new Date().toISOString() } : o)));
    showToast(to ? `Ready email draft opened (${to})` : "No customer email saved — please enter the recipient manually.");
  };

  // Catalog CRUD
  const resetCatalogForm = () => { setEditingCatalogId(null); setCatTitle(""); setCatCategory(CATALOG_CATEGORIES[0]); setCatGender("Gents"); setCatPrice(""); setCatImage(""); setCatNote(""); setShowCatForm(false); };
  const handleCatalogImageFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { showToast("Please select an image file (JPG, PNG, or WebP)."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 640;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) { height = Math.round((height * maxSide) / width); width = maxSide; }
          else { width = Math.round((width * maxSide) / height); height = maxSide; }
        }
        const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) { showToast("Could not process the image. Please paste an image URL instead."); return; }
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, width, height); ctx.drawImage(img, 0, 0, width, height);
        setCatImage(canvas.toDataURL("image/jpeg", 0.72));
        showToast("Photo ready (compressed).");
      };
      img.onerror = () => showToast("Image load error.");
      img.src = String(reader.result);
    };
    reader.onerror = () => showToast("File read error.");
    reader.readAsDataURL(file);
  };
  const handleSaveCatalogItem = (e) => {
    e.preventDefault();
    if (!catTitle.trim()) return;
    const trimmedImg = catImage.trim();
    if (trimmedImg && !/^(https?:\/\/|data:image\/)/i.test(trimmedImg)) { showToast("Please enter a valid image URL (https://...) or upload a file."); return; }
    const payload = { title: catTitle.trim(), category: catCategory, gender: catGender, price: round2(Math.max(0, Number(catPrice) || 0)), image: trimmedImg, note: catNote.trim() };
    if (editingCatalogId) {
      setCatalog((prev) => prev.map((it) => (it.id === editingCatalogId ? { ...it, ...payload } : it)));
      setBrokenImgIds((prev) => { const n = { ...prev }; delete n[editingCatalogId]; return n; });
      showToast("Design updated.");
    } else {
      setCatalog((prev) => [{ id: makeId("cat"), ...payload, createdAt: todayISO() }, ...prev]);
      showToast("Design added to catalog.");
    }
    resetCatalogForm();
  };
  const handleEditCatalogItem = (item) => { setEditingCatalogId(item.id); setCatTitle(item.title || ""); setCatCategory(item.category || CATALOG_CATEGORIES[0]); setCatGender(item.gender || "Gents"); setCatPrice(item.price ? String(item.price) : ""); setCatImage(item.image || ""); setCatNote(item.note || ""); setShowCatForm(true); navigateTo("catalog"); };
  const handleDeleteCatalogItem = (item) => {
    if (!window.confirm(`Delete "${item.title}" from catalog?`)) return;
    setCatalog((prev) => prev.filter((r) => r.id !== item.id));
    if (previewDesign?.id === item.id) setPreviewDesign(null);
    showToast("Design deleted.");
  };
  const useDesignInOrder = (design) => {
    const matched = GARMENTS.find((g) => g.name === design.category) || GARMENTS[0];
    const newCard = {
      ...makeBlankGarmentCard(matched.id),
      price: String(round2(Math.max(0, Number(design.price) || matched.defaultPrice || 0))),
      photo: design.image || "",
      fabricNote: `${design.title}${design.note ? ` — ${design.note}` : ""}`,
    };
    setOrderCards((prev) => {
      const onlyEmpty = prev.length === 1 && !prev[0].photo && !prev[0].fabricNote && Object.keys(prev[0].parts || {}).length === 0 && (prev[0].materials || []).length === 0;
      return onlyEmpty ? [newCard] : [...prev, newCard];
    });
    if (!obCustomerId && customers[0]?.id) setObCustomerId(customers[0].id);
    setPreviewDesign(null);
    navigateTo("newOrder");
    showToast(`"${design.title}" added to the order.`);
  };
  const openWhatsAppDesign = (design) => {
    const lines = [`*${settings.shopName}*`, `Design: ${design.title}`, `Category: ${design.category} (${design.gender})`, design.price > 0 ? `Starting Rate: ${money(design.price, settings.currency)}` : "", design.note ? `Note: ${design.note}` : "", /^https?:\/\//i.test(design.image || "") ? `Photo: ${design.image}` : ""].filter(Boolean);
    window.open(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener,noreferrer");
  };

  // Inventory CRUD
  const resetInvForm = () => { setInvEditingId(null); setInvName(""); setInvQty(""); setInvUnit("Pieces"); };
  const handleSaveInventory = (e) => {
    e.preventDefault();
    if (!invName.trim()) return;
    const qty = round2(Math.max(0, Number(invQty) || 0));
    if (invEditingId) {
      setInventory((prev) => prev.map((it) => (it.id === invEditingId ? { ...it, name: invName.trim(), qty, unit: invUnit } : it)));
      showToast("Stock item updated.");
    } else {
      setInventory((prev) => [{ id: makeId("inv"), name: invName.trim(), qty, unit: invUnit }, ...prev]);
      showToast("Material added to stock.");
    }
    resetInvForm();
  };
  const handleEditInventory = (item) => { setInvEditingId(item.id); setInvName(item.name); setInvQty(String(item.qty)); setInvUnit(item.unit || "Pieces"); };
  const handleDeleteInventory = (item) => {
    if (!window.confirm(`Delete "${item.name}" from stock?`)) return;
    setInventory((prev) => prev.filter((r) => r.id !== item.id));
    showToast("Stock item deleted.");
  };

  // Multi-Garment Card Handlers
  const updateCard = (cardId, patch) => setOrderCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, ...patch } : c)));
  const updateCardGarmentType = (cardId, nextGarmentId) => {
    const g = GARMENTS.find((x) => x.id === nextGarmentId) || GARMENTS[0];
    setOrderCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, garmentId: g.id, price: String(g.defaultPrice || 0), parts: {} } : c)));
  };
  const updateCardPart = (cardId, partName, value) => {
    setOrderCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, parts: { ...(c.parts || {}), [partName]: value } } : c)));
  };
  const handleAddGarmentCard = () => setOrderCards((prev) => [...prev, makeBlankGarmentCard(GARMENTS[0].id)]);
  const handleRemoveGarmentCard = (cardId) => {
    setOrderCards((prev) => (prev.length <= 1 ? [makeBlankGarmentCard(GARMENTS[0].id)] : prev.filter((c) => c.id !== cardId)));
  };

  const handleLoadLastMeasurementsForCard = (cardId, garmentId) => {
    if (!obCustomerId) { showToast("Please select a customer first."); return; }
    const g = GARMENTS.find((x) => x.id === garmentId) || GARMENTS[0];
    const custOrders = orders.filter((o) => o.customerId === obCustomerId).sort((a, b) => (b.orderNo || 0) - (a.orderNo || 0));
    const found = {};
    for (const o of custOrders) {
      for (const it of o.items || []) {
        if (it.garment !== g.name) continue;
        const pairs = getItemParts(it);
        if (pairs.length > 0) {
          pairs.forEach(([k, v]) => { if (!(k in found)) found[k] = String(v); });
          break;
        } else if (it.part && it.measurement && !(it.part in found)) {
          found[it.part] = String(it.measurement);
        }
      }
      if (Object.keys(found).length > 0) break;
    }
    if (Object.keys(found).length === 0) { showToast(`No previous ${g.name} measurements found for this customer.`); return; }
    updateCard(cardId, { parts: found });
    showToast(`Previous ${g.name} measurements loaded.`);
  };

  const handleAddMaterialRow = (cardId) => {
    const first = inventory[0];
    const newRow = first
      ? { id: makeId("mat"), inventoryId: first.id, name: first.name, qty: "1", unit: first.unit || "Pieces" }
      : { id: makeId("mat"), inventoryId: "", name: "", qty: "1", unit: "Pieces" };
    setOrderCards((prev) => prev.map((c) => (c.id === cardId ? { ...c, materials: [...(c.materials || []), newRow] } : c)));
  };

  const handleMaterialSelect = (cardId, matId, invId) => {
    const inv = inventory.find((x) => x.id === invId);
    setOrderCards((prev) => prev.map((c) => (
      c.id !== cardId ? c : {
        ...c,
        materials: (c.materials || []).map((m) => (m.id === matId ? { ...m, inventoryId: invId, name: inv?.name || "", unit: inv?.unit || "Pieces" } : m)),
      }
    )));
  };

  const handleMaterialQtyChange = (cardId, matId, qty) => {
    setOrderCards((prev) => prev.map((c) => (
      c.id !== cardId ? c : { ...c, materials: (c.materials || []).map((m) => (m.id === matId ? { ...m, qty } : m)) }
    )));
  };

  const handleRemoveMaterialRow = (cardId, matId) => {
    setOrderCards((prev) => prev.map((c) => (
      c.id !== cardId ? c : { ...c, materials: (c.materials || []).filter((m) => m.id !== matId) }
    )));
  };

  const handleItemPhotoFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const targetCardId = photoTargetCardRef.current;
    if (!file || !targetCardId) return;
    if (!file.type.startsWith("image/")) { showToast("Please select an image file (JPG, PNG, or WebP)."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 520;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) { height = Math.round((height * maxSide) / width); width = maxSide; }
          else { width = Math.round((width * maxSide) / height); height = maxSide; }
        }
        const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) { showToast("Could not process the photo. Please try again."); return; }
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, width, height); ctx.drawImage(img, 0, 0, width, height);
        updateCard(targetCardId, { photo: canvas.toDataURL("image/jpeg", 0.62) });
        showToast("Fabric photo attached.");
      };
      img.onerror = () => showToast("Photo load error.");
      img.src = String(reader.result);
    };
    reader.onerror = () => showToast("File read error.");
    reader.readAsDataURL(file);
  };

  const obSubtotal = useMemo(() => round2(orderCards.reduce((sum, c) => sum + round2(Math.max(1, Number(c.qty) || 1) * Math.max(0, Number(c.price) || 0)), 0)), [orderCards]);
  const obDiscountClean = round2(Math.max(0, Number(obDiscount) || 0));
  const obTotal = round2(Math.max(0, obSubtotal - obDiscountClean));
  const obAdvanceClean = round2(Math.max(0, Number(obAdvance) || 0));
  const obBalancePreview = round2(Math.max(0, obTotal - obAdvanceClean));

  const handleSaveOrder = () => {
    if (!obCustomerId) { showToast("Please select a customer first."); return; }
    if (orderCards.length === 0) { showToast("Please add at least 1 garment item."); return; }

    const normalizedItems = orderCards.map((card) => {
      const g = GARMENTS.find((x) => x.id === card.garmentId) || GARMENTS[0];
      const qty = Math.max(1, Number(card.qty) || 1);
      const price = round2(Math.max(0, Number(card.price) || 0));
      const partsObj = {};
      g.parts.forEach((p) => {
        const val = String(card.parts?.[p] || "").trim();
        if (val) partsObj[p] = val;
      });
      const measurement = Object.entries(partsObj).map(([k, v]) => `${k}: ${v}`).join(", ");
      const cleanMats = (card.materials || [])
        .filter((m) => (m.inventoryId || m.name) && Number(m.qty) > 0)
        .map((m) => ({ id: m.id || makeId("mat"), inventoryId: m.inventoryId || "", name: m.name || "", qty: round2(Number(m.qty) || 0), unit: m.unit || "Pieces" }));
      return {
        id: card.id || makeId("item"),
        garment: g.name,
        part: Object.keys(partsObj).length > 0 ? "Custom Measurements" : "Standard",
        parts: partsObj,
        measurement,
        color: (card.color || "").trim(),
        materials: cleanMats,
        photo: card.photo || "",
        fabricNote: (card.fabricNote || "").trim(),
        qty,
        price,
        lineTotal: round2(qty * price),
      };
    });

    const deductMap = {};
    normalizedItems.forEach((it) => {
      (it.materials || []).forEach((m) => {
        if (m.inventoryId) deductMap[m.inventoryId] = round2((deductMap[m.inventoryId] || 0) + Number(m.qty || 0));
      });
    });
    if (Object.keys(deductMap).length > 0) {
      setInventory((prev) => prev.map((inv) => (deductMap[inv.id] ? { ...inv, qty: round2(Math.max(0, Number(inv.qty || 0) - deductMap[inv.id])) } : inv)));
    }

    const orderId = makeId("ord");
    const newOrder = { id: orderId, orderNo: nextOrderNo, customerId: obCustomerId, items: normalizedItems, subtotal: obSubtotal, discount: obDiscountClean, total: obTotal, dateReceived: obReceived, dateCollected: obCollected, status: "Pending", notes: obNotes.trim(), createdAt: todayISO() };
    setOrders((prev) => [newOrder, ...prev]);
    setNextOrderNo((n) => n + 1);
    if (obAdvanceClean > 0) setPayments((prev) => [{ id: makeId("pay"), orderId, customerId: obCustomerId, amount: obAdvanceClean, method: "Cash", date: obReceived || todayISO(), note: "Advance at booking" }, ...prev]);

    setOrderCards([makeBlankGarmentCard(GARMENTS[0].id)]);
    setObDiscount("0"); setObAdvance("0"); setObNotes(""); setReceiptOrderId(orderId);
    showToast(`Order #${newOrder.orderNo} saved.`);
  };

  // Orders, Payments, WhatsApp, Backup
  const handleOrderStatusChange = (id, status) => {
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status } : o)));
    showToast(status === "Ready" ? "Order marked Ready! Click 'Mail' to notify the customer." : "Order status updated.");
  };
  const handleDeliverOrder = (o) => {
    const bal = getOrderBalance(o);
    if (bal > 0 && !window.confirm(`Order #${o.orderNo} still has a balance due of ${money(bal, settings.currency)}. Mark as Delivered anyway?`)) return;
    handleOrderStatusChange(o.id, "Delivered");
  };
  const handleDeleteOrder = (o) => {
    if (!window.confirm(`Delete Order #${o.orderNo}? All payments for this order will also be deleted.`)) return;
    setOrders((prev) => prev.filter((r) => r.id !== o.id));
    setPayments((prev) => prev.filter((p) => p.orderId !== o.id));
    showToast("Order deleted.");
  };
  const openPaymentForOrder = (o) => { setPayOrderId(o.id); setPayAmount(String(getOrderBalance(o) || "")); setPayDate(todayISO()); setPayNote(""); navigateTo("payments"); };
  const handleAddPayment = (e) => {
    e.preventDefault();
    const order = orders.find((o) => o.id === payOrderId);
    const amount = round2(Number(payAmount));
    if (!order) { showToast("Please select an order."); return; }
    if (amount <= 0) { showToast("Please enter a valid payment amount."); return; }
    setPayments((prev) => [{ id: makeId("pay"), orderId: order.id, customerId: order.customerId, amount, method: payMethod, date: payDate || todayISO(), note: payNote.trim() }, ...prev]);
    setPayAmount(""); setPayNote(""); showToast("Payment recorded.");
  };
  const handleDeletePayment = (id) => { if (!window.confirm("Delete this payment entry?")) return; setPayments((prev) => prev.filter((p) => p.id !== id)); showToast("Payment deleted."); };

  const openWhatsAppBill = (order) => {
    const cust = customerMap[order.customerId];
    const itemLines = order.items.map((it) => {
      const m = itemSummaryText(it);
      const color = it.color ? ` [${it.color}]` : "";
      const fabric = it.fabricNote ? `\n  Fabric: ${it.fabricNote}` : "";
      return `- ${it.garment}${color} x${it.qty} = ${money(it.lineTotal, settings.currency)}${m && m !== "Standard" ? `\n  (${m})` : ""}${fabric}`;
    });
    const lines = [
      `*${settings.shopName}*`, `Order #${order.orderNo}`, cust ? `Customer: ${cust.name}` : "", `Date: ${order.dateReceived} | Delivery: ${order.dateCollected}`, "",
      ...itemLines, "",
      `Total: ${money(order.total, settings.currency)}`, `Paid: ${money(paidByOrder[order.id] || 0, settings.currency)}`, `Balance Due: ${money(getOrderBalance(order), settings.currency)}`, "Thank you!",
    ].filter(Boolean);
    const digits = (cust?.phone || "").replace(/\D/g, "");
    const cc = (settings.countryCode || "").replace(/\D/g, "");
    const fullPhone = digits.length > 0 && digits.length <= 10 ? `${cc}${digits}` : digits;
    window.open(fullPhone ? `https://wa.me/${fullPhone}?text=${encodeURIComponent(lines.join("\n"))}` : `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener,noreferrer");
  };

  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify({ settings, customers, orders, payments, catalog, inventory, visitorRequests, nextOrderNo }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `tailor-backup-${todayISO()}.json`; a.click(); URL.revokeObjectURL(url);
    showToast("Backup JSON downloaded.");
  };

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.customers) || !Array.isArray(parsed.orders) || !Array.isArray(parsed.payments)) { showToast("Invalid backup file."); return; }
        applyShopSnapshot(parsed); lastSavedJsonRef.current = "";
        showToast("Backup restored and syncing to cloud.");
      } catch { showToast("Failed to read backup file."); }
    };
    reader.readAsText(file); e.target.value = "";
  };

  const renderOrderNoCell = (o) => (
    <td>
      <strong>#{o.orderNo}</strong>
      {o.lastReadyMailAt && <div><span className="mail-sent-tag">Mailed</span></div>}
      {getOrderPhotos(o).length > 0 && (
        <div className="order-thumb-row">
          {getOrderPhotos(o).map((it) => (
            <button key={it.id} type="button" className="order-thumb-btn" title={`${it.garment}${it.fabricNote ? ` — ${it.fabricNote}` : ""}`} onClick={() => setPhotoPreview({ title: `Order #${o.orderNo} · ${it.garment}`, note: it.fabricNote || "", src: it.photo })}>
              <img src={it.photo} alt={it.garment} className="order-thumb" />
            </button>
          ))}
        </div>
      )}
    </td>
  );

  // ---------- RENDER GATES ----------
  if (!isSupabaseConfigured) {
    return (
      <div className="auth-shell">
        <div className="auth-card wide">
          <div className="auth-brand"><div className="brand-badge">✂️</div><div><h1>Tailor Shop Cloud Setup</h1><p>Supabase keys are missing</p></div></div>
          <div className="auth-alert info">Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to <strong>.env.local</strong> (local) or <strong>Vercel Environment Variables</strong> (live), then restart or redeploy.</div>
        </div>
      </div>
    );
  }

  if (session === undefined) {
    return <div className="auth-shell"><div className="auth-card" style={{ textAlign: "center" }}><h2>Tailor Shop</h2><p className="muted" style={{ marginTop: "0.35rem" }}>Checking login session...</p></div></div>;
  }

  if (!session) {
    return (
      <>
        <div className="auth-shell">
          <div className="auth-card">
            <div className="auth-brand"><div className="brand-badge">✂️</div><div><h1>Tailor Shop Login</h1><p>For shop owner &amp; staff only (Max {MAX_DEVICES} devices)</p></div></div>
            {authError && <div className="auth-alert error">{authError}</div>}
            <form onSubmit={handleLogin}>
              <div className="field">
                <label>Username</label>
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  placeholder="Enter your username"
                  required
                />
              </div>
              <div className="field">
                <label>Password</label>
                <div className="pwd-row">
                  <input
                    type={showPwd ? "text" : "password"}
                    autoComplete="current-password"
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                  />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPwd((v) => !v)}>{showPwd ? "Hide" : "Show"}</button>
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-full" disabled={authBusy}>{authBusy ? "Logging in..." : "Login to Shop"}</button>
            </form>
            <div className="auth-foot">One account stays synced across up to <strong>{MAX_DEVICES} devices</strong>.</div>
          </div>
        </div>
        {toast && <div className="toast no-print">{toast}</div>}
      </>
    );
  }

  const accountLabel = formatAccountName(session.user.email);

  if (deviceBlocked) {
    return (
      <>
        <div className="auth-shell">
          <div className="auth-card wide">
            <div className="auth-brand"><div className="brand-badge">📱</div><div><h1>Device Limit Reached ({MAX_DEVICES}/{MAX_DEVICES})</h1><p>{accountLabel}</p></div></div>
            <div className="auth-alert error">This account is already active on <strong>{MAX_DEVICES} devices</strong>. Remove an older device below to sign in here:</div>
            <div className="device-list" style={{ marginBottom: "1rem" }}>
              {deviceBlocked.list.map((d) => (
                <div key={d.id} className="device-row">
                  <div className="device-meta"><strong>{d.name}</strong><span>Last active: {formatDateTime(d.lastSeen)}</span></div>
                  <button type="button" className="btn btn-danger btn-sm" disabled={Boolean(replacingId)} onClick={() => handleReplaceBlockedDevice(d.id)}>{replacingId === d.id ? "Removing..." : "Remove & Connect Here"}</button>
                </div>
              ))}
            </div>
            <button type="button" className="btn btn-ghost btn-full" onClick={handleLogout}>Cancel &amp; Logout</button>
          </div>
        </div>
        {toast && <div className="toast no-print">{toast}</div>}
      </>
    );
  }

  if (!cloudReady) {
    return (
      <>
        <div className="auth-shell">
          <div className="auth-card" style={{ textAlign: "center" }}>
            <h2>Syncing Shop Data...</h2>
            <p className="muted" style={{ marginTop: "0.4rem" }}>{accountLabel}</p>
            {syncState === "error" && (
              <div style={{ marginTop: "1rem", justifyContent: "center" }} className="btn-group">
                <button type="button" className="btn btn-primary" onClick={() => loadCloudData(session.user, { isInitial: true })}>Retry</button>
                <button type="button" className="btn btn-ghost" onClick={handleLogout}>Logout</button>
              </div>
            )}
          </div>
        </div>
        {toast && <div className="toast no-print">{toast}</div>}
      </>
    );
  }

  const selectedCustomer = selectedCustomerId ? customerMap[selectedCustomerId] : null;
  const customerOrders = selectedCustomerId ? orders.filter((o) => o.customerId === selectedCustomerId).sort((a, b) => b.orderNo - a.orderNo) : [];
  const customerPayments = selectedCustomerId ? payments.filter((p) => p.customerId === selectedCustomerId) : [];
  const customerMeasurements = [];
  customerOrders.forEach((o) => {
    (o.items || []).forEach((it) => {
      const pairs = getItemParts(it);
      if (pairs.length > 0) {
        pairs.forEach(([partName, val], idx) => {
          customerMeasurements.push({ key: `${o.id}-${it.id}-${partName}`, orderNo: o.orderNo, date: o.dateReceived, garment: it.garment, part: partName, measurement: val, qty: idx === 0 ? it.qty : "-", price: idx === 0 ? money(it.price, settings.currency) : "-" });
        });
      } else {
        customerMeasurements.push({ key: `${o.id}-${it.id}`, orderNo: o.orderNo, date: o.dateReceived, garment: it.garment, part: it.part || "-", measurement: it.measurement || "-", qty: it.qty, price: money(it.price, settings.currency) });
      }
    });
  });

  const receiptOrder = receiptOrderId ? orders.find((o) => o.id === receiptOrderId) : null;
  const syncLabel = syncState === "saving" ? "Syncing..." : syncState === "error" ? "Sync Error" : "Synced";

  const sidebarGroups = [
    { title: "General", items: [{ id: "dashboard", icon: "🏠", label: "Dashboard" }] },
    {
      title: "Core Operations",
      items: [
        { id: "newOrder", icon: "✂️", label: "Place an Order" },
        { id: "visitorMail", icon: "✉️", label: "Gate Entry Mail", count: activeVisitorsCount || null },
        { id: "deliverOrders", icon: "📦", label: "Close / Deliver Order", count: activeOrders.length || null },
        { id: "orders", icon: "🔎", label: "Search Orders", count: orders.length || null },
        { id: "ordersByStatus", icon: "📌", label: "Orders by Status" },
        { id: "ordersByDate", icon: "📅", label: "Orders by Date" },
        { id: "payments", icon: "💳", label: "Payments" },
      ],
    },
    {
      title: "Clients & Stock",
      items: [
        { id: "customers", icon: "👥", label: "Customer Directory", count: customers.length || null },
        { id: "inventory", icon: "🧵", label: "Fabric & Inventory", count: inventory.length || null },
        { id: "catalog", icon: "📘", label: "Design Catalog", count: catalog.length || null },
        { id: "settings", icon: "⚙️", label: "Shop Settings" },
      ],
    },
  ];

  return (
    <>
      <div className="app-layout no-print">
        <div className={`sidebar-backdrop ${mobileNavOpen ? "open" : ""}`} onClick={() => setMobileNavOpen(false)} />

        <aside className={`sidebar ${mobileNavOpen ? "open" : ""}`}>
          <div className="sidebar-brand" onClick={() => navigateTo("dashboard")}>
            <div className="brand-badge">✂️</div>
            <div>
              <h1>{settings.shopName}</h1>
              <span>{accountLabel}</span>
            </div>
          </div>

          <div className="sidebar-scroll">
            {sidebarGroups.map((group) => (
              <div key={group.title} className="sidebar-group">
                <div className="sidebar-group-title">{group.title}</div>
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`side-btn ${tab === item.id || (tab === "customerDetail" && item.id === "customers") ? "active" : ""}`}
                    onClick={() => navigateTo(item.id)}
                  >
                    <span className="side-icon">{item.icon}</span>
                    <span>{item.label}</span>
                    {item.count ? <span className="side-count">{item.count}</span> : null}
                  </button>
                ))}
              </div>
            ))}
          </div>

          <div className="sidebar-footer">
            <div className="sidebar-status-row">
              <span className={`sync-pill ${syncState}`}>{syncLabel}</span>
              <span className="side-dev-count">{devices.length}/{MAX_DEVICES} devices</span>
            </div>
            <div className="sidebar-action-row">
              <button type="button" className="side-action-btn" onClick={handleManualSync}>Sync</button>
              <button type="button" className="side-action-btn logout" onClick={handleLogout}>Logout</button>
            </div>
          </div>
        </aside>

        <div className="main-area">
          <header className="mobile-topbar">
            <button type="button" className="mobile-menu-btn" onClick={() => setMobileNavOpen(true)} aria-label="Open menu">☰</button>
            <div className="mobile-title">{settings.shopName}</div>
            <span className={`sync-pill ${syncState}`}>{syncLabel}</span>
          </header>

          <main className="main-content">
            {localCandidate && (
              <div className="local-banner">
                <div><strong>Local data found!</strong> This browser has <strong>{localCandidate.customers.length} customers</strong>, <strong>{localCandidate.orders.length} orders</strong>, and <strong>{localCandidate.catalog.length} designs</strong>. Upload to your cloud account?</div>
                <div className="btn-group">
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleUploadLocalData}>Upload to Cloud</button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLocalCandidate(null)}>Skip</button>
                </div>
              </div>
            )}

            {tab === "dashboard" && (
              <>
                <div className="page-header">
                  <div><h2 className="page-title">Dashboard</h2><p className="page-sub">Shop overview · {devices.length}/{MAX_DEVICES} connected devices</p></div>
                  <div className="btn-group">
                    <button type="button" className="btn btn-mail" onClick={() => navigateTo("visitorMail")}>✉️ Gate Entry Mail</button>
                    <button type="button" className="btn btn-ghost" onClick={handleExportBackup}>Backup JSON</button>
                    <button type="button" className="btn btn-primary" onClick={() => openNewOrderFor("")}>+ Place an Order</button>
                  </div>
                </div>
                <div className="kpi-grid">
                  <div className="kpi-card"><div className="kpi-label">Customers</div><div className="kpi-value">{customers.length}</div></div>
                  <div className="kpi-card"><div className="kpi-label">Active Orders</div><div className="kpi-value">{activeOrders.length}</div></div>
                  <div className="kpi-card"><div className="kpi-label">Total Collected</div><div className="kpi-value text-success">{money(totalCollected, settings.currency)}</div></div>
                  <div className="kpi-card"><div className="kpi-label">Pending Balance</div><div className="kpi-value text-danger">{money(totalDue, settings.currency)}</div></div>
                </div>
                <div className="tile-grid">
                  <button type="button" className="tile-btn tile-blue" onClick={() => openNewOrderFor("")}><div><h3>Place an Order</h3><p>Multi-garment cards + photo</p></div><span className="tile-icon">✂️</span></button>
                  <button type="button" className="tile-btn tile-purple" onClick={() => navigateTo("visitorMail")}><div><h3>Gate Entry Mail</h3><p>{activeVisitorsCount} pending approvals</p></div><span className="tile-icon">✉️</span></button>
                  <button type="button" className="tile-btn tile-teal" onClick={() => navigateTo("deliverOrders")}><div><h3>Close / Deliver</h3><p>{activeOrders.length} active orders</p></div><span className="tile-icon">📦</span></button>
                  <button type="button" className="tile-btn tile-green" onClick={() => navigateTo("customers")}><div><h3>Customer Directory</h3><p>{customers.length} customers saved</p></div><span className="tile-icon">👥</span></button>
                  <button type="button" className="tile-btn tile-rose" onClick={() => navigateTo("catalog")}><div><h3>Design Catalog</h3><p>{catalog.length} showcase designs</p></div><span className="tile-icon">📘</span></button>
                  <button type="button" className="tile-btn tile-orange" onClick={() => navigateTo("payments")}><div><h3>Payments</h3><p>Billed: {money(totalRevenue, settings.currency)}</p></div><span className="tile-icon">💳</span></button>
                </div>
                <div className="card">
                  <div className="card-title"><span>Recent Orders</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => navigateTo("orders")}>View All</button></div>
                  {orders.length === 0 ? (
                    <div className="empty-box">No orders yet. Add a customer in <strong>Customer Directory</strong> first, then create an order in <strong>Place an Order</strong>.</div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Order #</th><th>Customer</th><th>Delivery</th><th>Status</th><th className="text-right">Total</th><th className="text-right">Balance</th><th>Actions</th></tr></thead>
                        <tbody>
                          {[...orders].sort((a, b) => b.orderNo - a.orderNo).slice(0, 6).map((o) => (
                            <tr key={o.id}>
                              {renderOrderNoCell(o)}
                              <td>{customerMap[o.customerId]?.name || "Unknown"}</td><td>{o.dateCollected}</td>
                              <td><span className={statusBadgeClass(o.status)}>{o.status}</span></td>
                              <td className="text-right">{money(o.total, settings.currency)}</td>
                              <td className="text-right"><strong>{money(getOrderBalance(o), settings.currency)}</strong></td>
                              <td>
                                <div className="btn-group">
                                  <button type="button" className="btn btn-mail btn-sm" onClick={() => handleSendOrderReadyMail(o, "mailto")}>Mail</button>
                                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(o.id)}>Bill</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === "visitorMail" && (
              <>
                <div className="page-header">
                  <div>
                    <h2 className="page-title">Gate Entry Approval Mail</h2>
                    <p className="page-sub">Enter visitor details and arrival time to email the compound manager in one click</p>
                  </div>
                  <button type="button" className="btn btn-ghost" onClick={() => navigateTo("settings")}>Mail Settings</button>
                </div>

                {!settings.managerEmail && (
                  <div className="mail-alert-bar">
                    <span><strong>Compound Manager Email is not set.</strong> Save it once in Settings so it auto-fills on every gate entry request.</span>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => navigateTo("settings")}>Set Manager Email</button>
                  </div>
                )}

                <div className="mail-grid" style={{ marginBottom: "1rem" }}>
                  <div className="card">
                    <h3 className="card-title">
                      <span>{editingVisitorId ? "Edit Gate Entry Request" : "New Gate Entry Request"}</span>
                      {editingVisitorId && <button type="button" className="btn btn-ghost btn-sm" onClick={resetVisitorForm}>Cancel Edit</button>}
                    </h3>

                    <div className="field">
                      <label>Saved Customer (Optional — auto-fill details)</label>
                      <select value={vCustomerId} onChange={(e) => handlePickVisitorCustomer(e.target.value)}>
                        <option value="">-- New / external visitor --</option>
                        {customers.map((c) => <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ""}</option>)}
                      </select>
                    </div>

                    <div className="form-row">
                      <div className="field"><label>Visitor Full Name *</label><input autoComplete="off" value={vName} onChange={(e) => setVName(e.target.value)} placeholder="Enter full name" required /></div>
                      <div className="field"><label>Visitor Phone</label><input autoComplete="off" value={vPhone} onChange={(e) => setVPhone(e.target.value)} placeholder="e.g. 05xxxxxxxx" /></div>
                    </div>

                    <div className="form-row">
                      <div className="field"><label>Arrival Date *</label><input type="date" value={vDate} onChange={(e) => setVDate(e.target.value)} /></div>
                      <div className="field"><label>Expected Time</label><input type="time" value={vTime} onChange={(e) => setVTime(e.target.value)} /></div>
                    </div>

                    <div className="form-row">
                      <div className="field">
                        <label>Purpose of Visit</label>
                        <select value={vPurpose} onChange={(e) => setVPurpose(e.target.value)}>
                          {VISITOR_PURPOSES.map((p) => <option key={p} value={p}>{p}</option>)}
                        </select>
                      </div>
                      <div className="field"><label>No. of Visitors</label><input type="number" min="1" value={vCount} onChange={(e) => setVCount(e.target.value)} /></div>
                    </div>

                    <div className="form-row">
                      <div className="field"><label>ID / Iqama Ref (Optional)</label><input autoComplete="off" value={vIdRef} onChange={(e) => setVIdRef(e.target.value)} placeholder="Last 4 digits or ID number" /></div>
                      <div className="field"><label>Vehicle / Plate No. (Optional)</label><input autoComplete="off" value={vVehicle} onChange={(e) => setVVehicle(e.target.value)} placeholder="e.g. ABC 1234" /></div>
                    </div>

                    <div className="form-row">
                      <div className="field"><label>Order # (Optional)</label><input autoComplete="off" value={vOrderNo} onChange={(e) => setVOrderNo(e.target.value)} placeholder="e.g. 1005" /></div>
                      <div className="field">
                        <label>Send To Email (Manager / Gate)</label>
                        <input type="email" autoComplete="off" value={vToEmail} onChange={(e) => setVToEmail(e.target.value)} placeholder={settings.managerEmail || "manager@compound.com"} />
                      </div>
                    </div>

                    <div className="field"><label>Extra Note (Optional)</label><input value={vNote} onChange={(e) => setVNote(e.target.value)} placeholder="e.g. Will stay ~30 mins for suit fitting" /></div>

                    <div className="btn-group">
                      <button type="button" className="btn btn-mail" onClick={() => handleVisitorAction("mailto")}>✉️ Save &amp; Send Mail</button>
                      <button type="button" className="btn btn-primary" onClick={() => handleVisitorAction("gmail")}>Open in Gmail</button>
                      <button type="button" className="btn btn-ghost" onClick={() => handleVisitorAction("copy")}>Copy Mail</button>
                      <button type="button" className="btn btn-success" onClick={() => handleVisitorAction("save")}>Save Only</button>
                    </div>
                  </div>

                  <div className="card">
                    <h3 className="card-title">Live Email Preview</h3>
                    <div className="mail-preview-box">
                      <div className="mail-preview-meta">
                        <div><strong>To:</strong> {effectiveVisitorTo || <span className="text-danger">Not set (add in Settings or form)</span>}</div>
                        {settings.securityEmail && <div><strong>CC:</strong> {settings.securityEmail}</div>}
                        <div><strong>Subject:</strong> {liveVisitorDraft.subject}</div>
                      </div>
                      <div className="mail-preview-body">{liveVisitorDraft.body}</div>
                    </div>
                    <p className="field-hint" style={{ marginTop: "0.65rem" }}>
                      <strong>Save &amp; Send Mail</strong> opens your default email app pre-filled — just tap Send. If you use Gmail in your browser, click <strong>Open in Gmail</strong>.
                    </p>
                  </div>
                </div>

                <div className="card">
                  <div className="card-title">
                    <span>Gate Entry Request Log ({filteredVisitors.length})</span>
                  </div>
                  <div className="field">
                    <input type="search" autoComplete="off" value={vSearch} onChange={(e) => setVSearch(e.target.value)} placeholder="Search visitor name, phone, vehicle, purpose, or date..." />
                  </div>
                  {filteredVisitors.length === 0 ? (
                    <div className="empty-box">No gate entry requests saved yet.</div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Visitor</th><th>Date &amp; Time</th><th>Purpose</th><th>Status</th><th>Actions</th></tr></thead>
                        <tbody>
                          {filteredVisitors.map((v) => (
                            <tr key={v.id}>
                              <td style={{ whiteSpace: "normal", minWidth: "170px" }}>
                                <strong>{v.name}</strong>{Number(v.count) > 1 ? ` (${v.count})` : ""}
                                <div className="visitor-sub">
                                  {[v.phone, v.vehicle ? `Car: ${v.vehicle}` : "", v.idRef ? `ID: ${v.idRef}` : "", v.orderNo ? `#${v.orderNo}` : ""].filter(Boolean).join(" · ") || "-"}
                                </div>
                              </td>
                              <td>
                                <strong>{v.visitDate}</strong>
                                <div className="visitor-sub">{formatTime12(v.visitTime) || "-"}</div>
                              </td>
                              <td>{v.purpose}</td>
                              <td>
                                <select className="inline-input" style={{ width: "auto", padding: "0.28rem 0.45rem" }} value={v.status} onChange={(e) => handleVisitorStatusChange(v.id, e.target.value)}>
                                  {VISITOR_STATUS_OPTIONS.map((st) => <option key={st} value={st}>{st}</option>)}
                                </select>
                                <div style={{ marginTop: "0.22rem" }}><span className={visitorBadgeClass(v.status)}>{v.status}</span></div>
                              </td>
                              <td>
                                <div className="btn-group">
                                  <button type="button" className="btn btn-mail btn-sm" onClick={() => handleResendVisitorMail(v, "mailto")}>Mail</button>
                                  <button type="button" className="btn btn-primary btn-sm" onClick={() => handleResendVisitorMail(v, "gmail")}>Gmail</button>
                                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleResendVisitorMail(v, "copy")}>Copy</button>
                                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleEditVisitor(v)}>Edit</button>
                                  <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteVisitor(v)}>Del</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === "newOrder" && (
              <>
                <div className="page-header">
                  <div><h2 className="page-title">Place an Order #{nextOrderNo}</h2><p className="page-sub">Each garment has its own card, measurements, materials, color, and fabric photo</p></div>
                  <button type="button" className="btn btn-ghost" onClick={() => navigateTo("orders")}>View Orders</button>
                </div>

                {customers.length === 0 ? (
                  <div className="card empty-box">Please add at least 1 customer before placing an order.<div style={{ marginTop: "0.8rem" }}><button type="button" className="btn btn-primary" onClick={() => navigateTo("customers")}>Go to Customer Directory</button></div></div>
                ) : (
                  <>
                    <div className="card" style={{ marginBottom: "1rem" }}>
                      <div className="order-row-3">
                        <div className="field no-mb">
                          <label>Customer *</label>
                          <select value={obCustomerId} onChange={(e) => setObCustomerId(e.target.value)}>
                            <option value="">-- Select customer --</option>
                            {customers.map((c) => <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ""}</option>)}
                          </select>
                        </div>
                        <div className="field no-mb"><label>Order Date</label><input type="date" value={obReceived} onChange={(e) => setObReceived(e.target.value)} /></div>
                        <div className="field no-mb"><label>Delivery Date</label><input type="date" value={obCollected} onChange={(e) => setObCollected(e.target.value)} /></div>
                      </div>
                    </div>

                    {orderCards.map((card, idx) => {
                      const g = GARMENTS.find((x) => x.id === card.garmentId) || GARMENTS[0];
                      return (
                        <div key={card.id} className="garment-order-card">
                          <div className="garment-order-head">
                            <span className="garment-order-title">Garment #{idx + 1}</span>
                            <button type="button" className="remove-item-btn" onClick={() => handleRemoveGarmentCard(card.id)}>Remove Item ✕</button>
                          </div>

                          <div className="order-row-4">
                            <div className="field no-mb">
                              <label>Article Type *</label>
                              <select value={card.garmentId} onChange={(e) => updateCardGarmentType(card.id, e.target.value)}>
                                {GARMENTS.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.category})</option>)}
                              </select>
                            </div>
                            <div className="field no-mb">
                              <label>Units *</label>
                              <input type="number" min="1" value={card.qty} onChange={(e) => updateCard(card.id, { qty: e.target.value })} />
                            </div>
                            <div className="field no-mb">
                              <label>Price / Item ({settings.currency}) *</label>
                              <input type="number" min="0" step="0.01" value={card.price} onChange={(e) => updateCard(card.id, { price: e.target.value })} />
                            </div>
                            <div className="field no-mb">
                              <label>Color</label>
                              <input value={card.color} onChange={(e) => updateCard(card.id, { color: e.target.value })} placeholder="Blue / Black / White" />
                            </div>
                          </div>

                          <div className="naap-section-head">
                            <span className="naap-section-label">Measurements for this garment (inches)</span>
                            <div className="btn-group">
                              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleLoadLastMeasurementsForCard(card.id, g.id)}>Load Last Measurements</button>
                              {Object.values(card.parts || {}).some((v) => String(v || "").trim() !== "") && (
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => updateCard(card.id, { parts: {} })}>Clear Measurements</button>
                              )}
                            </div>
                          </div>

                          <div className="measure-grid-4">
                            {g.parts.map((part) => (
                              <div key={`${card.id}-${part}`} className="measure-field">
                                <label>{part}</label>
                                <input value={card.parts?.[part] || ""} onChange={(e) => updateCardPart(card.id, part, e.target.value)} />
                              </div>
                            ))}
                          </div>

                          <div className="inv-section">
                            <div className="inv-head">
                              <h4>Required Inventory</h4>
                              <button type="button" className="add-material-btn" onClick={() => handleAddMaterialRow(card.id)}>+ Add Material</button>
                            </div>
                            {(card.materials || []).length === 0 ? (
                              <div className="field-hint">Optional — click <strong>+ Add Material</strong> to track thread, buttons, zippers, or lining.</div>
                            ) : (
                              (card.materials || []).map((mat) => (
                                <div key={mat.id} className="inv-row">
                                  <select className="inline-input" value={mat.inventoryId} onChange={(e) => handleMaterialSelect(card.id, mat.id, e.target.value)}>
                                    <option value="">-- Select Material --</option>
                                    {inventory.map((inv) => <option key={inv.id} value={inv.id}>{inv.name} ({inv.qty} {inv.unit})</option>)}
                                  </select>
                                  <input type="number" className="inline-input" min="0.1" step="any" value={mat.qty} onChange={(e) => handleMaterialQtyChange(card.id, mat.id, e.target.value)} placeholder="Qty" />
                                  <div className="inv-unit-pill">{mat.unit || "Pieces"}</div>
                                  <button type="button" className="mat-remove-btn" onClick={() => handleRemoveMaterialRow(card.id, mat.id)}>Remove</button>
                                </div>
                              ))
                            )}
                          </div>

                          <div className="fabric-box">
                            <div className="fabric-box-head">
                              <span>Fabric / Catalog Photo (Optional)</span>
                              <div className="btn-group">
                                <button type="button" className="btn btn-primary btn-sm" onClick={() => { photoTargetCardRef.current = card.id; itemCameraRef.current?.click(); }}>Camera Photo</button>
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { photoTargetCardRef.current = card.id; itemGalleryRef.current?.click(); }}>Gallery</button>
                              </div>
                            </div>
                            <input className="inline-input" value={card.fabricNote || ""} onChange={(e) => updateCard(card.id, { fabricNote: e.target.value })} placeholder="Catalog page / fabric note (e.g. Raymond Navy Check, Pg 14)" />
                            {card.photo && (
                              <div className="fabric-preview-row">
                                <button type="button" className="order-thumb-btn" onClick={() => setPhotoPreview({ title: `Garment #${idx + 1} · ${g.name}`, note: card.fabricNote || "", src: card.photo })}>
                                  <img src={card.photo} alt="Fabric" className="order-thumb" />
                                </button>
                                <div style={{ flex: 1, fontSize: "0.82rem" }}><strong>Photo attached</strong><div className="muted">Tap the photo to view full size</div></div>
                                <button type="button" className="btn btn-danger btn-sm" onClick={() => updateCard(card.id, { photo: "" })}>Remove</button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    <input ref={itemCameraRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={handleItemPhotoFile} />
                    <input ref={itemGalleryRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleItemPhotoFile} />

                    <button type="button" className="add-garment-wide-btn" onClick={handleAddGarmentCard}>+ Add Another Garment Item</button>

                    <div className="card">
                      <div className="form-row" style={{ marginBottom: "0.85rem" }}>
                        <div className="field no-mb"><label>Discount ({settings.currency})</label><input type="number" min="0" step="0.01" value={obDiscount} onChange={(e) => setObDiscount(e.target.value)} /></div>
                        <div className="field no-mb"><label>Order Notes</label><input value={obNotes} onChange={(e) => setObNotes(e.target.value)} placeholder="Slim fit, special buttons, urgent delivery..." /></div>
                      </div>

                      <div className="billing-grid-3">
                        <div className="field no-mb">
                          <label>Advance Paid ({settings.currency})</label>
                          <input type="number" min="0" step="0.01" value={obAdvance} onChange={(e) => setObAdvance(e.target.value)} />
                        </div>
                        <div className="billing-box">
                          <div className="kpi-label">Calculated Total ({settings.currency})</div>
                          <div className="billing-box-val">{money(obTotal, settings.currency)}</div>
                        </div>
                        <div className="billing-box due">
                          <div className="kpi-label text-danger">Balance Due ({settings.currency})</div>
                          <div className="billing-box-val">{money(obBalancePreview, settings.currency)}</div>
                        </div>
                      </div>

                      <div className="btn-group">
                        <button type="button" className="btn btn-primary" onClick={handleSaveOrder}>Save Order &amp; Generate Bill</button>
                        <button type="button" className="btn btn-ghost" onClick={() => setOrderCards([makeBlankGarmentCard(GARMENTS[0].id)])}>Reset Cards</button>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {tab === "deliverOrders" && (
              <>
                <div className="page-header">
                  <div><h2 className="page-title">Close / Deliver Order ({activeOrders.length})</h2><p className="page-sub">Mark orders ready, send one-click Ready emails, collect payments, or close deliveries</p></div>
                  <button type="button" className="btn btn-primary" onClick={() => openNewOrderFor("")}>+ Place an Order</button>
                </div>
                <div className="card">
                  {activeOrders.length === 0 ? (
                    <div className="empty-box">All orders have been delivered!</div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Order #</th><th>Customer</th><th>Delivery</th><th>Status</th><th className="text-right">Total</th><th className="text-right">Balance</th><th>Actions</th></tr></thead>
                        <tbody>
                          {activeOrders.map((o) => {
                            const bal = getOrderBalance(o);
                            const cust = customerMap[o.customerId];
                            return (
                              <tr key={o.id}>
                                {renderOrderNoCell(o)}
                                <td>
                                  <strong>{cust?.name || "Unknown"}</strong>
                                  {cust?.email && <div className="visitor-sub">{cust.email}</div>}
                                </td>
                                <td>{o.dateCollected}</td>
                                <td><span className={statusBadgeClass(o.status)}>{o.status}</span></td>
                                <td className="text-right">{money(o.total, settings.currency)}</td>
                                <td className="text-right"><span className={bal > 0 ? "badge badge-due" : "muted"}>{money(bal, settings.currency)}</span></td>
                                <td>
                                  <div className="btn-group">
                                    {o.status !== "Ready" && <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleOrderStatusChange(o.id, "Ready")}>Mark Ready</button>}
                                    <button type="button" className="btn btn-mail btn-sm" onClick={() => handleSendOrderReadyMail(o, "mailto")}>Ready Mail</button>
                                    {bal > 0 && <button type="button" className="btn btn-warning btn-sm" onClick={() => openPaymentForOrder(o)}>Collect</button>}
                                    <button type="button" className="btn btn-success btn-sm" onClick={() => handleDeliverOrder(o)}>Deliver</button>
                                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(o.id)}>Bill</button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {(tab === "orders" || tab === "ordersByStatus") && (
              <>
                <div className="page-header">
                  <div>
                    <h2 className="page-title">{tab === "ordersByStatus" ? "Orders by Status" : "Search Orders"}</h2>
                    <p className="page-sub">Update order statuses, view fabric photos, send Ready emails, or print bills</p>
                  </div>
                  <button type="button" className="btn btn-primary" onClick={() => openNewOrderFor("")}>+ Place an Order</button>
                </div>
                <div className="card">
                  <div className="pill-tabs">
                    {["All", ...STATUS_OPTIONS].map((s) => (
                      <button key={s} type="button" className={`pill ${orderStatusFilter === s ? "active" : ""}`} onClick={() => setOrderStatusFilter(s)}>
                        {s} ({statusCounts[s] || 0})
                      </button>
                    ))}
                  </div>
                  <div className="field">
                    <input type="search" autoComplete="off" value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder="Search order #, customer, or notes..." />
                  </div>
                  {filteredOrders.length === 0 ? <div className="empty-box">No orders found.</div> : (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Order #</th><th>Customer</th><th>Delivery</th><th>Status</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Actions</th></tr></thead>
                        <tbody>
                          {filteredOrders.map((o) => {
                            const bal = getOrderBalance(o);
                            return (
                              <tr key={o.id}>
                                {renderOrderNoCell(o)}
                                <td>{customerMap[o.customerId]?.name || "Unknown"}</td>
                                <td>{o.dateCollected}</td>
                                <td><select className="inline-input" style={{ width: "auto", padding: "0.28rem 0.45rem" }} value={o.status} onChange={(e) => handleOrderStatusChange(o.id, e.target.value)}>{STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                                <td className="text-right">{money(o.total, settings.currency)}</td>
                                <td className="text-right">{money(paidByOrder[o.id] || 0, settings.currency)}</td>
                                <td className="text-right"><span className={bal > 0 ? "badge badge-due" : "muted"}>{money(bal, settings.currency)}</span></td>
                                <td>
                                  <div className="btn-group">
                                    <button type="button" className="btn btn-mail btn-sm" onClick={() => handleSendOrderReadyMail(o, "mailto")}>Mail</button>
                                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(o.id)}>Bill</button>
                                    {bal > 0 && <button type="button" className="btn btn-success btn-sm" onClick={() => openPaymentForOrder(o)}>Pay</button>}
                                    <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteOrder(o)}>Del</button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === "ordersByDate" && (
              <>
                <div className="page-header">
                  <div><h2 className="page-title">Orders by Date</h2><p className="page-sub">Filter orders by delivery or booking date</p></div>
                  <div className="btn-group">
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDateFilterValue(todayISO())}>Today</button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDateFilterValue("")}>All Dates</button>
                  </div>
                </div>
                <div className="card">
                  <div className="form-row" style={{ marginBottom: "0.9rem" }}>
                    <div className="field no-mb">
                      <label>Filter Type</label>
                      <select value={dateFilterType} onChange={(e) => setDateFilterType(e.target.value)}>
                        <option value="delivery">Delivery Date</option>
                        <option value="received">Order / Received Date</option>
                      </select>
                    </div>
                    <div className="field no-mb">
                      <label>Select Date</label>
                      <input type="date" value={dateFilterValue} onChange={(e) => setDateFilterValue(e.target.value)} />
                    </div>
                  </div>
                  {ordersByDateList.length === 0 ? <div className="empty-box">No orders found for this date.</div> : (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Order #</th><th>Customer</th><th>Received</th><th>Delivery</th><th>Status</th><th className="text-right">Total</th><th className="text-right">Balance</th><th>Actions</th></tr></thead>
                        <tbody>
                          {ordersByDateList.map((o) => (
                            <tr key={o.id}>
                              {renderOrderNoCell(o)}
                              <td>{customerMap[o.customerId]?.name || "Unknown"}</td>
                              <td>{o.dateReceived}</td><td>{o.dateCollected}</td>
                              <td><span className={statusBadgeClass(o.status)}>{o.status}</span></td>
                              <td className="text-right">{money(o.total, settings.currency)}</td>
                              <td className="text-right"><strong>{money(getOrderBalance(o), settings.currency)}</strong></td>
                              <td>
                                <div className="btn-group">
                                  <button type="button" className="btn btn-mail btn-sm" onClick={() => handleSendOrderReadyMail(o, "mailto")}>Mail</button>
                                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(o.id)}>Bill</button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === "customers" && (
              <>
                <div className="page-header"><div><h2 className="page-title">Customer Directory</h2><p className="page-sub">Add customer emails to send Order Ready notifications in one click</p></div></div>
                <div className="split-grid">
                  <form className="card" onSubmit={handleSaveCustomer} autoComplete="off">
                    <h3 className="card-title">{editingCustomerId ? "Edit Customer" : "Add Customer"}</h3>
                    <div className="field"><label>Name *</label><input name="cust-name" autoComplete="off" value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Customer name" required /></div>
                    <div className="field"><label>Email Address (for Order Ready mail)</label><input type="email" name="cust-email" autoComplete="off" value={cEmail} onChange={(e) => setCEmail(e.target.value)} placeholder="customer@example.com" /></div>
                    <div className="field"><label>Phone / WhatsApp</label><input name="cust-phone" autoComplete="off" value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="e.g. 05xxxxxxxx" /></div>
                    <div className="field"><label>Villa / Apt / Address</label><input name="cust-addr" autoComplete="off" value={cAddress} onChange={(e) => setCAddress(e.target.value)} placeholder="Villa / Street / Outside Compound" /></div>
                    <div className="field"><label>Notes</label><textarea rows={3} value={cNotes} onChange={(e) => setCNotes(e.target.value)} placeholder="Fitting preferences..." /></div>
                    <div className="btn-group">
                      <button type="submit" className="btn btn-success">{editingCustomerId ? "Update Customer" : "Save Customer"}</button>
                      {editingCustomerId && <button type="button" className="btn btn-ghost" onClick={resetCustomerForm}>Cancel</button>}
                    </div>
                  </form>
                  <div className="card">
                    <div className="card-title">
                      <span>Customer List ({filteredCustomers.length}{cSearch.trim() ? ` / ${customers.length}` : ""})</span>
                      {cSearch.trim() && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCSearch("")}>Clear Search</button>}
                    </div>
                    <div className="field"><input type="search" name="customer-filter" autoComplete="off" value={cSearch} onChange={(e) => setCSearch(e.target.value)} placeholder="Search name, email, phone, or address..." /></div>
                    {filteredCustomers.length === 0 ? <div className="empty-box">No customers found.</div> : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Name &amp; Email</th><th>Phone</th><th className="text-right">Total Due</th><th>Actions</th></tr></thead>
                          <tbody>
                            {filteredCustomers.map((cust) => {
                              const due = getCustomerDue(cust.id);
                              return (
                                <tr key={cust.id}>
                                  <td style={{ whiteSpace: "normal", minWidth: "155px" }}>
                                    <strong>{cust.name}</strong>
                                    {cust.email && <div className="visitor-sub">{cust.email}</div>}
                                  </td>
                                  <td>{cust.phone || "-"}</td>
                                  <td className="text-right"><span className={due > 0 ? "badge badge-due" : "muted"}>{money(due, settings.currency)}</span></td>
                                  <td>
                                    <div className="btn-group">
                                      <button type="button" className="btn btn-primary btn-sm" onClick={() => openCustomerProfile(cust.id)}>Details</button>
                                      <button type="button" className="btn btn-success btn-sm" onClick={() => openNewOrderFor(cust.id)}>+ Order</button>
                                      <button type="button" className="btn btn-mail btn-sm" onClick={() => openGateEntryForCustomer(cust)}>Entry Mail</button>
                                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleEditCustomer(cust)}>Edit</button>
                                      <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteCustomer(cust)}>Del</button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {tab === "customerDetail" && selectedCustomer && (
              <>
                <div className="page-header">
                  <div><h2 className="page-title">{selectedCustomer.name}</h2><p className="page-sub">Orders, Payments &amp; Saved Measurements</p></div>
                  <div className="btn-group">
                    <button type="button" className="btn btn-ghost" onClick={() => navigateTo("customers")}>← Back</button>
                    <button type="button" className="btn btn-mail" onClick={() => openGateEntryForCustomer(selectedCustomer)}>✉️ Gate Entry Mail</button>
                    <button type="button" className="btn btn-success" onClick={() => openNewOrderFor(selectedCustomer.id)}>+ Add Order</button>
                  </div>
                </div>
                <div className="split-grid">
                  <div className="card">
                    <h3 className="card-title">Customer Profile</h3>
                    <p><strong>Email:</strong> {selectedCustomer.email || "-"}</p>
                    <p style={{ marginTop: "0.35rem" }}><strong>Phone:</strong> {selectedCustomer.phone || "-"}</p>
                    <p style={{ marginTop: "0.35rem" }}><strong>Address:</strong> {selectedCustomer.address || "-"}</p>
                    <p style={{ marginTop: "0.35rem" }}><strong>Notes:</strong> {selectedCustomer.notes || "-"}</p>
                    <div className="due-highlight"><span>Total Due</span><span>{money(getCustomerDue(selectedCustomer.id), settings.currency)}</span></div>
                    <div className="btn-group"><button type="button" className="btn btn-ghost btn-sm" onClick={() => handleEditCustomer(selectedCustomer)}>Edit Info</button><button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteCustomer(selectedCustomer)}>Delete</button></div>
                  </div>
                  <div className="card">
                    <div className="pill-tabs">{[["orders", `Orders (${customerOrders.length})`], ["payments", `Payments (${customerPayments.length})`], ["measurements", `Measurements (${customerMeasurements.length})`]].map(([k, label]) => <button key={k} type="button" className={`pill ${detailTab === k ? "active" : ""}`} onClick={() => setDetailTab(k)}>{label}</button>)}</div>
                    {detailTab === "orders" && (customerOrders.length === 0 ? <div className="empty-box">No orders yet.</div> : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Order #</th><th>Received</th><th>Delivery</th><th>Status</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Actions</th></tr></thead>
                          <tbody>
                            {customerOrders.map((o) => {
                              const bal = getOrderBalance(o);
                              return (
                                <tr key={o.id}>
                                  {renderOrderNoCell(o)}
                                  <td>{o.dateReceived}</td><td>{o.dateCollected}</td><td><span className={statusBadgeClass(o.status)}>{o.status}</span></td>
                                  <td className="text-right">{money(o.total, settings.currency)}</td><td className="text-right">{money(paidByOrder[o.id] || 0, settings.currency)}</td><td className="text-right"><strong>{money(bal, settings.currency)}</strong></td>
                                  <td>
                                    <div className="btn-group">
                                      <button type="button" className="btn btn-mail btn-sm" onClick={() => handleSendOrderReadyMail(o, "mailto")}>Mail</button>
                                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(o.id)}>Bill</button>
                                      {bal > 0 && <button type="button" className="btn btn-success btn-sm" onClick={() => openPaymentForOrder(o)}>Pay</button>}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ))}
                    {detailTab === "payments" && (customerPayments.length === 0 ? <div className="empty-box">No payments recorded.</div> : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Date</th><th>Order</th><th>Method</th><th className="text-right">Amount</th><th>Note</th></tr></thead>
                          <tbody>
                            {customerPayments.map((p) => { const ord = orders.find((o) => o.id === p.orderId); return <tr key={p.id}><td>{p.date}</td><td>#{ord?.orderNo || "-"}</td><td>{p.method}</td><td className="text-right"><strong>{money(p.amount, settings.currency)}</strong></td><td>{p.note || "-"}</td></tr>; })}
                          </tbody>
                        </table>
                      </div>
                    ))}
                    {detailTab === "measurements" && (customerMeasurements.length === 0 ? <div className="empty-box">No measurements recorded yet.</div> : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Order #</th><th>Date</th><th>Garment</th><th>Part</th><th>Measurement</th><th className="text-right">Qty</th><th className="text-right">Rate</th></tr></thead>
                          <tbody>
                            {customerMeasurements.map((m) => <tr key={m.key}><td>#{m.orderNo}</td><td>{m.date}</td><td>{m.garment}</td><td>{m.part}</td><td><strong>{m.measurement}</strong></td><td className="text-right">{m.qty}</td><td className="text-right">{m.price}</td></tr>)}
                          </tbody>
                        </table>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === "inventory" && (
              <>
                <div className="page-header"><div><h2 className="page-title">Fabric &amp; Inventory ({inventory.length})</h2><p className="page-sub">Track thread, buttons, zippers, and lining — stock auto-deducts when orders are saved</p></div></div>
                <div className="split-grid">
                  <form className="card" onSubmit={handleSaveInventory} autoComplete="off">
                    <h3 className="card-title">{invEditingId ? "Edit Material" : "Add Material"}</h3>
                    <div className="field"><label>Material Name *</label><input value={invName} onChange={(e) => setInvName(e.target.value)} placeholder="e.g. Cream Thread" required /></div>
                    <div className="form-row">
                      <div className="field"><label>Available Qty *</label><input type="number" min="0" step="any" value={invQty} onChange={(e) => setInvQty(e.target.value)} required /></div>
                      <div className="field"><label>Unit</label><select value={invUnit} onChange={(e) => setInvUnit(e.target.value)}>{UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}</select></div>
                    </div>
                    <div className="btn-group">
                      <button type="submit" className="btn btn-success">{invEditingId ? "Update Stock" : "Add Material"}</button>
                      {invEditingId && <button type="button" className="btn btn-ghost" onClick={resetInvForm}>Cancel</button>}
                    </div>
                  </form>
                  <div className="card">
                    <h3 className="card-title">Stock List</h3>
                    {inventory.length === 0 ? <div className="empty-box">No materials in stock yet.</div> : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Material</th><th className="text-right">In Stock</th><th>Unit</th><th>Status</th><th>Actions</th></tr></thead>
                          <tbody>
                            {inventory.map((it) => (
                              <tr key={it.id}>
                                <td><strong>{it.name}</strong></td>
                                <td className="text-right">{it.qty}</td>
                                <td>{it.unit}</td>
                                <td><span className={it.qty <= 5 ? "badge badge-low" : "badge badge-ready"}>{it.qty <= 5 ? "Low Stock" : "Available"}</span></td>
                                <td><div className="btn-group"><button type="button" className="btn btn-ghost btn-sm" onClick={() => handleEditInventory(it)}>Edit</button><button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteInventory(it)}>Del</button></div></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {tab === "catalog" && (
              <>
                <div className="page-header">
                  <div><h2 className="page-title">Design Catalog ({catalog.length})</h2><p className="page-sub">Pants, coats, formal wear &amp; showcase designs</p></div>
                  <button type="button" className={showCatForm ? "btn btn-ghost" : "btn btn-primary"} onClick={() => (showCatForm ? resetCatalogForm() : setShowCatForm(true))}>{showCatForm ? "Close Form" : "+ Add Design"}</button>
                </div>
                {showCatForm && (
                  <form className="card" style={{ marginBottom: "1rem" }} onSubmit={handleSaveCatalogItem}>
                    <h3 className="card-title">{editingCatalogId ? "Edit Design" : "Add New Design"}</h3>
                    <div className="form-row">
                      <div className="field"><label>Design Name *</label><input value={catTitle} onChange={(e) => setCatTitle(e.target.value)} placeholder="e.g. Slim Fit 3-Piece Coat" required /></div>
                      <div className="field"><label>Starting Rate ({settings.currency})</label><input type="number" min="0" step="0.01" value={catPrice} onChange={(e) => setCatPrice(e.target.value)} placeholder="e.g. 2500" /></div>
                    </div>
                    <div className="form-row">
                      <div className="field"><label>Category</label><select value={catCategory} onChange={(e) => setCatCategory(e.target.value)}>{CATALOG_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                      <div className="field"><label>Type</label><select value={catGender} onChange={(e) => setCatGender(e.target.value)}><option value="Gents">Gents</option><option value="Ladies">Ladies</option></select></div>
                    </div>
                    <div className="form-row">
                      <div className="field"><label>Upload Photo</label><input ref={catalogFileRef} type="file" accept="image/*" onChange={handleCatalogImageFile} /><span className="field-hint">Auto-compressed JPEG synced to the cloud.</span></div>
                      <div className="field"><label>Or Paste Image URL</label><input value={catImage.startsWith("data:") ? "" : catImage} onChange={(e) => setCatImage(e.target.value)} placeholder="https://... (optional)" /></div>
                    </div>
                    {catImage && (
                      <div className="upload-preview" style={{ marginBottom: "0.8rem" }}>
                        <img src={catImage} alt="Preview" className="upload-preview-img" />
                        <div style={{ flex: 1, fontSize: "0.84rem" }}><strong>Photo selected</strong></div>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCatImage("")}>Remove</button>
                      </div>
                    )}
                    <div className="field"><label>Fabric / Style Note</label><input value={catNote} onChange={(e) => setCatNote(e.target.value)} placeholder="e.g. Raymond wool blend, notch lapel" /></div>
                    <div className="btn-group">
                      <button type="submit" className="btn btn-success">{editingCatalogId ? "Update Design" : "Save Design"}</button>
                      <button type="button" className="btn btn-ghost" onClick={resetCatalogForm}>Cancel</button>
                    </div>
                  </form>
                )}
                <div className="card" style={{ marginBottom: "1rem" }}>
                  <div className="pill-tabs">{["All", "Gents", "Ladies"].map((g) => <button key={g} type="button" className={`pill ${catGenderFilter === g ? "active" : ""}`} onClick={() => setCatGenderFilter(g)}>{g}</button>)}</div>
                  <div className="form-row">
                    <div className="field no-mb"><input value={catSearch} onChange={(e) => setCatSearch(e.target.value)} placeholder="Search design name or note..." /></div>
                    <div className="field no-mb"><select value={catCategoryFilter} onChange={(e) => setCatCategoryFilter(e.target.value)}><option value="All">All Categories</option>{CATALOG_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                  </div>
                </div>
                {filteredCatalog.length === 0 ? <div className="card empty-box">No designs match this filter. Click <strong>+ Add Design</strong> to upload one.</div> : (
                  <div className="catalog-grid">
                    {filteredCatalog.map((item) => (
                      <div key={item.id} className="catalog-card">
                        <button type="button" className="catalog-img-wrap" onClick={() => setPreviewDesign(item)}>
                          {item.image && !brokenImgIds[item.id] ? <img src={item.image} alt={item.title} className="catalog-img" onError={() => setBrokenImgIds((prev) => ({ ...prev, [item.id]: true }))} /> : <div className="catalog-placeholder"><span>🧵</span><div>No preview photo</div></div>}
                        </button>
                        <div className="catalog-body">
                          <div className="catalog-meta"><span className="badge cat-badge">{item.category} · {item.gender}</span>{item.price > 0 && <span className="catalog-price">{money(item.price, settings.currency)}</span>}</div>
                          <h3 className="catalog-title">{item.title}</h3>
                          {item.note && <p className="catalog-note">{item.note}</p>}
                          <div className="catalog-actions">
                            <button type="button" className="btn btn-primary btn-sm" onClick={() => useDesignInOrder(item)}>Use in Order</button>
                            <button type="button" className="btn btn-success btn-sm" onClick={() => openWhatsAppDesign(item)}>Share</button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleEditCatalogItem(item)}>Edit</button>
                            <button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteCatalogItem(item)}>Del</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {tab === "payments" && (
              <>
                <div className="page-header"><div><h2 className="page-title">Payments</h2><p className="page-sub">Record advance or remaining balance payments</p></div></div>
                <div className="split-grid">
                  <form className="card" onSubmit={handleAddPayment}>
                    <h3 className="card-title">Record Payment</h3>
                    <div className="field">
                      <label>Select Order *</label>
                      <select value={payOrderId} onChange={(e) => { setPayOrderId(e.target.value); const ord = orders.find((o) => o.id === e.target.value); if (ord) setPayAmount(String(getOrderBalance(ord))); }}>
                        <option value="">-- Choose order --</option>
                        {[...orders].sort((a, b) => b.orderNo - a.orderNo).map((o) => <option key={o.id} value={o.id}>#{o.orderNo} — {customerMap[o.customerId]?.name || "Unknown"} (Due: {money(getOrderBalance(o), settings.currency)})</option>)}
                      </select>
                    </div>
                    <div className="field"><label>Amount ({settings.currency}) *</label><input type="number" min="0.01" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} required /></div>
                    <div className="form-row">
                      <div className="field"><label>Method</label><select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}><option value="Cash">Cash</option><option value="UPI / Transfer">UPI / Transfer</option><option value="Card">Card</option></select></div>
                      <div className="field"><label>Date</label><input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} /></div>
                    </div>
                    <div className="field"><label>Note</label><input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Final balance, partial payment..." /></div>
                    <button type="submit" className="btn btn-success">Save Payment</button>
                  </form>
                  <div className="card">
                    <h3 className="card-title">Payment History ({payments.length})</h3>
                    {payments.length === 0 ? <div className="empty-box">No payments recorded yet.</div> : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Date</th><th>Order #</th><th>Customer</th><th>Method</th><th className="text-right">Amount</th><th></th></tr></thead>
                          <tbody>
                            {payments.map((p) => { const ord = orders.find((o) => o.id === p.orderId); return <tr key={p.id}><td>{p.date}</td><td>#{ord?.orderNo || "-"}</td><td>{customerMap[p.customerId]?.name || "Unknown"}</td><td>{p.method}</td><td className="text-right"><strong>{money(p.amount, settings.currency)}</strong></td><td><button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeletePayment(p.id)}>Del</button></td></tr>; })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {tab === "settings" && (
              <>
                <div className="page-header"><div><h2 className="page-title">Shop Settings &amp; Account</h2><p className="page-sub">Shop details, compound email setup, devices ({devices.length}/{MAX_DEVICES}), and backups</p></div></div>
                <div className="split-grid">
                  <div className="stack-col">
                    <div className="card">
                      <h3 className="card-title">Shop Details</h3>
                      <div className="field"><label>Shop Name</label><input value={settings.shopName} onChange={(e) => setSettings((s) => ({ ...s, shopName: e.target.value }))} /></div>
                      <div className="field"><label>Shop Phone</label><input value={settings.phone} onChange={(e) => setSettings((s) => ({ ...s, phone: e.target.value }))} placeholder="Printed on bills & emails" /></div>
                      <div className="field"><label>Shop Timings</label><input value={settings.shopTimings || ""} onChange={(e) => setSettings((s) => ({ ...s, shopTimings: e.target.value }))} placeholder="e.g. 10:00 AM - 9:00 PM" /></div>
                      <div className="field"><label>Address / Compound Building</label><textarea rows={2} value={settings.address} onChange={(e) => setSettings((s) => ({ ...s, address: e.target.value }))} placeholder="e.g. Shop #4, American Compound" /></div>
                      <div className="form-row">
                        <div className="field"><label>Currency</label><select value={settings.currency} onChange={(e) => setSettings((s) => ({ ...s, currency: e.target.value }))}><option value="SAR">SAR</option><option value="₹">₹ (INR)</option><option value="AED">AED</option><option value="$">$ (USD)</option></select></div>
                        <div className="field"><label>WhatsApp Country Code</label><select value={settings.countryCode} onChange={(e) => setSettings((s) => ({ ...s, countryCode: e.target.value }))}><option value="966">+966 (Saudi Arabia)</option><option value="91">+91 (India)</option><option value="971">+971 (UAE)</option><option value="1">+1 (US/Canada)</option></select></div>
                      </div>
                      <button type="button" className="btn btn-success" onClick={handleManualSync}>Save &amp; Sync Now</button>
                    </div>

                    <div className="card">
                      <h3 className="card-title">Compound &amp; Mail Settings</h3>
                      <div className="field"><label>Compound Manager / Gate Email *</label><input type="email" value={settings.managerEmail || ""} onChange={(e) => setSettings((s) => ({ ...s, managerEmail: e.target.value }))} placeholder="manager@compound.com" /><span className="field-hint">All gate entry approval emails will be sent to this address automatically.</span></div>
                      <div className="field"><label>CC / Security Desk Email (Optional)</label><input type="email" value={settings.securityEmail || ""} onChange={(e) => setSettings((s) => ({ ...s, securityEmail: e.target.value }))} placeholder="security@compound.com" /></div>
                      <div className="field"><label>Email Greeting Name</label><input value={settings.managerName || ""} onChange={(e) => setSettings((s) => ({ ...s, managerName: e.target.value }))} placeholder="Compound Manager / Security Team" /></div>
                      <div className="field"><label>Email Signature (Optional)</label><input value={settings.emailSignature || ""} onChange={(e) => setSettings((s) => ({ ...s, emailSignature: e.target.value }))} placeholder="e.g. Master Tailor, Building 3" /></div>
                      <button type="button" className="btn btn-mail" onClick={handleManualSync}>Save Mail Settings</button>
                    </div>

                    <form className="card" onSubmit={handleChangePasswordInSettings}>
                      <h3 className="card-title">Change Password</h3>
                      <div className="field"><label>Username</label><input value={accountLabel} disabled /></div>
                      <div className="field"><label>New Password</label><input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="Min 6 characters" required /></div>
                      <div className="field"><label>Confirm New Password</label><input type="password" value={confirmNewPwd} onChange={(e) => setConfirmNewPwd(e.target.value)} required /></div>
                      <button type="submit" className="btn btn-primary" disabled={pwdBusy}>{pwdBusy ? "Updating..." : "Update Password"}</button>
                    </form>
                  </div>

                  <div className="stack-col">
                    <div className="card">
                      <div className="card-title"><span>Connected Devices ({devices.length}/{MAX_DEVICES})</span><button type="button" className="btn btn-ghost btn-sm" onClick={handleManualSync}>Refresh</button></div>
                      <p className="page-sub" style={{ marginBottom: "0.75rem" }}>Last synced: {formatDateTime(lastSyncedAt)}</p>
                      <div className="form-row" style={{ marginBottom: "0.9rem" }}>
                        <div className="field no-mb"><label>Device Name</label><input value={deviceLabelInput} onChange={(e) => setDeviceLabelInput(e.target.value)} placeholder="e.g. Shop Laptop / Manager Phone" /></div>
                        <div className="field no-mb" style={{ justifyContent: "flex-end" }}><button type="button" className="btn btn-primary" onClick={handleRenameCurrentDevice}>Save Name</button></div>
                      </div>
                      <div className="device-list">
                        {devices.map((d) => {
                          const isCurrent = d.id === myDeviceId;
                          return (
                            <div key={d.id} className={`device-row ${isCurrent ? "current" : ""}`}>
                              <div className="device-meta"><strong>{d.name}{isCurrent && <span className="badge badge-progress">This Device</span>}</strong><span>Last active: {formatDateTime(d.lastSeen)}</span></div>
                              {!isCurrent && <button type="button" className="btn btn-danger btn-sm" onClick={() => handleRemoveDevice(d.id)}>Remove</button>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                    <div className="card">
                      <h3 className="card-title">Backup &amp; Restore</h3>
                      <p className="page-sub" style={{ marginBottom: "0.9rem" }}>All data is saved automatically to the cloud. You can also download or restore a JSON backup for extra safety.</p>
                      <div className="btn-group">
                        <button type="button" className="btn btn-primary" onClick={handleExportBackup}>Download Backup (.json)</button>
                        <button type="button" className="btn btn-ghost" onClick={() => fileInputRef.current?.click()}>Restore Backup (.json)</button>
                        <input ref={fileInputRef} type="file" accept=".json" style={{ display: "none" }} onChange={handleImportBackup} />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </main>
        </div>
      </div>

      {previewDesign && (
        <div className="modal-backdrop no-print" onClick={() => setPreviewDesign(null)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: "0.65rem" }}><span>{previewDesign.title}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setPreviewDesign(null)}>Close</button></div>
            {previewDesign.image && !brokenImgIds[previewDesign.id] ? <img src={previewDesign.image} alt={previewDesign.title} className="preview-full-img" onError={() => setBrokenImgIds((prev) => ({ ...prev, [previewDesign.id]: true }))} /> : <div className="empty-box" style={{ padding: "3rem 1rem" }}>No preview photo available.</div>}
            <div className="catalog-meta" style={{ marginTop: "0.85rem", marginBottom: "0.4rem" }}><span className="badge cat-badge">{previewDesign.category} · {previewDesign.gender}</span>{previewDesign.price > 0 && <span className="catalog-price">{money(previewDesign.price, settings.currency)}</span>}</div>
            {previewDesign.note && <p className="muted" style={{ fontSize: "0.9rem" }}>{previewDesign.note}</p>}
            <div className="btn-group" style={{ marginTop: "0.95rem" }}><button type="button" className="btn btn-primary" onClick={() => useDesignInOrder(previewDesign)}>Use in Order</button><button type="button" className="btn btn-success" onClick={() => openWhatsAppDesign(previewDesign)}>Share on WhatsApp</button></div>
          </div>
        </div>
      )}

      {receiptOrder && (
        <div className="modal-backdrop" onClick={() => setReceiptOrderId(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="receipt-paper">
              <div className="receipt-header">
                <h2>{settings.shopName}</h2>
                {settings.address && <div style={{ fontSize: "0.78rem" }}>{settings.address}</div>}
                {settings.phone && <div style={{ fontSize: "0.78rem" }}>Ph: {settings.phone}</div>}
              </div>
              <div className="receipt-meta">
                <div><strong>Customer:</strong> {customerMap[receiptOrder.customerId]?.name || "Walk-in"}</div>
                {customerMap[receiptOrder.customerId]?.email && <div><strong>Email:</strong> {customerMap[receiptOrder.customerId].email}</div>}
                {customerMap[receiptOrder.customerId]?.phone && <div><strong>Phone:</strong> {customerMap[receiptOrder.customerId].phone}</div>}
                <div><strong>Received:</strong> {receiptOrder.dateReceived}</div>
                <div><strong>Delivery:</strong> {receiptOrder.dateCollected}</div>
              </div>
              <div className="receipt-order-num">ORDER #{receiptOrder.orderNo}</div>
              <table className="receipt-table">
                <thead><tr><th>Item / Measurements</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Total</th></tr></thead>
                <tbody>
                  {receiptOrder.items.map((it) => (
                    <tr key={it.id}>
                      <td style={{ whiteSpace: "normal" }}>
                        <strong>{it.garment}</strong>{it.color ? ` (${it.color})` : ""}
                        <div style={{ fontSize: "0.7rem" }}>{itemSummaryText(it)}</div>
                        {(it.materials || []).length > 0 && <div style={{ fontSize: "0.68rem" }}>Materials: {it.materials.map((m) => `${m.name} ${m.qty} ${m.unit}`).join(", ")}</div>}
                        {it.fabricNote && <div style={{ fontSize: "0.7rem" }}>Fabric: {it.fabricNote}</div>}
                        {it.photo && (
                          <button type="button" className="receipt-photo-btn no-print" onClick={() => setPhotoPreview({ title: `Order #${receiptOrder.orderNo} · ${it.garment}`, note: it.fabricNote || "", src: it.photo })}>
                            <img src={it.photo} alt={it.garment} className="order-thumb" />
                            <span>View Fabric Photo</span>
                          </button>
                        )}
                      </td>
                      <td className="text-right">{it.qty}</td>
                      <td className="text-right">{round2(it.price).toFixed(2)}</td>
                      <td className="text-right">{round2(it.lineTotal).toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="receipt-totals">
                <div><span>Subtotal</span><span>{money(receiptOrder.subtotal, settings.currency)}</span></div>
                {receiptOrder.discount > 0 && <div><span>Discount</span><span>- {money(receiptOrder.discount, settings.currency)}</span></div>}
                <div><strong>Total</strong><strong>{money(receiptOrder.total, settings.currency)}</strong></div>
                <div><span>Paid</span><span>{money(paidByOrder[receiptOrder.id] || 0, settings.currency)}</span></div>
                <div><strong>Balance Due</strong><strong>{money(getOrderBalance(receiptOrder), settings.currency)}</strong></div>
                <div><span>Items</span><span>{receiptOrder.items.length}</span></div>
              </div>
              <div className="barcode-wrap" aria-hidden="true">
                {buildBarcodePattern(receiptOrder.orderNo).map((w, idx) => <span key={idx} className="barcode-bar" style={{ width: `${w}px`, opacity: idx % 2 === 0 ? 1 : 0 }} />)}
              </div>
              <div className="receipt-foot">THANK YOU</div>
            </div>
            <div className="btn-group no-print" style={{ marginTop: "0.95rem", justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-mail btn-sm" onClick={() => handleSendOrderReadyMail(receiptOrder, "mailto")}>✉️ Email Ready</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSendOrderReadyMail(receiptOrder, "gmail")}>Gmail</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleSendOrderReadyMail(receiptOrder, "copy")}>Copy Mail</button>
              <button type="button" className="btn btn-success btn-sm" onClick={() => openWhatsAppBill(receiptOrder)}>WhatsApp</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>Print / PDF</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {photoPreview && (
        <div className="modal-backdrop no-print" style={{ zIndex: 65 }} onClick={() => setPhotoPreview(null)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: "0.65rem" }}><span>{photoPreview.title}</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setPhotoPreview(null)}>Close</button></div>
            <img src={photoPreview.src} alt={photoPreview.title} className="preview-full-img" />
            {photoPreview.note && <p className="muted" style={{ fontSize: "0.9rem", marginTop: "0.7rem" }}><strong>Fabric Note:</strong> {photoPreview.note}</p>}
          </div>
        </div>
      )}

      {toast && <div className="toast no-print">{toast}</div>}
    </>
  );
}

export default App;
