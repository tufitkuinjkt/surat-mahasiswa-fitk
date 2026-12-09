/**
 * Otentikasi, Session Management, & Reset Password (Google Apps Script)
 */

function enrichUserRow_(uRow) {
  if (!uRow) return null;
  const prodiList = sheetAll_(SHEETS.MASTER_PRODI);
  const rolesList = sheetAll_(SHEETS.ROLES);
  const p = prodiList.find((x) => Number(x.id) === Number(uRow.prodi_id));
  const r = rolesList.find((x) => x.role_code === uRow.role_code);
  const out = {};
  Object.keys(uRow).forEach((k) => {
    if (!["_rowIndex", "password_hash", "password_salt"].includes(k)) {
      out[k] = uRow[k];
    }
  });
  out.nama_prodi = p ? p.nama_prodi : "";
  out.prodi_jenjang = p ? p.jenjang : "";
  out.prodi_upper = p ? p.nama_lengkap_upper : "";
  out.role_name = r ? r.role_name : uRow.role_code;
  return out;
}

function getAuthUserFromToken_(token) {
  const cleanTok = String(token || "").trim();
  if (!cleanTok) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  const sess = sheetAll_(SHEETS.SESSIONS).find(
    (s) => s.token === cleanTok && Number(s.expires_at) > nowSec
  );
  if (!sess) return null;
  const user = sheetAll_(SHEETS.USERS).find(
    (u) => Number(u.id) === Number(sess.user_id) && u.status === "ACTIVE"
  );
  return enrichUserRow_(user);
}

function handleLogin_(body) {
  const ident = String(body.email || "").trim().toLowerCase();
  const pwd = String(body.password || "");
  const user = sheetAll_(SHEETS.USERS).find(
    (u) => String(u.email).toLowerCase() === ident || String(u.nim_nip) === String(body.email || "").trim()
  );
  if (!user) return { status: 401, data: { error: "Email/NIM atau password salah." } };
  if (user.status !== "ACTIVE") {
    return { status: 403, data: { error: "Akun dinonaktifkan oleh administrator." } };
  }
  if (!verifyPassword_(pwd, user.password_salt, user.password_hash)) {
    return { status: 401, data: { error: "Email/NIM atau password salah." } };
  }
  const tok = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "").slice(0, 16);
  const expSec = Math.floor(Date.now() / 1000) + 86400 * 7;
  sheetAppend_(SHEETS.SESSIONS, {
    token: tok,
    user_id: user.id,
    expires_at: expSec,
    created_at: nowStr_(),
  });
  logAudit_(user.email, user.role_code, "LOGIN", user.email, "Berhasil masuk");
  return { status: 200, data: { token: tok, user: enrichUserRow_(user) } };
}

function handleRegister_(body) {
  const nama = String(body.nama_lengkap || "").trim();
  const nim = String(body.nim_nip || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const pwd = String(body.password || "");
  const hp = String(body.no_hp || "").trim();
  const prodiId = body.prodi_id || "";

  if (!nama || !email || pwd.length < 6) {
    return {
      status: 400,
      data: { error: "Nama lengkap, email valid, dan password minimal 6 karakter wajib diisi." },
    };
  }
  const exists = sheetAll_(SHEETS.USERS).find((u) => String(u.email).toLowerCase() === email);
  if (exists) {
    return { status: 400, data: { error: "Email sudah terdaftar." } };
  }
  const { salt, hash } = hashPassword_(pwd);
  sheetAppend_(SHEETS.USERS, {
    nim_nip: nim,
    nama_lengkap: nama.toUpperCase(),
    email,
    password_salt: salt,
    password_hash: hash,
    no_hp: hp,
    prodi_id: prodiId,
    role_code: "USER",
    status: "ACTIVE",
    created_at: nowStr_(),
  });
  sendEmailAndLog_(
    email,
    "[Persuratan FITK] Selamat Datang & Aktivasi Akun",
    `Halo ${nama},\n\nAkun Anda telah aktif pada Aplikasi Persuratan Digital FITK UIN Jakarta.\nEmail Login: ${email}\nNIM/ID: ${nim}\n`,
    "Registrasi",
    ""
  );
  return { status: 201, data: { message: "Registrasi berhasil! Silakan login." } };
}

function handleForgotPassword_(body, baseUrl) {
  const email = String(body.email || "").trim().toLowerCase();
  const u = sheetAll_(SHEETS.USERS).find((x) => String(x.email).toLowerCase() === email);
  if (u) {
    const rawTok = Utilities.getUuid().replace(/-/g, "").slice(0, 24);
    const thash = sha256Hex_(rawTok);
    sheetAppend_(SHEETS.RESET_TOKENS, {
      user_id: u.id,
      token_hash: thash,
      raw_token: rawTok,
      expires_at: Math.floor(Date.now() / 1000) + 900,
      used_at: "",
      created_at: nowStr_(),
    });
    const resetLink = `${baseUrl}/?page=reset-password&token=${rawTok}`;
    sendEmailAndLog_(
      u.email,
      "[Persuratan FITK] Permintaan Reset Password",
      `Yth. ${u.nama_lengkap},\n\nToken Reset: ${rawTok}\nTautan Reset (berlaku 15 menit):\n${resetLink}\n`,
      "Reset_Password",
      ""
    );
  }
  return {
    status: 200,
    data: { message: "Jika email terdaftar, tautan reset password telah dikirim ke email Anda." },
  };
}

function handleResetPassword_(body) {
  const rawTok = String(body.token || "").trim();
  const newPwd = String(body.new_password || "");
  if (!rawTok || newPwd.length < 6) {
    return { status: 400, data: { error: "Token valid dan password baru minimal 6 karakter wajib diisi." } };
  }
  const thash = sha256Hex_(rawTok);
  const nowSec = Math.floor(Date.now() / 1000);
  const row = sheetAll_(SHEETS.RESET_TOKENS)
    .reverse()
    .find((t) => t.token_hash === thash && !t.used_at && Number(t.expires_at) > nowSec);
  if (!row) {
    return { status: 400, data: { error: "Token reset password tidak valid atau sudah kedaluwarsa." } };
  }
  const { salt, hash } = hashPassword_(newPwd);
  sheetUpdateBy_(SHEETS.USERS, "id", row.user_id, { password_salt: salt, password_hash: hash });
  sheetUpdateBy_(SHEETS.RESET_TOKENS, "id", row.id, { used_at: nowStr_() });
  sheetDeleteBy_(SHEETS.SESSIONS, "user_id", row.user_id);
  return { status: 200, data: { message: "Password berhasil diubah! Silakan login dengan password baru." } };
}
