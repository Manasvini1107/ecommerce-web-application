const API = "/api";
let products = [], cart = JSON.parse(localStorage.getItem("shopease_cart") || "[]");
let token = localStorage.getItem("shopease_token") || "";
let user = JSON.parse(localStorage.getItem("shopease_user") || "null");
let toastTimer;

const $ = id => document.getElementById(id);
const money = n => "₹" + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const authHeaders = () => ({ "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) });
async function api(path, options = {}) {
  const response = await fetch(API + path, { ...options, headers: { ...authHeaders(), ...(options.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function toast(message) {
  $("toast").textContent = message; $("toast").classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2600);
}
function saveCart() { localStorage.setItem("shopease_cart", JSON.stringify(cart)); updateCartCount(); }
function updateCartCount() { $("cartCount").textContent = cart.reduce((sum, item) => sum + item.quantity, 0); }
function updateAccount() {
  $("accountLabel").textContent = user ? user.name.split(" ")[0] : "Login";
  document.querySelectorAll(".admin-only").forEach(el => el.classList.toggle("hidden", !user || user.role !== "admin"));
}
function showPage(page) {
  ["shop", "orders", "admin"].forEach(name => $(name + "Page").classList.toggle("hidden", name !== page));
  document.querySelectorAll(".nav-link").forEach(el => el.classList.toggle("active", el.dataset.page === page));
  if (page === "orders") loadOrders();
  if (page === "admin") loadAdmin();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll(".nav-link").forEach(btn => btn.addEventListener("click", () => showPage(btn.dataset.page)));

async function loadProducts() {
  try { products = await api("/products"); renderProducts(); populateCategories(); }
  catch (e) { $("productGrid").innerHTML = `<div class="empty-state">${e.message}</div>`; }
}
function populateCategories() {
  const select = $("categoryFilter"), current = select.value;
  const categories = [...new Set(products.map(p => p.category))].sort();
  select.innerHTML = '<option value="all">All categories</option>' + categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  select.value = categories.includes(current) ? current : "all";
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}
function renderProducts() {
  const query = $("searchInput").value.toLowerCase().trim(), category = $("categoryFilter").value, sort = $("sortFilter").value;
  let list = products.filter(p => (p.name + " " + p.description).toLowerCase().includes(query) && (category === "all" || p.category === category));
  if (sort === "low") list.sort((a,b) => a.price-b.price);
  if (sort === "high") list.sort((a,b) => b.price-a.price);
  $("productCount").textContent = `${list.length} products`;
  $("productGrid").innerHTML = list.length ? list.map(p => `
    <article class="product-card">
      <div class="product-image"><img src="${escapeHtml(p.image || "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=700")}" alt="${escapeHtml(p.name)}" onerror="this.src='https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=700'">
      <span class="stock-tag">${p.stock > 0 ? (p.stock < 5 ? `ONLY ${p.stock} LEFT` : "IN STOCK") : "SOLD OUT"}</span></div>
      <div class="product-info"><span class="product-category">${escapeHtml(p.category)}</span><h3>${escapeHtml(p.name)}</h3>
      <div class="product-bottom"><span class="price">${money(p.price)}</span><button class="add-button" ${p.stock < 1 ? "disabled" : ""} onclick="addToCart(${p.id})">${p.stock < 1 ? "Sold out" : "＋ Add to bag"}</button></div></div>
    </article>`).join("") : '<div class="empty-state">No products match your search.</div>';
}
$("searchInput").addEventListener("input", renderProducts);
$("categoryFilter").addEventListener("change", renderProducts);
$("sortFilter").addEventListener("change", renderProducts);

function addToCart(id) {
  const p = products.find(item => item.id === id); if (!p || p.stock < 1) return;
  const found = cart.find(item => item.id === id);
  if (found) { if (found.quantity >= p.stock) return toast("Maximum available stock reached."); found.quantity++; }
  else cart.push({ id, quantity: 1 });
  saveCart(); toast("Added to your bag.");
}
function openModal(content) { $("modalContent").innerHTML = content; $("modalBackdrop").classList.remove("hidden"); }
function closeModal() { $("modalBackdrop").classList.add("hidden"); }
$("closeModal").addEventListener("click", closeModal);
$("modalBackdrop").addEventListener("click", e => { if (e.target === $("modalBackdrop")) closeModal(); });
$("accountBtn").addEventListener("click", () => {
  if (user) {
    openModal(`<h2>Hello, ${escapeHtml(user.name)}</h2><p>Signed in as ${escapeHtml(user.email)} · ${escapeHtml(user.role)}</p><button class="primary-button" onclick="logout()">Log out</button>`);
  } else showAuth("login");
});
function showAuth(mode) {
  const register = mode === "register";
  openModal(`<p class="eyebrow">WELCOME TO SHOEASE</p><h2 id="modalTitle">${register ? "Create your account" : "Welcome back"}</h2><p>${register ? "Join us and keep track of your orders." : "Log in to place orders and view your order history."}</p>
    <form id="authForm">${register ? '<label>Your name<input id="authName" required></label>' : ""}
    <label>Email address<input id="authEmail" type="email" required></label><label>Password<input id="authPassword" type="password" minlength="6" required></label>
    <button class="primary-button" type="submit">${register ? "Create account" : "Log in"}</button></form>
    <div class="modal-switch">${register ? "Already have an account?" : "New to ShopEase?"} <button onclick="showAuth('${register ? "login" : "register"}')">${register ? "Log in" : "Create account"}</button></div>
    ${!register ? '<p class="muted">Demo admin: admin@shop.com · Password: Admin123!</p>' : ""}`);
  $("authForm").addEventListener("submit", async e => {
    e.preventDefault();
    try {
      const payload = { email: $("authEmail").value, password: $("authPassword").value };
      if (register) payload.name = $("authName").value;
      const result = await api(register ? "/auth/register" : "/auth/login", { method: "POST", body: JSON.stringify(payload) });
      token = result.token; user = result.user;
      localStorage.setItem("shopease_token", token); localStorage.setItem("shopease_user", JSON.stringify(user));
      updateAccount(); closeModal(); toast("You are logged in."); loadProducts();
    } catch (err) { toast(err.message); }
  });
}
function logout() {
  token = ""; user = null; localStorage.removeItem("shopease_token"); localStorage.removeItem("shopease_user");
  updateAccount(); closeModal(); showPage("shop"); toast("Logged out.");
}
$("cartBtn").addEventListener("click", renderCart);
function renderCart() {
  const lines = cart.map(item => {
    const p = products.find(product => product.id === item.id);
    if (!p) return "";
    return `<div class="cart-line"><div><strong>${escapeHtml(p.name)}</strong><span class="muted">${money(p.price)} each</span></div>
      <div class="qty-controls"><button onclick="changeQty(${p.id},-1)">−</button><span>${item.quantity}</span><button onclick="changeQty(${p.id},1)">＋</button><button class="small-button danger" onclick="removeCartItem(${p.id})">×</button></div></div>`;
  }).join("");
  const total = cart.reduce((sum,item) => { const p=products.find(x=>x.id===item.id); return sum+(p ? p.price*item.quantity : 0); },0);
  openModal(`<p class="eyebrow">YOUR SELECTION</p><h2>Your shopping bag</h2>${lines || '<div class="empty-state">Your bag is empty.</div>'}
    <div class="cart-total"><span>Total</span><span>${money(total)}</span></div>
    <button class="primary-button" style="width:100%" ${cart.length ? "" : "disabled"} onclick="checkout()">Continue to checkout →</button>`);
}
function changeQty(id, delta) {
  const item = cart.find(x => x.id === id), p = products.find(x => x.id === id); if (!item) return;
  item.quantity += delta;
  if (item.quantity < 1) cart = cart.filter(x => x.id !== id);
  if (p && item.quantity > p.stock) item.quantity = p.stock;
  saveCart(); renderCart();
}
function removeCartItem(id) { cart = cart.filter(x => x.id !== id); saveCart(); renderCart(); }
async function checkout() {
  if (!user) { showAuth("login"); return; }
  try {
    const order = await api("/orders", { method: "POST", body: JSON.stringify({ items: cart }) });
    cart = []; saveCart(); closeModal(); await loadProducts();
    toast(`Order #${order.id} placed successfully!`); showPage("orders");
  } catch (e) { toast(e.message); }
}
async function loadOrders() {
  if (!user) { $("ordersList").innerHTML = `<div class="empty-state"><strong>Log in to see your orders</strong>Your order history will appear here after you sign in.<br><button class="primary-button" onclick="showAuth('login')">Log in</button></div>`; return; }
  try {
    const orders = await api("/orders");
    $("ordersList").innerHTML = orders.length ? orders.map(order => `
      <article class="order-card"><div class="order-top"><div><strong>Order #${order.id}</strong><p class="muted">${new Date(order.created_at + "Z").toLocaleString()}</p></div><span class="status-pill">${escapeHtml(order.status)}</span></div>
      <div class="order-items">${order.items.map(item => `${escapeHtml(item.name)} × ${item.quantity} — ${money(item.price*item.quantity)}`).join("<br>")}</div>
      <div class="product-bottom"><span class="muted">${order.items.length} item type(s)</span><strong>${money(order.total)}</strong></div></article>`).join("") : '<div class="empty-state"><strong>No orders yet</strong>Your next favourite find is waiting.</div>';
  } catch(e) { $("ordersList").innerHTML = `<div class="empty-state">${escapeHtml(e.message)}</div>`; }
}
async function loadAdmin() {
  if (!user || user.role !== "admin") { showPage("shop"); showAuth("login"); return; }
  try {
    const [items, orders] = await Promise.all([api("/products"), api("/orders")]);
    $("adminProductCount").textContent = `${items.length} items`;
    $("adminProducts").innerHTML = items.map(p => `<div class="admin-item"><div><strong>${escapeHtml(p.name)}</strong><span class="muted">${money(p.price)} · Stock ${p.stock}</span></div><div class="admin-actions"><button class="small-button" onclick="editProduct(${p.id})">Edit</button><button class="small-button danger" onclick="deleteProduct(${p.id})">Delete</button></div></div>`).join("");
    $("adminOrders").innerHTML = orders.length ? orders.map(o => `<div class="admin-item"><div><strong>Order #${o.id} · ${escapeHtml(o.customer || user.name)}</strong><span class="muted">${money(o.total)} · ${new Date(o.created_at+"Z").toLocaleDateString()}</span></div><select class="status-select" onchange="updateOrderStatus(${o.id},this.value)">${["Placed","Processing","Shipped","Delivered","Cancelled"].map(s=>`<option ${s===o.status?"selected":""}>${s}</option>`).join("")}</select></div>`).join("") : '<p class="muted">No orders have been placed.</p>';
  } catch(e) { toast(e.message); }
}
$("productForm").addEventListener("submit", async e => {
  e.preventDefault();
  const id = $("editProductId").value;
  const payload = { name: $("pName").value, description: $("pDescription").value, price: Number($("pPrice").value), stock: Number($("pStock").value), category: $("pCategory").value || "General", image: $("pImage").value };
  try {
    await api(id ? `/products/${id}` : "/products", { method: id ? "PUT" : "POST", body: JSON.stringify(payload) });
    resetProductForm(); await loadProducts(); await loadAdmin(); toast(id ? "Product updated." : "Product added.");
  } catch(err) { toast(err.message); }
});
function editProduct(id) {
  const p = products.find(x => x.id === id); if (!p) return;
  $("editProductId").value = p.id; $("pName").value = p.name; $("pDescription").value = p.description;
  $("pPrice").value = p.price; $("pStock").value = p.stock; $("pCategory").value = p.category; $("pImage").value = p.image;
  $("formTitle").textContent = "Edit product"; $("cancelEdit").classList.remove("hidden"); window.scrollTo({top:0,behavior:"smooth"});
}
function resetProductForm() { $("productForm").reset(); $("editProductId").value = ""; $("formTitle").textContent = "Add a product"; $("cancelEdit").classList.add("hidden"); }
$("cancelEdit").addEventListener("click", resetProductForm);
async function deleteProduct(id) {
  if (!confirm("Delete this product?")) return;
  try { await api(`/products/${id}`, {method:"DELETE"}); await loadProducts(); await loadAdmin(); toast("Product deleted."); }
  catch(e) { toast(e.message); }
}
async function updateOrderStatus(id,status) {
  try { await api(`/orders/${id}/status`, {method:"PATCH",body:JSON.stringify({status})}); toast("Order status updated."); }
  catch(e) { toast(e.message); }
}
updateAccount(); updateCartCount(); loadProducts();
