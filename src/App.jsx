import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

const STORAGE_KEY = "custom_tailor_shop_v1";
const DEVICE_ID_KEY = "tailor_device_id_v1";
const MAX_DEVICES = 4;

const DEFAULT_SETTINGS = { shopName: "Custom Tailoring", phone: "", address: "", currency: "₹", countryCode: "91" };

const GARMENTS = [
  { id: "pant", name: "Pant / Trouser", category: "Gents", icon: "👖", defaultPrice: 500, parts: ["Waist", "Length", "Hip", "Thigh", "Knee", "Bottom / Hem", "Inseam", "Front Pocket", "Back Pocket"] },
  { id: "shirt", name: "Shirt", category: "Gents", icon: "👔", defaultPrice: 450, parts: ["Length", "Chest", "Waist", "Shoulder", "Sleeve", "Collar", "Cuff"] },
  { id: "coat", name: "Coat / Blazer", category: "Gents", icon: "🧥", defaultPrice: 2500, parts: ["Length", "Chest", "Waist", "Shoulder", "Sleeve", "Back Width", "Hip"] },
  { id: "kurta", name: "Kurta / Thobe", category: "Gents", icon: "🥋", defaultPrice: 650, parts: ["Full Length", "Chest", "Shoulder", "Sleeve", "Collar / Neck", "Waist", "Hip", "Hem Width"] },
  { id: "suit", name: "Suit / Kurti", category: "Ladies", icon: "👚", defaultPrice: 900, parts: ["Length", "Chest / Bust", "Waist", "Hip", "Shoulder", "Sleeve", "Neck Deep", "Bottom"] },
  { id: "dress", name: "Dress / Skirt", category: "Ladies", icon: "👗", defaultPrice: 1200, parts: ["Length", "Bust", "Waist", "Hip", "Shoulder", "Sleeve", "Bottom"] },
];

const CATALOG_CATEGORIES = ["Pant / Trouser", "Shirt", "Coat / Blazer", "Formal Wear", "Kurta / Thobe", "Suit / Kurti", "Dress / Skirt"];
const STATUS_OPTIONS = ["Pending", "In Progress", "Ready", "Delivered"];

const round2 = (v) => Math.round(((Number(v) || 0) + Number.EPSILON) * 100) / 100;
const money = (v, c) => `${c} ${round2(v).toFixed(2)}`;
const todayISO = () => new Date().toISOString().slice(0, 10);
const addDaysISO = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };
const makeId = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const statusBadgeClass = (s) => s === "Ready" ? "badge badge-ready" : s === "In Progress" ? "badge badge-progress" : s === "Delivered" ? "badge badge-delivered" : "badge badge-pending";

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

const normalizeSnapshot = (p) => ({
  settings: { ...DEFAULT_SETTINGS, ...(p?.settings || {}) },
  customers: Array.isArray(p?.customers) ? p.customers : [],
  orders: Array.isArray(p?.orders) ? p.orders : [],
  payments: Array.isArray(p?.payments) ? p.payments : [],
  catalog: Array.isArray(p?.catalog) ? p.catalog : [],
  nextOrderNo: Number(p?.nextOrderNo) || 1001,
});

function readLocalSnapshot() {
  try { const raw = localStorage.getItem(STORAGE_KEY); return raw ? normalizeSnapshot(JSON.parse(raw)) : null; } catch { return null; }
}

const hasRecords = (s) => Boolean(s && (s.customers.length || s.orders.length || s.payments.length || s.catalog.length));
const serializeShopData = (s) => JSON.stringify({ settings: s.settings, customers: s.customers, orders: s.orders, payments: s.payments, catalog: s.catalog, nextOrderNo: s.nextOrderNo });
const emptyShopState = () => normalizeSnapshot({});

