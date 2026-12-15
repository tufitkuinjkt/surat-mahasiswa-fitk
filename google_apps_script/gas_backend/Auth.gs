/**
 * Otentikasi, Session Management, & Reset Password (Google Apps Script)
 */

function enrichUsersBatch_(usersList) {
  const prodiList = sheetAll_(SHEETS.MASTER_PRODI);
  const rolesList = sheetAll_(SHEETS.ROLES);
  const prodiMap = {};
  prodiList.forEach((p) => {
    prodiMap[Number(p.id)] = p;
  });
  const roleMap = {};
  rolesList.forEach((r) => {
    roleMap[r.role_code] = r;
  });

  return (usersList || []).map((uRow) => {
    const p = uRow.prodi_id ? prodiMap[Number(uRow.prodi_id)] : null;
    const r = roleMap[uRow.role_code];
    const out = {};
    Object.keys(uRow).forEach((k) => {
      if (!["_rowIndex", "password_hash", "password_salt"].includes(k)) {
        out[k] = uRow[k];
      }
    });
    const jen = p ? p.jenjang || "" : "";
    out.nama_prodi = p ? p.nama_prodi || "" : "";
    out.jenjang = jen;
    out.prodi_jenjang = jen;
    out.singkatan = p ? p.singkatan || "" : "";
    out.prodi_upper = p ? p.nama_lengkap_upper || "" : "";
    out.role_name = r ? r.role_name : uRow.role_code;
    return out;
  });
}

function enrichUserRow_(uRow) {
  if (!uRow) return null;
  return enrichUsersBatch_([uRow])[0];
}

function getAuthUserFromToken_(token) {
  const cleanTok = String(token || "").trim();
  if (!cleanTok) return null;
  const cachedUser = getCachedSessionUser_(cleanTok);
  if (cachedUser) return cachedUser;

  const nowSec = Math.floor(Date.now() / 1000);
  const sess = sheetAll_(SHEETS.SESSIONS).find(
    (s) => s.token === cleanTok && Number(s.expires_at) > nowSec
  );
  if (!sess) return null;
  const user = sheetAll_(SHEETS.USERS).find(
    (u) => Number(u.id) === Number(sess.user_id) && u.status === "ACTIVE"
  );
  const enriched = enrichUserRow_(user);
  if (enriched) cacheSessionUser_(cleanTok, enriched, sess.expires_at);
  return enriched;
}

function handleLogin_(body, query) {
  const rawIdent = String(body.email || "").trim();
  const ident = rawIdent.toLowerCase();
  const pwd = String(body.password || "");
  const user = sheetAll_(SHEETS.USERS).find(
    (u) => String(u.email).toLowerCase() === ident || (String(u.nim_nip || "").trim() !== "" && String(u.nim_nip).trim().toLowerCase() === ident)
  );
  if (!user) return { status: 401, data: { error: "Email/NIM atau password salah." } };
  const maintOn = String(getSetting_("maintenance_mode", "0")) === "1";
  const devBypass = isDevKeyValidGas_((query && query.dev) || body.dev_key);
  if (maintOn && user.role_code !== "SUPERADMIN" && !devBypass) {
    return {
      status: 503,
      data: {
        error: "Website sedang dalam pemeliharaan (Maintenance). Saat ini hanya Administrator atau akses Dev Preview yang dapat masuk.",
      },
    };
  }
  if (user.status === "PENDING") {
    return { status: 403, data: { error: "Akun Anda masih menunggu verifikasi oleh Superadmin atau Verifikator Tim Akademik." } };
  }
  if (user.status !== "ACTIVE") {
    return { status: 403, data: { error: "Akun dinonaktifkan atau ditolak oleh administrator." } };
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
  const enriched = enrichUserRow_(user);
  cacheSessionUser_(tok, enriched, expSec);
  logAudit_(user.email, user.role_code, "LOGIN", user.email, "Berhasil masuk");
  return { status: 200, data: { token: tok, user: enriched } };
}

function handleRegister_(body, query) {
  const maintOn = String(getSetting_("maintenance_mode", "0")) === "1";
  const devBypass = isDevKeyValidGas_((query && query.dev) || body.dev_key);
  if (maintOn && !devBypass) {
    return {
      status: 503,
      data: { error: "Website sedang dalam pemeliharaan (Maintenance). Pendaftaran akun sementara ditutup." },
    };
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const nama = String(body.nama_lengkap || "").trim().toUpperCase();
    const nim = String(body.nim_nip || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const pwd = String(body.password || "");
    const hp = String(body.no_hp || "").trim();
    const prodiId = body.prodi_id || "";

    if (!nama || !nim || !email || pwd.length < 6) {
      return {
        status: 400,
        data: { error: "Nama lengkap, NIM/NIP, email valid, dan password minimal 6 karakter wajib diisi." },
      };
    }
    const allUsers = sheetAll_(SHEETS.USERS);
    const exists = allUsers.find(
      (u) =>
        String(u.email).toLowerCase() === email ||
        (String(u.nim_nip || "").trim() !== "" && String(u.nim_nip).trim().toLowerCase() === nim.toLowerCase())
    );
    if (exists) {
      return { status: 400, data: { error: "NIM/NIP atau Email sudah terdaftar. Gunakan menu Lupa Password jika lupa kata sandi." } };
    }
    const { salt, hash } = hashPassword_(pwd);
    sheetAppend_(SHEETS.USERS, {
      nim_nip: nim,
      nama_lengkap: nama,
      email,
      password_salt: salt,
      password_hash: hash,
      no_hp: hp,
      prodi_id: prodiId,
      role_code: "USER",
      status: "PENDING",
      created_at: nowStr_(),
    });
    invalidatePublicCaches_(true);
    sendEmailAndLog_(
      email,
      "[Persuratan FITK] Pendaftaran Akun Diterima (Menunggu Verifikasi)",
      `Halo ${nama},\n\nPendaftaran akun Anda pada Portal Persuratan Mahasiswa FITK UIN Jakarta telah kami terima.\nStatus akun: MENUNGGU VERIFIKASI oleh Superadmin atau Verifikator Tim Akademik.\nEmail Login: ${email}\nNIM/NIP: ${nim}\n`,
      "Registrasi",
      ""
    );
    return {
      status: 201,
      data: {
        status: "PENDING",
        message: "Pendaftaran berhasil! Akun Anda menunggu verifikasi oleh Superadmin atau Verifikator Tim Akademik sebelum dapat digunakan untuk masuk.",
      },
    };
  } finally {
    lock.releaseLock();
  }
}

function handleForgotPassword_(body, portalUrl) {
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
    const cleanBase = String(portalUrl || "https://surat-mahasiswa-fitk.pages.dev").replace(/\/$/, "");
    const loginLink = `${cleanBase}/?page=login`;
    const resetLink = `${cleanBase}/?page=login&token=${rawTok}`;
    sendEmailAndLog_(
      u.email,
      "[Persuratan FITK] Permintaan Reset Password",
      `Yth. ${u.nama_lengkap},\n\nKami menerima permintaan reset password akun Anda.\nTautan Portal Login: ${loginLink}\nTautan Langsung Reset (berlaku 15 menit): ${resetLink}\nToken Reset: ${rawTok}\n`,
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
