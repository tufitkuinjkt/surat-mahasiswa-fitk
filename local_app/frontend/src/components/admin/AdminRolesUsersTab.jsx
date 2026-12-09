import React, { useEffect, useState } from "react";
import { KeyRound, Plus, Shield, UserPlus } from "lucide-react";
import { useApp } from "../../context/AppContext";
import { apiRequest } from "../../lib/api";
import Card from "../ui/Card";
import Button from "../ui/Button";
import Badge, { StatusBadge } from "../ui/Badge";
import Modal from "../ui/Modal";
import { FieldLabel, Input, Select, Textarea } from "../ui/Input";

export default function AdminRolesUsersTab() {
  const { masters, toast, refreshOutboxCount } = useApp();
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);

  const [newUser, setNewUser] = useState({
    nama_lengkap: "",
    nim_nip: "",
    email: "",
    password: "",
    role_code: "USER",
    prodi_id: "",
  });
  const [newRole, setNewRole] = useState({ role_code: "", role_name: "", description: "" });

  const loadData = async () => {
    const d = await apiRequest("/api/admin/users");
    setUsers(d.users || []);
    setRoles(d.roles || []);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest("/api/admin/users", {
        method: "POST",
        body: { ...newUser, prodi_id: newUser.prodi_id || null },
      });
      toast(res.message);
      setUserModalOpen(false);
      setNewUser({
        nama_lengkap: "",
        nim_nip: "",
        email: "",
        password: "",
        role_code: "USER",
        prodi_id: "",
      });
      await loadData();
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleResetPwd = async (uid, email) => {
    const pwd = window.prompt(`Masukkan password sementara baru untuk ${email}:`, "fitk2026");
    if (!pwd) return;
    try {
      const res = await apiRequest(`/api/admin/users/${uid}/reset-password`, {
        method: "POST",
        body: { new_password: pwd },
      });
      toast(res.message);
      await refreshOutboxCount();
    } catch (err) {
      toast(err.message, "err");
    }
  };

  const handleCreateRole = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest("/api/admin/roles", { method: "POST", body: newRole });
      toast(res.message);
      setRoleModalOpen(false);
      setNewRole({ role_code: "", role_name: "", description: "" });
      await loadData();
    } catch (err) {
      toast(err.message, "err");
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      {/* Users Table */}
      <Card className="xl:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">1. Manajemen Pengguna &amp; Akun</h3>
            <p className="text-xs text-slate-500">
              Atur akses Verifikator Akademik, Verifikator Prodi (per Program Studi), dan Pengguna Umum.
            </p>
          </div>
          <Button size="sm" onClick={() => setUserModalOpen(true)}>
            <UserPlus className="w-4 h-4" /> Tambah User
          </Button>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
              <tr>
                <th className="px-3.5 py-2.5">Nama &amp; Email</th>
                <th className="px-3.5 py-2.5">Role</th>
                <th className="px-3.5 py-2.5">Prodi Binaan</th>
                <th className="px-3.5 py-2.5">Status</th>
                <th className="px-3.5 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="px-3.5 py-3">
                    <div className="font-bold text-slate-900">{u.nama_lengkap}</div>
                    <div className="text-[11px] text-slate-500">
                      {u.email} • {u.nim_nip || "-"}
                    </div>
                  </td>
                  <td className="px-3.5 py-3">
                    <Badge tone="teal">{u.role_code}</Badge>
                  </td>
                  <td className="px-3.5 py-3 text-slate-700">
                    {u.nama_prodi ? `${u.jenjang} - ${u.nama_prodi}` : "-"}
                  </td>
                  <td className="px-3.5 py-3">
                    <StatusBadge status={u.status} />
                  </td>
                  <td className="px-3.5 py-3 text-right">
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() => handleResetPwd(u.id, u.email)}
                    >
                      <KeyRound className="w-3 h-3" /> Reset Password
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Roles Table */}
      <Card>
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-brand-600" />
            <h3 className="text-base font-extrabold text-slate-900">Role RBAC</h3>
          </div>
          <Button variant="secondary" size="xs" onClick={() => setRoleModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" /> Tambah Role
          </Button>
        </div>
        <div className="space-y-2.5">
          {roles.map((r) => (
            <div key={r.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50/50">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-brand-700">{r.role_code}</span>
                <span className="text-xs font-semibold text-slate-800">{r.role_name}</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">{r.description}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Modal Add User */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title="Tambah Akun Pengguna Baru"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <FieldLabel label="Nama Lengkap" required>
              <Input
                value={newUser.nama_lengkap}
                onChange={(e) => setNewUser((p) => ({ ...p, nama_lengkap: e.target.value }))}
                required
              />
            </FieldLabel>
            <FieldLabel label="NIM / NIP">
              <Input
                value={newUser.nim_nip}
                onChange={(e) => setNewUser((p) => ({ ...p, nim_nip: e.target.value }))}
              />
            </FieldLabel>
            <FieldLabel label="Email" required>
              <Input
                type="email"
                value={newUser.email}
                onChange={(e) => setNewUser((p) => ({ ...p, email: e.target.value }))}
                required
              />
            </FieldLabel>
            <FieldLabel label="Password Awal" required>
              <Input
                value={newUser.password}
                placeholder="fitk2026"
                onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                required
              />
            </FieldLabel>
            <FieldLabel label="Role Akses">
              <Select
                value={newUser.role_code}
                onChange={(e) => setNewUser((p) => ({ ...p, role_code: e.target.value }))}
              >
                {roles.map((r) => (
                  <option key={r.role_code} value={r.role_code}>
                    {r.role_name} ({r.role_code})
                  </option>
                ))}
              </Select>
            </FieldLabel>
            <FieldLabel label="Program Studi (Wajib jika Verifikator Prodi)">
              <Select
                value={newUser.prodi_id}
                onChange={(e) => setNewUser((p) => ({ ...p, prodi_id: e.target.value }))}
              >
                <option value="">-- Umum / Semua --</option>
                {(masters.prodi || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.jenjang} - {p.nama_prodi}
                  </option>
                ))}
              </Select>
            </FieldLabel>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setUserModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Pengguna</Button>
          </div>
        </form>
      </Modal>

      {/* Modal Add Role */}
      <Modal
        open={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title="Tambah Role RBAC Baru"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateRole} className="space-y-4">
          <FieldLabel label="Kode Role (Tanpa Spasi)" required>
            <Input
              placeholder="VERIFIER_KEUANGAN"
              value={newRole.role_code}
              onChange={(e) => setNewRole((p) => ({ ...p, role_code: e.target.value }))}
              required
            />
          </FieldLabel>
          <FieldLabel label="Nama Role" required>
            <Input
              placeholder="Verifikator Bagian Keuangan"
              value={newRole.role_name}
              onChange={(e) => setNewRole((p) => ({ ...p, role_name: e.target.value }))}
              required
            />
          </FieldLabel>
          <FieldLabel label="Deskripsi Hak Akses">
            <Textarea
              value={newRole.description}
              onChange={(e) => setNewRole((p) => ({ ...p, description: e.target.value }))}
            />
          </FieldLabel>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRoleModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">Simpan Role</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