function App() {
  const myDeviceId = useMemo(() => getDeviceId(), []);

  // Auth & Cloud Sync
  const [session, setSession] = useState(undefined);
  const [authEmail, setAuthEmail] = useState("");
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
  const [nextOrderNo, setNextOrderNo] = useState(1001);

  const [tab, setTab] = useState("dashboard");
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [detailTab, setDetailTab] = useState("orders");
  const [receiptOrderId, setReceiptOrderId] = useState(null);
  const [previewDesign, setPreviewDesign] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [brokenImgIds, setBrokenImgIds] = useState({});
  const [toast, setToast] = useState("");
  const fileInputRef = useRef(null);
  const catalogFileRef = useRef(null);
  const measureInputRef = useRef(null);
  const itemCameraRef = useRef(null);
  const itemGalleryRef = useRef(null);

  // Customer Form
  const [editingCustomerId, setEditingCustomerId] = useState(null);
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cAddress, setCAddress] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [cSearch, setCSearch] = useState("");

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

  // Order Builder (chip layout + per-garment independent naap & fabric photo)
  const [obCustomerId, setObCustomerId] = useState("");
  const [obGender, setObGender] = useState("All");
  const [obGarmentId, setObGarmentId] = useState(GARMENTS[0].id);
  const [obPart, setObPart] = useState(GARMENTS[0].parts[0]);
  const [obPartMeasures, setObPartMeasures] = useState({});
  const [obItemPhotos, setObItemPhotos] = useState({});
  const [obItemFabricNotes, setObItemFabricNotes] = useState({});
  const [obQty, setObQty] = useState("1");
  const [obPrice, setObPrice] = useState(String(GARMENTS[0].defaultPrice));
  const [obItems, setObItems] = useState([]);
  const [obDiscount, setObDiscount] = useState("0");
  const [obAdvance, setObAdvance] = useState("0");
  const [obReceived, setObReceived] = useState(todayISO());
  const [obCollected, setObCollected] = useState(addDaysISO(5));
  const [obNotes, setObNotes] = useState("");

  // Orders & Payments
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("All");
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
  useEffect(() => { latestShopRef.current = { settings, customers, orders, payments, catalog, nextOrderNo }; }, [settings, customers, orders, payments, catalog, nextOrderNo]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(""), 3000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => {
    const onKeyDown = (e) => { if (e.key === "Escape") { setReceiptOrderId(null); setPreviewDesign(null); setPhotoPreview(null); } };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showToast = (msg) => setToast(msg);

  const resetInMemoryShop = useCallback(() => {
    const empty = emptyShopState();
    lastSavedJsonRef.current = serializeShopData(empty);
    setSettings(empty.settings); setCustomers(empty.customers); setOrders(empty.orders); setPayments(empty.payments); setCatalog(empty.catalog); setNextOrderNo(empty.nextOrderNo);
    setDevices([]); setDeviceBlocked(null); setLocalCandidate(null); setCloudReady(false); cloudReadyRef.current = false;
    setSyncState("idle"); setSelectedCustomerId(null); setReceiptOrderId(null); setPreviewDesign(null); setPhotoPreview(null);
    setTab("dashboard"); setObItems([]); setObPartMeasures({}); setObItemPhotos({}); setObItemFabricNotes({}); setBrokenImgIds({});
  }, []);

  const applyShopSnapshot = useCallback((snap) => {
    const clean = normalizeSnapshot(snap);
    lastSavedJsonRef.current = serializeShopData(clean);
    setSettings(clean.settings); setCustomers(clean.customers); setOrders(clean.orders); setPayments(clean.payments); setCatalog(clean.catalog); setNextOrderNo(clean.nextOrderNo); setBrokenImgIds({});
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
        showToast("Ye device doosre device se remove kar diya gaya hai.");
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
      showToast(err?.message || "Cloud data load karne mein error aaya");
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
    const snap = { settings, customers, orders, payments, catalog, nextOrderNo };
    if (serializeShopData(snap) === lastSavedJsonRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    setSyncState("saving");
    saveTimerRef.current = setTimeout(async () => {
      try { await upsertCloudRow(session.user.id, snap, devicesRef.current); setSyncState("saved"); }
      catch (err) { setSyncState("error"); showToast(err?.message || "Save sync failed — internet check karein."); }
    }, 650);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [settings, customers, orders, payments, catalog, nextOrderNo, session, cloudReady, deviceBlocked, upsertCloudRow]);

  useEffect(() => {
    if (!supabase || !session?.user || !cloudReady || deviceBlocked) return;
    const handleFocus = () => {
      if (serializeShopData(latestShopRef.current) !== lastSavedJsonRef.current) return;
      loadCloudData(session.user, { isInitial: false });
    };
    window.addEventListener("focus", handleFocus);
    return () => window.removeEventListener("focus", handleFocus);
  }, [session, cloudReady, deviceBlocked, loadCloudData]);

  // Auth & Sync Actions
  const handleLogin = async (e) => {
    e.preventDefault(); setAuthError(""); setAuthBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
      if (error) throw error;
      setAuthPassword("");
    } catch (err) {
      setAuthError(err?.message || "Email ID ya Password galat hai.");
    } finally { setAuthBusy(false); }
  };

  const handleChangePasswordInSettings = async (e) => {
    e.preventDefault();
    if (newPwd.length < 6) { showToast("Password kam se kam 6 characters ka rakhein."); return; }
    if (newPwd !== confirmNewPwd) { showToast("Dono passwords match nahi kar rahe."); return; }
    setPwdBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPwd });
      if (error) throw error;
      setNewPwd(""); setConfirmNewPwd(""); showToast("Password successfully updated");
    } catch (err) { showToast(err?.message || "Password change error"); }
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
      showToast("Purana device remove karke ye device connect kar diya.");
    } catch (err) { showToast(err?.message || "Device replace error"); }
    finally { setReplacingId(""); }
  };

  const handleRenameCurrentDevice = async () => {
    if (!session?.user || !deviceLabelInput.trim()) return;
    const updated = devices.map((d) => (d.id === myDeviceId ? { ...d, name: deviceLabelInput.trim() } : d));
    setSyncState("saving");
    try { await upsertCloudRow(session.user.id, latestShopRef.current, updated); setDevices(updated); setSyncState("saved"); showToast("Device name saved"); }
    catch (err) { setSyncState("error"); showToast(err?.message || "Rename failed"); }
  };

  const handleRemoveDevice = async (targetDeviceId) => {
    if (!session?.user || targetDeviceId === myDeviceId) return;
    if (!window.confirm("Is device ko shop ID se remove karein? Agli sync par wo logout ho jayega.")) return;
    const updated = devices.filter((d) => d.id !== targetDeviceId);
    setSyncState("saving");
    try { await upsertCloudRow(session.user.id, latestShopRef.current, updated); setDevices(updated); setSyncState("saved"); showToast("Device removed"); }
    catch (err) { setSyncState("error"); showToast(err?.message || "Remove failed"); }
  };

  const handleUploadLocalData = async () => {
    if (!localCandidate || !session?.user) return;
    const snap = normalizeSnapshot(localCandidate);
    setSyncState("saving");
    try {
      await upsertCloudRow(session.user.id, snap, devicesRef.current);
      applyShopSnapshot(snap);
      setLocalCandidate(null);
      setSyncState("saved");
      showToast("Purana local data cloud mein save ho gaya!");
    } catch (err) {
      setSyncState("error");
      showToast(err?.message || "Upload failed");
    }
  };

  const handleManualSync = async () => {
    if (!session?.user || !cloudReady) return;
    if (serializeShopData(latestShopRef.current) !== lastSavedJsonRef.current) {
      setSyncState("saving");
      try { await upsertCloudRow(session.user.id, latestShopRef.current, devicesRef.current); setSyncState("saved"); showToast("Cloud save complete"); }
      catch (err) { setSyncState("error"); showToast(err?.message || "Save failed"); }
      return;
    }
    await loadCloudData(session.user, { isInitial: false });
    showToast("Synced with cloud");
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
  const activeOrdersCount = useMemo(() => orders.filter((o) => o.status !== "Delivered").length, [orders]);

  const filteredCustomers = useMemo(() => {
    const q = cSearch.trim().toLowerCase();
    return q ? customers.filter((c) => c.name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q) || (c.address || "").toLowerCase().includes(q)) : customers;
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

  // Customer CRUD
  const resetCustomerForm = () => { setEditingCustomerId(null); setCName(""); setCPhone(""); setCAddress(""); setCNotes(""); };
  const handleSaveCustomer = (e) => {
    e.preventDefault();
    if (!cName.trim()) return;
    if (editingCustomerId) {
      setCustomers((prev) => prev.map((c) => (c.id === editingCustomerId ? { ...c, name: cName.trim(), phone: cPhone.trim(), address: cAddress.trim(), notes: cNotes.trim() } : c)));
      showToast("Customer updated");
    } else {
      const newCustomer = { id: makeId("cust"), name: cName.trim(), phone: cPhone.trim(), address: cAddress.trim(), notes: cNotes.trim(), createdAt: todayISO() };
      setCustomers((prev) => [newCustomer, ...prev]);
      setObCustomerId(newCustomer.id);
      showToast("Customer added");
    }
    setCSearch("");
    resetCustomerForm();
  };
  const handleEditCustomer = (cust) => { setEditingCustomerId(cust.id); setCName(cust.name || ""); setCPhone(cust.phone || ""); setCAddress(cust.address || ""); setCNotes(cust.notes || ""); setTab("customers"); };
  const handleDeleteCustomer = (cust) => {
    if (!window.confirm(`Delete ${cust.name}? Unke saare orders aur payments bhi delete honge.`)) return;
    const orderIds = new Set(orders.filter((o) => o.customerId === cust.id).map((o) => o.id));
    setCustomers((prev) => prev.filter((c) => c.id !== cust.id));
    setOrders((prev) => prev.filter((o) => o.customerId !== cust.id));
    setPayments((prev) => prev.filter((p) => !orderIds.has(p.orderId)));
    if (selectedCustomerId === cust.id) { setSelectedCustomerId(null); setTab("customers"); }
    showToast("Customer deleted");
  };
  const openCustomerProfile = (id) => { setSelectedCustomerId(id); setDetailTab("orders"); setTab("customerDetail"); };
  const openNewOrderFor = (id = "") => { setObCustomerId(id || customers[0]?.id || ""); setTab("newOrder"); };

  // Catalog CRUD
  const resetCatalogForm = () => { setEditingCatalogId(null); setCatTitle(""); setCatCategory(CATALOG_CATEGORIES[0]); setCatGender("Gents"); setCatPrice(""); setCatImage(""); setCatNote(""); setShowCatForm(false); };
  const handleCatalogImageFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { showToast("Sirf image file (JPG/PNG/WebP) select karein"); return; }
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
        if (!ctx) { showToast("Image process nahi hui, URL paste karein"); return; }
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, width, height); ctx.drawImage(img, 0, 0, width, height);
        setCatImage(canvas.toDataURL("image/jpeg", 0.72));
        showToast("Photo ready (compressed)");
      };
      img.onerror = () => showToast("Image load error");
      img.src = String(reader.result);
    };
    reader.onerror = () => showToast("File read error");
    reader.readAsDataURL(file);
  };
  const handleSaveCatalogItem = (e) => {
    e.preventDefault();
    if (!catTitle.trim()) return;
    const trimmedImg = catImage.trim();
    if (trimmedImg && !/^(https?:\/\/|data:image\/)/i.test(trimmedImg)) { showToast("Valid Image URL (https://...) ya file upload use karein"); return; }
    const payload = { title: catTitle.trim(), category: catCategory, gender: catGender, price: round2(Math.max(0, Number(catPrice) || 0)), image: trimmedImg, note: catNote.trim() };
    if (editingCatalogId) {
      setCatalog((prev) => prev.map((it) => (it.id === editingCatalogId ? { ...it, ...payload } : it)));
      setBrokenImgIds((prev) => { const n = { ...prev }; delete n[editingCatalogId]; return n; });
      showToast("Design updated");
    } else {
      setCatalog((prev) => [{ id: makeId("cat"), ...payload, createdAt: todayISO() }, ...prev]);
      showToast("Design catalog mein add ho gaya");
    }
    resetCatalogForm();
  };
  const handleEditCatalogItem = (item) => { setEditingCatalogId(item.id); setCatTitle(item.title || ""); setCatCategory(item.category || CATALOG_CATEGORIES[0]); setCatGender(item.gender || "Gents"); setCatPrice(item.price ? String(item.price) : ""); setCatImage(item.image || ""); setCatNote(item.note || ""); setShowCatForm(true); setTab("catalog"); };
  const handleDeleteCatalogItem = (item) => {
    if (!window.confirm(`Delete "${item.title}" from catalog?`)) return;
    setCatalog((prev) => prev.filter((r) => r.id !== item.id));
    if (previewDesign?.id === item.id) setPreviewDesign(null);
    showToast("Design deleted");
  };
  const useDesignInOrder = (design) => {
    const matched = GARMENTS.find((g) => g.name === design.category);
    setObGarmentId(matched ? matched.id : GARMENTS[0].id);
    const price = round2(Math.max(0, Number(design.price) || 0));
    setObItems((prev) => [...prev, { id: makeId("item"), garment: design.category, part: design.title, parts: {}, measurement: "", photo: design.image || "", fabricNote: design.note || "", qty: 1, price, lineTotal: price }]);
    if (!obCustomerId && customers[0]?.id) setObCustomerId(customers[0].id);
    setPreviewDesign(null); setTab("newOrder");
    showToast(`"${design.title}" order mein add ho gaya`);
  };
  const openWhatsAppDesign = (design) => {
    const lines = [`*${settings.shopName}*`, `Design: ${design.title}`, `Category: ${design.category} (${design.gender})`, design.price > 0 ? `Starting Rate: ${money(design.price, settings.currency)}` : "", design.note ? `Note: ${design.note}` : "", /^https?:\/\//i.test(design.image || "") ? `Photo: ${design.image}` : ""].filter(Boolean);
    window.open(`https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener,noreferrer");
  };

  // Order Builder Helpers (chip layout + independent per-part naap & per-garment fabric photo)
  const visibleGarments = useMemo(() => (obGender === "All" ? GARMENTS : GARMENTS.filter((g) => g.category === obGender)), [obGender]);
  const activeGarment = GARMENTS.find((g) => g.id === obGarmentId) || GARMENTS[0];
  const activePart = activeGarment.parts.includes(obPart) ? obPart : activeGarment.parts[0];
  const currentGarmentMeasures = obPartMeasures[activeGarment.id] || {};
  const currentPartNaap = currentGarmentMeasures[activePart] || "";
  const filledCurrentCount = Object.values(currentGarmentMeasures).filter((v) => String(v || "").trim() !== "").length;
  const currentItemPhoto = obItemPhotos[activeGarment.id] || "";
  const currentFabricNote = obItemFabricNotes[activeGarment.id] || "";

  const setPartValue = (garmentId, partName, value) => {
    setObPartMeasures((prev) => ({
      ...prev,
      [garmentId]: { ...(prev[garmentId] || {}), [partName]: value },
    }));
  };

  const handleSelectGarment = (g) => {
    setObGarmentId(g.id);
    setObPart(g.parts[0]);
    setObPrice(String(g.defaultPrice || 0));
  };

  const handleSelectPart = (part) => {
    setObPart(part);
    setTimeout(() => measureInputRef.current?.focus(), 0);
  };

  const handleLoadLastNaap = () => {
    if (!obCustomerId) { showToast("Pehle customer select karein"); return; }
    const custOrders = orders.filter((o) => o.customerId === obCustomerId).sort((a, b) => (b.orderNo || 0) - (a.orderNo || 0));
    const found = {};
    for (const o of custOrders) {
      for (const it of o.items || []) {
        if (it.garment !== activeGarment.name) continue;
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
    if (Object.keys(found).length === 0) { showToast(`Is customer ka purana ${activeGarment.name} naap nahi mila`); return; }
    setObPartMeasures((prev) => ({ ...prev, [activeGarment.id]: found }));
    showToast(`${activeGarment.name} ka purana naap load ho gaya`);
  };

  const handleItemPhotoFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { showToast("Sirf image file (JPG/PNG/WebP) select karein"); return; }
    const targetGarmentId = activeGarment.id;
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
        if (!ctx) { showToast("Photo process nahi hui, dobara try karein"); return; }
        ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, width, height); ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL("image/jpeg", 0.62);
        setObItemPhotos((prev) => ({ ...prev, [targetGarmentId]: compressed }));
        showToast("Kapde ka photo attach ho gaya");
      };
      img.onerror = () => showToast("Photo load error");
      img.src = String(reader.result);
    };
    reader.onerror = () => showToast("File read error");
    reader.readAsDataURL(file);
  };

  const handleAddMeasurementRow = () => {
    const qty = Math.max(1, Number(obQty) || 1);
    const price = round2(Math.max(0, Number(obPrice) || 0));
    const partsObj = {};
    activeGarment.parts.forEach((p) => {
      const val = String(currentGarmentMeasures[p] || "").trim();
      if (val) partsObj[p] = val;
    });
    const measurement = Object.entries(partsObj).map(([k, v]) => `${k}: ${v}`).join(", ");
    setObItems((prev) => [...prev, {
      id: makeId("item"),
      garment: activeGarment.name,
      part: Object.keys(partsObj).length > 0 ? "Custom Naap" : "Standard",
      parts: partsObj,
      measurement,
      photo: currentItemPhoto,
      fabricNote: currentFabricNote.trim(),
      qty,
      price,
      lineTotal: round2(qty * price),
    }]);
    setObPartMeasures((prev) => ({ ...prev, [activeGarment.id]: {} }));
    setObItemPhotos((prev) => ({ ...prev, [activeGarment.id]: "" }));
    setObItemFabricNotes((prev) => ({ ...prev, [activeGarment.id]: "" }));
    setObQty("1");
    showToast(`${activeGarment.name} order mein add ho gaya`);
  };

  const obSubtotal = useMemo(() => round2(obItems.reduce((s, i) => s + Number(i.lineTotal || 0), 0)), [obItems]);
  const obDiscountClean = round2(Math.max(0, Number(obDiscount) || 0));
  const obTotal = round2(Math.max(0, obSubtotal - obDiscountClean));
  const obAdvanceClean = round2(Math.max(0, Number(obAdvance) || 0));
  const obBalancePreview = round2(Math.max(0, obTotal - obAdvanceClean));

  const handleSaveOrder = () => {
    if (!obCustomerId) { showToast("Pehle customer select karein"); return; }
    if (obItems.length === 0) {
      showToast(filledCurrentCount > 0 || currentItemPhoto ? "Pehle '+ Add Item to Order' dabayein" : "Kam se kam 1 item add karein");
      return;
    }
    const orderId = makeId("ord");
    const newOrder = { id: orderId, orderNo: nextOrderNo, customerId: obCustomerId, items: obItems, subtotal: obSubtotal, discount: obDiscountClean, total: obTotal, dateReceived: obReceived, dateCollected: obCollected, status: "Pending", notes: obNotes.trim(), createdAt: todayISO() };
    setOrders((prev) => [newOrder, ...prev]);
    setNextOrderNo((n) => n + 1);
    if (obAdvanceClean > 0) setPayments((prev) => [{ id: makeId("pay"), orderId, customerId: obCustomerId, amount: obAdvanceClean, method: "Cash", date: obReceived || todayISO(), note: "Advance at booking" }, ...prev]);
    setObItems([]); setObPartMeasures({}); setObItemPhotos({}); setObItemFabricNotes({}); setObDiscount("0"); setObAdvance("0"); setObNotes(""); setReceiptOrderId(orderId);
    showToast(`Order #${newOrder.orderNo} saved`);
  };

  // Orders, Payments, WhatsApp, Backup
  const handleOrderStatusChange = (id, status) => { setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, status } : o))); showToast("Order status updated"); };
  const handleDeleteOrder = (o) => {
    if (!window.confirm(`Delete Order #${o.orderNo}? Is order ke payments bhi delete honge.`)) return;
    setOrders((prev) => prev.filter((r) => r.id !== o.id));
    setPayments((prev) => prev.filter((p) => p.orderId !== o.id));
    showToast("Order deleted");
  };
  const openPaymentForOrder = (o) => { setPayOrderId(o.id); setPayAmount(String(getOrderBalance(o) || "")); setPayDate(todayISO()); setPayNote(""); setTab("payments"); };
  const handleAddPayment = (e) => {
    e.preventDefault();
    const order = orders.find((o) => o.id === payOrderId);
    const amount = round2(Number(payAmount));
    if (!order) { showToast("Order select karein"); return; }
    if (amount <= 0) { showToast("Valid payment amount daalein"); return; }
    setPayments((prev) => [{ id: makeId("pay"), orderId: order.id, customerId: order.customerId, amount, method: payMethod, date: payDate || todayISO(), note: payNote.trim() }, ...prev]);
    setPayAmount(""); setPayNote(""); showToast("Payment recorded");
  };
  const handleDeletePayment = (id) => { if (!window.confirm("Delete this payment entry?")) return; setPayments((prev) => prev.filter((p) => p.id !== id)); showToast("Payment deleted"); };

  const openWhatsAppBill = (order) => {
    const cust = customerMap[order.customerId];
    const itemLines = order.items.map((it) => {
      const naap = itemSummaryText(it);
      const fabric = it.fabricNote ? `\n  Fabric: ${it.fabricNote}` : "";
      return `- ${it.garment} x${it.qty} = ${money(it.lineTotal, settings.currency)}${naap && naap !== "Standard" ? `\n  (${naap})` : ""}${fabric}`;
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
    const blob = new Blob([JSON.stringify({ settings, customers, orders, payments, catalog, nextOrderNo }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `tailor-backup-${todayISO()}.json`; a.click(); URL.revokeObjectURL(url);
    showToast("Backup JSON downloaded");
  };

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.customers) || !Array.isArray(parsed.orders) || !Array.isArray(parsed.payments)) { showToast("Invalid backup file"); return; }
        applyShopSnapshot(parsed);
        lastSavedJsonRef.current = "";
        showToast("Backup restored & syncing to cloud");
      } catch { showToast("Backup read error"); }
    };
    reader.readAsText(file); e.target.value = "";
  };

  const renderOrderNoCell = (o) => (
    <td>
      <strong>#{o.orderNo}</strong>
      {getOrderPhotos(o).length > 0 && (
        <div className="order-thumb-row">
          {getOrderPhotos(o).map((it) => (
            <button
              key={it.id}
              type="button"
              className="order-thumb-btn"
              title={`${it.garment}${it.fabricNote ? ` — ${it.fabricNote}` : ""}`}
              onClick={() => setPhotoPreview({ title: `Order #${o.orderNo} · ${it.garment}`, note: it.fabricNote || "", src: it.photo })}
            >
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
          <div className="auth-brand"><div className="brand-badge">✂️</div><div><h1>Tailor Shop Cloud Setup</h1><p>Supabase keys missing hain</p></div></div>
          <div className="auth-alert info"><strong>.env.local</strong> file (local PC) ya <strong>Vercel Environment Variables</strong> (live site) mein <code>VITE_SUPABASE_URL</code> aur <code>VITE_SUPABASE_ANON_KEY</code> add karke restart / redeploy karein.</div>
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
            <div className="auth-brand">
              <div className="brand-badge">✂️</div>
              <div>
                <h1>Tailor Shop Login</h1>
                <p>Sirf shop owner &amp; staff ke liye (Max {MAX_DEVICES} devices)</p>
              </div>
            </div>
            {authError && <div className="auth-alert error">{authError}</div>}
            <form onSubmit={handleLogin}>
              <div className="field">
                <label>Shop Email ID</label>
                <input type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="Apni shop ID daalein" required />
              </div>
              <div className="field">
                <label>Password</label>
                <div className="pwd-row">
                  <input type={showPwd ? "text" : "password"} value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="Password daalein" required />
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPwd((v) => !v)}>{showPwd ? "Hide" : "Show"}</button>
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-full" disabled={authBusy}>{authBusy ? "Logging in..." : "Login to Shop"}</button>
            </form>
            <div className="auth-foot">Ye private shop app hai. Ek hi ID <strong>{MAX_DEVICES} devices</strong> par sync hokar chalti hai.</div>
          </div>
        </div>
        {toast && <div className="toast no-print">{toast}</div>}
      </>
    );
  }

  if (deviceBlocked) {
    return (
      <>
        <div className="auth-shell">
          <div className="auth-card wide">
            <div className="auth-brand"><div className="brand-badge">📱</div><div><h1>Device Limit Reached ({MAX_DEVICES}/{MAX_DEVICES})</h1><p>{session.user.email}</p></div></div>
            <div className="auth-alert error">Ye ID pehle se <strong>{MAX_DEVICES} devices</strong> par active hai. Yahan login karne ke liye kisi 1 purane device ko remove karein:</div>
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
            <p className="muted" style={{ marginTop: "0.4rem" }}>{session.user.email}</p>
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

  return (
    <>
      <div className="app-shell">
        <header className="topbar no-print">
          <div className="brand" onClick={() => setTab("dashboard")}>
            <div className="brand-badge">✂️</div>
            <div><h1>{settings.shopName}</h1><span>{session.user.email}</span></div>
          </div>
          <nav className="nav-bar">
            {[["dashboard", "Home"], ["catalog", "Catalog"], ["customers", "Customers"], ["newOrder", "+ New Order"], ["orders", "Orders"], ["payments", "Payments"], ["settings", "Settings"]].map(([key, label]) => (
              <button key={key} type="button" className={`nav-btn ${tab === key || (tab === "customerDetail" && key === "customers") ? "active" : ""}`} onClick={() => (key === "newOrder" ? openNewOrderFor("") : setTab(key))}>{label}</button>
            ))}
          </nav>
          <div className="topbar-right">
            <span className={`sync-pill ${syncState}`}>{syncLabel}</span>
            <button type="button" className="top-action-btn" onClick={handleManualSync}>Sync</button>
            <button type="button" className="top-action-btn logout" onClick={handleLogout}>Logout</button>
          </div>
        </header>

        <main className="main-content">
          {localCandidate && (
            <div className="local-banner no-print">
              <div><strong>Purana local data mila!</strong> Is browser mein <strong>{localCandidate.customers.length} customers</strong>, <strong>{localCandidate.orders.length} orders</strong>, aur <strong>{localCandidate.catalog.length} designs</strong> hain. Cloud ID mein upload karein?</div>
              <div className="btn-group">
                <button type="button" className="btn btn-primary btn-sm" onClick={handleUploadLocalData}>Upload to Cloud</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLocalCandidate(null)}>Skip</button>
              </div>
            </div>
          )}

          {tab === "dashboard" && (
            <>
              <div className="page-header">
                <div><h2 className="page-title">Dashboard</h2><p className="page-sub">Shop overview · Devices: {devices.length}/{MAX_DEVICES}</p></div>
                <div className="btn-group">
                  <button type="button" className="btn btn-ghost" onClick={handleExportBackup}>Backup JSON</button>
                  <button type="button" className="btn btn-primary" onClick={() => openNewOrderFor("")}>+ New Order / Naap</button>
                </div>
              </div>
              <div className="kpi-grid">
                <div className="kpi-card"><div className="kpi-label">Customers</div><div className="kpi-value">{customers.length}</div></div>
                <div className="kpi-card"><div className="kpi-label">Active Orders</div><div className="kpi-value">{activeOrdersCount}</div></div>
                <div className="kpi-card"><div className="kpi-label">Total Collected</div><div className="kpi-value text-success">{money(totalCollected, settings.currency)}</div></div>
                <div className="kpi-card"><div className="kpi-label">Pending Balance</div><div className="kpi-value text-danger">{money(totalDue, settings.currency)}</div></div>
              </div>
              <div className="tile-grid">
                <button type="button" className="tile-btn tile-blue" onClick={() => openNewOrderFor("")}><div><h3>New Order</h3><p>Alag naap + kapda photo</p></div><span className="tile-icon">✂️</span></button>
                <button type="button" className="tile-btn tile-rose" onClick={() => setTab("catalog")}><div><h3>Design Catalog</h3><p>{catalog.length} designs saved</p></div><span className="tile-icon">🧵</span></button>
                <button type="button" className="tile-btn tile-green" onClick={() => setTab("customers")}><div><h3>Customers</h3><p>Profiles, naap &amp; due</p></div><span className="tile-icon">👤</span></button>
                <button type="button" className="tile-btn tile-teal" onClick={() => setTab("orders")}><div><h3>Orders List</h3><p>Status &amp; print bill</p></div><span className="tile-icon">📏</span></button>
                <button type="button" className="tile-btn tile-purple" onClick={() => setTab("payments")}><div><h3>Payments</h3><p>Advance &amp; balance</p></div><span className="tile-icon">💳</span></button>
                <button type="button" className="tile-btn tile-orange" onClick={() => setTab("settings")}><div><h3>Shop Settings</h3><p>Billed: {money(totalRevenue, settings.currency)}</p></div><span className="tile-icon">⚙️</span></button>
              </div>
              <div className="card">
                <div className="card-title"><span>Recent Orders</span><button type="button" className="btn btn-ghost btn-sm" onClick={() => setTab("orders")}>View All</button></div>
                {orders.length === 0 ? (
                  <div className="empty-box">Abhi koi order nahi hai. Pehle <strong>Customers</strong> mein ek customer add karein, phir <strong>+ New Order</strong> banayein.</div>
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
                            <td><button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(o.id)}>Bill</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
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
                    <div className="field"><label>Upload Photo</label><input ref={catalogFileRef} type="file" accept="image/*" onChange={handleCatalogImageFile} /><span className="field-hint">Auto-compressed JPEG cloud mein sync hota hai.</span></div>
                    <div className="field"><label>Ya Image URL Paste Karein</label><input value={catImage.startsWith("data:") ? "" : catImage} onChange={(e) => setCatImage(e.target.value)} placeholder="https://... (optional)" /></div>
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
                  <div className="field" style={{ marginBottom: 0 }}><input value={catSearch} onChange={(e) => setCatSearch(e.target.value)} placeholder="Search design name or note..." /></div>
                  <div className="field" style={{ marginBottom: 0 }}><select value={catCategoryFilter} onChange={(e) => setCatCategoryFilter(e.target.value)}><option value="All">All Categories</option>{CATALOG_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
                </div>
              </div>
              {filteredCatalog.length === 0 ? <div className="card empty-box">Is filter mein koi design nahi hai. <strong>+ Add Design</strong> se upload karein.</div> : (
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

          {tab === "customers" && (
            <>
              <div className="page-header"><div><h2 className="page-title">Customers</h2><p className="page-sub">Add/Edit customer aur unke naap/orders dekhein</p></div></div>
              <div className="split-grid">
                <form className="card" onSubmit={handleSaveCustomer} autoComplete="off">
                  <h3 className="card-title">{editingCustomerId ? "Edit Customer" : "Add Customer"}</h3>
                  <div className="field"><label>Name *</label><input name="cust-name" autoComplete="off" value={cName} onChange={(e) => setCName(e.target.value)} placeholder="Customer name" required /></div>
                  <div className="field"><label>Phone / WhatsApp</label><input name="cust-phone" autoComplete="off" value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="e.g. 9876543210" /></div>
                  <div className="field"><label>Address</label><input name="cust-addr" autoComplete="off" value={cAddress} onChange={(e) => setCAddress(e.target.value)} placeholder="Area / Street / City" /></div>
                  <div className="field"><label>Notes</label><textarea rows={3} value={cNotes} onChange={(e) => setCNotes(e.target.value)} placeholder="Fitting preference..." /></div>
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
                  <div className="field">
                    <input type="search" name="customer-filter" autoComplete="off" value={cSearch} onChange={(e) => setCSearch(e.target.value)} placeholder="Search name, phone, or address..." />
                  </div>
                  {filteredCustomers.length === 0 ? <div className="empty-box">No customers found.</div> : (
                    <div className="table-wrap">
                      <table>
                        <thead><tr><th>Name</th><th>Phone</th><th className="text-right">Total Due</th><th>Actions</th></tr></thead>
                        <tbody>
                          {filteredCustomers.map((cust) => {
                            const due = getCustomerDue(cust.id);
                            return (
                              <tr key={cust.id}>
                                <td><strong>{cust.name}</strong></td><td>{cust.phone || "-"}</td>
                                <td className="text-right"><span className={due > 0 ? "badge badge-due" : "muted"}>{money(due, settings.currency)}</span></td>
                                <td><div className="btn-group"><button type="button" className="btn btn-primary btn-sm" onClick={() => openCustomerProfile(cust.id)}>Details</button><button type="button" className="btn btn-success btn-sm" onClick={() => openNewOrderFor(cust.id)}>+ Order</button><button type="button" className="btn btn-ghost btn-sm" onClick={() => handleEditCustomer(cust)}>Edit</button><button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteCustomer(cust)}>Del</button></div></td>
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
                <div className="btn-group"><button type="button" className="btn btn-ghost" onClick={() => setTab("customers")}>← Back</button><button type="button" className="btn btn-success" onClick={() => openNewOrderFor(selectedCustomer.id)}>+ Add Order</button></div>
              </div>
              <div className="split-grid">
                <div className="card">
                  <h3 className="card-title">Customer Profile</h3>
                  <p><strong>Phone:</strong> {selectedCustomer.phone || "-"}</p>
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
                                <td><div className="btn-group"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(o.id)}>Bill</button>{bal > 0 && <button type="button" className="btn btn-success btn-sm" onClick={() => openPaymentForOrder(o)}>Pay</button>}</div></td>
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

          {tab === "newOrder" && (
            <>
              <div className="page-header"><div><h2 className="page-title">New Order #{nextOrderNo}</h2><p className="page-sub">Part select karke alag-alag naap daalein + kapda catalog photo save karein</p></div></div>
              {customers.length === 0 ? (
                <div className="card empty-box">Order banane se pehle 1 customer add karein.<div style={{ marginTop: "0.8rem" }}><button type="button" className="btn btn-primary" onClick={() => setTab("customers")}>Go to Customers</button></div></div>
              ) : (
                <div className="builder-grid">
                  <div className="card">
                    <h3 className="card-title">1. Garment, Naap &amp; Kapda Photo</h3>
                    <div className="field"><label>Customer *</label><select value={obCustomerId} onChange={(e) => setObCustomerId(e.target.value)}><option value="">-- Select customer --</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ""}</option>)}</select></div>
                    <div className="pill-tabs">{["All", "Gents", "Ladies"].map((g) => <button key={g} type="button" className={`pill ${obGender === g ? "active" : ""}`} onClick={() => setObGender(g)}>{g}</button>)}</div>
                    <div className="garment-grid">
                      {visibleGarments.map((g) => (
                        <button key={g.id} type="button" className={`garment-card ${obGarmentId === g.id ? "active" : ""}`} onClick={() => handleSelectGarment(g)}>
                          <span className="garment-emoji">{g.icon}</span><span className="garment-name">{g.name}</span><span className="garment-cat">{g.category}</span>
                        </button>
                      ))}
                    </div>

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem", marginBottom: "0.55rem", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "0.86rem" }}>{activeGarment.name} Naap ({filledCurrentCount} filled)</strong>
                      <div className="btn-group">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={handleLoadLastNaap}>Load Last Naap</button>
                        {filledCurrentCount > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setObPartMeasures((prev) => ({ ...prev, [activeGarment.id]: {} }))}>Clear</button>}
                      </div>
                    </div>

                    <div className="parts-grid">
                      {activeGarment.parts.map((part) => {
                        const val = String(currentGarmentMeasures[part] || "").trim();
                        return (
                          <button
                            key={`${activeGarment.id}-${part}`}
                            type="button"
                            className={`part-chip ${activePart === part ? "active" : ""} ${val ? "filled" : ""}`}
                            onClick={() => handleSelectPart(part)}
                          >
                            {part}
                            {val ? <span className="part-val">{val}</span> : null}
                          </button>
                        );
                      })}
                    </div>

                    <div className="form-row-3">
                      <div className="field">
                        <label>{activePart} Naap</label>
                        <input
                          ref={measureInputRef}
                          value={currentPartNaap}
                          onChange={(e) => setPartValue(activeGarment.id, activePart, e.target.value)}
                          placeholder="e.g. 22"
                        />
                      </div>
                      <div className="field">
                        <label>Qty</label>
                        <input type="number" min="1" value={obQty} onChange={(e) => setObQty(e.target.value)} />
                      </div>
                      <div className="field">
                        <label>Rate ({settings.currency})</label>
                        <input type="number" min="0" step="0.01" value={obPrice} onChange={(e) => setObPrice(e.target.value)} />
                      </div>
                    </div>

                    <div className="fabric-box">
                      <div className="fabric-box-head">
                        <span>{activeGarment.name} — Kapda / Catalog Photo (Optional)</span>
                        <div className="btn-group">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => itemCameraRef.current?.click()}>Camera Photo</button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => itemGalleryRef.current?.click()}>Gallery</button>
                        </div>
                      </div>
                      <input ref={itemCameraRef} type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={handleItemPhotoFile} />
                      <input ref={itemGalleryRef} type="file" accept="image/*" style={{ display: "none" }} onChange={handleItemPhotoFile} />
                      <input
                        className="inline-input"
                        value={currentFabricNote}
                        onChange={(e) => setObItemFabricNotes((prev) => ({ ...prev, [activeGarment.id]: e.target.value }))}
                        placeholder="Catalog page / kapda note (e.g. Raymond Navy Check, Pg 14)"
                      />
                      {currentItemPhoto && (
                        <div className="fabric-preview-row">
                          <button
                            type="button"
                            className="order-thumb-btn"
                            onClick={() => setPhotoPreview({ title: `${activeGarment.name} Fabric`, note: currentFabricNote, src: currentItemPhoto })}
                          >
                            <img src={currentItemPhoto} alt="Fabric" className="order-thumb" />
                          </button>
                          <div style={{ flex: 1, fontSize: "0.82rem" }}>
                            <strong>Photo attached</strong>
                            <div className="muted">Bada dekhne ke liye photo par tap karein</div>
                          </div>
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => setObItemPhotos((prev) => ({ ...prev, [activeGarment.id]: "" }))}>Remove</button>
                        </div>
                      )}
                    </div>

                    <button type="button" className="btn btn-primary btn-full" onClick={handleAddMeasurementRow}>+ Add Item to Order</button>
                  </div>

                  <div className="card">
                    <h3 className="card-title">2. Order Items &amp; Billing</h3>
                    {obItems.length === 0 ? <div className="empty-box">Left side mein garment select karein, alag-alag naap + kapda photo lagayein, aur <strong>+ Add Item to Order</strong> dabayein.</div> : (
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>Item / Naap</th><th className="text-right">Qty</th><th className="text-right">Total</th><th></th></tr></thead>
                          <tbody>
                            {obItems.map((it) => {
                              const pairs = getItemParts(it);
                              return (
                                <tr key={it.id}>
                                  <td style={{ whiteSpace: "normal", minWidth: "180px" }}>
                                    <strong>{it.garment}</strong> <span className="muted" style={{ fontSize: "0.78rem" }}>({money(it.price, settings.currency)})</span>
                                    {pairs.length > 0 ? (
                                      <div className="naap-chips">{pairs.map(([k, v]) => <span key={k} className="naap-chip">{k}: {v}</span>)}</div>
                                    ) : (
                                      <div className="muted" style={{ fontSize: "0.78rem" }}>{itemSummaryText(it)}</div>
                                    )}
                                    {it.fabricNote && <div className="muted" style={{ fontSize: "0.78rem", marginTop: "0.2rem" }}>Fabric: {it.fabricNote}</div>}
                                    {it.photo && (
                                      <button
                                        type="button"
                                        className="receipt-photo-btn"
                                        onClick={() => setPhotoPreview({ title: `${it.garment} Fabric`, note: it.fabricNote || "", src: it.photo })}
                                      >
                                        <img src={it.photo} alt={it.garment} className="order-thumb" />
                                        <span>View Photo</span>
                                      </button>
                                    )}
                                  </td>
                                  <td className="text-right">{it.qty}</td>
                                  <td className="text-right">{money(it.lineTotal, settings.currency)}</td>
                                  <td><button type="button" className="btn btn-danger btn-sm" onClick={() => setObItems((prev) => prev.filter((r) => r.id !== it.id))}>×</button></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <div className="form-row" style={{ marginTop: "0.9rem" }}>
                      <div className="field"><label>Received Date</label><input type="date" value={obReceived} onChange={(e) => setObReceived(e.target.value)} /></div>
                      <div className="field"><label>Delivery Date</label><input type="date" value={obCollected} onChange={(e) => setObCollected(e.target.value)} /></div>
                    </div>
                    <div className="form-row">
                      <div className="field"><label>Discount ({settings.currency})</label><input type="number" min="0" step="0.01" value={obDiscount} onChange={(e) => setObDiscount(e.target.value)} /></div>
                      <div className="field"><label>Advance Paid ({settings.currency})</label><input type="number" min="0" step="0.01" value={obAdvance} onChange={(e) => setObAdvance(e.target.value)} /></div>
                    </div>
                    <div className="field"><label>Order Notes</label><input value={obNotes} onChange={(e) => setObNotes(e.target.value)} placeholder="Button color, slim fit, urgency..." /></div>
                    <div className="summary-box">
                      <div className="summary-row"><span>Subtotal</span><span>{money(obSubtotal, settings.currency)}</span></div>
                      <div className="summary-row"><span>Discount</span><span>- {money(obDiscountClean, settings.currency)}</span></div>
                      <div className="summary-row total"><span>Grand Total</span><span>{money(obTotal, settings.currency)}</span></div>
                      <div className="summary-row"><span>Advance Paid</span><span className="text-success">{money(obAdvanceClean, settings.currency)}</span></div>
                      <div className="summary-row"><strong>Balance Due</strong><strong className="text-danger">{money(obBalancePreview, settings.currency)}</strong></div>
                    </div>
                    <div className="btn-group" style={{ marginTop: "0.9rem" }}>
                      <button type="button" className="btn btn-success" onClick={handleSaveOrder}>Save Order &amp; Generate Bill</button>
                      <button type="button" className="btn btn-ghost" onClick={() => setObItems([])}>Clear Items</button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "orders" && (
            <>
              <div className="page-header"><div><h2 className="page-title">Orders</h2><p className="page-sub">Status update karein, kapda photo dekhein, bill print ya WhatsApp bhejein</p></div><button type="button" className="btn btn-primary" onClick={() => openNewOrderFor("")}>+ New Order</button></div>
              <div className="card">
                <div className="form-row">
                  <div className="field"><input value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} placeholder="Search order #, customer, or notes..." /></div>
                  <div className="field"><select value={orderStatusFilter} onChange={(e) => setOrderStatusFilter(e.target.value)}><option value="All">All Statuses</option>{STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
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
                              <td>{customerMap[o.customerId]?.name || "Unknown"}</td><td>{o.dateCollected}</td>
                              <td><select className="inline-input" style={{ width: "auto", padding: "0.28rem 0.45rem" }} value={o.status} onChange={(e) => handleOrderStatusChange(o.id, e.target.value)}>{STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                              <td className="text-right">{money(o.total, settings.currency)}</td><td className="text-right">{money(paidByOrder[o.id] || 0, settings.currency)}</td>
                              <td className="text-right"><span className={bal > 0 ? "badge badge-due" : "muted"}>{money(bal, settings.currency)}</span></td>
                              <td><div className="btn-group"><button type="button" className="btn btn-ghost btn-sm" onClick={() => setReceiptOrderId(o.id)}>Bill</button>{bal > 0 && <button type="button" className="btn btn-success btn-sm" onClick={() => openPaymentForOrder(o)}>Pay</button>}<button type="button" className="btn btn-danger btn-sm" onClick={() => handleDeleteOrder(o)}>Del</button></div></td>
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

          {tab === "payments" && (
            <>
              <div className="page-header"><div><h2 className="page-title">Payments</h2><p className="page-sub">Advance ya baaki balance entry</p></div></div>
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
                  <div className="field"><label>Note</label><input value={payNote} onChange={(e) => setPayNote(e.target.value)} placeholder="Final balance, partial pay..." /></div>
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
              <div className="page-header"><div><h2 className="page-title">Settings &amp; Account</h2><p className="page-sub">Shop details, devices ({devices.length}/{MAX_DEVICES}), password aur backup</p></div></div>
              <div className="split-grid">
                <div className="stack-col">
                  <div className="card">
                    <h3 className="card-title">Shop Details</h3>
                    <div className="field"><label>Shop Name</label><input value={settings.shopName} onChange={(e) => setSettings((s) => ({ ...s, shopName: e.target.value }))} /></div>
                    <div className="field"><label>Shop Phone</label><input value={settings.phone} onChange={(e) => setSettings((s) => ({ ...s, phone: e.target.value }))} placeholder="Printed on bill receipt" /></div>
                    <div className="field"><label>Address</label><textarea rows={2} value={settings.address} onChange={(e) => setSettings((s) => ({ ...s, address: e.target.value }))} /></div>
                    <div className="form-row">
                      <div className="field"><label>Currency</label><select value={settings.currency} onChange={(e) => setSettings((s) => ({ ...s, currency: e.target.value }))}><option value="₹">₹ (INR)</option><option value="SAR">SAR</option><option value="AED">AED</option><option value="$">$ (USD)</option></select></div>
                      <div className="field"><label>WhatsApp Country Code</label><select value={settings.countryCode} onChange={(e) => setSettings((s) => ({ ...s, countryCode: e.target.value }))}><option value="91">+91 (India)</option><option value="966">+966 (Saudi Arabia)</option><option value="971">+971 (UAE)</option><option value="1">+1 (US/Canada)</option></select></div>
                    </div>
                    <button type="button" className="btn btn-success" onClick={handleManualSync}>Save &amp; Sync Now</button>
                  </div>
                  <form className="card" onSubmit={handleChangePasswordInSettings}>
                    <h3 className="card-title">Change Password</h3>
                    <div className="field"><label>Logged in as</label><input value={session.user.email || ""} disabled /></div>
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
                      <div className="field" style={{ marginBottom: 0 }}><label>Is device ka naam</label><input value={deviceLabelInput} onChange={(e) => setDeviceLabelInput(e.target.value)} placeholder="e.g. Papa Phone / Shop Laptop" /></div>
                      <div className="field" style={{ marginBottom: 0, justifyContent: "flex-end" }}><button type="button" className="btn btn-primary" onClick={handleRenameCurrentDevice}>Save Name</button></div>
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
                    <p className="page-sub" style={{ marginBottom: "0.9rem" }}>Data cloud mein save hota hai. Extra safety ke liye JSON backup download ya restore karein.</p>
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
                {customerMap[receiptOrder.customerId]?.phone && <div><strong>Phone:</strong> {customerMap[receiptOrder.customerId].phone}</div>}
                <div><strong>Received:</strong> {receiptOrder.dateReceived}</div>
                <div><strong>Delivery:</strong> {receiptOrder.dateCollected}</div>
              </div>
              <div className="receipt-order-num">ORDER #{receiptOrder.orderNo}</div>
              <table className="receipt-table">
                <thead><tr><th>Item / Naap</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Total</th></tr></thead>
                <tbody>
                  {receiptOrder.items.map((it) => (
                    <tr key={it.id}>
                      <td style={{ whiteSpace: "normal" }}>
                        <strong>{it.garment}</strong>
                        <div style={{ fontSize: "0.7rem" }}>{itemSummaryText(it)}</div>
                        {it.fabricNote && <div style={{ fontSize: "0.7rem" }}>Fabric: {it.fabricNote}</div>}
                        {it.photo && (
                          <button
                            type="button"
                            className="receipt-photo-btn no-print"
                            onClick={() => setPhotoPreview({ title: `Order #${receiptOrder.orderNo} · ${it.garment}`, note: it.fabricNote || "", src: it.photo })}
                          >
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
              <button type="button" className="btn btn-primary" onClick={() => window.print()}>Print / Save PDF</button>
              <button type="button" className="btn btn-success" onClick={() => openWhatsAppBill(receiptOrder)}>WhatsApp Bill</button>
              <button type="button" className="btn btn-ghost" onClick={() => setReceiptOrderId(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {photoPreview && (
        <div className="modal-backdrop no-print" style={{ zIndex: 65 }} onClick={() => setPhotoPreview(null)}>
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: "0.65rem" }}>
              <span>{photoPreview.title}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPhotoPreview(null)}>Close</button>
            </div>
            <img src={photoPreview.src} alt={photoPreview.title} className="preview-full-img" />
            {photoPreview.note && (
              <p className="muted" style={{ fontSize: "0.9rem", marginTop: "0.7rem" }}>
                <strong>Fabric Note:</strong> {photoPreview.note}
              </p>
            )}
          </div>
        </div>
      )}

      {toast && <div className="toast no-print">{toast}</div>}
    </>
  );
}

export default App;
