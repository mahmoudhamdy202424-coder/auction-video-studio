import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";

/**
 * Simple shared-password protection, enabled when APP_PASSWORD is set.
 * The browser gets a signed cookie after logging in. The video renderer
 * (headless Chrome inside the server) uses RENDER_TOKEN in media URLs instead.
 */
const PASSWORD = process.env.APP_PASSWORD || "";
const SECRET = crypto.createHash("sha256").update("avs:" + PASSWORD + ":" + (process.env.SESSION_SECRET || "")).digest();
const COOKIE = "avs_auth";
const MAX_AGE_DAYS = 30;

/** Per-process token the renderer adds to media URLs (?k=...). */
export const RENDER_TOKEN = crypto.randomBytes(24).toString("hex");

export const authEnabled = () => PASSWORD.length > 0;

function sign(value: string) {
  return crypto.createHmac("sha256", SECRET).update(value).digest("hex");
}

function cookieValue() {
  const exp = Date.now() + MAX_AGE_DAYS * 864e5;
  return `${exp}.${sign(String(exp))}`;
}

function validCookie(v: string | undefined) {
  if (!v) return false;
  const [exp, sig] = v.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = Buffer.from(sign(exp));
  const got = Buffer.from(sig);
  return good.length === got.length && crypto.timingSafeEqual(good, got);
}

function readCookie(req: Request, name: string) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

function samePassword(input: string) {
  const a = crypto.createHash("sha256").update(input).digest();
  const b = crypto.createHash("sha256").update(PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

const PUBLIC_PATHS = [/^\/login$/, /^\/fonts\//, /^\/style\.css$/, /^\/healthz$/];

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!authEnabled()) return next();
  if (PUBLIC_PATHS.some((r) => r.test(req.path))) return next();
  if (req.path.startsWith("/files/") && req.query.k === RENDER_TOKEN) return next();
  if (validCookie(readCookie(req, COOKIE))) return next();
  if (req.path.startsWith("/api/") || req.path.startsWith("/files/")) {
    return res.status(401).json({ error: "سجّل الدخول أولًا" });
  }
  res.redirect("/login");
}

const loginPage = (error = "") => `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>تسجيل الدخول — استوديو فيديوهات المزادات</title><link rel="stylesheet" href="/style.css" /></head>
<body><main style="max-width:420px;margin-top:12vh">
<form method="post" action="/login" class="card">
  <h2>استوديو فيديوهات المزادات</h2>
  <p class="muted">أدخل كلمة السر للدخول.</p>
  ${error ? `<div class="error">${error}</div>` : ""}
  <label class="field"><span>كلمة السر</span><input type="password" name="password" autofocus required /></label>
  <div class="actions"><button class="btn primary" type="submit">دخول</button></div>
</form></main></body></html>`;

export function loginGet(_req: Request, res: Response) {
  if (!authEnabled()) return res.redirect("/");
  res.type("html").send(loginPage());
}

export async function loginPost(req: Request, res: Response) {
  if (!authEnabled()) return res.redirect("/");
  const pw = String(req.body?.password || "");
  if (!samePassword(pw)) {
    await new Promise((r) => setTimeout(r, 1000)); // slow down guessing
    return res.status(401).type("html").send(loginPage("كلمة السر غير صحيحة"));
  }
  // over HTTPS the cookie must also work inside an iframe (Hugging Face shows Spaces in one)
  const site = req.secure ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax";
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${encodeURIComponent(cookieValue())}; Path=/; HttpOnly; ${site}; Max-Age=${MAX_AGE_DAYS * 86400}`,
  );
  res.redirect("/");
}

export function logout(req: Request, res: Response) {
  const site = req.secure ? "SameSite=None; Secure; Partitioned" : "SameSite=Lax";
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; ${site}; Max-Age=0`);
  res.redirect("/login");
}
