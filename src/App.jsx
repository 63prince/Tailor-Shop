import { useEffect, useMemo, useRef, useState } from "react";

const STORAGE_KEY = "custom_tailor_shop_v1";

const DEFAULT_SETTINGS = {
  shopName: "Custom Tailoring",
  phone: "",
  address: "",
  currency: "₹",
  countryCode: "91",
};

const GARMENTS = [
  {
    id: "pant",
    name: "Pant / Trouser",
    category: "Gents",
    icon: "👖",
    parts: [
      { name: "Waist", price: 0 },
      { name: "Length", price: 500 },
      { name: "Hip", price: 0 },
      { name: "Thigh", price: 0 },
      { name: "Knee", price: 0 },
      { name: "Bottom / Hem", price: 0 },
      { name: "Inseam", price: 0 },
      { name: "Front Pocket", price: 0 },
      { name: "Back Pocket", price: 0 },
    ],
  },
  {
    id: "shirt",
    name: "Shirt",
    category: "Gents",
    icon: "👔",
    parts: [
      { name: "Length", price: 450 },
      { name: "Chest", price: 0 },
      { name: "Waist", price: 0 },
      { name: "Shoulder", price: 0 },
      { name: "Sleeve", price: 0 },
      { name: "Collar", price: 0 },
      { name: "Cuff", price: 0 },
    ],
  },
  {
    id: "coat",
    name: "Coat / Blazer",
    category: "Gents",
    icon: "🧥",
    parts: [
      { name: "Full Coat", price: 2500 },
      { name: "Chest", price: 0 },
      { name: "Shoulder", price: 0 },
      { name: "Sleeve", price: 0 },
      { name: "Waist", price: 0 },
      { name: "Length", price: 0 },
      { name: "Back Width", price: 0 },
    ],
  },
  {
    id: "kurta",
    name: "Kurta / Thobe",
    category: "Gents",
    icon: "🥋",
    parts: [
      { name: "Full Length", price: 650 },
      { name: "Chest", price: 0 },
      { name: "Shoulder", price: 0 },
      { name: "Sleeve", price: 0 },
      { name: "Collar / Neck", price: 0 },
      { name: "Waist", price: 0 },
      { name: "Hem Width", price: 0 },
    ],
  },
  {
    id: "suit",
    name: "Suit / Kurti",
    category: "Ladies",
    icon: "👚",
    parts: [
      { name: "Full Suit", price: 900 },
      { name: "Length", price: 0 },
      { name: "Chest / Bust", price: 0 },
      { name: "Waist", price: 0 },
      { name: "Hip", price: 0 },
      { name: "Shoulder", price: 0 },
      { name: "Sleeve", price: 0 },
      { name: "Neck Deep", price: 0 },
    ],
  },
  {
    id: "dress",
    name: "Dress / Skirt",
    category: "Ladies",
    icon: "👗",
    parts: [
      { name: "Full Dress", price: 1200 },
      { name: "Waist", price: 0 },
      { name: "Hip", price: 0 },
      { name: "Length", price: 0 },
      { name: "Bust", price: 0 },
      { name: "Shoulder", price: 0 },
      { name: "Sleeve", price: 0 },
    ],
  },
];

const CATALOG_CATEGORIES = [
  "Pant / Trouser",
  "Shirt",
  "Coat / Blazer",
  "Formal Wear",
  "Kurta / Thobe",
  "Suit / Kurti",
  "Dress / Skirt",
];

const STATUS_OPTIONS = ["Pending", "In Progress", "Ready", "Delivered"];

function round2(value) {
  return Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;
}

function money(value, currency) {
  return `${currency} ${round2(value).toFixed(2)}`;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function addDaysISO(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function statusBadgeClass(status) {
  if (status === "Ready") return "badge badge-ready";
  if (status === "In Progress") return "badge badge-progress";
  if (status === "Delivered") return "badge badge-delivered";
  return "badge badge-pending";
}

function buildBarcodePattern(code) {
  const str = String(code || "0001");
  const bars = [];
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    bars.push(1 + (ch % 3));
    bars.push(1 + ((ch >> 1) % 2));
    bars.push(1 + ((ch >> 2) % 3));
    bars.push(1);
  }
  return bars.slice(0, 42);
}

function loadSavedData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        settings: DEFAULT_SETTINGS,
        customers: [],
        orders: [],
        payments: [],
        catalog: [],
        nextOrderNo: 1001,
      };
    }
    const parsed = JSON.parse(raw);
    return {
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) },
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
      nextOrderNo: Number(parsed.nextOrderNo) || 1001,
    };
  } catch {
    return {
      settings: DEFAULT_SETTINGS,
      customers: [],
      orders: [],
      payments: [],
      catalog: [],
      nextOrderNo: 1001,
    };
  }
}

