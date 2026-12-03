"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, MapPin, Plus, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useApp } from "@/context/AppContext";

export interface SavedAddress {
  id: number;
  label: string;
  full_address: string;
  pincode: string;
  is_default: boolean | number;
}

interface SavedAddressSelectorProps {
  value: string;
  onChange: (fullAddress: string) => void;
  compact?: boolean;
}

export function SavedAddressSelector({ value, onChange, compact = false }: SavedAddressSelectorProps) {
  const { token, user } = useApp();
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("Home");
  const [newAddr, setNewAddr] = useState("");
  const [pincode, setPincode] = useState("");
  const [pinStatus, setPinStatus] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadAddresses = async () => {
    if (!token) return;
    try {
      const list = await apiFetch<SavedAddress[]>("/api/addresses", {}, token);
      setAddresses(list);
      if (list.length > 0 && (!value || value === "Golghar Main Road, Gorakhpur, UP 273001")) {
        const first = list[0];
        onChange(`${first.full_address} (${first.pincode})`);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (token && user) loadAddresses();
  }, [token, user]);

  const checkPincode = async (pin: string) => {
    if (!/^\d{6}$/.test(pin.trim())) {
      setPinStatus("Enter 6-digit pincode to check 1-day delivery");
      return;
    }
    try {
      const res = await apiFetch<{ serviceable: boolean; delivery_eta?: string; message?: string }>(
        `/api/delivery/check?pincode=${pin.trim()}`
      );
      setPinStatus(res.serviceable ? `✓ ${res.delivery_eta} (COD & Online)` : res.message || "Not serviceable");
    } catch {
      setPinStatus("Could not verify pincode");
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErr(null);
    try {
      const created = await apiFetch<SavedAddress>(
        "/api/addresses",
        {
          method: "POST",
          body: JSON.stringify({
            label,
            full_address: newAddr,
            pincode,
            is_default: addresses.length === 0,
          }),
        },
        token
      );
      setAddresses((prev) => [created, ...prev]);
      onChange(`${created.full_address} (${created.pincode})`);
      setNewAddr("");
      setPincode("");
      setPinStatus(null);
      setAdding(false);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not save address");
    }
  };

  const handleDelete = async (id: number) => {
    if (!token) return;
    await apiFetch(`/api/addresses/${id}`, { method: "DELETE" }, token);
    setAddresses((prev) => prev.filter((a) => a.id !== id));
  };

  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1 font-bold text-orange-300">
          <MapPin className="h-3.5 w-3.5" /> Delivery Address
        </span>
        {user && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-orange-300 hover:bg-white/20"
          >
            <Plus className="h-3 w-3" /> {adding ? "Cancel" : "Add New Address"}
          </button>
        )}
      </div>

      {addresses.length > 0 && (
        <div className={`grid gap-1.5 ${compact ? "grid-cols-1" : "sm:grid-cols-2"}`}>
          {addresses.map((a) => {
            const formatted = `${a.full_address} (${a.pincode})`;
            const selected = value === formatted;
            return (
              <div
                key={a.id}
                onClick={() => onChange(formatted)}
                className={`flex cursor-pointer items-start justify-between gap-2 rounded-xl border p-2.5 transition ${
                  selected
                    ? "border-orange-400 bg-orange-500/20 text-white"
                    : "border-white/15 bg-white/5 text-blue-100 hover:bg-white/10"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 font-extrabold">
                    {selected && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                    <span>{a.label}</span>
                    <span className="text-[10px] text-orange-300">· {a.pincode}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[11px] opacity-85">{a.full_address}</div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(a.id);
                  }}
                  title="Remove address"
                  className="rounded p-1 text-rose-300 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {adding && (
        <form onSubmit={handleAdd} className="rounded-xl border border-orange-400/30 bg-[#071329] p-3 space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <select
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="rounded-lg bg-white px-2 py-1.5 text-xs font-bold text-slate-900"
            >
              <option>Home</option>
              <option>Work</option>
              <option>Gift / Other</option>
            </select>
            <input
              required
              maxLength={6}
              value={pincode}
              onChange={(e) => {
                setPincode(e.target.value);
                if (e.target.value.length === 6) checkPincode(e.target.value);
              }}
              placeholder="6-digit Pincode"
              className="col-span-2 rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>
          {pinStatus && <div className="text-[11px] font-bold text-emerald-300">{pinStatus}</div>}
          <input
            required
            value={newAddr}
            onChange={(e) => setNewAddr(e.target.value)}
            placeholder="House/Flat, Street, Area, City"
            className="w-full rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-900"
          />
          {err && <div className="text-[11px] font-bold text-rose-300">{err}</div>}
          <button
            type="submit"
            className="w-full rounded-lg bg-orange-500 py-1.5 text-xs font-extrabold text-white hover:bg-orange-600"
          >
            Save Address (Previous Addresses Kept)
          </button>
        </form>
      )}

      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Selected or custom delivery address"
        className="w-full rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs text-white placeholder-blue-200/60 outline-none focus:border-orange-400"
      />
    </div>
  );
}
