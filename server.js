const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || "change-this-secret-before-production";
const dataDir = path.join(__dirname, "data");
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, "shop.db"));
db.pragma("journal_mode = WAL");

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user'
  );
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    price REAL NOT NULL,
    image TEXT DEFAULT '',
    category TEXT DEFAULT 'General',
    stock INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    total REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'Placed',
    items_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

const count = db.prepare("SELECT COUNT(*) AS n FROM products").get().n;
if (count === 0) {
  const insert = db.prepare("INSERT INTO products (name,description,price,image,category,stock) VALUES (?,?,?,?,?,?)");
  [
    ["Everyday Backpack", "A practical backpack for everyday use.", 1299, "https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=700", "Accessories", 18],
    ["Wireless Headphones", "Comfortable headphones for music and study.", 2199, "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=700", "Electronics", 12],
    ["Classic Watch", "A clean, versatile everyday watch.", 1799, "https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=700", "Accessories", 10],
    ["Running Shoes", "Lightweight shoes for daily activities.", 2499, "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=700", "Fashion", 15],
    ["Desk Lamp", "Minimal lamp for your workspace.", 999, "https://images.unsplash.com/photo-150es1389511-5c4d7d7f1b9b?w=700", "Home", 20],
    ["Sunglasses", "Simple frame with a timeless look.", 899, "https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=700", "Fashion", 25]
  ].forEach(p => insert.run(...p));
}

const adminEmail = "admin@shop.com";
if (!db.prepare("SELECT id FROM users WHERE email = ?").get(adminEmail)) {
  const hash = bcrypt.hashSync("Admin123!", 10);
  db.prepare("INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)")
    .run("Store Admin", adminEmail, hash, "admin");
}

function auth(requiredRole) {
  return (req, res, next) => {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    try {
      if (!token) throw new Error("Missing token");
      req.user = jwt.verify(token, JWT_SECRET);
      if (requiredRole && req.user.role !== requiredRole) {
        return res.status(403).json({ error: "Admin access required" });
      }
      next();
    } catch {
      res.status(401).json({ error: "Please log in to continue" });
    }
  };
}

app.post("/api/auth/register", (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password || password.length < 6) {
    return res.status(400).json({ error: "Enter your name, email and a password of at least 6 characters." });
  }
  try {
    const hash = bcrypt.hashSync(password, 10);
    const result = db.prepare("INSERT INTO users (name,email,password_hash) VALUES (?,?,?)")
      .run(name.trim(), email.toLowerCase().trim(), hash);
    const user = { id: result.lastInsertRowid, name: name.trim(), email: email.toLowerCase().trim(), role: "user" };
    const token = jwt.sign(user, JWT_SECRET, { expiresIn: "7d" });
    res.status(201).json({ token, user });
  } catch {
    res.status(409).json({ error: "That email is already registered." });
  }
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get((email || "").toLowerCase().trim());
  if (!user || !bcrypt.compareSync(password || "", user.password_hash)) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  const safeUser = { id: user.id, name: user.name, email: user.email, role: user.role };
  const token = jwt.sign(safeUser, JWT_SECRET, { expiresIn: "7d" });
  res.json({ token, user: safeUser });
});

app.get("/api/products", (req, res) => {
  res.json(db.prepare("SELECT * FROM products ORDER BY id DESC").all());
});

app.post("/api/products", auth("admin"), (req, res) => {
  const { name, description = "", price, image = "", category = "General", stock = 0 } = req.body;
  if (!name || !Number.isFinite(Number(price)) || Number(price) < 0) {
    return res.status(400).json({ error: "A product name and valid price are required." });
  }
  const result = db.prepare("INSERT INTO products (name,description,price,image,category,stock) VALUES (?,?,?,?,?,?)")
    .run(name, description, Number(price), image, category, Math.max(0, Number(stock) || 0));
  res.status(201).json(db.prepare("SELECT * FROM products WHERE id = ?").get(result.lastInsertRowid));
});

app.put("/api/products/:id", auth("admin"), (req, res) => {
  const { name, description = "", price, image = "", category = "General", stock = 0 } = req.body;
  if (!name || !Number.isFinite(Number(price)) || Number(price) < 0) {
    return res.status(400).json({ error: "A product name and valid price are required." });
  }
  const result = db.prepare("UPDATE products SET name=?,description=?,price=?,image=?,category=?,stock=? WHERE id=?")
    .run(name, description, Number(price), image, category, Math.max(0, Number(stock) || 0), req.params.id);
  if (!result.changes) return res.status(404).json({ error: "Product not found." });
  res.json(db.prepare("SELECT * FROM products WHERE id = ?").get(req.params.id));
});

app.delete("/api/products/:id", auth("admin"), (req, res) => {
  const result = db.prepare("DELETE FROM products WHERE id = ?").run(req.params.id);
  if (!result.changes) return res.status(404).json({ error: "Product not found." });
  res.json({ message: "Product deleted." });
});

app.post("/api/orders", auth(), (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: "Your cart is empty." });
  const getProduct = db.prepare("SELECT * FROM products WHERE id = ?");
  const updateStock = db.prepare("UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?");
  const normalized = [];
  let total = 0;
  for (const item of items) {
    const product = getProduct.get(Number(item.id));
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    if (!product || product.stock < qty) return res.status(400).json({ error: `Not enough stock for ${product ? product.name : "a product"}.` });
    normalized.push({ id: product.id, name: product.name, price: product.price, quantity: qty });
    total += product.price * qty;
  }
  const createOrder = db.transaction(() => {
    normalized.forEach(item => {
      const changed = updateStock.run(item.quantity, item.id, item.quantity);
      if (!changed.changes) throw new Error("Stock changed. Please refresh your cart.");
    });
    const result = db.prepare("INSERT INTO orders (user_id,total,items_json) VALUES (?,?,?)")
      .run(req.user.id, total, JSON.stringify(normalized));
    return result.lastInsertRowid;
  });
  try {
    const id = createOrder();
    res.status(201).json({ id, total, status: "Placed", items: normalized });
  } catch (error) {
    res.status(409).json({ error: error.message });
  }
});

app.get("/api/orders", auth(), (req, res) => {
  const rows = req.user.role === "admin"
    ? db.prepare("SELECT orders.*, users.name AS customer FROM orders JOIN users ON users.id=orders.user_id ORDER BY orders.id DESC").all()
    : db.prepare("SELECT * FROM orders WHERE user_id=? ORDER BY id DESC").all(req.user.id);
  res.json(rows.map(row => ({ ...row, items: JSON.parse(row.items_json) })));
});

app.patch("/api/orders/:id/status", auth("admin"), (req, res) => {
  const allowed = ["Placed", "Processing", "Shipped", "Delivered", "Cancelled"];
  if (!allowed.includes(req.body.status)) return res.status(400).json({ error: "Invalid order status." });
  const result = db.prepare("UPDATE orders SET status=? WHERE id=?").run(req.body.status, req.params.id);
  if (!result.changes) return res.status(404).json({ error: "Order not found." });
  res.json({ message: "Order status updated." });
});

app.get("/api/health", (req, res) => res.json({ status: "ok" }));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`ShopEase running at http://localhost:${PORT}`));