function App() {
  const initial = useMemo(() => loadSavedData(), []);
  const [settings, setSettings] = useState(initial.settings);
  const [customers, setCustomers] = useState(initial.customers);
  const [orders, setOrders] = useState(initial.orders);
  const [payments, setPayments] = useState(initial.payments);
  const [catalog, setCatalog] = useState(initial.catalog);
  const [nextOrderNo, setNextOrderNo] = useState(initial.nextOrderNo);

  const [tab, setTab] = useState("dashboard");
  const [selectedCustomerId, setSelectedCustomerId] = useState(null);
  const [detailTab, setDetailTab] = useState("orders");
  const [receiptOrderId, setReceiptOrderId] = useState(null);
  const [previewDesign, setPreviewDesign] = useState(null);
  const [brokenImgIds, setBrokenImgIds] = useState({});
  const [toast, setToast] = useState("");
  const fileInputRef = useRef(null);
  const catalogFileRef = useRef(null);

  // Customer form & filter
  const [editingCustomerId, setEditingCustomerId] = useState(null);
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cAddress, setCAddress] = useState("");
  const [cNotes, setCNotes] = useState("");
  const [cSearch, setCSearch] = useState("");

  // Catalog form & filters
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

  // Order & Visual Measurement Builder
  const [obCustomerId, setObCustomerId] = useState("");
  const [obGender, setObGender] = useState("All");
  const [obGarmentId, setObGarmentId] = useState(GARMENTS[0].id);
  const [obPart, setObPart] = useState(GARMENTS[0].parts[1].name);
  const [obMeasure, setObMeasure] = useState("");
  const [obQty, setObQty] = useState("1");
  const [obPrice, setObPrice] = useState(String(GARMENTS[0].parts[1].price));
  const [obItems, setObItems] = useState([]);
  const [obDiscount, setObDiscount] = useState("0");
  const [obAdvance, setObAdvance] = useState("0");
  const [obReceived, setObReceived] = useState(todayISO());
  const [obCollected, setObCollected] = useState(addDaysISO(5));
  const [obNotes, setObNotes] = useState("");

  // Orders filter
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("All");

  // Payments form
  const [payOrderId, setPayOrderId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("Cash");
  const [payDate, setPayDate] = useState(todayISO());
  const [payNote, setPayNote] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          settings,
          customers,
          orders,
          payments,
          catalog,
          nextOrderNo,
        })
      );
    } catch {
      setToast("Storage full! Photo ki jagah Image URL use karein ya Backup lein.");
    }
  }, [settings, customers, orders, payments, catalog, nextOrderNo]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === "Escape") {
        setReceiptOrderId(null);
        setPreviewDesign(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const showToast = (msg) => setToast(msg);

  const customerMap = useMemo(() => {
    const map = {};
    customers.forEach((c) => {
      map[c.id] = c;
    });
    return map;
  }, [customers]);

  const paidByOrder = useMemo(() => {
    const map = {};
    payments.forEach((p) => {
      map[p.orderId] = round2((map[p.orderId] || 0) + Number(p.amount || 0));
    });
    return map;
  }, [payments]);

  const getOrderBalance = (order) =>
    round2(Math.max(0, Number(order.total || 0) - (paidByOrder[order.id] || 0)));

  const getCustomerDue = (customerId) =>
    round2(
      orders
        .filter((o) => o.customerId === customerId)
        .reduce((sum, o) => sum + getOrderBalance(o), 0)
    );

  // Dashboard metrics
  const totalRevenue = useMemo(
    () => round2(orders.reduce((sum, o) => sum + Number(o.total || 0), 0)),
    [orders]
  );
  const totalCollected = useMemo(
    () => round2(payments.reduce((sum, p) => sum + Number(p.amount || 0), 0)),
    [payments]
  );
  const totalDue = useMemo(
    () => round2(orders.reduce((sum, o) => sum + getOrderBalance(o), 0)),
    [orders, paidByOrder]
  );
  const activeOrdersCount = useMemo(
    () => orders.filter((o) => o.status !== "Delivered").length,
    [orders]
  );

  // Filtered lists
  const filteredCustomers = useMemo(() => {
    const q = cSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.address || "").toLowerCase().includes(q)
    );
  }, [customers, cSearch]);

  const filteredCatalog = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return catalog.filter((item) => {
      if (catGenderFilter !== "All" && item.gender !== catGenderFilter) {
        return false;
      }
      if (catCategoryFilter !== "All" && item.category !== catCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.category || "").toLowerCase().includes(q) ||
        (item.note || "").toLowerCase().includes(q)
      );
    });
  }, [catalog, catSearch, catGenderFilter, catCategoryFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return [...orders]
      .sort((a, b) => (b.orderNo || 0) - (a.orderNo || 0))
      .filter((o) => {
        if (orderStatusFilter !== "All" && o.status !== orderStatusFilter) {
          return false;
        }
        if (!q) return true;
        const custName = (customerMap[o.customerId]?.name || "").toLowerCase();
        return (
          String(o.orderNo).includes(q) ||
          custName.includes(q) ||
          (o.notes || "").toLowerCase().includes(q)
        );
      });
  }, [orders, orderSearch, orderStatusFilter, customerMap]);

  // Customer CRUD
  const resetCustomerForm = () => {
    setEditingCustomerId(null);
    setCName("");
    setCPhone("");
    setCAddress("");
    setCNotes("");
  };

  const handleSaveCustomer = (e) => {
    e.preventDefault();
    if (!cName.trim()) return;

    if (editingCustomerId) {
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === editingCustomerId
            ? {
                ...c,
                name: cName.trim(),
                phone: cPhone.trim(),
                address: cAddress.trim(),
                notes: cNotes.trim(),
              }
            : c
        )
      );
      showToast("Customer updated");
    } else {
      const newCustomer = {
        id: makeId("cust"),
        name: cName.trim(),
        phone: cPhone.trim(),
        address: cAddress.trim(),
        notes: cNotes.trim(),
        createdAt: todayISO(),
      };
      setCustomers((prev) => [newCustomer, ...prev]);
      showToast("Customer added");
    }
    resetCustomerForm();
  };

  const handleEditCustomer = (cust) => {
    setEditingCustomerId(cust.id);
    setCName(cust.name || "");
    setCPhone(cust.phone || "");
    setCAddress(cust.address || "");
    setCNotes(cust.notes || "");
    setTab("customers");
  };

  const handleDeleteCustomer = (cust) => {
    if (
      !window.confirm(
        `Delete ${cust.name}? Unke saare orders aur payments bhi delete honge.`
      )
    ) {
      return;
    }
    const orderIds = new Set(
      orders.filter((o) => o.customerId === cust.id).map((o) => o.id)
    );
    setCustomers((prev) => prev.filter((c) => c.id !== cust.id));
    setOrders((prev) => prev.filter((o) => o.customerId !== cust.id));
    setPayments((prev) => prev.filter((p) => !orderIds.has(p.orderId)));
    if (selectedCustomerId === cust.id) {
      setSelectedCustomerId(null);
      setTab("customers");
    }
    showToast("Customer deleted");
  };

  const openCustomerProfile = (custId) => {
    setSelectedCustomerId(custId);
    setDetailTab("orders");
    setTab("customerDetail");
  };

  const openNewOrderFor = (custId = "") => {
    setObCustomerId(custId || customers[0]?.id || "");
    setTab("newOrder");
  };

  // Catalog CRUD
  const resetCatalogForm = () => {
    setEditingCatalogId(null);
    setCatTitle("");
    setCatCategory(CATALOG_CATEGORIES[0]);
    setCatGender("Gents");
    setCatPrice("");
    setCatImage("");
    setCatNote("");
    setShowCatForm(false);
  };

  const handleCatalogImageFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      showToast("Sirf image file (JPG/PNG/WebP) select karein");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 640;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          showToast("Image process nahi hui, URL paste karein");
          return;
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL("image/jpeg", 0.72);
        setCatImage(compressed);
        showToast("Photo ready (compressed)");
      };
      img.onerror = () => showToast("Image load error");
      img.src = String(reader.result);
    };
    reader.onerror = () => showToast("File read error");
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleSaveCatalogItem = (e) => {
    e.preventDefault();
    if (!catTitle.trim()) return;
    const trimmedImg = catImage.trim();
    if (
      trimmedImg &&
      !/^(https?:\/\/|data:image\/)/i.test(trimmedImg)
    ) {
      showToast("Valid Image URL (https://...) ya file upload use karein");
      return;
    }

    const payload = {
      title: catTitle.trim(),
      category: catCategory,
      gender: catGender,
      price: round2(Math.max(0, Number(catPrice) || 0)),
      image: trimmedImg,
      note: catNote.trim(),
    };

    if (editingCatalogId) {
      setCatalog((prev) =>
        prev.map((item) =>
          item.id === editingCatalogId ? { ...item, ...payload } : item
        )
      );
      setBrokenImgIds((prev) => {
        const next = { ...prev };
        delete next[editingCatalogId];
        return next;
      });
      showToast("Design updated");
    } else {
      const newDesign = {
        id: makeId("cat"),
        ...payload,
        createdAt: todayISO(),
      };
      setCatalog((prev) => [newDesign, ...prev]);
      showToast("Design catalog mein add ho gaya");
    }
    resetCatalogForm();
  };

  const handleEditCatalogItem = (item) => {
    setEditingCatalogId(item.id);
    setCatTitle(item.title || "");
    setCatCategory(item.category || CATALOG_CATEGORIES[0]);
    setCatGender(item.gender || "Gents");
    setCatPrice(item.price ? String(item.price) : "");
    setCatImage(item.image || "");
    setCatNote(item.note || "");
    setShowCatForm(true);
    setTab("catalog");
  };

  const handleDeleteCatalogItem = (item) => {
    if (!window.confirm(`Delete "${item.title}" from catalog?`)) return;
    setCatalog((prev) => prev.filter((row) => row.id !== item.id));
    if (previewDesign?.id === item.id) setPreviewDesign(null);
    showToast("Design deleted");
  };

  const useDesignInOrder = (design) => {
    const matchedGarment = GARMENTS.find((g) => g.name === design.category);
    setObGarmentId(matchedGarment ? matchedGarment.id : GARMENTS[0].id);
    setObPart(design.title);
    const price = round2(Math.max(0, Number(design.price) || 0));
    setObItems((prev) => [
      ...prev,
      {
        id: makeId("item"),
        garment: design.category,
        part: design.title,
        measurement: "",
        qty: 1,
        price,
        lineTotal: price,
      },
    ]);
    if (!obCustomerId && customers[0]?.id) {
      setObCustomerId(customers[0].id);
    }
    setPreviewDesign(null);
    setTab("newOrder");
    showToast(`"${design.title}" order mein add ho gaya`);
  };

  const openWhatsAppDesign = (design) => {
    const isHttp = /^https?:\/\//i.test(design.image || "");
    const lines = [
      `*${settings.shopName}*`,
      `Design: ${design.title}`,
      `Category: ${design.category} (${design.gender})`,
      design.price > 0
        ? `Starting Rate: ${money(design.price, settings.currency)}`
        : "",
      design.note ? `Note: ${design.note}` : "",
      isHttp ? `Photo: ${design.image}` : "",
    ].filter(Boolean);
    const url = `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  // Visual Order Builder helpers
  const visibleGarments = useMemo(
    () =>
      obGender === "All"
        ? GARMENTS
        : GARMENTS.filter((g) => g.category === obGender),
    [obGender]
  );

  const activeGarment =
    GARMENTS.find((g) => g.id === obGarmentId) || GARMENTS[0];

  const handleSelectGarment = (garment) => {
    setObGarmentId(garment.id);
    const firstPart = garment.parts[0];
    setObPart(firstPart.name);
    setObPrice(String(firstPart.price || 0));
  };

  const handleSelectPart = (part) => {
    setObPart(part.name);
    setObPrice(String(part.price || 0));
  };

  const handleAddMeasurementRow = () => {
    const qty = Math.max(1, Number(obQty) || 1);
    const price = round2(Math.max(0, Number(obPrice) || 0));
    const item = {
      id: makeId("item"),
      garment: activeGarment.name,
      part: obPart,
      measurement: obMeasure.trim(),
      qty,
      price,
      lineTotal: round2(qty * price),
    };
    setObItems((prev) => [...prev, item]);
    setObMeasure("");
    setObQty("1");
  };

  const obSubtotal = useMemo(
    () => round2(obItems.reduce((sum, i) => sum + Number(i.lineTotal || 0), 0)),
    [obItems]
  );
  const obDiscountClean = round2(Math.max(0, Number(obDiscount) || 0));
  const obTotal = round2(Math.max(0, obSubtotal - obDiscountClean));
  const obAdvanceClean = round2(Math.max(0, Number(obAdvance) || 0));
  const obBalancePreview = round2(Math.max(0, obTotal - obAdvanceClean));

  const handleSaveOrder = () => {
    if (!obCustomerId) {
      showToast("Pehle customer select karein");
      return;
    }
    if (obItems.length === 0) {
      showToast("Kam se kam 1 measurement/item add karein");
      return;
    }

    const orderId = makeId("ord");
    const newOrder = {
      id: orderId,
      orderNo: nextOrderNo,
      customerId: obCustomerId,
      items: obItems,
      subtotal: obSubtotal,
      discount: obDiscountClean,
      total: obTotal,
      dateReceived: obReceived,
      dateCollected: obCollected,
      status: "Pending",
      notes: obNotes.trim(),
      createdAt: todayISO(),
    };

    setOrders((prev) => [newOrder, ...prev]);
    setNextOrderNo((n) => n + 1);

    if (obAdvanceClean > 0) {
      const advPay = {
        id: makeId("pay"),
        orderId,
        customerId: obCustomerId,
        amount: obAdvanceClean,
        method: "Cash",
        date: obReceived || todayISO(),
        note: "Advance at booking",
      };
      setPayments((prev) => [advPay, ...prev]);
    }

    setObItems([]);
    setObDiscount("0");
    setObAdvance("0");
    setObNotes("");
    setReceiptOrderId(orderId);
    showToast(`Order #${newOrder.orderNo} saved`);
  };

  // Orders & Payments actions
  const handleOrderStatusChange = (orderId, status) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status } : o))
    );
    showToast("Order status updated");
  };

  const handleDeleteOrder = (order) => {
    if (
      !window.confirm(
        `Delete Order #${order.orderNo}? Is order ke payments bhi delete honge.`
      )
    ) {
      return;
    }
    setOrders((prev) => prev.filter((o) => o.id !== order.id));
    setPayments((prev) => prev.filter((p) => p.orderId !== order.id));
    showToast("Order deleted");
  };

  const openPaymentForOrder = (order) => {
    setPayOrderId(order.id);
    setPayAmount(String(getOrderBalance(order) || ""));
    setPayDate(todayISO());
    setPayNote("");
    setTab("payments");
  };

  const handleAddPayment = (e) => {
    e.preventDefault();
    const order = orders.find((o) => o.id === payOrderId);
    const amount = round2(Number(payAmount));
    if (!order) {
      showToast("Order select karein");
      return;
    }
    if (amount <= 0) {
      showToast("Valid payment amount daalein");
      return;
    }
    const newPay = {
      id: makeId("pay"),
      orderId: order.id,
      customerId: order.customerId,
      amount,
      method: payMethod,
      date: payDate || todayISO(),
      note: payNote.trim(),
    };
    setPayments((prev) => [newPay, ...prev]);
    setPayAmount("");
    setPayNote("");
    showToast("Payment recorded");
  };

  const handleDeletePayment = (payId) => {
    if (!window.confirm("Delete this payment entry?")) return;
    setPayments((prev) => prev.filter((p) => p.id !== payId));
    showToast("Payment deleted");
  };

  // WhatsApp E-Bill share
  const openWhatsAppBill = (order) => {
    const cust = customerMap[order.customerId];
    const paid = paidByOrder[order.id] || 0;
    const bal = getOrderBalance(order);
    const lines = [
      `*${settings.shopName}*`,
      `Order #${order.orderNo}`,
      cust ? `Customer: ${cust.name}` : "",
      `Date: ${order.dateReceived} | Delivery: ${order.dateCollected}`,
      "",
      ...order.items.map(
        (it) =>
          `- ${it.garment} (${it.part}${
            it.measurement ? `: ${it.measurement}` : ""
          }) x${it.qty} = ${money(it.lineTotal, settings.currency)}`
      ),
      "",
      `Total: ${money(order.total, settings.currency)}`,
      `Paid: ${money(paid, settings.currency)}`,
      `Balance Due: ${money(bal, settings.currency)}`,
      "Thank you!",
    ].filter(Boolean);

    const digits = (cust?.phone || "").replace(/\D/g, "");
    const cc = (settings.countryCode || "").replace(/\D/g, "");
    const fullPhone =
      digits.length > 0 && digits.length <= 10 ? `${cc}${digits}` : digits;

    const url = fullPhone
      ? `https://wa.me/${fullPhone}?text=${encodeURIComponent(lines.join("\n"))}`
      : `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;

    window.open(url, "_blank", "noopener,noreferrer");
  };

  // Backup Export / Import
  const handleExportBackup = () => {
    const data = JSON.stringify(
      { settings, customers, orders, payments, catalog, nextOrderNo },
      null,
      2
    );
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tailor-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup JSON downloaded");
  };

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (
          !Array.isArray(parsed.customers) ||
          !Array.isArray(parsed.orders) ||
          !Array.isArray(parsed.payments)
        ) {
          showToast("Invalid backup file");
          return;
        }
        setSettings({ ...DEFAULT_SETTINGS, ...(parsed.settings || {}) });
        setCustomers(parsed.customers);
        setOrders(parsed.orders);
        setPayments(parsed.payments);
        setCatalog(Array.isArray(parsed.catalog) ? parsed.catalog : []);
        setBrokenImgIds({});
        setNextOrderNo(Number(parsed.nextOrderNo) || 1001);
        showToast("Backup restored");
      } catch {
        showToast("Backup read error");
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const selectedCustomer = selectedCustomerId
    ? customerMap[selectedCustomerId]
    : null;
  const customerOrders = useMemo(
    () =>
      selectedCustomerId
        ? orders
            .filter((o) => o.customerId === selectedCustomerId)
            .sort((a, b) => b.orderNo - a.orderNo)
        : [],
    [orders, selectedCustomerId]
  );
  const customerPayments = useMemo(
    () =>
      selectedCustomerId
        ? payments.filter((p) => p.customerId === selectedCustomerId)
        : [],
    [payments, selectedCustomerId]
  );
  const customerMeasurements = useMemo(() => {
    const rows = [];
    customerOrders.forEach((o) => {
      o.items.forEach((it) => {
        rows.push({
          ...it,
          orderNo: o.orderNo,
          date: o.dateReceived,
        });
      });
    });
    return rows;
  }, [customerOrders]);

  const receiptOrder = receiptOrderId
    ? orders.find((o) => o.id === receiptOrderId)
    : null;

  return (
    <>
      <div className="app-shell">
        <header className="topbar no-print">
          <div className="brand" onClick={() => setTab("dashboard")}>
            <div className="brand-badge">✂️</div>
            <div>
              <h1>{settings.shopName}</h1>
              <span>Tailor Bill Book &amp; Naap Manager</span>
            </div>
          </div>
          <nav className="nav-bar">
            {[
              ["dashboard", "Home"],
              ["catalog", "Catalog"],
              ["customers", "Customers"],
              ["newOrder", "+ New Order"],
              ["orders", "Orders"],
              ["payments", "Payments"],
              ["settings", "Settings"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`nav-btn ${
                  tab === key || (tab === "customerDetail" && key === "customers")
                    ? "active"
                    : ""
                }`}
                onClick={() =>
                  key === "newOrder" ? openNewOrderFor("") : setTab(key)
                }
              >
                {label}
              </button>
            ))}
          </nav>
        </header>

        <main className="main-content">
          {/* DASHBOARD */}
          {tab === "dashboard" && (
            <>
              <div className="page-header">
                <div>
                  <h2 className="page-title">Dashboard</h2>
                  <p className="page-sub">
                    Shop overview aur quick actions
                  </p>
                </div>
                <div className="btn-group">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleExportBackup}
                  >
                    💾 Backup JSON
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => openNewOrderFor("")}
                  >
                    + New Order / Naap
                  </button>
                </div>
              </div>

              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-label">Customers</div>
                  <div className="kpi-value">{customers.length}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Active Orders</div>
                  <div className="kpi-value">{activeOrdersCount}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Total Collected</div>
                  <div className="kpi-value text-success">
                    {money(totalCollected, settings.currency)}
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Pending Balance</div>
                  <div className="kpi-value text-danger">
                    {money(totalDue, settings.currency)}
                  </div>
                </div>
              </div>

              <div className="tile-grid">
                <button
                  type="button"
                  className="tile-btn tile-blue"
                  onClick={() => openNewOrderFor("")}
                >
                  <div>
                    <h3>New Order</h3>
                    <p>Measurement + bill banayein</p>
                  </div>
                  <span className="tile-icon">✂️</span>
                </button>
                <button
                  type="button"
                  className="tile-btn tile-rose"
                  onClick={() => setTab("catalog")}
                >
                  <div>
                    <h3>Design Catalog</h3>
                    <p>{catalog.length} designs saved</p>
                  </div>
                  <span className="tile-icon">🧵</span>
                </button>
                <button
                  type="button"
                  className="tile-btn tile-green"
                  onClick={() => setTab("customers")}
                >
                  <div>
                    <h3>Customers</h3>
                    <p>Profiles, naap &amp; total due</p>
                  </div>
                  <span className="tile-icon">👤</span>
                </button>
                <button
                  type="button"
                  className="tile-btn tile-teal"
                  onClick={() => setTab("orders")}
                >
                  <div>
                    <h3>Orders List</h3>
                    <p>Status, delivery &amp; print bill</p>
                  </div>
                  <span className="tile-icon">📏</span>
                </button>
                <button
                  type="button"
                  className="tile-btn tile-purple"
                  onClick={() => setTab("payments")}
                >
                  <div>
                    <h3>Payments</h3>
                    <p>Advance &amp; balance entries</p>
                  </div>
                  <span className="tile-icon">💳</span>
                </button>
                <button
                  type="button"
                  className="tile-btn tile-orange"
                  onClick={() => setTab("settings")}
                >
                  <div>
                    <h3>Shop Settings</h3>
                    <p>Billed: {money(totalRevenue, settings.currency)}</p>
                  </div>
                  <span className="tile-icon">⚙️</span>
                </button>
              </div>

              <div className="card">
                <div className="card-title">
                  <span>Recent Orders</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setTab("orders")}
                  >
                    View All
                  </button>
                </div>
                {orders.length === 0 ? (
                  <div className="empty-box">
                    Abhi koi order nahi hai. Pehle <strong>Customers</strong>{" "}
                    mein ek customer add karein, phir{" "}
                    <strong>+ New Order</strong> banayein.
                  </div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Order #</th>
                          <th>Customer</th>
                          <th>Delivery</th>
                          <th>Status</th>
                          <th className="text-right">Total</th>
                          <th className="text-right">Balance</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...orders]
                          .sort((a, b) => b.orderNo - a.orderNo)
                          .slice(0, 6)
                          .map((o) => (
                            <tr key={o.id}>
                              <td>
                                <strong>#{o.orderNo}</strong>
                              </td>
                              <td>
                                {customerMap[o.customerId]?.name || "Unknown"}
                              </td>
                              <td>{o.dateCollected}</td>
                              <td>
                                <span className={statusBadgeClass(o.status)}>
                                  {o.status}
                                </span>
                              </td>
                              <td className="text-right">
                                {money(o.total, settings.currency)}
                              </td>
                              <td className="text-right">
                                <strong>
                                  {money(getOrderBalance(o), settings.currency)}
                                </strong>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setReceiptOrderId(o.id)}
                                >
                                  Bill
                                </button>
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

          {/* DESIGN CATALOG */}
          {tab === "catalog" && (
            <>
              <div className="page-header">
                <div>
                  <h2 className="page-title">Design Catalog ({catalog.length})</h2>
                  <p className="page-sub">
                    Pants, coats, formal wear &amp; customer showcase designs
                  </p>
                </div>
                <button
                  type="button"
                  className={showCatForm ? "btn btn-ghost" : "btn btn-primary"}
                  onClick={() =>
                    showCatForm ? resetCatalogForm() : setShowCatForm(true)
                  }
                >
                  {showCatForm ? "Close Form" : "+ Add Design"}
                </button>
              </div>

              {showCatForm && (
                <form
                  className="card"
                  style={{ marginBottom: "1rem" }}
                  onSubmit={handleSaveCatalogItem}
                >
                  <h3 className="card-title">
                    {editingCatalogId ? "Edit Design" : "Add New Design"}
                  </h3>
                  <div className="form-row">
                    <div className="field">
                      <label>Design Name *</label>
                      <input
                        value={catTitle}
                        onChange={(e) => setCatTitle(e.target.value)}
                        placeholder="e.g. Slim Fit 3-Piece Coat"
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Starting Rate ({settings.currency})</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={catPrice}
                        onChange={(e) => setCatPrice(e.target.value)}
                        placeholder="e.g. 2500"
                      />
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label>Category</label>
                      <select
                        value={catCategory}
                        onChange={(e) => setCatCategory(e.target.value)}
                      >
                        {CATALOG_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field">
                      <label>Type</label>
                      <select
                        value={catGender}
                        onChange={(e) => setCatGender(e.target.value)}
                      >
                        <option value="Gents">Gents</option>
                        <option value="Ladies">Ladies</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="field">
                      <label>Upload Photo (Phone / PC)</label>
                      <input
                        ref={catalogFileRef}
                        type="file"
                        accept="image/*"
                        onChange={handleCatalogImageFile}
                      />
                      <span className="field-hint">
                        Auto-compressed JPEG mein save hota hai.
                      </span>
                    </div>
                    <div className="field">
                      <label>Ya Image URL Paste Karein</label>
                      <input
                        value={catImage.startsWith("data:") ? "" : catImage}
                        onChange={(e) => setCatImage(e.target.value)}
                        placeholder="https://... (optional)"
                      />
                      <span className="field-hint">
                        Online link dene se WhatsApp share mein photo link bhi jayega.
                      </span>
                    </div>
                  </div>

                  {catImage && (
                    <div className="upload-preview" style={{ marginBottom: "0.8rem" }}>
                      <img
                        src={catImage}
                        alt="Preview"
                        className="upload-preview-img"
                      />
                      <div style={{ flex: 1, fontSize: "0.84rem" }}>
                        <strong>Photo selected</strong>
                        <div className="muted">
                          {catImage.startsWith("data:")
                            ? "Uploaded from device (compressed)"
                            : "External image URL"}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setCatImage("")}
                      >
                        Remove
                      </button>
                    </div>
                  )}

                  <div className="field">
                    <label>Fabric / Style Note</label>
                    <input
                      value={catNote}
                      onChange={(e) => setCatNote(e.target.value)}
                      placeholder="e.g. Raymond wool blend, double button, notch lapel"
                    />
                  </div>

                  <div className="btn-group">
                    <button type="submit" className="btn btn-success">
                      {editingCatalogId ? "Update Design" : "Save Design"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={resetCatalogForm}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div className="card" style={{ marginBottom: "1rem" }}>
                <div className="pill-tabs">
                  {["All", "Gents", "Ladies"].map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={`pill ${catGenderFilter === g ? "active" : ""}`}
                      onClick={() => setCatGenderFilter(g)}
                    >
                      {g}
                    </button>
                  ))}
                </div>
                <div className="form-row">
                  <div className="field" style={{ marginBottom: 0 }}>
                    <input
                      value={catSearch}
                      onChange={(e) => setCatSearch(e.target.value)}
                      placeholder="Search design name or fabric note..."
                    />
                  </div>
                  <div className="field" style={{ marginBottom: 0 }}>
                    <select
                      value={catCategoryFilter}
                      onChange={(e) => setCatCategoryFilter(e.target.value)}
                    >
                      <option value="All">All Categories</option>
                      {CATALOG_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {filteredCatalog.length === 0 ? (
                <div className="card empty-box">
                  Abhi is filter mein koi design nahi hai.{" "}
                  <strong>+ Add Design</strong> button se apna pehla design
                  upload karein.
                </div>
              ) : (
                <div className="catalog-grid">
                  {filteredCatalog.map((item) => {
                    const hasValidImg =
                      Boolean(item.image) && !brokenImgIds[item.id];
                    return (
                      <div key={item.id} className="catalog-card">
                        <button
                          type="button"
                          className="catalog-img-wrap"
                          onClick={() => setPreviewDesign(item)}
                        >
                          {hasValidImg ? (
                            <img
                              src={item.image}
                              alt={item.title}
                              className="catalog-img"
                              onError={() =>
                                setBrokenImgIds((prev) => ({
                                  ...prev,
                                  [item.id]: true,
                                }))
                              }
                            />
                          ) : (
                            <div className="catalog-placeholder">
                              <span>🧵</span>
                              <div>No preview photo</div>
                            </div>
                          )}
                        </button>
                        <div className="catalog-body">
                          <div className="catalog-meta">
                            <span className="badge cat-badge">
                              {item.category} · {item.gender}
                            </span>
                            {item.price > 0 && (
                              <span className="catalog-price">
                                {money(item.price, settings.currency)}
                              </span>
                            )}
                          </div>
                          <h3 className="catalog-title">{item.title}</h3>
                          {item.note && (
                            <p className="catalog-note">{item.note}</p>
                          )}
                          <div className="catalog-actions">
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => useDesignInOrder(item)}
                            >
                              Use in Order
                            </button>
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              onClick={() => openWhatsAppDesign(item)}
                            >
                              Share
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => handleEditCatalogItem(item)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteCatalogItem(item)}
                            >
                              Del
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* CUSTOMERS LIST + FORM */}
          {tab === "customers" && (
            <>
              <div className="page-header">
                <div>
                  <h2 className="page-title">Customers</h2>
                  <p className="page-sub">
                    Add/Edit customer aur unke naap/orders dekhein
                  </p>
                </div>
              </div>

              <div className="split-grid">
                <form className="card" onSubmit={handleSaveCustomer}>
                  <h3 className="card-title">
                    {editingCustomerId ? "Edit Customer" : "Add Customer"}
                  </h3>
                  <div className="field">
                    <label>Name *</label>
                    <input
                      value={cName}
                      onChange={(e) => setCName(e.target.value)}
                      placeholder="Customer name"
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Phone / WhatsApp</label>
                    <input
                      value={cPhone}
                      onChange={(e) => setCPhone(e.target.value)}
                      placeholder="e.g. 9876543210"
                    />
                  </div>
                  <div className="field">
                    <label>Address</label>
                    <input
                      value={cAddress}
                      onChange={(e) => setCAddress(e.target.value)}
                      placeholder="Area / Street / City"
                    />
                  </div>
                  <div className="field">
                    <label>Notes</label>
                    <textarea
                      rows={3}
                      value={cNotes}
                      onChange={(e) => setCNotes(e.target.value)}
                      placeholder="Fitting preference, fabric notes..."
                    />
                  </div>
                  <div className="btn-group">
                    <button type="submit" className="btn btn-success">
                      {editingCustomerId ? "Update Customer" : "Save Customer"}
                    </button>
                    {editingCustomerId && (
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={resetCustomerForm}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </form>

                <div className="card">
                  <div className="card-title">
                    <span>Customer List ({filteredCustomers.length})</span>
                  </div>
                  <div className="field">
                    <input
                      value={cSearch}
                      onChange={(e) => setCSearch(e.target.value)}
                      placeholder="Search name, phone, or address..."
                    />
                  </div>
                  {filteredCustomers.length === 0 ? (
                    <div className="empty-box">No customers found.</div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Phone</th>
                            <th className="text-right">Total Due</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCustomers.map((cust) => {
                            const due = getCustomerDue(cust.id);
                            return (
                              <tr key={cust.id}>
                                <td>
                                  <strong>{cust.name}</strong>
                                </td>
                                <td>{cust.phone || "-"}</td>
                                <td className="text-right">
                                  <span
                                    className={
                                      due > 0 ? "badge badge-due" : "muted"
                                    }
                                  >
                                    {money(due, settings.currency)}
                                  </span>
                                </td>
                                <td>
                                  <div className="btn-group">
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => openCustomerProfile(cust.id)}
                                    >
                                      Details
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-success btn-sm"
                                      onClick={() => openNewOrderFor(cust.id)}
                                    >
                                      + Order
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      onClick={() => handleEditCustomer(cust)}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-danger btn-sm"
                                      onClick={() => handleDeleteCustomer(cust)}
                                    >
                                      Del
                                    </button>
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

          {/* CUSTOMER DETAILS (Orders / Payments / Measurements Tabs) */}
          {tab === "customerDetail" && selectedCustomer && (
            <>
              <div className="page-header">
                <div>
                  <h2 className="page-title">{selectedCustomer.name}</h2>
                  <p className="page-sub">
                    Customer Orders, Payments &amp; Saved Measurements
                  </p>
                </div>
                <div className="btn-group">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => setTab("customers")}
                  >
                    ← Back
                  </button>
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={() => openNewOrderFor(selectedCustomer.id)}
                  >
                    + Add Order
                  </button>
                </div>
              </div>

              <div className="split-grid">
                <div className="card">
                  <h3 className="card-title">Customer Profile</h3>
                  <p>
                    <strong>Phone:</strong> {selectedCustomer.phone || "-"}
                  </p>
                  <p style={{ marginTop: "0.35rem" }}>
                    <strong>Address:</strong> {selectedCustomer.address || "-"}
                  </p>
                  <p style={{ marginTop: "0.35rem" }}>
                    <strong>Notes:</strong> {selectedCustomer.notes || "-"}
                  </p>
                  <div className="due-highlight">
                    <span>Total Due</span>
                    <span>
                      {money(
                        getCustomerDue(selectedCustomer.id),
                        settings.currency
                      )}
                    </span>
                  </div>
                  <div className="btn-group">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleEditCustomer(selectedCustomer)}
                    >
                      Edit Info
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDeleteCustomer(selectedCustomer)}
                    >
                      Delete Customer
                    </button>
                  </div>
                </div>

                <div className="card">
                  <div className="pill-tabs">
                    {[
                      ["orders", `Orders (${customerOrders.length})`],
                      ["payments", `Payments (${customerPayments.length})`],
                      [
                        "measurements",
                        `Measurements (${customerMeasurements.length})`,
                      ],
                    ].map(([k, label]) => (
                      <button
                        key={k}
                        type="button"
                        className={`pill ${detailTab === k ? "active" : ""}`}
                        onClick={() => setDetailTab(k)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {detailTab === "orders" &&
                    (customerOrders.length === 0 ? (
                      <div className="empty-box">No orders yet.</div>
                    ) : (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Order #</th>
                              <th>Received</th>
                              <th>Delivery</th>
                              <th>Status</th>
                              <th className="text-right">Total</th>
                              <th className="text-right">Paid</th>
                              <th className="text-right">Balance</th>
                              <th>Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {customerOrders.map((o) => {
                              const paid = paidByOrder[o.id] || 0;
                              const bal = getOrderBalance(o);
                              return (
                                <tr key={o.id}>
                                  <td>#{o.orderNo}</td>
                                  <td>{o.dateReceived}</td>
                                  <td>{o.dateCollected}</td>
                                  <td>
                                    <span className={statusBadgeClass(o.status)}>
                                      {o.status}
                                    </span>
                                  </td>
                                  <td className="text-right">
                                    {money(o.total, settings.currency)}
                                  </td>
                                  <td className="text-right">
                                    {money(paid, settings.currency)}
                                  </td>
                                  <td className="text-right">
                                    <strong>
                                      {money(bal, settings.currency)}
                                    </strong>
                                  </td>
                                  <td>
                                    <div className="btn-group">
                                      <button
                                        type="button"
                                        className="btn btn-ghost btn-sm"
                                        onClick={() => setReceiptOrderId(o.id)}
                                      >
                                        Bill
                                      </button>
                                      {bal > 0 && (
                                        <button
                                          type="button"
                                          className="btn btn-success btn-sm"
                                          onClick={() => openPaymentForOrder(o)}
                                        >
                                          Pay
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ))}

                  {detailTab === "payments" &&
                    (customerPayments.length === 0 ? (
                      <div className="empty-box">No payments recorded.</div>
                    ) : (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Order</th>
                              <th>Method</th>
                              <th className="text-right">Amount</th>
                              <th>Note</th>
                            </tr>
                          </thead>
                          <tbody>
                            {customerPayments.map((p) => {
                              const ord = orders.find((o) => o.id === p.orderId);
                              return (
                                <tr key={p.id}>
                                  <td>{p.date}</td>
                                  <td>#{ord?.orderNo || "-"}</td>
                                  <td>{p.method}</td>
                                  <td className="text-right">
                                    <strong>
                                      {money(p.amount, settings.currency)}
                                    </strong>
                                  </td>
                                  <td>{p.note || "-"}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ))}

                  {detailTab === "measurements" &&
                    (customerMeasurements.length === 0 ? (
                      <div className="empty-box">
                        No measurements recorded yet.
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Order #</th>
                              <th>Date</th>
                              <th>Garment</th>
                              <th>Part</th>
                              <th>Measurement</th>
                              <th className="text-right">Qty</th>
                              <th className="text-right">Price</th>
                            </tr>
                          </thead>
                          <tbody>
                            {customerMeasurements.map((m) => (
                              <tr key={`${m.orderNo}-${m.id}`}>
                                <td>#{m.orderNo}</td>
                                <td>{m.date}</td>
                                <td>{m.garment}</td>
                                <td>{m.part}</td>
                                <td>
                                  <strong>{m.measurement || "-"}</strong>
                                </td>
                                <td className="text-right">{m.qty}</td>
                                <td className="text-right">
                                  {money(m.price, settings.currency)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}

          {/* NEW ORDER / VISUAL MEASUREMENT BUILDER */}
          {tab === "newOrder" && (
            <>
              <div className="page-header">
                <div>
                  <h2 className="page-title">
                    New Order #{nextOrderNo}
                  </h2>
                  <p className="page-sub">
                    Garment aur part select karke naap &amp; rate add karein
                  </p>
                </div>
              </div>

              {customers.length === 0 ? (
                <div className="card empty-box">
                  Order banane se pehle kam se kam 1 customer add karein.
                  <div style={{ marginTop: "0.8rem" }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setTab("customers")}
                    >
                      Go to Customers
                    </button>
                  </div>
                </div>
              ) : (
                <div className="builder-grid">
                  <div className="card">
                    <h3 className="card-title">1. Select Garment &amp; Part</h3>

                    <div className="field">
                      <label>Customer *</label>
                      <select
                        value={obCustomerId}
                        onChange={(e) => setObCustomerId(e.target.value)}
                      >
                        <option value="">-- Select customer --</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} {c.phone ? `(${c.phone})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="pill-tabs">
                      {["All", "Gents", "Ladies"].map((g) => (
                        <button
                          key={g}
                          type="button"
                          className={`pill ${obGender === g ? "active" : ""}`}
                          onClick={() => setObGender(g)}
                        >
                          {g}
                        </button>
                      ))}
                    </div>

                    <div className="garment-grid">
                      {visibleGarments.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          className={`garment-card ${
                            obGarmentId === g.id ? "active" : ""
                          }`}
                          onClick={() => handleSelectGarment(g)}
                        >
                          <span className="garment-emoji">{g.icon}</span>
                          <span className="garment-name">{g.name}</span>
                          <span className="garment-cat">{g.category}</span>
                        </button>
                      ))}
                    </div>

                    <p
                      style={{
                        fontSize: "0.82rem",
                        fontWeight: 700,
                        marginBottom: "0.45rem",
                      }}
                    >
                      Parts for {activeGarment.name}:
                    </p>
                    <div className="parts-grid">
                      {activeGarment.parts.map((part) => (
                        <button
                          key={part.name}
                          type="button"
                          className={`part-chip ${
                            obPart === part.name ? "active" : ""
                          }`}
                          onClick={() => handleSelectPart(part)}
                        >
                          {part.name}
                        </button>
                      ))}
                    </div>

                    <div className="form-row-3">
                      <div className="field">
                        <label>Naap (in / cm)</label>
                        <input
                          value={obMeasure}
                          onChange={(e) => setObMeasure(e.target.value)}
                          placeholder="e.g. 32"
                        />
                      </div>
                      <div className="field">
                        <label>Qty</label>
                        <input
                          type="number"
                          min="1"
                          value={obQty}
                          onChange={(e) => setObQty(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Rate ({settings.currency})</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={obPrice}
                          onChange={(e) => setObPrice(e.target.value)}
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleAddMeasurementRow}
                    >
                      + Add Item to Order
                    </button>
                  </div>

                  <div className="card">
                    <h3 className="card-title">2. Order Items &amp; Billing</h3>

                    {obItems.length === 0 ? (
                      <div className="empty-box">
                        Left side se garment, part, naap aur rate add karein.
                      </div>
                    ) : (
                      <div className="table-wrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Item / Part</th>
                              <th>Naap</th>
                              <th className="text-right">Qty</th>
                              <th className="text-right">Total</th>
                              <th></th>
                            </tr>
                          </thead>
                          <tbody>
                            {obItems.map((it) => (
                              <tr key={it.id}>
                                <td>
                                  <strong>{it.garment}</strong>
                                  <div className="muted" style={{ fontSize: "0.78rem" }}>
                                    {it.part} ({money(it.price, settings.currency)})
                                  </div>
                                </td>
                                <td>{it.measurement || "-"}</td>
                                <td className="text-right">{it.qty}</td>
                                <td className="text-right">
                                  {money(it.lineTotal, settings.currency)}
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() =>
                                      setObItems((prev) =>
                                        prev.filter((row) => row.id !== it.id)
                                      )
                                    }
                                  >
                                    ×
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    <div className="form-row" style={{ marginTop: "0.9rem" }}>
                      <div className="field">
                        <label>Received Date</label>
                        <input
                          type="date"
                          value={obReceived}
                          onChange={(e) => setObReceived(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Delivery Date</label>
                        <input
                          type="date"
                          value={obCollected}
                          onChange={(e) => setObCollected(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-row">
                      <div className="field">
                        <label>Discount ({settings.currency})</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={obDiscount}
                          onChange={(e) => setObDiscount(e.target.value)}
                        />
                      </div>
                      <div className="field">
                        <label>Advance Paid ({settings.currency})</label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={obAdvance}
                          onChange={(e) => setObAdvance(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="field">
                      <label>Order Notes</label>
                      <input
                        value={obNotes}
                        onChange={(e) => setObNotes(e.target.value)}
                        placeholder="Button color, slim fit, urgency..."
                      />
                    </div>

                    <div className="summary-box">
                      <div className="summary-row">
                        <span>Subtotal</span>
                        <span>{money(obSubtotal, settings.currency)}</span>
                      </div>
                      <div className="summary-row">
                        <span>Discount</span>
                        <span>- {money(obDiscountClean, settings.currency)}</span>
                      </div>
                      <div className="summary-row total">
                        <span>Grand Total</span>
                        <span>{money(obTotal, settings.currency)}</span>
                      </div>
                      <div className="summary-row">
                        <span>Advance Paid</span>
                        <span className="text-success">
                          {money(obAdvanceClean, settings.currency)}
                        </span>
                      </div>
                      <div className="summary-row">
                        <strong>Balance Due</strong>
                        <strong className="text-danger">
                          {money(obBalancePreview, settings.currency)}
                        </strong>
                      </div>
                    </div>

                    <div className="btn-group" style={{ marginTop: "0.9rem" }}>
                      <button
                        type="button"
                        className="btn btn-success"
                        onClick={handleSaveOrder}
                      >
                        Save Order &amp; Generate Bill
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => setObItems([])}
                      >
                        Clear Items
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ALL ORDERS */}
          {tab === "orders" && (
            <>
              <div className="page-header">
                <div>
                  <h2 className="page-title">Orders</h2>
                  <p className="page-sub">
                    Status update karein, bill print karein ya WhatsApp bhejein
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => openNewOrderFor("")}
                >
                  + New Order
                </button>
              </div>

              <div className="card">
                <div className="form-row">
                  <div className="field">
                    <input
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Search order #, customer, or notes..."
                    />
                  </div>
                  <div className="field">
                    <select
                      value={orderStatusFilter}
                      onChange={(e) => setOrderStatusFilter(e.target.value)}
                    >
                      <option value="All">All Statuses</option>
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="empty-box">No orders found.</div>
                ) : (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Order #</th>
                          <th>Customer</th>
                          <th>Delivery</th>
                          <th>Status</th>
                          <th className="text-right">Total</th>
                          <th className="text-right">Paid</th>
                          <th className="text-right">Balance</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredOrders.map((o) => {
                          const paid = paidByOrder[o.id] || 0;
                          const bal = getOrderBalance(o);
                          return (
                            <tr key={o.id}>
                              <td>
                                <strong>#{o.orderNo}</strong>
                              </td>
                              <td>
                                {customerMap[o.customerId]?.name || "Unknown"}
                              </td>
                              <td>{o.dateCollected}</td>
                              <td>
                                <select
                                  className="inline-input"
                                  style={{ width: "auto", padding: "0.28rem 0.45rem" }}
                                  value={o.status}
                                  onChange={(e) =>
                                    handleOrderStatusChange(o.id, e.target.value)
                                  }
                                >
                                  {STATUS_OPTIONS.map((s) => (
                                    <option key={s} value={s}>
                                      {s}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="text-right">
                                {money(o.total, settings.currency)}
                              </td>
                              <td className="text-right">
                                {money(paid, settings.currency)}
                              </td>
                              <td className="text-right">
                                <span
                                  className={
                                    bal > 0 ? "badge badge-due" : "muted"
                                  }
                                >
                                  {money(bal, settings.currency)}
                                </span>
                              </td>
                              <td>
                                <div className="btn-group">
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => setReceiptOrderId(o.id)}
                                  >
                                    Bill
                                  </button>
                                  {bal > 0 && (
                                    <button
                                      type="button"
                                      className="btn btn-success btn-sm"
                                      onClick={() => openPaymentForOrder(o)}
                                    >
                                      Pay
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => handleDeleteOrder(o)}
                                  >
                                    Del
                                  </button>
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

          {/* PAYMENTS */}
          {tab === "payments" && (
            <>
              <div className="page-header">
                <div>
                  <h2 className="page-title">Payments</h2>
                  <p className="page-sub">
                    Advance ya baaki balance jama karne ki entry
                  </p>
                </div>
              </div>

              <div className="split-grid">
                <form className="card" onSubmit={handleAddPayment}>
                  <h3 className="card-title">Record Payment</h3>
                  <div className="field">
                    <label>Select Order *</label>
                    <select
                      value={payOrderId}
                      onChange={(e) => {
                        setPayOrderId(e.target.value);
                        const ord = orders.find((o) => o.id === e.target.value);
                        if (ord) setPayAmount(String(getOrderBalance(ord)));
                      }}
                    >
                      <option value="">-- Choose order --</option>
                      {[...orders]
                        .sort((a, b) => b.orderNo - a.orderNo)
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            #{o.orderNo} —{" "}
                            {customerMap[o.customerId]?.name || "Unknown"} (Due:{" "}
                            {money(getOrderBalance(o), settings.currency)})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Amount ({settings.currency}) *</label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label>Method</label>
                      <select
                        value={payMethod}
                        onChange={(e) => setPayMethod(e.target.value)}
                      >
                        <option value="Cash">Cash</option>
                        <option value="UPI / Transfer">UPI / Transfer</option>
                        <option value="Card">Card</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>Date</label>
                      <input
                        type="date"
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label>Note</label>
                    <input
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="Final balance, partial pay..."
                    />
                  </div>
                  <button type="submit" className="btn btn-success">
                    Save Payment
                  </button>
                </form>

                <div className="card">
                  <h3 className="card-title">
                    Payment History ({payments.length})
                  </h3>
                  {payments.length === 0 ? (
                    <div className="empty-box">No payments recorded yet.</div>
                  ) : (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Order #</th>
                            <th>Customer</th>
                            <th>Method</th>
                            <th className="text-right">Amount</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {payments.map((p) => {
                            const ord = orders.find((o) => o.id === p.orderId);
                            return (
                              <tr key={p.id}>
                                <td>{p.date}</td>
                                <td>#{ord?.orderNo || "-"}</td>
                                <td>
                                  {customerMap[p.customerId]?.name || "Unknown"}
                                </td>
                                <td>{p.method}</td>
                                <td className="text-right">
                                  <strong>
                                    {money(p.amount, settings.currency)}
                                  </strong>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-danger btn-sm"
                                    onClick={() => handleDeletePayment(p.id)}
                                  >
                                    Del
                                  </button>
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

          {/* SETTINGS & BACKUP */}
          {tab === "settings" && (
            <>
              <div className="page-header">
                <div>
                  <h2 className="page-title">Settings &amp; Backup</h2>
                  <p className="page-sub">
                    Shop details, currency aur local data backup
                  </p>
                </div>
              </div>

              <div className="split-grid">
                <div className="card">
                  <h3 className="card-title">Shop Details</h3>
                  <div className="field">
                    <label>Shop Name</label>
                    <input
                      value={settings.shopName}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, shopName: e.target.value }))
                      }
                    />
                  </div>
                  <div className="field">
                    <label>Shop Phone</label>
                    <input
                      value={settings.phone}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, phone: e.target.value }))
                      }
                      placeholder="Printed on bill receipt"
                    />
                  </div>
                  <div className="field">
                    <label>Address</label>
                    <textarea
                      rows={2}
                      value={settings.address}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, address: e.target.value }))
                      }
                    />
                  </div>
                  <div className="form-row">
                    <div className="field">
                      <label>Currency</label>
                      <select
                        value={settings.currency}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            currency: e.target.value,
                          }))
                        }
                      >
                        <option value="₹">₹ (INR)</option>
                        <option value="SAR">SAR</option>
                        <option value="AED">AED</option>
                        <option value="$">$ (USD)</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>WhatsApp Country Code</label>
                      <select
                        value={settings.countryCode}
                        onChange={(e) =>
                          setSettings((s) => ({
                            ...s,
                            countryCode: e.target.value,
                          }))
                        }
                      >
                        <option value="91">+91 (India)</option>
                        <option value="966">+966 (Saudi Arabia)</option>
                        <option value="971">+971 (UAE)</option>
                        <option value="1">+1 (US/Canada)</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-success"
                    onClick={() => showToast("Settings saved")}
                  >
                    Save Changes
                  </button>
                </div>

                <div className="card">
                  <h3 className="card-title">Backup &amp; Restore</h3>
                  <p className="page-sub" style={{ marginBottom: "0.9rem" }}>
                    Abhi sara data (customers, orders, payments, aur catalog) is
                    device ke browser storage mein save hota hai. Safe rakhne ke
                    liye backup JSON download karein — aur naye phone/PC par
                    wapas Import kar sakte hain.
                  </p>
                  <div className="btn-group">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleExportBackup}
                    >
                      Download Backup (.json)
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Restore Backup (.json)
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json"
                      style={{ display: "none" }}
                      onChange={handleImportBackup}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
      </div>

      {/* CATALOG IMAGE PREVIEW MODAL */}
      {previewDesign && (
        <div
          className="modal-backdrop no-print"
          onClick={() => setPreviewDesign(null)}
        >
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: "0.65rem" }}>
              <span>{previewDesign.title}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPreviewDesign(null)}
              >
                Close
              </button>
            </div>
            {previewDesign.image && !brokenImgIds[previewDesign.id] ? (
              <img
                src={previewDesign.image}
                alt={previewDesign.title}
                className="preview-full-img"
                onError={() =>
                  setBrokenImgIds((prev) => ({
                    ...prev,
                    [previewDesign.id]: true,
                  }))
                }
              />
            ) : (
              <div className="empty-box" style={{ padding: "3rem 1rem" }}>
                No preview photo available.
              </div>
            )}
            <div
              className="catalog-meta"
              style={{ marginTop: "0.85rem", marginBottom: "0.4rem" }}
            >
              <span className="badge cat-badge">
                {previewDesign.category} · {previewDesign.gender}
              </span>
              {previewDesign.price > 0 && (
                <span className="catalog-price">
                  {money(previewDesign.price, settings.currency)}
                </span>
              )}
            </div>
            {previewDesign.note && (
              <p className="muted" style={{ fontSize: "0.9rem" }}>
                {previewDesign.note}
              </p>
            )}
            <div className="btn-group" style={{ marginTop: "0.95rem" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => useDesignInOrder(previewDesign)}
              >
                Use in Order
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => openWhatsAppDesign(previewDesign)}
              >
                Share on WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PRINTABLE RECEIPT / WHATSAPP BILL MODAL */}
      {receiptOrder && (
        <div
          className="modal-backdrop"
          onClick={() => setReceiptOrderId(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="receipt-paper">
              <div className="receipt-header">
                <h2>{settings.shopName}</h2>
                {settings.address && (
                  <div style={{ fontSize: "0.78rem" }}>{settings.address}</div>
                )}
                {settings.phone && (
                  <div style={{ fontSize: "0.78rem" }}>Ph: {settings.phone}</div>
                )}
              </div>

              <div className="receipt-meta">
                <div>
                  <strong>Customer:</strong>{" "}
                  {customerMap[receiptOrder.customerId]?.name || "Walk-in"}
                </div>
                {customerMap[receiptOrder.customerId]?.phone && (
                  <div>
                    <strong>Phone:</strong>{" "}
                    {customerMap[receiptOrder.customerId].phone}
                  </div>
                )}
                <div>
                  <strong>Received:</strong> {receiptOrder.dateReceived}
                </div>
                <div>
                  <strong>Delivery:</strong> {receiptOrder.dateCollected}
                </div>
              </div>

              <div className="receipt-order-num">
                ORDER #{receiptOrder.orderNo}
              </div>

              <table className="receipt-table">
                <thead>
                  <tr>
                    <th>Item / Part</th>
                    <th>Naap</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {receiptOrder.items.map((it) => (
                    <tr key={it.id}>
                      <td>
                        {it.garment} ({it.part})
                      </td>
                      <td>{it.measurement || "-"}</td>
                      <td className="text-right">{it.qty}</td>
                      <td className="text-right">
                        {round2(it.lineTotal).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="receipt-totals">
                <div>
                  <span>Subtotal</span>
                  <span>
                    {money(receiptOrder.subtotal, settings.currency)}
                  </span>
                </div>
                {receiptOrder.discount > 0 && (
                  <div>
                    <span>Discount</span>
                    <span>
                      - {money(receiptOrder.discount, settings.currency)}
                    </span>
                  </div>
                )}
                <div>
                  <strong>Total</strong>
                  <strong>{money(receiptOrder.total, settings.currency)}</strong>
                </div>
                <div>
                  <span>Paid</span>
                  <span>
                    {money(
                      paidByOrder[receiptOrder.id] || 0,
                      settings.currency
                    )}
                  </span>
                </div>
                <div>
                  <strong>Balance Due</strong>
                  <strong>
                    {money(getOrderBalance(receiptOrder), settings.currency)}
                  </strong>
                </div>
                <div>
                  <span>Items</span>
                  <span>{receiptOrder.items.length}</span>
                </div>
              </div>

              <div className="barcode-wrap" aria-hidden="true">
                {buildBarcodePattern(receiptOrder.orderNo).map((w, idx) => (
                  <span
                    key={idx}
                    className="barcode-bar"
                    style={{
                      width: `${w}px`,
                      opacity: idx % 2 === 0 ? 1 : 0,
                    }}
                  />
                ))}
              </div>
              <div className="receipt-foot">THANK YOU</div>
            </div>

            <div
              className="btn-group no-print"
              style={{ marginTop: "0.95rem", justifyContent: "flex-end" }}
            >
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.print()}
              >
                Print / Save PDF
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={() => openWhatsAppBill(receiptOrder)}
              >
                WhatsApp Bill
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setReceiptOrderId(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className="toast no-print">{toast}</div>}
    </>
  );
}

export default App;
